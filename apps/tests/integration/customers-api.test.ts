import { afterEach, describe, expect, it } from "vitest";

import {
  CustomerError,
  addCustomerAddress,
  archiveCustomer,
  createCustomer,
  getCustomer,
} from "../../../packages/db/src/customers/customers";
import {
  createCustomersTestDatabase,
  disposeCustomersDatabases,
  type CustomersTestDatabase,
} from "./helpers/customers";
import { createCustomersApp, membershipFor, sessionFor } from "./helpers/customers-app";
import type { StaffLookup } from "../../server/src/lib/staff-authorization";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const OTHER_MISSING_ID = "88888888-8888-4888-8888-888888888888";
const LIST_PATH = "/api/customers";
const customerPath = (id: string) => `/api/customers/${id}`;
const archiveCustomerPath = (id: string) => `/api/customers/${id}/archive`;
const unarchiveCustomerPath = (id: string) => `/api/customers/${id}/unarchive`;
const addressesPath = (id: string) => `/api/customers/${id}/addresses`;
const addressPath = (customerId: string, addressId: string) =>
  `/api/customers/${customerId}/addresses/${addressId}`;
const archiveAddressPath = (customerId: string, addressId: string) =>
  `/api/customers/${customerId}/addresses/${addressId}/archive`;
const unarchiveAddressPath = (customerId: string, addressId: string) =>
  `/api/customers/${customerId}/addresses/${addressId}/unarchive`;
const headers = { "content-type": "application/json" };

const databases: CustomersTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeCustomersDatabases(databases, roots);
});

interface SeededCustomer {
  database: CustomersTestDatabase;
  customerId: string;
  addressId: string;
}

async function seedCustomer(): Promise<SeededCustomer> {
  const database = await createCustomersTestDatabase();
  databases.push(database);
  roots.push(database.root);
  const customer = await createCustomer(database.client, {
    type: "individual",
    name: "Ana Pérez",
    phone: "5555-1234",
    taxIdType: "consumidor_final",
    now: 1000,
  });
  const address = await addCustomerAddress(database.client, {
    customerId: customer.id,
    addressLine: "5a avenida 10-20 zona 1",
    municipio: "Guatemala",
    departamento: "Guatemala",
    reference: "Casa verde",
    now: 1100,
  });
  return { database, customerId: customer.id, addressId: address.id };
}

async function countCustomers(database: CustomersTestDatabase): Promise<number> {
  const result = await database.client.execute("SELECT COUNT(*) AS total FROM customer");
  return Number(result.rows[0]?.total ?? 0);
}

async function countAddresses(database: CustomersTestDatabase): Promise<number> {
  const result = await database.client.execute(
    "SELECT COUNT(*) AS total FROM customer_delivery_address",
  );
  return Number(result.rows[0]?.total ?? 0);
}

function allRouteRequests(
  app: ReturnType<typeof createCustomersApp>,
  seeded: SeededCustomer,
): Array<Response | Promise<Response>> {
  return [
    app.request(LIST_PATH),
    app.request(LIST_PATH, {
      method: "POST",
      headers,
      body: JSON.stringify({
        type: "individual",
        name: "Nueva Persona",
        taxIdType: "consumidor_final",
      }),
    }),
    app.request(customerPath(seeded.customerId)),
    app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "Ana María" }),
    }),
    app.request(archiveCustomerPath(seeded.customerId), { method: "POST" }),
    app.request(unarchiveCustomerPath(seeded.customerId), { method: "POST" }),
    app.request(addressesPath(seeded.customerId), {
      method: "POST",
      headers,
      body: JSON.stringify({ addressLine: "Calzada Roosevelt 12-34 zona 7" }),
    }),
    app.request(addressPath(seeded.customerId, seeded.addressId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ reference: "Oficina" }),
    }),
    app.request(archiveAddressPath(seeded.customerId, seeded.addressId), { method: "POST" }),
    app.request(unarchiveAddressPath(seeded.customerId, seeded.addressId), { method: "POST" }),
  ];
}

describe("customers API authorization", () => {
  it("returns 401 without a session on every route", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, { session: sessionFor(null) });
    const responses = await Promise.all(allRouteRequests(app, seeded));
    for (const response of responses) {
      expect(response.status).toBe(401);
      expect(response.headers.get("content-type")).toContain("application/json");
      await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
    }
    expect(await countCustomers(seeded.database)).toBe(1);
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("returns 403 for fulfillment on every route and leaves data unchanged", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const responses = await Promise.all(allRouteRequests(app, seeded));
    for (const response of responses) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await countCustomers(seeded.database)).toBe(1);
    expect(await countAddresses(seeded.database)).toBe(1);
    const customer = await getCustomer(seeded.database.client, seeded.customerId);
    expect(customer).toMatchObject({ name: "Ana Pérez", archivedAt: null });
    expect(customer?.addresses[0]).toMatchObject({ reference: "Casa verde", archivedAt: null });
  });

  it("returns 403 when membership lookup throws", async () => {
    const seeded = await seedCustomer();
    const failingLookup: StaffLookup = async () => {
      throw new Error("staff store unavailable");
    };
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: failingLookup,
    });
    expect((await app.request(LIST_PATH)).status).toBe(403);
  });

  it.each(["sales", "administration"] as const)(
    "allows %s on every customer route",
    async (role) => {
      const seeded = await seedCustomer();
      const app = createCustomersApp(seeded.database, {
        session: sessionFor(`${role}-1`),
        lookup: membershipFor([role]),
      });

      const listing = await app.request(LIST_PATH);
      expect(listing.status).toBe(200);
      await expect(listing.json()).resolves.toHaveLength(1);

      const created = await app.request(LIST_PATH, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "individual",
          name: "Cliente Nuevo",
          phone: "4444-5555",
          taxIdType: "consumidor_final",
        }),
      });
      expect(created.status).toBe(201);
      const createdBody = (await created.json()) as { id: string; addresses: unknown[] };
      expect(createdBody).toMatchObject({ name: "Cliente Nuevo", addresses: [] });

      const fetched = await app.request(customerPath(createdBody.id));
      expect(fetched.status).toBe(200);
      await expect(fetched.json()).resolves.toMatchObject({ id: createdBody.id });

      const updated = await app.request(customerPath(createdBody.id), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name: "Cliente Actualizado" }),
      });
      expect(updated.status).toBe(200);
      await expect(updated.json()).resolves.toMatchObject({ name: "Cliente Actualizado" });

      const addedAddress = await app.request(addressesPath(createdBody.id), {
        method: "POST",
        headers,
        body: JSON.stringify({ addressLine: "Zona 10", municipio: "Guatemala" }),
      });
      expect(addedAddress.status).toBe(201);
      const addressBody = (await addedAddress.json()) as { id: string; reference: string | null };
      expect(addressBody).toMatchObject({ addressLine: "Zona 10", reference: null });

      const updatedAddress = await app.request(addressPath(createdBody.id, addressBody.id), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ reference: "Portón azul" }),
      });
      expect(updatedAddress.status).toBe(200);
      await expect(updatedAddress.json()).resolves.toMatchObject({
        municipio: "Guatemala",
        reference: "Portón azul",
      });

      const archivedAddress = await app.request(
        archiveAddressPath(createdBody.id, addressBody.id),
        { method: "POST" },
      );
      expect(archivedAddress.status).toBe(200);
      await expect(archivedAddress.json()).resolves.toMatchObject({
        id: addressBody.id,
        archivedAt: expect.any(Number),
      });

      const unarchivedAddress = await app.request(
        unarchiveAddressPath(createdBody.id, addressBody.id),
        { method: "POST" },
      );
      expect(unarchivedAddress.status).toBe(200);
      await expect(unarchivedAddress.json()).resolves.toMatchObject({
        id: addressBody.id,
        archivedAt: null,
      });

      const archivedCustomer = await app.request(archiveCustomerPath(createdBody.id), {
        method: "POST",
      });
      expect(archivedCustomer.status).toBe(200);
      await expect(archivedCustomer.json()).resolves.toMatchObject({
        id: createdBody.id,
        archivedAt: expect.any(Number),
      });

      const unarchivedCustomer = await app.request(unarchiveCustomerPath(createdBody.id), {
        method: "POST",
      });
      expect(unarchivedCustomer.status).toBe(200);
      await expect(unarchivedCustomer.json()).resolves.toMatchObject({
        id: createdBody.id,
        archivedAt: null,
      });
    },
  );
});

describe("customers API lifecycle", () => {
  it("creates individual consumidor final and business NIT customers", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });

    const individual = await app.request(LIST_PATH, {
      method: "POST",
      headers,
      body: JSON.stringify({
        type: "individual",
        name: "  Marta López  ",
        phone: " 5555-0000 ",
        taxIdType: "consumidor_final",
      }),
    });
    expect(individual.status).toBe(201);
    await expect(individual.json()).resolves.toMatchObject({
      type: "individual",
      name: "Marta López",
      phone: "5555-0000",
      taxIdType: "consumidor_final",
      taxId: null,
      archivedAt: null,
      addresses: [],
    });

    const business = await app.request(LIST_PATH, {
      method: "POST",
      headers,
      body: JSON.stringify({
        type: "business",
        name: "  Eventos del Valle, S.A.  ",
        phone: null,
        taxIdType: "nit",
        taxId: " 12345678-9 ",
      }),
    });
    expect(business.status).toBe(201);
    await expect(business.json()).resolves.toMatchObject({
      type: "business",
      name: "Eventos del Valle, S.A.",
      phone: null,
      taxIdType: "nit",
      taxId: "12345678-9",
      archivedAt: null,
      addresses: [],
    });
  });

  it("stores several delivery addresses and archives them without deleting", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });

    const home = await app.request(addressesPath(seeded.customerId), {
      method: "POST",
      headers,
      body: JSON.stringify({
        addressLine: "  Diagonal 6, zona 10  ",
        municipio: "Guatemala",
        departamento: "Guatemala",
        reference: "Apartamento 4",
      }),
    });
    expect(home.status).toBe(201);
    const homeBody = (await home.json()) as { id: string };
    expect(homeBody).toMatchObject({
      customerId: seeded.customerId,
      addressLine: "Diagonal 6, zona 10",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Apartamento 4",
      archivedAt: null,
    });

    const fetched = await app.request(customerPath(seeded.customerId));
    expect(fetched.status).toBe(200);
    const detail = (await fetched.json()) as { addresses: Array<Record<string, unknown>> };
    expect(detail.addresses).toHaveLength(2);
    expect(detail.addresses.map((address) => address.id)).toEqual([
      seeded.addressId,
      homeBody.id,
    ]);

    const updated = await app.request(addressPath(seeded.customerId, homeBody.id), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ reference: null, municipio: "Mixco" }),
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({
      addressLine: "Diagonal 6, zona 10",
      municipio: "Mixco",
      departamento: "Guatemala",
      reference: null,
    });

    const archived = await app.request(archiveAddressPath(seeded.customerId, homeBody.id), {
      method: "POST",
    });
    expect(archived.status).toBe(200);
    const archivedBody = (await archived.json()) as { archivedAt: number; updatedAt: number };
    expect(archivedBody.archivedAt).toEqual(expect.any(Number));
    const archivedAgain = await app.request(archiveAddressPath(seeded.customerId, homeBody.id), {
      method: "POST",
    });
    await expect(archivedAgain.json()).resolves.toMatchObject({
      archivedAt: archivedBody.archivedAt,
      updatedAt: archivedBody.updatedAt,
    });
    expect(await countAddresses(seeded.database)).toBe(2);
    const reloaded = await app.request(customerPath(seeded.customerId));
    const reloadedDetail = (await reloaded.json()) as { addresses: Array<Record<string, unknown>> };
    expect(reloadedDetail.addresses).toHaveLength(2);
    expect(
      reloadedDetail.addresses.find((address) => address.id === homeBody.id),
    ).toMatchObject({ archivedAt: archivedBody.archivedAt });
  });

  it("rejects address updates and archives through another customer path", async () => {
    const seeded = await seedCustomer();
    const other = await createCustomer(seeded.database.client, {
      type: "individual",
      name: "Luis Gómez",
      phone: "7777-8888",
      taxIdType: "consumidor_final",
      now: 2000,
    });
    const before = await getCustomer(seeded.database.client, seeded.customerId);
    const otherBefore = await getCustomer(seeded.database.client, other.id);
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });

    const updated = await app.request(addressPath(other.id, seeded.addressId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ reference: "Referencia ajena" }),
    });
    expect(updated.status).toBe(404);
    await expect(updated.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });

    const archived = await app.request(archiveAddressPath(other.id, seeded.addressId), {
      method: "POST",
    });
    expect(archived.status).toBe(404);
    await expect(archived.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });

    await expect(getCustomer(seeded.database.client, seeded.customerId)).resolves.toEqual(before);
    await expect(getCustomer(seeded.database.client, other.id)).resolves.toEqual(otherBefore);
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("returns 409 for address changes on an archived customer and allows address archive cleanup", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("administration-1"),
      lookup: membershipFor(["administration"]),
    });

    const archivedCustomer = await app.request(archiveCustomerPath(seeded.customerId), {
      method: "POST",
    });
    expect(archivedCustomer.status).toBe(200);
    const before = await getCustomer(seeded.database.client, seeded.customerId);

    const added = await app.request(addressesPath(seeded.customerId), {
      method: "POST",
      headers,
      body: JSON.stringify({ addressLine: "Nueva dirección" }),
    });
    expect(added.status).toBe(409);
    await expect(added.json()).resolves.toEqual({ message: "Customer is archived" });

    const updated = await app.request(addressPath(seeded.customerId, seeded.addressId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ reference: "Referencia nueva" }),
    });
    expect(updated.status).toBe(409);
    await expect(updated.json()).resolves.toEqual({ message: "Customer is archived" });

    await expect(getCustomer(seeded.database.client, seeded.customerId)).resolves.toEqual(before);
    expect(await countAddresses(seeded.database)).toBe(1);

    const archivedAddress = await app.request(
      archiveAddressPath(seeded.customerId, seeded.addressId),
      { method: "POST" },
    );
    expect(archivedAddress.status).toBe(200);
    await expect(archivedAddress.json()).resolves.toMatchObject({
      id: seeded.addressId,
      archivedAt: expect.any(Number),
    });
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("keeps omitted fields on partial customer updates", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("administration-1"),
      lookup: membershipFor(["administration"]),
    });

    const renamed = await app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "  Ana María Pérez  " }),
    });
    expect(renamed.status).toBe(200);
    await expect(renamed.json()).resolves.toMatchObject({
      id: seeded.customerId,
      type: "individual",
      name: "Ana María Pérez",
      phone: "5555-1234",
      taxIdType: "consumidor_final",
      taxId: null,
      archivedAt: null,
      createdAt: 1000,
    });

    const clearedPhone = await app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ phone: null }),
    });
    expect(clearedPhone.status).toBe(200);
    await expect(clearedPhone.json()).resolves.toMatchObject({
      name: "Ana María Pérez",
      phone: null,
      taxIdType: "consumidor_final",
    });

    const business = await app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ type: "business", taxIdType: "nit", taxId: " 12345678-9 " }),
    });
    expect(business.status).toBe(200);
    await expect(business.json()).resolves.toMatchObject({
      type: "business",
      name: "Ana María Pérez",
      phone: null,
      taxIdType: "nit",
      taxId: "12345678-9",
    });

    const finalConsumer = await app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ taxIdType: "consumidor_final", taxId: null }),
    });
    expect(finalConsumer.status).toBe(200);
    await expect(finalConsumer.json()).resolves.toMatchObject({
      type: "business",
      name: "Ana María Pérez",
      taxIdType: "consumidor_final",
      taxId: null,
    });
  });

  it("archives customers idempotently and hides them from the default list", async () => {
    const seeded = await seedCustomer();
    const second = await createCustomer(seeded.database.client, {
      type: "business",
      name: "Eventos del Valle, S.A.",
      phone: null,
      taxIdType: "nit",
      taxId: "12345678-9",
      now: 2000,
    });
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });

    const archived = await app.request(archiveCustomerPath(seeded.customerId), {
      method: "POST",
    });
    expect(archived.status).toBe(200);
    const archivedBody = (await archived.json()) as { archivedAt: number; updatedAt: number };
    expect(archivedBody.archivedAt).toEqual(expect.any(Number));
    expect(archivedBody.updatedAt).toBe(archivedBody.archivedAt);

    const archivedAgain = await app.request(archiveCustomerPath(seeded.customerId), {
      method: "POST",
    });
    expect(archivedAgain.status).toBe(200);
    await expect(archivedAgain.json()).resolves.toMatchObject({
      archivedAt: archivedBody.archivedAt,
      updatedAt: archivedBody.updatedAt,
    });

    const defaultList = await app.request(LIST_PATH);
    expect(defaultList.status).toBe(200);
    const active = (await defaultList.json()) as Array<{ id: string }>;
    expect(active.map((customer) => customer.id)).toEqual([second.id]);

    const withArchived = await app.request(`${LIST_PATH}?includeArchived=true`);
    expect(withArchived.status).toBe(200);
    const all = (await withArchived.json()) as Array<{ id: string; archivedAt: number | null }>;
    expect(all.map((customer) => customer.id)).toEqual([seeded.customerId, second.id]);
    expect(all[0]?.archivedAt).toBe(archivedBody.archivedAt);

    const fetchedArchived = await app.request(customerPath(seeded.customerId));
    expect(fetchedArchived.status).toBe(200);
    await expect(fetchedArchived.json()).resolves.toMatchObject({
      id: seeded.customerId,
      archivedAt: archivedBody.archivedAt,
    });
    expect(await countCustomers(seeded.database)).toBe(2);
  });

  it("unarchives customers and delivery addresses idempotently without deleting data", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });

    const archivedAddress = await app.request(
      archiveAddressPath(seeded.customerId, seeded.addressId),
      { method: "POST" },
    );
    expect(archivedAddress.status).toBe(200);
    const archivedAddressBody = (await archivedAddress.json()) as {
      archivedAt: number;
      updatedAt: number;
    };
    const unarchivedAddress = await app.request(
      unarchiveAddressPath(seeded.customerId, seeded.addressId),
      { method: "POST" },
    );
    expect(unarchivedAddress.status).toBe(200);
    const unarchivedAddressBody = (await unarchivedAddress.json()) as {
      addressLine: string;
      archivedAt: number | null;
      updatedAt: number;
    };
    expect(unarchivedAddressBody).toMatchObject({
      addressLine: "5a avenida 10-20 zona 1",
      archivedAt: null,
    });
    expect(unarchivedAddressBody.updatedAt).toBeGreaterThan(archivedAddressBody.updatedAt);
    const unarchivedAddressAgain = await app.request(
      unarchiveAddressPath(seeded.customerId, seeded.addressId),
      { method: "POST" },
    );
    expect(unarchivedAddressAgain.status).toBe(200);
    await expect(unarchivedAddressAgain.json()).resolves.toMatchObject({
      archivedAt: null,
      updatedAt: unarchivedAddressBody.updatedAt,
    });
    expect(await countAddresses(seeded.database)).toBe(1);

    const archivedCustomer = await app.request(archiveCustomerPath(seeded.customerId), {
      method: "POST",
    });
    expect(archivedCustomer.status).toBe(200);
    const archivedCustomerBody = (await archivedCustomer.json()) as {
      archivedAt: number;
      updatedAt: number;
    };
    const unarchivedCustomer = await app.request(unarchiveCustomerPath(seeded.customerId), {
      method: "POST",
    });
    expect(unarchivedCustomer.status).toBe(200);
    const unarchivedCustomerBody = (await unarchivedCustomer.json()) as {
      name: string;
      archivedAt: number | null;
      updatedAt: number;
      addresses: Array<{ id: string; archivedAt: number | null }>;
    };
    expect(unarchivedCustomerBody).toMatchObject({
      name: "Ana Pérez",
      archivedAt: null,
    });
    expect(unarchivedCustomerBody.updatedAt).toBeGreaterThan(archivedCustomerBody.updatedAt);
    expect(unarchivedCustomerBody.addresses).toEqual([
      expect.objectContaining({ id: seeded.addressId, archivedAt: null }),
    ]);
    const unarchivedCustomerAgain = await app.request(unarchiveCustomerPath(seeded.customerId), {
      method: "POST",
    });
    expect(unarchivedCustomerAgain.status).toBe(200);
    await expect(unarchivedCustomerAgain.json()).resolves.toMatchObject({
      archivedAt: null,
      updatedAt: unarchivedCustomerBody.updatedAt,
    });
    expect(await countCustomers(seeded.database)).toBe(1);

    const listing = await app.request(LIST_PATH);
    expect(listing.status).toBe(200);
    await expect(listing.json()).resolves.toMatchObject([{ id: seeded.customerId }]);

    const updated = await app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "Ana María" }),
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({ name: "Ana María", archivedAt: null });
  });

  it("rejects customer updates and address unarchives on an archived customer without changing data", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("administration-1"),
      lookup: membershipFor(["administration"]),
    });
    await app.request(archiveCustomerPath(seeded.customerId), { method: "POST" });
    await app.request(archiveAddressPath(seeded.customerId, seeded.addressId), { method: "POST" });
    const before = await getCustomer(seeded.database.client, seeded.customerId);

    const updated = await app.request(customerPath(seeded.customerId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "Nombre rechazado", phone: null }),
    });
    expect(updated.status).toBe(409);
    await expect(updated.json()).resolves.toEqual({ message: "Customer is archived" });

    const unarchivedAddress = await app.request(
      unarchiveAddressPath(seeded.customerId, seeded.addressId),
      { method: "POST" },
    );
    expect(unarchivedAddress.status).toBe(409);
    await expect(unarchivedAddress.json()).resolves.toEqual({ message: "Customer is archived" });

    await expect(getCustomer(seeded.database.client, seeded.customerId)).resolves.toEqual(before);
    expect(await countCustomers(seeded.database)).toBe(1);
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("rejects unarchiving unknown or foreign records without changing data", async () => {
    const seeded = await seedCustomer();
    const other = await createCustomer(seeded.database.client, {
      type: "individual",
      name: "Luis Gómez",
      phone: "7777-8888",
      taxIdType: "consumidor_final",
      now: 2000,
    });
    const before = await getCustomer(seeded.database.client, seeded.customerId);
    const otherBefore = await getCustomer(seeded.database.client, other.id);
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });

    const missingCustomer = await app.request(unarchiveCustomerPath(MISSING_ID), {
      method: "POST",
    });
    expect(missingCustomer.status).toBe(404);
    await expect(missingCustomer.json()).resolves.toEqual({ message: "Customer not found" });

    const missingAddress = await app.request(
      unarchiveAddressPath(seeded.customerId, OTHER_MISSING_ID),
      { method: "POST" },
    );
    expect(missingAddress.status).toBe(404);
    await expect(missingAddress.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });

    const foreignAddress = await app.request(
      unarchiveAddressPath(other.id, seeded.addressId),
      { method: "POST" },
    );
    expect(foreignAddress.status).toBe(404);
    await expect(foreignAddress.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });

    await expect(getCustomer(seeded.database.client, seeded.customerId)).resolves.toEqual(before);
    await expect(getCustomer(seeded.database.client, other.id)).resolves.toEqual(otherBefore);
    expect(await countCustomers(seeded.database)).toBe(2);
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("searches by name, phone and NIT with bounded deterministic results", async () => {
    const database = await createCustomersTestDatabase();
    databases.push(database);
    roots.push(database.root);
    const first = await createCustomer(database.client, {
      type: "individual",
      name: "Ana Pérez",
      phone: "1111-0000",
      taxIdType: "consumidor_final",
      now: 1000,
    });
    const second = await createCustomer(database.client, {
      type: "business",
      name: "Distribuidora Ana",
      phone: "2222-3333",
      taxIdType: "nit",
      taxId: "9876543-2",
      now: 2000,
    });
    const third = await createCustomer(database.client, {
      type: "individual",
      name: "Luis Gómez",
      phone: "7777-8888",
      taxIdType: "consumidor_final",
      now: 3000,
    });
    const archivedCandidate = await createCustomer(database.client, {
      type: "individual",
      name: "Ana archivada",
      phone: "9999-0000",
      taxIdType: "consumidor_final",
      now: 500,
    });
    await archiveCustomer(database.client, { customerId: archivedCandidate.id, now: 600 });
    const app = createCustomersApp(database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });

    const byName = await app.request(`${LIST_PATH}?query=${encodeURIComponent("  ANA  ")}`);
    expect(byName.status).toBe(200);
    await expect(byName.json()).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);

    const byPhone = await app.request(`${LIST_PATH}?query=2222`);
    await expect(byPhone.json()).resolves.toMatchObject([{ id: second.id }]);

    const byNit = await app.request(`${LIST_PATH}?query=9876543`);
    await expect(byNit.json()).resolves.toMatchObject([{ id: second.id }]);

    const limited = await app.request(`${LIST_PATH}?limit=2`);
    expect(limited.status).toBe(200);
    const limitedBody = (await limited.json()) as Array<{ id: string }>;
    expect(limitedBody.map((customer) => customer.id)).toEqual([first.id, second.id]);

    const boundedSearch = await app.request(
      `${LIST_PATH}?query=ana&limit=1&includeArchived=true`,
    );
    expect(boundedSearch.status).toBe(200);
    const boundedBody = (await boundedSearch.json()) as Array<{ id: string }>;
    expect(boundedBody.map((customer) => customer.id)).toEqual([archivedCandidate.id]);

    const all = await app.request(LIST_PATH);
    const allBody = (await all.json()) as Array<{ id: string }>;
    expect(allBody.map((customer) => customer.id)).toEqual([first.id, second.id, third.id]);
  });
});

describe("customers API validation and errors", () => {
  it("returns 400 with the contract error body and leaves data unchanged", async () => {
    const seeded = await seedCustomer();
    const before = await getCustomer(seeded.database.client, seeded.customerId);
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const responses = await Promise.all([
      app.request(LIST_PATH, {
        method: "POST",
        headers,
        body: JSON.stringify({ type: "individual", name: "   ", taxIdType: "consumidor_final" }),
      }),
      app.request(LIST_PATH, {
        method: "POST",
        headers,
        body: JSON.stringify({ type: "business", name: "Empresa", taxIdType: "nit" }),
      }),
      app.request(LIST_PATH, {
        method: "POST",
        headers,
        body: JSON.stringify({
          type: "individual",
          name: "Ana",
          taxIdType: "consumidor_final",
          taxId: "12345678-9",
        }),
      }),
      app.request(LIST_PATH, {
        method: "POST",
        headers,
        body: JSON.stringify({ type: "individual", name: "Ana", taxIdType: "invalid" }),
      }),
      app.request(customerPath(seeded.customerId), {
        method: "PATCH",
        headers,
        body: JSON.stringify({}),
      }),
      app.request(customerPath(seeded.customerId), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ name: "n".repeat(201) }),
      }),
      app.request(customerPath(seeded.customerId), {
        method: "PATCH",
        headers,
        body: JSON.stringify({ taxIdType: "nit" }),
      }),
      app.request(addressesPath(seeded.customerId), {
        method: "POST",
        headers,
        body: JSON.stringify({ addressLine: "   " }),
      }),
      app.request(addressPath(seeded.customerId, seeded.addressId), {
        method: "PATCH",
        headers,
        body: JSON.stringify({}),
      }),
      app.request(`${LIST_PATH}?limit=0`),
      app.request(`${LIST_PATH}?limit=101`),
      app.request(`${LIST_PATH}?query=${"q".repeat(101)}`),
      app.request(`${LIST_PATH}?includeArchived=maybe`),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(response.headers.get("content-type")).toContain("application/json");
      await expect(response.json()).resolves.toEqual({ message: "Invalid request" });
    }
    expect(await getCustomer(seeded.database.client, seeded.customerId)).toEqual(before);
    expect(await countCustomers(seeded.database)).toBe(1);
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("returns 404 for unknown customer and address ids", async () => {
    const seeded = await seedCustomer();
    const app = createCustomersApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });

    const missingCustomer = await app.request(customerPath(MISSING_ID));
    expect(missingCustomer.status).toBe(404);
    await expect(missingCustomer.json()).resolves.toEqual({ message: "Customer not found" });

    const missingUpdate = await app.request(customerPath(MISSING_ID), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ name: "Nadie" }),
    });
    expect(missingUpdate.status).toBe(404);
    await expect(missingUpdate.json()).resolves.toEqual({ message: "Customer not found" });

    const missingArchive = await app.request(archiveCustomerPath(MISSING_ID), {
      method: "POST",
    });
    expect(missingArchive.status).toBe(404);
    await expect(missingArchive.json()).resolves.toEqual({ message: "Customer not found" });

    const missingCustomerAddress = await app.request(addressesPath(MISSING_ID), {
      method: "POST",
      headers,
      body: JSON.stringify({ addressLine: "Zona 1" }),
    });
    expect(missingCustomerAddress.status).toBe(404);
    await expect(missingCustomerAddress.json()).resolves.toEqual({
      message: "Customer not found",
    });

    const missingAddress = await app.request(
      addressPath(seeded.customerId, OTHER_MISSING_ID),
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ reference: "Sin dirección" }),
      },
    );
    expect(missingAddress.status).toBe(404);
    await expect(missingAddress.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });

    const missingAddressArchive = await app.request(
      archiveAddressPath(seeded.customerId, OTHER_MISSING_ID),
      { method: "POST" },
    );
    expect(missingAddressArchive.status).toBe(404);
    await expect(missingAddressArchive.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });
    expect(await countCustomers(seeded.database)).toBe(1);
    expect(await countAddresses(seeded.database)).toBe(1);
  });

  it("maps domain conflicts to 409 without customer data in the body", async () => {
    const { createApp } = await import("../../server/src/app");
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: sessionFor("admin-1"),
      },
      getStaffMembership: membershipFor(["administration"]),
      createCustomer: async () => {
        throw new CustomerError("CONCURRENCY_CONFLICT");
      },
    });
    const response = await app.request(LIST_PATH, {
      method: "POST",
      headers,
      body: JSON.stringify({
        type: "individual",
        name: "Ana Pérez",
        taxIdType: "consumidor_final",
      }),
    });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ message: "Conflict" });
  });

  it("fails closed with 500 when customer dependencies are unavailable", async () => {
    const seeded = await seedCustomer();
    const { createApp } = await import("../../server/src/app");
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: sessionFor("admin-1"),
      },
      getStaffMembership: membershipFor(["administration"]),
    });
    const responses = await Promise.all(allRouteRequests(app, seeded));
    for (const response of responses) {
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({ message: "Internal server error" });
    }
    expect(await countCustomers(seeded.database)).toBe(1);
    expect(await countAddresses(seeded.database)).toBe(1);
  });
});
