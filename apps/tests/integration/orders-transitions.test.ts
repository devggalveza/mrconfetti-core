import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  createProduct,
  updatePresentationPrices,
} from "../../../packages/db/src/catalog/catalog";
import { getInventoryStock, recordStockMovement } from "../../../packages/db/src/inventory/inventory";
import {
  OrderError,
  approveOrderPayment,
  cancelOrder,
  createOrder,
  expireOverdueOrders,
  getOrder,
  isOrderError,
  rejectOrderPayment,
  submitOrderForPaymentReview,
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

const settleConcurrent = async (
  actions: Promise<OrderView>[],
): Promise<OrderView> => {
  const results = await Promise.allSettled(actions);
  const fulfilled = results.filter(
    (result): result is PromiseFulfilledResult<OrderView> =>
      result.status === "fulfilled",
  );
  const rejected = results.filter(
    (result): result is PromiseRejectedResult => result.status === "rejected",
  );
  expect(fulfilled).toHaveLength(1);
  expect(rejected).toHaveLength(1);
  const failure = rejected[0]?.reason;
  expect(failure).toBeInstanceOf(OrderError);
  expect((failure as OrderError).code).toBe("ORDER_STATE_CONFLICT");
  return fulfilled[0]!.value;
};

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

async function seedPresentation(database: OrdersTestDatabase, price = 1_000): Promise<string> {
  const product = await createProduct(database.db, {
    name: "Globo plateado #5",
    variantAttributes: [{ name: "Talla" }, { name: "Color" }],
    now: 1_000,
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
    now: 1_100,
  });
  const presentation = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: 1_200,
  });
  await updatePresentationPrices(database.db, {
    presentationId: presentation.id,
    sellingPriceCentavos: price,
    now: 1_300,
  });
  return presentation.id;
}

const createGuestOrder = (
  database: OrdersTestDatabase,
  now: number,
  lines: Array<{ presentationId: string; quantity: number }>,
  actorId = "sales-1",
): Promise<OrderView> =>
  createOrder(database.db, {
    idempotencyKey: key(),
    actorId,
    customer: {
      kind: "guest",
      name: "Carlos",
      phone: "3333-4444",
      addressLine: "Zona 1",
    },
    lines,
    now,
  });

const stockOf = async (
  database: OrdersTestDatabase,
  presentationId: string,
): Promise<{ onHand: number; reserved: number; available: number }> => {
  const stock = await getInventoryStock(database.db, presentationId);
  return { onHand: stock.onHand, reserved: stock.reserved, available: stock.available };
};

const releaseMovements = async (
  database: OrdersTestDatabase,
  orderId: string,
): Promise<Array<Record<string, unknown>>> => {
  const result = await database.client.execute({
    sql: "SELECT presentation_id, quantity, actor_id, reason FROM inventory_stock_movement WHERE order_id = ? AND kind = 'reservation_release' ORDER BY rowid",
    args: [orderId],
  });
  return result.rows as Array<Record<string, unknown>>;
};

afterEach(async () => {
  await disposeOrdersDatabases(databases, roots);
});

describe("orders transitions and expiry", () => {
  it("expires exactly at the deadline, rejects overdue transitions as expired, and sweeps twice safely", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 10, 2_000);
    const pausing = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 4 },
    ]);
    const overdue = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 4 },
    ]);
    const deadline = overdue.expiresAt ?? 0;
    expect(deadline).toBe(10_000 + 24 * 3_600_000);
    expect(pausing.expiresAt).toBe(deadline);

    await expect(expireOverdueOrders(database.db, { now: deadline - 1 })).resolves.toEqual({
      expired: [],
      failed: [],
    });
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 8,
      available: 2,
    });

    const paused = await submitOrderForPaymentReview(database.db, {
      orderId: pausing.id,
      actorId: "sales-1",
      now: deadline - 1,
    });
    expect(paused).toMatchObject({
      status: "payment_review",
      expiresAt: null,
      remainingMs: 1,
    });
    expect(paused.events.map((event) => event.toStatus)).toEqual([
      "awaiting_payment",
      "payment_review",
    ]);

    await expectCode(
      submitOrderForPaymentReview(database.db, {
        orderId: overdue.id,
        actorId: "sales-1",
        now: deadline,
      }),
      "ORDER_EXPIRED",
    );
    await expectCode(
      cancelOrder(database.db, {
        orderId: overdue.id,
        actorId: "sales-1",
        reason: "Cliente desistió",
        canCancelBeyondAwaitingPayment: true,
        now: deadline,
      }),
      "ORDER_EXPIRED",
    );
    const stillOverdue = await getOrder(database.db, overdue.id);
    expect(stillOverdue?.status).toBe("awaiting_payment");
    expect(stillOverdue?.events).toHaveLength(1);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 8,
      available: 2,
    });

    await expect(expireOverdueOrders(database.db, { now: deadline })).resolves.toEqual({
      expired: [overdue.id],
      failed: [],
    });
    const expired = await getOrder(database.db, overdue.id);
    expect(expired).toMatchObject({
      status: "expired",
      expiresAt: null,
      remainingMs: null,
      updatedAt: deadline,
    });
    expect(expired?.events.at(-1)).toMatchObject({
      fromStatus: "awaiting_payment",
      toStatus: "expired",
      reason: null,
      createdAt: deadline,
    });
    const expiryEvent = await database.client.execute({
      sql: "SELECT actor_id FROM sales_order_event WHERE order_id = ? AND to_status = 'expired'",
      args: [overdue.id],
    });
    expect(expiryEvent.rows[0]).toMatchObject({ actor_id: null });
    await expect(releaseMovements(database, overdue.id)).resolves.toEqual([
      {
        presentation_id: presentationId,
        quantity: 4,
        actor_id: null,
        reason: null,
      },
    ]);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 4,
      available: 6,
    });
    const pausedStill = await getOrder(database.db, pausing.id);
    expect(pausedStill?.status).toBe("payment_review");

    await expect(expireOverdueOrders(database.db, { now: deadline + 5_000 })).resolves.toEqual({
      expired: [],
      failed: [],
    });
    await expect(releaseMovements(database, overdue.id)).resolves.toHaveLength(1);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 4,
      available: 6,
    });
  });

  it("pauses during review, never expires in review, resumes exactly after rejection, and keeps the reservation on approval", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 10, 2_000);
    const order = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 3 },
    ]);
    const deadline = order.expiresAt ?? 0;

    const reviewing = await submitOrderForPaymentReview(database.db, {
      orderId: order.id,
      actorId: "sales-1",
      now: deadline - 5_000,
    });
    expect(reviewing).toMatchObject({
      status: "payment_review",
      expiresAt: null,
      remainingMs: 5_000,
    });

    await expect(
      expireOverdueOrders(database.db, { now: deadline + 100_000 }),
    ).resolves.toEqual({ expired: [], failed: [] });
    await expect(getOrder(database.db, order.id)).resolves.toMatchObject({
      status: "payment_review",
      expiresAt: null,
      remainingMs: 5_000,
    });
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
      available: 7,
    });

    await expectCode(
      rejectOrderPayment(database.db, {
        orderId: order.id,
        actorId: "admin-1",
        reason: "   ",
        now: deadline + 150_000,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      rejectOrderPayment(database.db, {
        orderId: order.id,
        actorId: "admin-1",
        now: deadline + 150_000,
      } as never),
      "INVALID_INPUT",
    );

    const rejectAt = deadline + 200_000;
    const resumed = await rejectOrderPayment(database.db, {
      orderId: order.id,
      actorId: "admin-1",
      reason: "Comprobante ilegible",
      now: rejectAt,
    });
    expect(resumed).toMatchObject({
      status: "awaiting_payment",
      expiresAt: rejectAt + 5_000,
      remainingMs: null,
    });
    expect(resumed.events.at(-1)).toMatchObject({
      fromStatus: "payment_review",
      toStatus: "awaiting_payment",
      reason: "Comprobante ilegible",
      createdAt: rejectAt,
    });
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
      available: 7,
    });

    await expectCode(
      approveOrderPayment(database.db, {
        orderId: order.id,
        actorId: "admin-1",
        now: rejectAt + 1_000,
      }),
      "ORDER_STATE_CONFLICT",
    );

    const resubmitted = await submitOrderForPaymentReview(database.db, {
      orderId: order.id,
      actorId: "sales-1",
      now: rejectAt + 1_000,
    });
    expect(resubmitted).toMatchObject({
      status: "payment_review",
      expiresAt: null,
      remainingMs: 4_000,
    });

    const approved = await approveOrderPayment(database.db, {
      orderId: order.id,
      actorId: "admin-1",
      now: rejectAt + 2_000,
    });
    expect(approved).toMatchObject({
      status: "confirmed",
      expiresAt: null,
      remainingMs: null,
    });
    expect(approved.events.at(-1)).toMatchObject({
      fromStatus: "payment_review",
      toStatus: "confirmed",
      reason: null,
      createdAt: rejectAt + 2_000,
    });
    await expect(releaseMovements(database, order.id)).resolves.toEqual([]);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
      available: 7,
    });
    await expect(
      expireOverdueOrders(database.db, { now: deadline + 9_999_999 }),
    ).resolves.toEqual({ expired: [], failed: [] });
    await expect(getOrder(database.db, order.id)).resolves.toMatchObject({
      status: "confirmed",
    });

    const eventCount = approved.events.length;
    await expectCode(
      approveOrderPayment(database.db, {
        orderId: order.id,
        actorId: "admin-1",
        now: rejectAt + 3_000,
      }),
      "ORDER_STATE_CONFLICT",
    );
    await expectCode(
      rejectOrderPayment(database.db, {
        orderId: order.id,
        actorId: "admin-1",
        reason: "Tarde",
        now: rejectAt + 3_000,
      }),
      "ORDER_STATE_CONFLICT",
    );
    await expectCode(
      submitOrderForPaymentReview(database.db, {
        orderId: order.id,
        actorId: "sales-1",
        now: rejectAt + 3_000,
      }),
      "ORDER_STATE_CONFLICT",
    );
    const unchanged = await getOrder(database.db, order.id);
    expect(unchanged?.events).toHaveLength(eventCount);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
      available: 7,
    });
  });

  it("keeps update times at or after creation and positive deadlines when the clock steps back", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 5, 2_000);
    const createdAt = 1_000_000;
    const order = await createGuestOrder(database, createdAt, [
      { presentationId, quantity: 1 },
    ]);
    const deadline = order.expiresAt ?? 0;
    await submitOrderForPaymentReview(database.db, {
      orderId: order.id,
      actorId: "sales-1",
      now: deadline - 1_000,
    });

    const resumed = await rejectOrderPayment(database.db, {
      orderId: order.id,
      actorId: "admin-1",
      reason: "Revisión manual",
      now: 500,
    });
    expect(resumed.status).toBe("awaiting_payment");
    expect(resumed.updatedAt).toBe(createdAt);
    expect(resumed.expiresAt).toBe(createdAt + 1);
    expect(resumed.expiresAt ?? 0).toBeGreaterThan(createdAt);
    expect(resumed.remainingMs).toBeNull();
  });

  it("cancels from each allowed state with a reason, enforces permission beyond awaiting payment, and rejects terminal states unchanged", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 10, 2_000);

    const awaiting = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 1 },
    ]);
    await expectCode(
      cancelOrder(database.db, {
        orderId: awaiting.id,
        actorId: "sales-1",
        reason: "  ",
        canCancelBeyondAwaitingPayment: true,
        now: 11_000,
      }),
      "INVALID_INPUT",
    );
    const cancelledAwaiting = await cancelOrder(database.db, {
      orderId: awaiting.id,
      actorId: "sales-1",
      reason: "Cliente desistió",
      canCancelBeyondAwaitingPayment: false,
      now: 11_000,
    });
    expect(cancelledAwaiting).toMatchObject({
      status: "cancelled",
      expiresAt: null,
      remainingMs: null,
      updatedAt: 11_000,
    });
    expect(cancelledAwaiting.events.at(-1)).toMatchObject({
      fromStatus: "awaiting_payment",
      toStatus: "cancelled",
      reason: "Cliente desistió",
      createdAt: 11_000,
    });
    await expect(releaseMovements(database, awaiting.id)).resolves.toEqual([
      {
        presentation_id: presentationId,
        quantity: 1,
        actor_id: "sales-1",
        reason: "Cliente desistió",
      },
    ]);

    const reviewing = await createGuestOrder(database, 10_100, [
      { presentationId, quantity: 1 },
    ]);
    await submitOrderForPaymentReview(database.db, {
      orderId: reviewing.id,
      actorId: "sales-1",
      now: 10_200,
    });
    const reviewingBefore = await getOrder(database.db, reviewing.id);
    await expectCode(
      cancelOrder(database.db, {
        orderId: reviewing.id,
        actorId: "sales-1",
        reason: "Cliente desistió",
        canCancelBeyondAwaitingPayment: false,
        now: 10_300,
      }),
      "ORDER_CANCELLATION_FORBIDDEN",
    );
    await expect(getOrder(database.db, reviewing.id)).resolves.toEqual(reviewingBefore);
    await expect(stockOf(database, presentationId)).resolves.toMatchObject({ reserved: 1 });
    const cancelledReview = await cancelOrder(database.db, {
      orderId: reviewing.id,
      actorId: "admin-1",
      reason: "Pago no verificado",
      canCancelBeyondAwaitingPayment: true,
      now: 10_400,
    });
    expect(cancelledReview.status).toBe("cancelled");
    await expect(releaseMovements(database, reviewing.id)).resolves.toEqual([
      {
        presentation_id: presentationId,
        quantity: 1,
        actor_id: "admin-1",
        reason: "Pago no verificado",
      },
    ]);

    const confirmed = await createGuestOrder(database, 10_500, [
      { presentationId, quantity: 1 },
    ]);
    await submitOrderForPaymentReview(database.db, {
      orderId: confirmed.id,
      actorId: "sales-1",
      now: 10_600,
    });
    await approveOrderPayment(database.db, {
      orderId: confirmed.id,
      actorId: "admin-1",
      now: 10_700,
    });
    const confirmedBefore = await getOrder(database.db, confirmed.id);
    await expectCode(
      cancelOrder(database.db, {
        orderId: confirmed.id,
        actorId: "sales-1",
        reason: "Cliente desistió",
        canCancelBeyondAwaitingPayment: false,
        now: 10_800,
      }),
      "ORDER_CANCELLATION_FORBIDDEN",
    );
    await expect(getOrder(database.db, confirmed.id)).resolves.toEqual(confirmedBefore);
    const cancelledConfirmed = await cancelOrder(database.db, {
      orderId: confirmed.id,
      actorId: "admin-1",
      reason: "Devolución total",
      canCancelBeyondAwaitingPayment: true,
      now: 10_900,
    });
    expect(cancelledConfirmed.status).toBe("cancelled");
    await expect(releaseMovements(database, confirmed.id)).resolves.toEqual([
      {
        presentation_id: presentationId,
        quantity: 1,
        actor_id: "admin-1",
        reason: "Devolución total",
      },
    ]);

    await expectCode(
      cancelOrder(database.db, {
        orderId: awaiting.id,
        actorId: "admin-1",
        reason: "Otra vez",
        canCancelBeyondAwaitingPayment: true,
        now: 12_000,
      }),
      "ORDER_STATE_CONFLICT",
    );
    const terminalBefore = await getOrder(database.db, awaiting.id);
    expect(terminalBefore?.events).toHaveLength(2);
    await expect(releaseMovements(database, awaiting.id)).resolves.toHaveLength(1);

    const overdue = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 1 },
    ]);
    await expireOverdueOrders(database.db, { now: overdue.expiresAt ?? 0 });
    const expiredBefore = await getOrder(database.db, overdue.id);
    await expectCode(
      cancelOrder(database.db, {
        orderId: overdue.id,
        actorId: "admin-1",
        reason: "Tarde",
        canCancelBeyondAwaitingPayment: true,
        now: (overdue.expiresAt ?? 0) + 1,
      }),
      "ORDER_STATE_CONFLICT",
    );
    await expect(getOrder(database.db, overdue.id)).resolves.toEqual(expiredBefore);

    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 0,
      available: 10,
    });

    await expectCode(
      submitOrderForPaymentReview(database.db, {
        orderId: MISSING_ID,
        actorId: "sales-1",
        now: 20_000,
      }),
      "ORDER_NOT_FOUND",
    );
    await expectCode(
      approveOrderPayment(database.db, {
        orderId: MISSING_ID,
        actorId: "admin-1",
        now: 20_000,
      }),
      "ORDER_NOT_FOUND",
    );
    await expectCode(
      rejectOrderPayment(database.db, {
        orderId: MISSING_ID,
        actorId: "admin-1",
        reason: "No existe",
        now: 20_000,
      }),
      "ORDER_NOT_FOUND",
    );
    await expectCode(
      cancelOrder(database.db, {
        orderId: MISSING_ID,
        actorId: "admin-1",
        reason: "No existe",
        canCancelBeyondAwaitingPayment: true,
        now: 20_000,
      }),
      "ORDER_NOT_FOUND",
    );
  });

  it("releases stock on expiry and cancellation even after the presentation is archived", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 10, 2_000);
    const expiring = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 2 },
    ]);
    const cancelling = await createGuestOrder(database, 10_100, [
      { presentationId, quantity: 3 },
    ]);
    await archivePresentation(database.db, { presentationId, now: 20_000 });
    await expect(stockOf(database, presentationId)).resolves.toMatchObject({
      reserved: 5,
      available: 5,
    });

    await expect(
      expireOverdueOrders(database.db, { now: expiring.expiresAt ?? 0 }),
    ).resolves.toEqual({ expired: [expiring.id], failed: [] });
    const cancelled = await cancelOrder(database.db, {
      orderId: cancelling.id,
      actorId: "sales-1",
      reason: "Sin stock disponible",
      canCancelBeyondAwaitingPayment: false,
      now: 30_000,
    });
    expect(cancelled.status).toBe("cancelled");
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 0,
      available: 10,
    });
    await expect(releaseMovements(database, expiring.id)).resolves.toEqual([
      {
        presentation_id: presentationId,
        quantity: 2,
        actor_id: null,
        reason: null,
      },
    ]);
    await expect(releaseMovements(database, cancelling.id)).resolves.toEqual([
      {
        presentation_id: presentationId,
        quantity: 3,
        actor_id: "sales-1",
        reason: "Sin stock disponible",
      },
    ]);
  });

  it("expires only overdue orders holding requested presentations before creating a new one", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    const otherPresentationId = await seedPresentation(database);
    await receive(database, presentationId, 5, 2_000);
    await receive(database, otherPresentationId, 5, 2_000);
    const blocking = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 5 },
    ]);
    const unrelated = await createGuestOrder(database, 10_000, [
      { presentationId: otherPresentationId, quantity: 5 },
    ]);
    const deadline = blocking.expiresAt ?? 0;

    await expectCode(
      createGuestOrder(database, deadline - 1, [{ presentationId, quantity: 5 }]),
      "INSUFFICIENT_AVAILABLE",
    );
    await expect(getOrder(database.db, blocking.id)).resolves.toMatchObject({
      status: "awaiting_payment",
    });

    const created = await createGuestOrder(database, deadline, [
      { presentationId, quantity: 5 },
    ]);
    expect(created.status).toBe("awaiting_payment");
    await expect(getOrder(database.db, blocking.id)).resolves.toMatchObject({
      status: "expired",
    });
    await expect(getOrder(database.db, unrelated.id)).resolves.toMatchObject({
      status: "awaiting_payment",
    });
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 5,
      reserved: 5,
      available: 0,
    });
    await expect(stockOf(database, otherPresentationId)).resolves.toEqual({
      onHand: 5,
      reserved: 5,
      available: 0,
    });
    await expect(releaseMovements(database, blocking.id)).resolves.toHaveLength(1);
  });

  it("continues the sweep past a failing overdue order and retries it without starving the rest", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 10, 2_000);
    const failing = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 2 },
    ]);
    const firstGood = await createGuestOrder(database, 10_100, [
      { presentationId, quantity: 1 },
    ]);
    const secondGood = await createGuestOrder(database, 10_200, [
      { presentationId, quantity: 1 },
    ]);
    await database.client.execute({
      sql: "DELETE FROM inventory_stock_movement WHERE order_id = ? AND kind = 'reservation'",
      args: [failing.id],
    });
    const now = secondGood.expiresAt ?? 0;

    await expect(expireOverdueOrders(database.db, { now })).resolves.toEqual({
      expired: [firstGood.id, secondGood.id],
      failed: [failing.id],
    });
    await expect(getOrder(database.db, failing.id)).resolves.toMatchObject({
      status: "awaiting_payment",
    });
    await expect(getOrder(database.db, firstGood.id)).resolves.toMatchObject({
      status: "expired",
    });
    await expect(getOrder(database.db, secondGood.id)).resolves.toMatchObject({
      status: "expired",
    });
    await expect(releaseMovements(database, failing.id)).resolves.toEqual([]);
    await expect(releaseMovements(database, firstGood.id)).resolves.toHaveLength(1);
    await expect(releaseMovements(database, secondGood.id)).resolves.toHaveLength(1);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 0,
      available: 10,
    });

    await expect(
      expireOverdueOrders(database.db, { now: now + 10_000 }),
    ).resolves.toEqual({
      expired: [],
      failed: [failing.id],
    });
    await expect(releaseMovements(database, firstGood.id)).resolves.toHaveLength(1);
    await expect(releaseMovements(database, secondGood.id)).resolves.toHaveLength(1);
  });

  it("allows exactly one of two concurrent transitions on one order", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 5, 2_000);
    const order = await createGuestOrder(database, 10_000, [
      { presentationId, quantity: 2 },
    ]);

    const results = await Promise.allSettled([
      submitOrderForPaymentReview(database.db, {
        orderId: order.id,
        actorId: "sales-1",
        now: 10_100,
      }),
      submitOrderForPaymentReview(database.db, {
        orderId: order.id,
        actorId: "sales-2",
        now: 10_200,
      }),
    ]);
    const fulfilled = results.filter(
      (result): result is PromiseFulfilledResult<OrderView> =>
        result.status === "fulfilled",
    );
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const failure = rejected[0]?.reason;
    expect(failure).toBeInstanceOf(OrderError);
    expect((failure as OrderError).code).toBe("ORDER_STATE_CONFLICT");

    const finalOrder = await getOrder(database.db, order.id);
    expect(finalOrder?.status).toBe("payment_review");
    expect(finalOrder?.events.map((event) => event.toStatus)).toEqual([
      "awaiting_payment",
      "payment_review",
    ]);
    await expect(stockOf(database, presentationId)).resolves.toEqual({
      onHand: 5,
      reserved: 2,
      available: 3,
    });
  });

  it("allows exactly one of approval and administration cancellation from review in either start order", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 100, 2_000);
    for (const approveFirst of [true, false]) {
      for (let round = 0; round < 6; round += 1) {
        const now = 10_000 + round * 1_000;
        const order = await createGuestOrder(database, now, [{ presentationId, quantity: 2 }]);
        await submitOrderForPaymentReview(database.db, {
          orderId: order.id,
          actorId: "sales-1",
          now: now + 100,
        });
        const before = await stockOf(database, presentationId);
        const approve = approveOrderPayment(database.db, {
          orderId: order.id,
          actorId: "admin-1",
          now: now + 200,
        });
        const cancel = cancelOrder(database.db, {
          orderId: order.id,
          actorId: "admin-1",
          reason: "customer request",
          canCancelBeyondAwaitingPayment: true,
          now: now + 300,
        });
        const winner = await settleConcurrent(
          approveFirst ? [approve, cancel] : [cancel, approve],
        );
        const finalOrder = await getOrder(database.db, order.id);
        expect(["confirmed", "cancelled"]).toContain(winner.status);
        expect(finalOrder?.status).toBe(winner.status);
        expect(finalOrder?.events).toHaveLength(3);
        expect(finalOrder?.events.at(-1)?.toStatus).toBe(winner.status);
        await expect(stockOf(database, presentationId)).resolves.toEqual(
          winner.status === "confirmed"
            ? before
            : { onHand: before.onHand, reserved: before.reserved - 2, available: before.available + 2 },
        );
      }
    }
  });

  it("allows exactly one of submission and approval from awaiting payment in either start order", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await receive(database, presentationId, 100, 2_000);
    for (const approveFirst of [true, false]) {
      for (let round = 0; round < 6; round += 1) {
        const now = 10_000 + round * 1_000;
        const order = await createGuestOrder(database, now, [{ presentationId, quantity: 2 }]);
        const before = await stockOf(database, presentationId);
        const submit = submitOrderForPaymentReview(database.db, {
          orderId: order.id,
          actorId: "sales-1",
          now: now + 200,
        });
        const approve = approveOrderPayment(database.db, {
          orderId: order.id,
          actorId: "admin-1",
          now: now + 300,
        });
        const winner = await settleConcurrent(
          approveFirst ? [approve, submit] : [submit, approve],
        );
        const finalOrder = await getOrder(database.db, order.id);
        expect(winner.status).toBe("payment_review");
        expect(finalOrder?.status).toBe("payment_review");
        expect(finalOrder?.events).toHaveLength(2);
        await expect(stockOf(database, presentationId)).resolves.toEqual(before);
      }
    }
  });
});
