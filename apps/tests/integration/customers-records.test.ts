import { afterEach, describe, expect, it } from "vitest";

import {
  CustomerError,
  addCustomerAddress,
  archiveCustomer,
  archiveCustomerAddress,
  createCustomer,
  getCustomer,
  isCustomerError,
  listCustomers,
  unarchiveCustomer,
  unarchiveCustomerAddress,
  updateCustomer,
  updateCustomerAddress,
  type CustomerErrorCode,
  type CustomersClient,
} from "../../../packages/db/src/customers/customers";
import {
  createCustomersTestDatabase,
  disposeCustomersDatabases,
  type CustomersTestDatabase,
} from "./helpers/customers";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: CustomersTestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<CustomersTestDatabase> => {
  const database = await createCustomersTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

const expectCode = async (action: Promise<unknown>, code: CustomerErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CustomerError);
  expect(isCustomerError(caught)).toBe(true);
  expect((caught as CustomerError).code).toBe(code);
};

const seedCustomer = async (
  client: CustomersClient,
  overrides: { name?: string; phone?: string | null; now?: number } = {},
) =>
  createCustomer(client, {
    type: "individual",
    name: overrides.name ?? "Ana Pérez",
    phone: overrides.phone === undefined ? "5555-1234" : overrides.phone,
    taxIdType: "consumidor_final",
    now: overrides.now ?? 1_000,
  });

afterEach(async () => {
  await disposeCustomersDatabases(databases, roots);
});

describe("customer persistence lifecycle", () => {
  it("creates individual consumidor final and business NIT customers with trimmed fields", async () => {
    const database = await openDatabase();
    const individual = await createCustomer(database.client, {
      type: "individual",
      name: "  Ana Pérez  ",
      phone: " 5555-1234 ",
      taxIdType: "consumidor_final",
      now: 1_000,
    });
    expect(individual).toMatchObject({
      type: "individual",
      name: "Ana Pérez",
      phone: "5555-1234",
      taxIdType: "consumidor_final",
      taxId: null,
      archivedAt: null,
      createdAt: 1_000,
      updatedAt: 1_000,
    });
    const business = await createCustomer(database.client, {
      type: "business",
      name: "Eventos del Valle, S.A.",
      phone: null,
      taxIdType: "nit",
      taxId: " 12345678-9 ",
      now: 1_100,
    });
    expect(business).toMatchObject({
      type: "business",
      name: "Eventos del Valle, S.A.",
      phone: null,
      taxIdType: "nit",
      taxId: "12345678-9",
      archivedAt: null,
      createdAt: 1_100,
      updatedAt: 1_100,
    });

    await expect(getCustomer(database.client, individual.id)).resolves.toMatchObject({
      id: individual.id,
      addresses: [],
    });
    await expect(getCustomer(database.client, business.id)).resolves.toMatchObject({
      id: business.id,
      taxId: "12345678-9",
    });
    await expect(getCustomer(database.client, MISSING_ID)).resolves.toBeNull();
  });

  it("stores multiple delivery addresses and archives an address without removing it", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.client);
    const home = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: " 5a avenida 10-20 zona 1 ",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Casa verde",
      now: 1_200,
    });
    const office = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "Calzada Roosevelt 12-34 zona 7",
      municipio: "Mixco",
      departamento: "Guatemala",
      now: 1_300,
    });
    expect(home).toMatchObject({
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Casa verde",
      archivedAt: null,
      createdAt: 1_200,
      updatedAt: 1_200,
    });

    const updated = await updateCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: home.id,
      addressLine: "5a avenida 10-22 zona 1",
      reference: null,
      now: 1_250,
    });
    expect(updated).toMatchObject({
      addressLine: "5a avenida 10-22 zona 1",
      reference: null,
      createdAt: 1_200,
      updatedAt: 1_250,
    });

    const archived = await archiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_400,
    });
    expect(archived).toMatchObject({ archivedAt: 1_400, updatedAt: 1_400 });
    const archivedAgain = await archiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: office.id,
      now: 2_000,
    });
    expect(archivedAgain).toMatchObject({ archivedAt: 1_400, updatedAt: 1_400 });

    const loaded = await getCustomer(database.client, customer.id);
    expect(loaded?.addresses.map((address) => address.id)).toEqual([home.id, office.id]);
    expect(loaded?.addresses[1]).toMatchObject({ archivedAt: 1_400 });
  });

  it("rejects address updates and archives through another customer without changing data", async () => {
    const database = await openDatabase();
    const owner = await seedCustomer(database.client, { name: "Ana", now: 1_000 });
    const other = await seedCustomer(database.client, { name: "Luis", now: 1_100 });
    const address = await addCustomerAddress(database.client, {
      customerId: owner.id,
      addressLine: "5a avenida 10-20 zona 1",
      municipio: "Guatemala",
      now: 1_200,
    });
    const ownerBefore = await getCustomer(database.client, owner.id);
    const otherBefore = await getCustomer(database.client, other.id);

    await expectCode(
      updateCustomerAddress(database.client, {
        customerId: other.id,
        addressId: address.id,
        addressLine: "Dirección ajena",
        now: 1_300,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      archiveCustomerAddress(database.client, {
        customerId: other.id,
        addressId: address.id,
        now: 1_400,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expect(getCustomer(database.client, owner.id)).resolves.toEqual(ownerBefore);
    await expect(getCustomer(database.client, other.id)).resolves.toEqual(otherBefore);
  });

  it("rejects address additions and updates for an archived customer while allowing address archive cleanup", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.client, { now: 1_000 });
    const home = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_100,
    });
    const office = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "Calzada Roosevelt 12-34 zona 7",
      now: 1_200,
    });
    await archiveCustomer(database.client, { customerId: customer.id, now: 1_300 });
    const before = await getCustomer(database.client, customer.id);

    await expectCode(
      addCustomerAddress(database.client, {
        customerId: customer.id,
        addressLine: "Nueva dirección",
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expectCode(
      updateCustomerAddress(database.client, {
        customerId: customer.id,
        addressId: home.id,
        addressLine: "Dirección cambiada",
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expect(getCustomer(database.client, customer.id)).resolves.toEqual(before);

    const archived = await archiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_500,
    });
    expect(archived).toMatchObject({ archivedAt: 1_500, updatedAt: 1_500 });
    const after = await getCustomer(database.client, customer.id);
    expect(after?.addresses).toHaveLength(2);
    expect(after?.addresses.find((address) => address.id === office.id)).toMatchObject({
      archivedAt: 1_500,
    });
  });

  it("archives customers instead of deleting them and hides them from the default list", async () => {
    const database = await openDatabase();
    const first = await seedCustomer(database.client, { name: "Ana", now: 1_000 });
    const second = await seedCustomer(database.client, { name: "Luis", now: 2_000 });

    await expect(listCustomers(database.client)).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);

    const archived = await archiveCustomer(database.client, { customerId: first.id, now: 1_500 });
    expect(archived).toMatchObject({ id: first.id, archivedAt: 1_500, updatedAt: 1_500 });
    const archivedAgain = await archiveCustomer(database.client, { customerId: first.id, now: 3_000 });
    expect(archivedAgain).toMatchObject({ archivedAt: 1_500, updatedAt: 1_500 });

    await expect(listCustomers(database.client)).resolves.toMatchObject([{ id: second.id }]);
    await expect(getCustomer(database.client, first.id)).resolves.toMatchObject({
      id: first.id,
      archivedAt: 1_500,
    });
    await expect(
      listCustomers(database.client, { includeArchived: true }),
    ).resolves.toMatchObject([{ id: first.id }, { id: second.id }]);
  });

  it("unarchives customers and addresses idempotently clearing only each record mark", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.client, { now: 1_000 });
    const home = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_100,
    });
    const office = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "Calzada Roosevelt 12-34 zona 7",
      now: 1_200,
    });
    await archiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_300,
    });
    await archiveCustomer(database.client, { customerId: customer.id, now: 1_400 });

    const unarchivedCustomer = await unarchiveCustomer(database.client, {
      customerId: customer.id,
      now: 1_500,
    });
    expect(unarchivedCustomer).toMatchObject({
      id: customer.id,
      archivedAt: null,
      updatedAt: 1_500,
    });
    const unarchivedCustomerAgain = await unarchiveCustomer(database.client, {
      customerId: customer.id,
      now: 2_000,
    });
    expect(unarchivedCustomerAgain).toMatchObject({ archivedAt: null, updatedAt: 1_500 });

    const afterCustomerUnarchive = await getCustomer(database.client, customer.id);
    expect(afterCustomerUnarchive?.addresses.find((address) => address.id === home.id)).toMatchObject(
      { archivedAt: null },
    );
    expect(
      afterCustomerUnarchive?.addresses.find((address) => address.id === office.id),
    ).toMatchObject({ archivedAt: 1_300 });

    const unarchivedAddress = await unarchiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_600,
    });
    expect(unarchivedAddress).toMatchObject({
      id: office.id,
      archivedAt: null,
      updatedAt: 1_600,
      addressLine: "Calzada Roosevelt 12-34 zona 7",
    });
    const unarchivedAddressAgain = await unarchiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: office.id,
      now: 2_000,
    });
    expect(unarchivedAddressAgain).toMatchObject({ archivedAt: null, updatedAt: 1_600 });
    const loaded = await getCustomer(database.client, customer.id);
    expect(loaded?.addresses).toHaveLength(2);
    expect(loaded?.addresses.every((address) => address.archivedAt === null)).toBe(true);
  });

  it("rejects archived customer updates and address unarchives without changing data", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.client, { now: 1_000 });
    const address = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_100,
    });
    await archiveCustomer(database.client, { customerId: customer.id, now: 1_200 });
    await archiveCustomerAddress(database.client, {
      customerId: customer.id,
      addressId: address.id,
      now: 1_300,
    });
    const before = await getCustomer(database.client, customer.id);

    await expectCode(
      updateCustomer(database.client, {
        customerId: customer.id,
        name: "Nombre rechazado",
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expectCode(
      unarchiveCustomerAddress(database.client, {
        customerId: customer.id,
        addressId: address.id,
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expect(getCustomer(database.client, customer.id)).resolves.toEqual(before);
  });

  it("rejects unarchive of unknown, invalid or foreign records without changing data", async () => {
    const database = await openDatabase();
    const owner = await seedCustomer(database.client, { name: "Ana", now: 1_000 });
    const other = await seedCustomer(database.client, { name: "Luis", now: 1_100 });
    const address = await addCustomerAddress(database.client, {
      customerId: owner.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_200,
    });
    await archiveCustomerAddress(database.client, {
      customerId: owner.id,
      addressId: address.id,
      now: 1_300,
    });
    const ownerBefore = await getCustomer(database.client, owner.id);
    const otherBefore = await getCustomer(database.client, other.id);

    await expectCode(
      unarchiveCustomer(database.client, { customerId: MISSING_ID }),
      "CUSTOMER_NOT_FOUND",
    );
    await expectCode(
      unarchiveCustomer(database.client, { customerId: "not-a-uuid" }),
      "INVALID_INPUT",
    );
    await expectCode(
      unarchiveCustomerAddress(database.client, {
        customerId: owner.id,
        addressId: MISSING_ID,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      unarchiveCustomerAddress(database.client, {
        customerId: other.id,
        addressId: address.id,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      unarchiveCustomerAddress(database.client, {
        customerId: owner.id,
        addressId: "not-a-uuid",
      }),
      "INVALID_INPUT",
    );
    await expect(getCustomer(database.client, owner.id)).resolves.toEqual(ownerBefore);
    await expect(getCustomer(database.client, other.id)).resolves.toEqual(otherBefore);
  });

  it("updates customer fields and keeps tax id pair consistent", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.client);
    const renamed = await updateCustomer(database.client, {
      customerId: customer.id,
      name: " Ana María Pérez ",
      phone: null,
      now: 1_200,
    });
    expect(renamed).toMatchObject({
      name: "Ana María Pérez",
      phone: null,
      taxIdType: "consumidor_final",
      taxId: null,
      createdAt: 1_000,
      updatedAt: 1_200,
    });
    const withNit = await updateCustomer(database.client, {
      customerId: customer.id,
      type: "business",
      taxIdType: "nit",
      taxId: "12345678-9",
      now: 1_100,
    });
    expect(withNit).toMatchObject({
      type: "business",
      taxIdType: "nit",
      taxId: "12345678-9",
      updatedAt: 1_201,
    });
    await expectCode(
      updateCustomer(database.client, { customerId: customer.id, taxIdType: "consumidor_final" }),
      "INVALID_INPUT",
    );
    const finalConsumer = await updateCustomer(database.client, {
      customerId: customer.id,
      taxIdType: "consumidor_final",
      taxId: null,
      now: 1_300,
    });
    expect(finalConsumer).toMatchObject({ taxIdType: "consumidor_final", taxId: null });
    await expectCode(
      updateCustomer(database.client, { customerId: customer.id, taxId: "12345678-9" }),
      "INVALID_INPUT",
    );
  });

  it("lists and searches by name, phone and NIT with bounded deterministic order", async () => {
    const database = await openDatabase();
    const first = await seedCustomer(database.client, { name: "Ana Pérez", now: 1_000 });
    const second = await createCustomer(database.client, {
      type: "business",
      name: "Distribuidora Ana",
      phone: "2222-3333",
      taxIdType: "nit",
      taxId: "9876543-2",
      now: 2_000,
    });
    const third = await seedCustomer(database.client, {
      name: "Luis Gómez",
      phone: "7777-8888",
      now: 3_000,
    });
    const archivedCandidate = await seedCustomer(database.client, { name: "Ana archivada", now: 500 });
    await archiveCustomer(database.client, { customerId: archivedCandidate.id, now: 600 });

    await expect(listCustomers(database.client, { query: "ana" })).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);
    await expect(listCustomers(database.client, { query: "2222" })).resolves.toMatchObject([
      { id: second.id },
    ]);
    await expect(listCustomers(database.client, { query: "9876543" })).resolves.toMatchObject([
      { id: second.id },
    ]);
    await expect(listCustomers(database.client, { query: "  LUIS  " })).resolves.toMatchObject([
      { id: third.id },
    ]);
    await expect(listCustomers(database.client, { query: "ana", limit: 1 })).resolves.toMatchObject([
      { id: first.id },
    ]);
    await expect(listCustomers(database.client, { limit: 2 })).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);
    await expect(listCustomers(database.client)).resolves.toHaveLength(3);
    await expect(listCustomers(database.client, { query: "ana", includeArchived: true })).resolves.toHaveLength(3);

    await expectCode(listCustomers(database.client, { limit: 0 }), "INVALID_INPUT");
    await expectCode(listCustomers(database.client, { limit: 101 }), "INVALID_INPUT");
    await expectCode(listCustomers(database.client, { limit: 1.5 }), "INVALID_INPUT");
    await expectCode(listCustomers(database.client, { query: "q".repeat(101) }), "INVALID_INPUT");
  });

  it("accepts boundary lengths and rejects invalid input without changing stored data", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.client);
    const address = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "5a avenida",
      now: 1_100,
    });
    const customerBefore = await getCustomer(database.client, customer.id);
    const listBefore = await listCustomers(database.client, { includeArchived: true });

    const longName = await createCustomer(database.client, {
      type: "business",
      name: "n".repeat(200),
      phone: "p".repeat(40),
      taxIdType: "nit",
      taxId: "t".repeat(30),
    });
    expect(longName.name).toHaveLength(200);

    await expectCode(createCustomer(database.client, { type: "individual", name: "   ", taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "individual", name: "n".repeat(201), taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "other" as never, name: "Ana", taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "individual", name: "Ana", phone: "   ", taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "individual", name: "Ana", phone: "p".repeat(41), taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "business", name: "Empresa", taxIdType: "nit" } as never), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "business", name: "Empresa", taxIdType: "nit", taxId: "   " }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "business", name: "Empresa", taxIdType: "nit", taxId: "t".repeat(31) }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "individual", name: "Ana", taxIdType: "consumidor_final", taxId: "123" } as never), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "individual", name: "Ana", taxIdType: "final" as never }), "INVALID_INPUT");
    await expectCode(createCustomer(database.client, { type: "individual", name: "Ana", taxIdType: "consumidor_final", now: -1 }), "INVALID_INPUT");

    await expectCode(updateCustomer(database.client, { customerId: MISSING_ID, name: "Otro" }), "CUSTOMER_NOT_FOUND");
    await expectCode(updateCustomer(database.client, { customerId: "not-a-uuid", name: "Otro" }), "INVALID_INPUT");
    await expectCode(updateCustomer(database.client, { customerId: customer.id }), "INVALID_INPUT");
    await expectCode(updateCustomer(database.client, { customerId: customer.id, name: "  " }), "INVALID_INPUT");
    await expectCode(archiveCustomer(database.client, { customerId: MISSING_ID }), "CUSTOMER_NOT_FOUND");
    await expectCode(archiveCustomer(database.client, { customerId: "not-a-uuid" }), "INVALID_INPUT");

    await expectCode(addCustomerAddress(database.client, { customerId: MISSING_ID, addressLine: "5a avenida" }), "CUSTOMER_NOT_FOUND");
    await expectCode(addCustomerAddress(database.client, { customerId: "not-a-uuid", addressLine: "5a avenida" }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.client, { customerId: customer.id, addressLine: "   " }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.client, { customerId: customer.id, addressLine: "a".repeat(301) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.client, { customerId: customer.id, addressLine: "5a avenida", municipio: "m".repeat(101) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.client, { customerId: customer.id, addressLine: "5a avenida", departamento: "d".repeat(101) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.client, { customerId: customer.id, addressLine: "5a avenida", reference: "r".repeat(301) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.client, { customerId: customer.id, addressLine: "5a avenida", now: -1 }), "INVALID_INPUT");

    await expectCode(updateCustomerAddress(database.client, { customerId: customer.id, addressId: MISSING_ID, addressLine: "Otra" }), "ADDRESS_NOT_FOUND");
    await expectCode(updateCustomerAddress(database.client, { customerId: customer.id, addressId: "not-a-uuid", addressLine: "Otra" }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(database.client, { customerId: "not-a-uuid", addressId: address.id, addressLine: "Otra" }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(database.client, { customerId: customer.id, addressId: address.id }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(database.client, { customerId: customer.id, addressId: address.id, addressLine: "   " }), "INVALID_INPUT");
    await expectCode(archiveCustomerAddress(database.client, { customerId: customer.id, addressId: MISSING_ID }), "ADDRESS_NOT_FOUND");
    await expectCode(archiveCustomerAddress(database.client, { customerId: customer.id, addressId: "not-a-uuid" }), "INVALID_INPUT");
    await expectCode(archiveCustomerAddress(database.client, { customerId: "not-a-uuid", addressId: address.id }), "INVALID_INPUT");

    const boundaryAddress = await addCustomerAddress(database.client, {
      customerId: customer.id,
      addressLine: "a".repeat(300),
      municipio: "m".repeat(100),
      departamento: "d".repeat(100),
      reference: "r".repeat(300),
    });
    expect(boundaryAddress.addressLine).toHaveLength(300);
    await archiveCustomerAddress(database.client, { customerId: customer.id, addressId: boundaryAddress.id });

    const clean = await openDatabase();
    const customerClean = await seedCustomer(clean.client);
    const addressClean = await addCustomerAddress(clean.client, {
      customerId: customerClean.id,
      addressLine: "5a avenida",
      now: 1_100,
    });
    const cleanCustomerBefore = await getCustomer(clean.client, customerClean.id);
    const cleanListBefore = await listCustomers(clean.client, { includeArchived: true });
    await expectCode(updateCustomer(clean.client, { customerId: customerClean.id, name: "  " }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(clean.client, { customerId: customerClean.id, addressId: addressClean.id, municipio: "  " }), "INVALID_INPUT");
    await expectCode(archiveCustomer(clean.client, { customerId: MISSING_ID }), "CUSTOMER_NOT_FOUND");
    await expectCode(archiveCustomerAddress(clean.client, { customerId: customerClean.id, addressId: MISSING_ID }), "ADDRESS_NOT_FOUND");
    await expect(getCustomer(clean.client, customerClean.id)).resolves.toEqual(cleanCustomerBefore);
    await expect(listCustomers(clean.client, { includeArchived: true })).resolves.toEqual(cleanListBefore);

    expect(customerBefore).toMatchObject({ id: customer.id });
    expect(listBefore).toMatchObject([{ id: customer.id }]);
  });
});
