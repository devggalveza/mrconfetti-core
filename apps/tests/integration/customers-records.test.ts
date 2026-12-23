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
} from "../../../packages/db/src/customers/customers";
import type { Database } from "../../../packages/db/src/database";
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
  db: Database,
  overrides: { name?: string; phone?: string | null; now?: number } = {},
) =>
  createCustomer(db, {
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
    const individual = await createCustomer(database.db, {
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
    const business = await createCustomer(database.db, {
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

    await expect(getCustomer(database.db, individual.id)).resolves.toMatchObject({
      id: individual.id,
      addresses: [],
    });
    await expect(getCustomer(database.db, business.id)).resolves.toMatchObject({
      id: business.id,
      taxId: "12345678-9",
    });
    await expect(getCustomer(database.db, MISSING_ID)).resolves.toBeNull();
  });

  it("stores multiple delivery addresses and archives an address without removing it", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db);
    const home = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: " 5a avenida 10-20 zona 1 ",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Casa verde",
      now: 1_200,
    });
    const office = await addCustomerAddress(database.db, {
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

    const updated = await updateCustomerAddress(database.db, {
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

    const archived = await archiveCustomerAddress(database.db, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_400,
    });
    expect(archived).toMatchObject({ archivedAt: 1_400, updatedAt: 1_400 });
    const archivedAgain = await archiveCustomerAddress(database.db, {
      customerId: customer.id,
      addressId: office.id,
      now: 2_000,
    });
    expect(archivedAgain).toMatchObject({ archivedAt: 1_400, updatedAt: 1_400 });

    const loaded = await getCustomer(database.db, customer.id);
    expect(loaded?.addresses.map((address) => address.id)).toEqual([home.id, office.id]);
    expect(loaded?.addresses[1]).toMatchObject({ archivedAt: 1_400 });
  });

  it("rejects address updates and archives through another customer without changing data", async () => {
    const database = await openDatabase();
    const owner = await seedCustomer(database.db, { name: "Ana", now: 1_000 });
    const other = await seedCustomer(database.db, { name: "Luis", now: 1_100 });
    const address = await addCustomerAddress(database.db, {
      customerId: owner.id,
      addressLine: "5a avenida 10-20 zona 1",
      municipio: "Guatemala",
      now: 1_200,
    });
    const ownerBefore = await getCustomer(database.db, owner.id);
    const otherBefore = await getCustomer(database.db, other.id);

    await expectCode(
      updateCustomerAddress(database.db, {
        customerId: other.id,
        addressId: address.id,
        addressLine: "Dirección ajena",
        now: 1_300,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      archiveCustomerAddress(database.db, {
        customerId: other.id,
        addressId: address.id,
        now: 1_400,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expect(getCustomer(database.db, owner.id)).resolves.toEqual(ownerBefore);
    await expect(getCustomer(database.db, other.id)).resolves.toEqual(otherBefore);
  });

  it("rejects address additions and updates for an archived customer while allowing address archive cleanup", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db, { now: 1_000 });
    const home = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_100,
    });
    const office = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "Calzada Roosevelt 12-34 zona 7",
      now: 1_200,
    });
    await archiveCustomer(database.db, { customerId: customer.id, now: 1_300 });
    const before = await getCustomer(database.db, customer.id);

    await expectCode(
      addCustomerAddress(database.db, {
        customerId: customer.id,
        addressLine: "Nueva dirección",
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expectCode(
      updateCustomerAddress(database.db, {
        customerId: customer.id,
        addressId: home.id,
        addressLine: "Dirección cambiada",
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expect(getCustomer(database.db, customer.id)).resolves.toEqual(before);

    const archived = await archiveCustomerAddress(database.db, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_500,
    });
    expect(archived).toMatchObject({ archivedAt: 1_500, updatedAt: 1_500 });
    const after = await getCustomer(database.db, customer.id);
    expect(after?.addresses).toHaveLength(2);
    expect(after?.addresses.find((address) => address.id === office.id)).toMatchObject({
      archivedAt: 1_500,
    });
  });

  it("archives customers instead of deleting them and hides them from the default list", async () => {
    const database = await openDatabase();
    const first = await seedCustomer(database.db, { name: "Ana", now: 1_000 });
    const second = await seedCustomer(database.db, { name: "Luis", now: 2_000 });

    await expect(listCustomers(database.db)).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);

    const archived = await archiveCustomer(database.db, { customerId: first.id, now: 1_500 });
    expect(archived).toMatchObject({ id: first.id, archivedAt: 1_500, updatedAt: 1_500 });
    const archivedAgain = await archiveCustomer(database.db, { customerId: first.id, now: 3_000 });
    expect(archivedAgain).toMatchObject({ archivedAt: 1_500, updatedAt: 1_500 });

    await expect(listCustomers(database.db)).resolves.toMatchObject([{ id: second.id }]);
    await expect(getCustomer(database.db, first.id)).resolves.toMatchObject({
      id: first.id,
      archivedAt: 1_500,
    });
    await expect(
      listCustomers(database.db, { includeArchived: true }),
    ).resolves.toMatchObject([{ id: first.id }, { id: second.id }]);
  });

  it("unarchives customers and addresses idempotently clearing only each record mark", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db, { now: 1_000 });
    const home = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_100,
    });
    const office = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "Calzada Roosevelt 12-34 zona 7",
      now: 1_200,
    });
    await archiveCustomerAddress(database.db, {
      customerId: customer.id,
      addressId: office.id,
      now: 1_300,
    });
    await archiveCustomer(database.db, { customerId: customer.id, now: 1_400 });

    const unarchivedCustomer = await unarchiveCustomer(database.db, {
      customerId: customer.id,
      now: 1_500,
    });
    expect(unarchivedCustomer).toMatchObject({
      id: customer.id,
      archivedAt: null,
      updatedAt: 1_500,
    });
    const unarchivedCustomerAgain = await unarchiveCustomer(database.db, {
      customerId: customer.id,
      now: 2_000,
    });
    expect(unarchivedCustomerAgain).toMatchObject({ archivedAt: null, updatedAt: 1_500 });

    const afterCustomerUnarchive = await getCustomer(database.db, customer.id);
    expect(afterCustomerUnarchive?.addresses.find((address) => address.id === home.id)).toMatchObject(
      { archivedAt: null },
    );
    expect(
      afterCustomerUnarchive?.addresses.find((address) => address.id === office.id),
    ).toMatchObject({ archivedAt: 1_300 });

    const unarchivedAddress = await unarchiveCustomerAddress(database.db, {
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
    const unarchivedAddressAgain = await unarchiveCustomerAddress(database.db, {
      customerId: customer.id,
      addressId: office.id,
      now: 2_000,
    });
    expect(unarchivedAddressAgain).toMatchObject({ archivedAt: null, updatedAt: 1_600 });
    const loaded = await getCustomer(database.db, customer.id);
    expect(loaded?.addresses).toHaveLength(2);
    expect(loaded?.addresses.every((address) => address.archivedAt === null)).toBe(true);
  });

  it("rejects archived customer updates and address unarchives without changing data", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db, { now: 1_000 });
    const address = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_100,
    });
    await archiveCustomer(database.db, { customerId: customer.id, now: 1_200 });
    await archiveCustomerAddress(database.db, {
      customerId: customer.id,
      addressId: address.id,
      now: 1_300,
    });
    const before = await getCustomer(database.db, customer.id);

    await expectCode(
      updateCustomer(database.db, {
        customerId: customer.id,
        name: "Nombre rechazado",
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expectCode(
      unarchiveCustomerAddress(database.db, {
        customerId: customer.id,
        addressId: address.id,
        now: 1_400,
      }),
      "CUSTOMER_ARCHIVED",
    );
    await expect(getCustomer(database.db, customer.id)).resolves.toEqual(before);
  });

  it("rejects unarchive of unknown, invalid or foreign records without changing data", async () => {
    const database = await openDatabase();
    const owner = await seedCustomer(database.db, { name: "Ana", now: 1_000 });
    const other = await seedCustomer(database.db, { name: "Luis", now: 1_100 });
    const address = await addCustomerAddress(database.db, {
      customerId: owner.id,
      addressLine: "5a avenida 10-20 zona 1",
      now: 1_200,
    });
    await archiveCustomerAddress(database.db, {
      customerId: owner.id,
      addressId: address.id,
      now: 1_300,
    });
    const ownerBefore = await getCustomer(database.db, owner.id);
    const otherBefore = await getCustomer(database.db, other.id);

    await expectCode(
      unarchiveCustomer(database.db, { customerId: MISSING_ID }),
      "CUSTOMER_NOT_FOUND",
    );
    await expectCode(
      unarchiveCustomer(database.db, { customerId: "not-a-uuid" }),
      "INVALID_INPUT",
    );
    await expectCode(
      unarchiveCustomerAddress(database.db, {
        customerId: owner.id,
        addressId: MISSING_ID,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      unarchiveCustomerAddress(database.db, {
        customerId: other.id,
        addressId: address.id,
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      unarchiveCustomerAddress(database.db, {
        customerId: owner.id,
        addressId: "not-a-uuid",
      }),
      "INVALID_INPUT",
    );
    await expect(getCustomer(database.db, owner.id)).resolves.toEqual(ownerBefore);
    await expect(getCustomer(database.db, other.id)).resolves.toEqual(otherBefore);
  });

  it("updates customer fields and keeps tax id pair consistent", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db);
    const renamed = await updateCustomer(database.db, {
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
    const withNit = await updateCustomer(database.db, {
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
      updateCustomer(database.db, { customerId: customer.id, taxIdType: "consumidor_final" }),
      "INVALID_INPUT",
    );
    const finalConsumer = await updateCustomer(database.db, {
      customerId: customer.id,
      taxIdType: "consumidor_final",
      taxId: null,
      now: 1_300,
    });
    expect(finalConsumer).toMatchObject({ taxIdType: "consumidor_final", taxId: null });
    await expectCode(
      updateCustomer(database.db, { customerId: customer.id, taxId: "12345678-9" }),
      "INVALID_INPUT",
    );
  });

  it("lists and searches by name, phone and NIT with bounded deterministic order", async () => {
    const database = await openDatabase();
    const first = await seedCustomer(database.db, { name: "Ana Pérez", now: 1_000 });
    const second = await createCustomer(database.db, {
      type: "business",
      name: "Distribuidora Ana",
      phone: "2222-3333",
      taxIdType: "nit",
      taxId: "9876543-2",
      now: 2_000,
    });
    const third = await seedCustomer(database.db, {
      name: "Luis Gómez",
      phone: "7777-8888",
      now: 3_000,
    });
    const archivedCandidate = await seedCustomer(database.db, { name: "Ana archivada", now: 500 });
    await archiveCustomer(database.db, { customerId: archivedCandidate.id, now: 600 });

    await expect(listCustomers(database.db, { query: "ana" })).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);
    await expect(listCustomers(database.db, { query: "2222" })).resolves.toMatchObject([
      { id: second.id },
    ]);
    await expect(listCustomers(database.db, { query: "9876543" })).resolves.toMatchObject([
      { id: second.id },
    ]);
    await expect(listCustomers(database.db, { query: "  LUIS  " })).resolves.toMatchObject([
      { id: third.id },
    ]);
    await expect(listCustomers(database.db, { query: "ana", limit: 1 })).resolves.toMatchObject([
      { id: first.id },
    ]);
    await expect(listCustomers(database.db, { limit: 2 })).resolves.toMatchObject([
      { id: first.id },
      { id: second.id },
    ]);
    await expect(listCustomers(database.db)).resolves.toHaveLength(3);
    await expect(listCustomers(database.db, { query: "ana", includeArchived: true })).resolves.toHaveLength(3);

    await expectCode(listCustomers(database.db, { limit: 0 }), "INVALID_INPUT");
    await expectCode(listCustomers(database.db, { limit: 101 }), "INVALID_INPUT");
    await expectCode(listCustomers(database.db, { limit: 1.5 }), "INVALID_INPUT");
    await expectCode(listCustomers(database.db, { query: "q".repeat(101) }), "INVALID_INPUT");
  });

  it("accepts boundary lengths and rejects invalid input without changing stored data", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db);
    const address = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "5a avenida",
      now: 1_100,
    });
    const customerBefore = await getCustomer(database.db, customer.id);
    const listBefore = await listCustomers(database.db, { includeArchived: true });

    const longName = await createCustomer(database.db, {
      type: "business",
      name: "n".repeat(200),
      phone: "p".repeat(40),
      taxIdType: "nit",
      taxId: "t".repeat(30),
    });
    expect(longName.name).toHaveLength(200);

    await expectCode(createCustomer(database.db, { type: "individual", name: "   ", taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "individual", name: "n".repeat(201), taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "other" as never, name: "Ana", taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "individual", name: "Ana", phone: "   ", taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "individual", name: "Ana", phone: "p".repeat(41), taxIdType: "consumidor_final" }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "business", name: "Empresa", taxIdType: "nit" } as never), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "business", name: "Empresa", taxIdType: "nit", taxId: "   " }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "business", name: "Empresa", taxIdType: "nit", taxId: "t".repeat(31) }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "individual", name: "Ana", taxIdType: "consumidor_final", taxId: "123" } as never), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "individual", name: "Ana", taxIdType: "final" as never }), "INVALID_INPUT");
    await expectCode(createCustomer(database.db, { type: "individual", name: "Ana", taxIdType: "consumidor_final", now: -1 }), "INVALID_INPUT");

    await expectCode(updateCustomer(database.db, { customerId: MISSING_ID, name: "Otro" }), "CUSTOMER_NOT_FOUND");
    await expectCode(updateCustomer(database.db, { customerId: "not-a-uuid", name: "Otro" }), "INVALID_INPUT");
    await expectCode(updateCustomer(database.db, { customerId: customer.id }), "INVALID_INPUT");
    await expectCode(updateCustomer(database.db, { customerId: customer.id, name: "  " }), "INVALID_INPUT");
    await expectCode(archiveCustomer(database.db, { customerId: MISSING_ID }), "CUSTOMER_NOT_FOUND");
    await expectCode(archiveCustomer(database.db, { customerId: "not-a-uuid" }), "INVALID_INPUT");

    await expectCode(addCustomerAddress(database.db, { customerId: MISSING_ID, addressLine: "5a avenida" }), "CUSTOMER_NOT_FOUND");
    await expectCode(addCustomerAddress(database.db, { customerId: "not-a-uuid", addressLine: "5a avenida" }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.db, { customerId: customer.id, addressLine: "   " }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.db, { customerId: customer.id, addressLine: "a".repeat(301) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.db, { customerId: customer.id, addressLine: "5a avenida", municipio: "m".repeat(101) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.db, { customerId: customer.id, addressLine: "5a avenida", departamento: "d".repeat(101) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.db, { customerId: customer.id, addressLine: "5a avenida", reference: "r".repeat(301) }), "INVALID_INPUT");
    await expectCode(addCustomerAddress(database.db, { customerId: customer.id, addressLine: "5a avenida", now: -1 }), "INVALID_INPUT");

    await expectCode(updateCustomerAddress(database.db, { customerId: customer.id, addressId: MISSING_ID, addressLine: "Otra" }), "ADDRESS_NOT_FOUND");
    await expectCode(updateCustomerAddress(database.db, { customerId: customer.id, addressId: "not-a-uuid", addressLine: "Otra" }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(database.db, { customerId: "not-a-uuid", addressId: address.id, addressLine: "Otra" }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(database.db, { customerId: customer.id, addressId: address.id }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(database.db, { customerId: customer.id, addressId: address.id, addressLine: "   " }), "INVALID_INPUT");
    await expectCode(archiveCustomerAddress(database.db, { customerId: customer.id, addressId: MISSING_ID }), "ADDRESS_NOT_FOUND");
    await expectCode(archiveCustomerAddress(database.db, { customerId: customer.id, addressId: "not-a-uuid" }), "INVALID_INPUT");
    await expectCode(archiveCustomerAddress(database.db, { customerId: "not-a-uuid", addressId: address.id }), "INVALID_INPUT");

    const boundaryAddress = await addCustomerAddress(database.db, {
      customerId: customer.id,
      addressLine: "a".repeat(300),
      municipio: "m".repeat(100),
      departamento: "d".repeat(100),
      reference: "r".repeat(300),
    });
    expect(boundaryAddress.addressLine).toHaveLength(300);
    await archiveCustomerAddress(database.db, { customerId: customer.id, addressId: boundaryAddress.id });

    const clean = await openDatabase();
    const customerClean = await seedCustomer(clean.db);
    const addressClean = await addCustomerAddress(clean.db, {
      customerId: customerClean.id,
      addressLine: "5a avenida",
      now: 1_100,
    });
    const cleanCustomerBefore = await getCustomer(clean.db, customerClean.id);
    const cleanListBefore = await listCustomers(clean.db, { includeArchived: true });
    await expectCode(updateCustomer(clean.db, { customerId: customerClean.id, name: "  " }), "INVALID_INPUT");
    await expectCode(updateCustomerAddress(clean.db, { customerId: customerClean.id, addressId: addressClean.id, municipio: "  " }), "INVALID_INPUT");
    await expectCode(archiveCustomer(clean.db, { customerId: MISSING_ID }), "CUSTOMER_NOT_FOUND");
    await expectCode(archiveCustomerAddress(clean.db, { customerId: customerClean.id, addressId: MISSING_ID }), "ADDRESS_NOT_FOUND");
    await expect(getCustomer(clean.db, customerClean.id)).resolves.toEqual(cleanCustomerBefore);
    await expect(listCustomers(clean.db, { includeArchived: true })).resolves.toEqual(cleanListBefore);

    expect(customerBefore).toMatchObject({ id: customer.id });
    expect(listBefore).toMatchObject([{ id: customer.id }]);
  });
});

describe("customers write transaction contract", () => {
  it("fails closed when foreign keys are disabled and on non-file databases", async () => {
    const database = await openDatabase();
    await database.client.execute("PRAGMA foreign_keys = OFF");
    await expectCode(
      createCustomer(database.db, {
        type: "individual",
        name: "Ana Pérez",
        taxIdType: "consumidor_final",
        now: 1_000,
      }),
      "FOREIGN_KEYS_DISABLED",
    );
    const remote = { $client: { protocol: "http" } } as unknown as Parameters<
      typeof createCustomer
    >[0];
    await expectCode(
      createCustomer(remote, {
        type: "individual",
        name: "Ana",
        taxIdType: "consumidor_final",
      }),
      "INVALID_DATABASE_PATH",
    );
    await expectCode(getCustomer(remote, MISSING_ID), "INVALID_DATABASE_PATH");
    await expectCode(listCustomers(remote), "INVALID_DATABASE_PATH");
    await expect(getCustomer(database.db, MISSING_ID)).resolves.toBeNull();
  });

  it("maps lock conflicts to concurrency conflicts", async () => {
    const database = await openDatabase();
    const blocker = database.open(1);
    const blockerTransaction = await blocker.transaction();
    try {
      await expectCode(
        createCustomer(database.db, {
          type: "individual",
          name: "Ana Pérez",
          taxIdType: "consumidor_final",
          now: 1_000,
        }),
        "CONCURRENCY_CONFLICT",
      );
    } finally {
      await blockerTransaction.rollback();
      blocker.close();
    }
    const rows = await listCustomers(database.db, { includeArchived: true });
    expect(rows).toEqual([]);
  });

  it("rejects same-client overlapping writes with a concurrency conflict", async () => {
    const database = await openDatabase();
    const first = createCustomer(database.db, {
      type: "individual",
      name: "Primero",
      taxIdType: "consumidor_final",
      now: 1_000,
    });
    const overlap = createCustomer(database.db, {
      type: "individual",
      name: "Segundo",
      taxIdType: "consumidor_final",
      now: 2_000,
    });
    await expectCode(overlap, "CONCURRENCY_CONFLICT");
    await expect(first).resolves.toMatchObject({ name: "Primero" });
    const rows = await listCustomers(database.db, { includeArchived: true });
    expect(rows.map((row) => row.name)).toEqual(["Primero"]);
  });

  it("unwraps statement failures and rolls back without partial writes", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db, { now: 1_000 });
    await database.client.execute(
      "CREATE TRIGGER customer_update_failure BEFORE UPDATE ON customer BEGIN SELECT RAISE(ABORT, 'synthetic persistence failure'); END",
    );
    await expectCode(
      updateCustomer(database.db, { customerId: customer.id, name: "Nombre", now: 2_000 }),
      "PERSISTENCE_FAILED",
    );
    await expect(getCustomer(database.db, customer.id)).resolves.toMatchObject({
      name: "Ana Pérez",
      updatedAt: 1_000,
    });

    const restricted = await openDatabase();
    const restrictedCustomer = await seedCustomer(restricted.db, { now: 1_000 });
    await restricted.client.execute(
      "CREATE TRIGGER customer_locked_failure BEFORE UPDATE ON customer BEGIN SELECT RAISE(ABORT, 'database is locked'); END",
    );
    await expectCode(
      updateCustomer(restricted.db, {
        customerId: restrictedCustomer.id,
        name: "Nombre",
        now: 2_000,
      }),
      "CONCURRENCY_CONFLICT",
    );
    await expect(getCustomer(restricted.db, restrictedCustomer.id)).resolves.toMatchObject({
      name: "Ana Pérez",
      updatedAt: 1_000,
    });
  });

  it("preserves the original failure after SQLite rolls back the transaction itself", async () => {
    const database = await openDatabase();
    const customer = await seedCustomer(database.db, { now: 1_000 });
    await database.client.execute(
      "CREATE TRIGGER customer_update_rollback BEFORE UPDATE ON customer BEGIN SELECT RAISE(ROLLBACK, 'synthetic transaction rollback'); END",
    );
    await expectCode(
      updateCustomer(database.db, { customerId: customer.id, name: "Nombre", now: 2_000 }),
      "PERSISTENCE_FAILED",
    );
    await expect(getCustomer(database.db, customer.id)).resolves.toMatchObject({
      name: "Ana Pérez",
      updatedAt: 1_000,
    });
    const following = await createCustomer(database.db, {
      type: "individual",
      name: "Siguiente",
      taxIdType: "consumidor_final",
      now: 3_000,
    });
    await expect(getCustomer(database.db, following.id)).resolves.toMatchObject({
      name: "Siguiente",
    });
    const rows = await listCustomers(database.db, { includeArchived: true });
    expect(rows.map((row) => row.name)).toEqual(["Ana Pérez", "Siguiente"]);
  });
});
