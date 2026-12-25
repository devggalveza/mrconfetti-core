import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  createProduct,
  updatePresentationPrices,
} from "../../../packages/db/src/catalog/catalog";
import { recordStockMovement } from "../../../packages/db/src/inventory/inventory";
import {
  addCustomerAddress,
  archiveCustomer,
  archiveCustomerAddress,
  createCustomer,
  updateCustomer,
  updateCustomerAddress,
} from "../../../packages/db/src/customers/customers";
import {
  OrderError,
  createOrder,
  getOrder,
  getOrderSettings,
  isOrderError,
  listOrders,
  updateOrderSettings,
  type OrderErrorCode,
  type OrderView,
} from "../../../packages/db/src/orders/orders";
import {
  createOrdersTestDatabase,
  disposeOrdersDatabases,
  type OrdersTestDatabase,
} from "./helpers/orders";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: OrdersTestDatabase[] = [];
const roots: string[] = [];
const key = () => randomUUID();

const openDatabase = async (): Promise<OrdersTestDatabase> => {
  const database = await createOrdersTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

const expectCode = async (action: Promise<unknown>, code: OrderErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(OrderError);
  expect(isOrderError(caught)).toBe(true);
  expect((caught as OrderError).code).toBe(code);
};

const receive = async (
  database: OrdersTestDatabase,
  presentationId: string,
  quantity: number,
  now: number,
): Promise<void> => {
  await recordStockMovement(database.db, {
    presentationId,
    idempotencyKey: key(),
    kind: "receipt",
    quantity,
    now,
  });
};

async function seedPresentation(
  database: OrdersTestDatabase,
  options: { price?: number | null; cost?: number | null; name?: string; now?: number } = {},
): Promise<string> {
  const now = options.now ?? 1_000;
  const product = await createProduct(database.db, {
    name: options.name ?? "Globo plateado tamaño #5",
    variantAttributes: [{ name: "Talla" }, { name: "Color" }],
    now,
  });
  const attributeId = (name: string): string => {
    const attribute = product.variantAttributes.find((entry) => entry.name === name);
    if (attribute === undefined) throw new Error(`Missing attribute ${name}`);
    return attribute.id;
  };
  const variant = await addVariant(database.db, {
    productId: product.id,
    attributes: [
      { attributeId: attributeId("Talla"), value: "#5" },
      { attributeId: attributeId("Color"), value: "plateado" },
    ],
    now: now + 100,
  });
  const presentation = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: now + 200,
  });
  const cost = options.cost;
  if (options.price !== null) {
    await updatePresentationPrices(database.db, {
      presentationId: presentation.id,
      sellingPriceCentavos: options.price ?? 1_234,
      costCentavos: cost ?? 700,
      now: now + 300,
    });
  } else if (cost !== undefined && cost !== null) {
    await updatePresentationPrices(database.db, {
      presentationId: presentation.id,
      costCentavos: cost,
      now: now + 300,
    });
  }
  return presentation.id;
}

async function seedCustomer(database: OrdersTestDatabase): Promise<{
  customerId: string;
  addressId: string;
}> {
  const customer = await createCustomer(database.db, {
    type: "individual",
    name: "Ana Pérez",
    phone: "5555-1234",
    taxIdType: "consumidor_final",
    now: 1_100,
  });
  const address = await addCustomerAddress(database.db, {
    customerId: customer.id,
    addressLine: "5a avenida 10-20 zona 1",
    municipio: "Guatemala",
    departamento: "Guatemala",
    reference: "Casa verde",
    now: 1_200,
  });
  return { customerId: customer.id, addressId: address.id };
}

const countRows = async (client: OrdersTestDatabase["client"], table: string): Promise<number> => {
  const result = await client.execute(`SELECT COUNT(*) AS total FROM ${table}`);
  return Number(result.rows[0]?.total ?? 0);
};

const stockOf = async (
  client: OrdersTestDatabase["client"],
  presentationId: string,
): Promise<{ onHand: number; reserved: number }> => {
  const result = await client.execute({
    sql: `SELECT
      coalesce(sum(case when kind = 'receipt' then quantity when kind = 'adjustment' and direction = 'increase' then quantity when kind = 'adjustment' and direction = 'decrease' then 0 - quantity else 0 end), 0) AS on_hand,
      coalesce(sum(case when kind = 'reservation' then quantity when kind = 'reservation_release' then 0 - quantity else 0 end), 0) AS reserved
      FROM inventory_stock_movement WHERE presentation_id = ?`,
    args: [presentationId],
  });
  return {
    onHand: Number(result.rows[0]?.on_hand ?? 0),
    reserved: Number(result.rows[0]?.reserved ?? 0),
  };
};

afterEach(async () => {
  await disposeOrdersDatabases(databases, roots);
});

describe("orders creation", () => {
  it("creates a registered order with copied customer, catalog price, reservation and first event", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 1_234, cost: 700 });
    await receive(database, presentationId, 10, 2_000);
    const { customerId, addressId } = await seedCustomer(database);

    const before = await database.client.execute(
      "SELECT COUNT(*) AS total FROM sales_order",
    );
    expect(Number(before.rows[0]?.total ?? 0)).toBe(0);

    const created = await createOrder(database.db, {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: { kind: "registered", customerId, addressId },
      lines: [{ presentationId, quantity: 2 }],
      now: 10_000,
    });

    expect(created).toMatchObject({
      status: "awaiting_payment",
      customer: {
        kind: "registered",
        customerId,
        addressId,
        name: "Ana Pérez",
        phone: "5555-1234",
        taxIdType: "consumidor_final",
        taxId: null,
        addressLine: "5a avenida 10-20 zona 1",
        municipio: "Guatemala",
        departamento: "Guatemala",
        reference: "Casa verde",
      },
      totalCentavos: 2_468,
      expiresAt: 10_000 + 24 * 3_600_000,
      remainingMs: null,
      createdAt: 10_000,
      updatedAt: 10_000,
    });
    expect(created.lines).toHaveLength(1);
    expect(created.lines[0]).toMatchObject({
      presentationId,
      quantity: 2,
      unitPriceCentavos: 1_234,
      lineTotalCentavos: 2_468,
    });
    expect(created.events).toHaveLength(1);
    expect(created.events[0]).toMatchObject({
      fromStatus: null,
      toStatus: "awaiting_payment",
      reason: null,
      createdAt: 10_000,
    });
    expect(Object.keys(created.events[0] ?? {})).not.toContain("actorId");
    expect(JSON.stringify(created)).not.toContain("costCentavos");

    await expect(getOrder(database.db, created.id)).resolves.toEqual(created);
    await expect(stockOf(database.client, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 2,
    });
    const movement = await database.client.execute({
      sql: "SELECT kind, order_id, actor_id FROM inventory_stock_movement WHERE kind = 'reservation'",
      args: [],
    });
    expect(movement.rows).toHaveLength(1);
    expect(movement.rows[0]).toMatchObject({
      kind: "reservation",
      order_id: created.id,
      actor_id: "sales-1",
    });
    const eventRow = await database.client.execute({
      sql: "SELECT actor_id, from_status, to_status FROM sales_order_event WHERE order_id = ?",
      args: [created.id],
    });
    expect(eventRow.rows[0]).toMatchObject({
      actor_id: "sales-1",
      from_status: null,
      to_status: "awaiting_payment",
    });

    await updateCustomer(database.db, {
      customerId,
      name: "Ana María",
      phone: "9999-0000",
      now: 11_000,
    });
    await updateCustomerAddress(database.db, {
      customerId,
      addressId,
      addressLine: "Otra dirección",
      now: 11_100,
    });
    await updatePresentationPrices(database.db, {
      presentationId,
      sellingPriceCentavos: 9_999,
      now: 11_200,
    });
    const reread = await getOrder(database.db, created.id);
    expect(reread).toEqual(created);
  });

  it("creates guest orders with optional NIT and no customer row", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 500 });
    await receive(database, presentationId, 5, 2_000);

    const plain = await createOrder(database.db, {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: {
        kind: "guest",
        name: "  Carlos Ruiz  ",
        phone: " 4444-5555 ",
        addressLine: " Calzada Roosevelt 12-34 ",
      },
      lines: [{ presentationId, quantity: 1 }],
      now: 5_000,
    });
    expect(plain.customer).toMatchObject({
      kind: "guest",
      customerId: null,
      addressId: null,
      name: "Carlos Ruiz",
      phone: "4444-5555",
      taxIdType: "consumidor_final",
      taxId: null,
      addressLine: "Calzada Roosevelt 12-34",
      municipio: null,
      departamento: null,
      reference: null,
    });

    const withNit = await createOrder(database.db, {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: {
        kind: "guest",
        name: "Eventos Uno",
        phone: "2222-3333",
        addressLine: "Zona 10",
        municipio: "Guatemala",
        departamento: "Guatemala",
        reference: "Portón azul",
        taxId: " 12345678-9 ",
      },
      lines: [{ presentationId, quantity: 1 }],
      now: 5_100,
    });
    expect(withNit.customer).toMatchObject({
      kind: "guest",
      customerId: null,
      taxIdType: "nit",
      taxId: "12345678-9",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Portón azul",
    });
    await expect(countRows(database.client, "customer")).resolves.toBe(0);
    await expect(countRows(database.client, "customer_delivery_address")).resolves.toBe(0);
    await expect(stockOf(database.client, presentationId)).resolves.toEqual({
      onHand: 5,
      reserved: 2,
    });
  });

  it("rejects invalid input, archived or unknown records, missing price and insufficient stock without side effects", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 1_000 });
    const otherId = await seedPresentation(database, { price: 2_000, name: "Otro" });
    const noPriceId = await seedPresentation(database, { price: null });
    await receive(database, presentationId, 5, 2_000);
    await receive(database, otherId, 1, 2_000);
    await receive(database, noPriceId, 5, 2_000);
    const { customerId, addressId } = await seedCustomer(database);
    const otherCustomer = await createCustomer(database.db, {
      type: "individual",
      name: "Otro Cliente",
      phone: "1111-2222",
      taxIdType: "consumidor_final",
      now: 1_300,
    });
    const base = {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: { kind: "guest" as const, name: "Carlos", phone: "3333-4444", addressLine: "Zona 1" },
      now: 20_000,
    };
    const snapshots = async () => ({
      orders: await countRows(database.client, "sales_order"),
      lines: await countRows(database.client, "sales_order_line"),
      events: await countRows(database.client, "sales_order_event"),
      keys: await countRows(database.client, "sales_order_idempotency"),
      movements: await countRows(database.client, "inventory_stock_movement"),
      stock: await stockOf(database.client, presentationId),
      otherStock: await stockOf(database.client, otherId),
    });
    const before = await snapshots();

    await expectCode(
      createOrder(database.db, { ...base, lines: [] }),
      "INVALID_INPUT",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: Array.from({ length: 101 }, (_, index) => ({
          presentationId: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
          quantity: 1,
        })),
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: [
          { presentationId, quantity: 1 },
          { presentationId, quantity: 2 },
        ],
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      createOrder(database.db, { ...base, lines: [{ presentationId, quantity: 0 }] }),
      "INVALID_INPUT",
    );
    await expectCode(
      createOrder(database.db, { ...base, lines: [{ presentationId, quantity: 1.5 }] }),
      "INVALID_INPUT",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: [{ presentationId: MISSING_ID, quantity: 1 }],
      }),
      "PRESENTATION_NOT_FOUND",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: [{ presentationId: noPriceId, quantity: 1 }],
      }),
      "PRICE_MISSING",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: [
          { presentationId, quantity: 4 },
          { presentationId: otherId, quantity: 2 },
        ],
      }),
      "INSUFFICIENT_AVAILABLE",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        customer: {
          kind: "registered",
          customerId: MISSING_ID,
          addressId,
        },
        lines: [{ presentationId, quantity: 1 }],
      }),
      "CUSTOMER_NOT_FOUND",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        customer: {
          kind: "registered",
          customerId,
          addressId: MISSING_ID,
        },
        lines: [{ presentationId, quantity: 1 }],
      }),
      "ADDRESS_NOT_FOUND",
    );
    await expectCode(
      createOrder(database.db, {
        ...base,
        customer: {
          kind: "registered",
          customerId: otherCustomer.id,
          addressId,
        },
        lines: [{ presentationId, quantity: 1 }],
      }),
      "ADDRESS_NOT_FOUND",
    );

    const overflowPresentation = await seedPresentation(database, { price: Number.MAX_SAFE_INTEGER });
    await receive(database, overflowPresentation, 2, 2_100);
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: [{ presentationId: overflowPresentation, quantity: 2 }],
      }),
      "TOTAL_OUT_OF_RANGE",
    );

    await archiveCustomerAddress(database.db, { customerId, addressId, now: 2_500 });
    await expectCode(
      createOrder(database.db, {
        ...base,
        customer: { kind: "registered", customerId, addressId },
        lines: [{ presentationId, quantity: 1 }],
      }),
      "ADDRESS_ARCHIVED",
    );
    await archiveCustomer(database.db, { customerId, now: 2_600 });
    await expectCode(
      createOrder(database.db, {
        ...base,
        customer: { kind: "registered", customerId, addressId },
        lines: [{ presentationId, quantity: 1 }],
      }),
      "CUSTOMER_ARCHIVED",
    );
    await archivePresentation(database.db, { presentationId, now: 2_700 });
    await expectCode(
      createOrder(database.db, {
        ...base,
        lines: [{ presentationId, quantity: 1 }],
      }),
      "PRESENTATION_ARCHIVED",
    );

    const after = await snapshots();
    expect(after.orders).toBe(before.orders);
    expect(after.lines).toBe(before.lines);
    expect(after.events).toBe(before.events);
    expect(after.keys).toBe(before.keys);
    expect(after.movements).toBe(before.movements + 1);
    expect(after.stock).toEqual({ onHand: 5, reserved: 0 });
    expect(after.otherStock).toEqual({ onHand: 1, reserved: 0 });
  });

  it("replays the same idempotency key and rejects a different request without reserving twice", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 800 });
    await receive(database, presentationId, 10, 2_000);
    const idempotencyKey = key();
    const input = {
      idempotencyKey,
      actorId: "sales-1",
      customer: {
        kind: "guest" as const,
        name: "Carlos",
        phone: "3333-4444",
        addressLine: "Zona 1",
      },
      lines: [{ presentationId, quantity: 3 }],
    };

    const first = await createOrder(database.db, { ...input, now: 5_000 });
    const replay = await createOrder(database.db, { ...input, now: 9_000 });
    expect(replay).toEqual(first);
    await expect(countRows(database.client, "sales_order")).resolves.toBe(1);
    await expect(countRows(database.client, "inventory_stock_movement")).resolves.toBe(2);
    await expect(stockOf(database.client, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
    });

    await expectCode(
      createOrder(database.db, {
        ...input,
        lines: [{ presentationId, quantity: 4 }],
        now: 9_100,
      }),
      "IDEMPOTENCY_KEY_CONFLICT",
    );
    await expectCode(
      createOrder(database.db, {
        ...input,
        actorId: "sales-2",
        now: 9_200,
      }),
      "IDEMPOTENCY_KEY_CONFLICT",
    );
    await expect(countRows(database.client, "sales_order")).resolves.toBe(1);
    await expect(stockOf(database.client, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
    });

    const concurrentKey = key();
    const concurrentInput = { ...input, idempotencyKey: concurrentKey };
    const [concurrentFirst, concurrentSecond] = await Promise.all([
      createOrder(database.db, { ...concurrentInput, now: 5_200 }),
      createOrder(database.db, { ...concurrentInput, now: 5_300 }),
    ]);
    expect(concurrentSecond).toEqual(concurrentFirst);
    await expect(countRows(database.client, "sales_order")).resolves.toBe(2);
    await expect(stockOf(database.client, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 6,
    });
  });

  it("allows exactly one of two concurrent orders for the last units", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 100 });
    await receive(database, presentationId, 5, 2_000);
    const order = (idempotencyKey: string) =>
      createOrder(database.db, {
        idempotencyKey,
        actorId: "sales-1",
        customer: {
          kind: "guest",
          name: "Carlos",
          phone: "3333-4444",
          addressLine: "Zona 1",
        },
        lines: [{ presentationId, quantity: 5 }],
        now: 6_000,
      });
    const results = await Promise.allSettled([order(key()), order(key())]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<OrderView> => result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const failure = rejected[0]?.reason;
    expect(failure).toBeInstanceOf(OrderError);
    expect((failure as OrderError).code).toBe("INSUFFICIENT_AVAILABLE");
    await expect(countRows(database.client, "sales_order")).resolves.toBe(1);
    await expect(countRows(database.client, "inventory_stock_movement")).resolves.toBe(2);
    await expect(stockOf(database.client, presentationId)).resolves.toEqual({
      onHand: 5,
      reserved: 5,
    });
  });
});

describe("orders settings and listing", () => {
  it("defaults expiry to 24 hours, validates updates and applies changes only to new orders", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 100 });
    await receive(database, presentationId, 10, 2_000);
    await expect(getOrderSettings(database.db)).resolves.toEqual({ expiryHours: 24 });

    await expectCode(
      updateOrderSettings(database.db, { expiryHours: 0 }),
      "INVALID_INPUT",
    );
    await expectCode(
      updateOrderSettings(database.db, { expiryHours: 721 }),
      "INVALID_INPUT",
    );
    await expectCode(
      updateOrderSettings(database.db, { expiryHours: 1.5 }),
      "INVALID_INPUT",
    );
    await expect(getOrderSettings(database.db)).resolves.toEqual({ expiryHours: 24 });

    const updated = await updateOrderSettings(database.db, { expiryHours: 2, now: 3_000 });
    expect(updated).toEqual({ expiryHours: 2 });
    await expect(getOrderSettings(database.db)).resolves.toEqual({ expiryHours: 2 });

    const first = await createOrder(database.db, {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: { kind: "guest", name: "Carlos", phone: "3333-4444", addressLine: "Zona 1" },
      lines: [{ presentationId, quantity: 1 }],
      now: 10_000,
    });
    expect(first.expiresAt).toBe(10_000 + 2 * 3_600_000);

    await updateOrderSettings(database.db, { expiryHours: 48, now: 11_000 });
    await expect(getOrder(database.db, first.id)).resolves.toMatchObject({
      expiresAt: 10_000 + 2 * 3_600_000,
    });
    const second = await createOrder(database.db, {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: { kind: "guest", name: "Carlos", phone: "3333-4444", addressLine: "Zona 1" },
      lines: [{ presentationId, quantity: 1 }],
      now: 12_000,
    });
    expect(second.expiresAt).toBe(12_000 + 48 * 3_600_000);
  });

  it("lists newest first with status filter, cursor, limits and bounded queries", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 100 });
    await receive(database, presentationId, 10, 2_000);
    const create = (now: number) =>
      createOrder(database.db, {
        idempotencyKey: key(),
        actorId: "sales-1",
        customer: { kind: "guest", name: "Carlos", phone: "3333-4444", addressLine: "Zona 1" },
        lines: [{ presentationId, quantity: 1 }],
        now,
      });
    const first = await create(1_000);
    const second = await create(2_000);
    const third = await create(3_000);

    const all = await listOrders(database.db);
    expect(all.map((order) => order.id)).toEqual([third.id, second.id, first.id]);
    expect(all[0]).toEqual(third);

    const page = await listOrders(database.db, { limit: 1, after: second.id });
    expect(page.map((order) => order.id)).toEqual([first.id]);

    const top = await listOrders(database.db, { limit: 2 });
    expect(top.map((order) => order.id)).toEqual([third.id, second.id]);

    await database.client.execute({
      sql: "UPDATE sales_order SET status = 'confirmed', expires_at = NULL, remaining_ms = NULL WHERE id = ?",
      args: [second.id],
    });
    const confirmed = await listOrders(database.db, { status: "confirmed" });
    expect(confirmed.map((order) => order.id)).toEqual([second.id]);
    const awaiting = await listOrders(database.db, { status: "awaiting_payment" });
    expect(awaiting.map((order) => order.id)).toEqual([third.id, first.id]);

    await expectCode(listOrders(database.db, { status: "paid" as never }), "INVALID_INPUT");
    await expectCode(listOrders(database.db, { limit: 0 }), "INVALID_INPUT");
    await expectCode(listOrders(database.db, { limit: 101 }), "INVALID_INPUT");
    await expectCode(listOrders(database.db, { after: MISSING_ID }), "INVALID_INPUT");
    await expect(getOrder(database.db, MISSING_ID)).resolves.toBeNull();
    await expectCode(getOrder(database.db, "not-a-uuid"), "INVALID_INPUT");
  });

  it("returns events in per-order position order when timestamps tie", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database, { price: 100 });
    await receive(database, presentationId, 5, 2_000);
    const order = await createOrder(database.db, {
      idempotencyKey: key(),
      actorId: "sales-1",
      customer: { kind: "guest", name: "Carlos", phone: "3333-4444", addressLine: "Zona 1" },
      lines: [{ presentationId, quantity: 1 }],
      now: 10_000,
    });
    const insertEvent = (id: string, position: number, fromStatus: string, toStatus: string) =>
      database.client.execute({
        sql: "INSERT INTO sales_order_event (id, order_id, position, from_status, to_status, actor_id, reason, created_at) VALUES (?, ?, ?, ?, ?, 'sales-1', NULL, 11000)",
        args: [id, order.id, position, fromStatus, toStatus],
      });
    await insertEvent(
      "ffffffff-ffff-4fff-8fff-ffffffffffff",
      2,
      "awaiting_payment",
      "payment_review",
    );
    await insertEvent(
      "00000000-0000-4000-8000-000000000000",
      3,
      "payment_review",
      "confirmed",
    );

    const reread = await getOrder(database.db, order.id);
    expect(reread?.events.map((event) => event.toStatus)).toEqual([
      "awaiting_payment",
      "payment_review",
      "confirmed",
    ]);
    expect(reread?.events.every((event) => !("position" in event))).toBe(true);
  });
});
