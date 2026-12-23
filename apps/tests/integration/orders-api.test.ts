import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  archivePresentation,
} from "../../../packages/db/src/catalog/catalog";
import {
  createOrdersApp,
  membershipFor,
  readOrderStock,
  seedOrderCatalog,
  seedOrderCustomer,
  sessionFor,
  type SeededOrderCatalog,
} from "./helpers/orders-app";
import {
  createOrdersTestDatabase,
  disposeOrdersDatabases,
  type OrdersTestDatabase,
} from "./helpers/orders";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: OrdersTestDatabase[] = [];
const roots: string[] = [];

const jsonHeaders = { "content-type": "application/json" };
const createHeaders = (key: string = randomUUID()) => ({
  ...jsonHeaders,
  "Idempotency-Key": key,
});

const guestCustomer = {
  kind: "guest" as const,
  name: "Carlos Ruiz",
  phone: "3333-4444",
  addressLine: "Zona 1",
};

const orderBody = (
  presentationId: string,
  quantity = 1,
  customer: Record<string, unknown> = guestCustomer,
) => ({
  customer,
  lines: [{ presentationId, quantity }],
});

const orderPath = (orderId: string) => `/api/orders/${orderId}`;
const reviewPath = (orderId: string) => `/api/orders/${orderId}/payment-review`;
const approvalPath = (orderId: string) => `/api/orders/${orderId}/payment-approval`;
const rejectionPath = (orderId: string) => `/api/orders/${orderId}/payment-rejection`;
const cancellationPath = (orderId: string) => `/api/orders/${orderId}/cancellation`;
const settingsPath = "/api/orders/settings";
const listPath = "/api/orders";

afterEach(async () => {
  await disposeOrdersDatabases(databases, roots);
});

async function openDatabase(): Promise<OrdersTestDatabase> {
  const database = await createOrdersTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

function appFor(
  database: OrdersTestDatabase,
  role: "administration" | "sales" | "fulfillment" | null,
  now: () => number = () => 10_000,
) {
  if (role === null) {
    return createOrdersApp(database, { session: sessionFor(null), now });
  }
  const userId = role === "administration" ? "admin-1" : `${role}-1`;
  return createOrdersApp(database, {
    session: sessionFor(userId),
    lookup: membershipFor([role]),
    now,
  });
}

async function seeded(database: OrdersTestDatabase, options: { stock?: number; price?: number | null } = {}) {
  const catalog = await seedOrderCatalog(database, options);
  return catalog;
}

async function createViaHttp(
  app: ReturnType<typeof appFor>,
  catalog: SeededOrderCatalog,
  options: { key?: string; quantity?: number; customer?: Record<string, unknown>; headers?: Record<string, string> } = {},
) {
  const response = await app.request(listPath, {
    method: "POST",
    headers: options.headers ?? createHeaders(options.key),
    body: JSON.stringify(orderBody(catalog.presentationId, options.quantity, options.customer)),
  });
  return response;
}

async function countOrders(database: OrdersTestDatabase): Promise<number> {
  const result = await database.client.execute("SELECT COUNT(*) AS total FROM sales_order");
  return Number(result.rows[0]?.total ?? 0);
}

describe("orders API authorization", () => {
  it("returns 401 without a session across every order route group", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    const app = appFor(database, null);
    const requests = [
      app.request(listPath),
      app.request(listPath, {
        method: "POST",
        headers: createHeaders(),
        body: JSON.stringify(orderBody(catalog.presentationId)),
      }),
      app.request(orderPath(MISSING_ID)),
      app.request(reviewPath(MISSING_ID), { method: "POST" }),
      app.request(approvalPath(MISSING_ID), { method: "POST" }),
      app.request(rejectionPath(MISSING_ID), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ reason: "No verificable" }),
      }),
      app.request(cancellationPath(MISSING_ID), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ reason: "Cliente desistió" }),
      }),
      app.request(settingsPath),
      app.request(settingsPath, {
        method: "PUT",
        headers: jsonHeaders,
        body: JSON.stringify({ expiryHours: 2 }),
      }),
    ];
    const responses = await Promise.all(requests);
    for (const response of responses) {
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
    }
    expect(await countOrders(database)).toBe(0);
  });

  it("rejects fulfillment on every order route group", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    const admin = appFor(database, "administration");
    const created = await createViaHttp(admin, catalog);
    expect(created.status).toBe(201);
    const orderId = ((await created.json()) as { id: string }).id;
    const fulfillment = appFor(database, "fulfillment");
    const responses = await Promise.all([
      fulfillment.request(listPath),
      fulfillment.request(listPath, {
        method: "POST",
        headers: createHeaders(),
        body: JSON.stringify(orderBody(catalog.presentationId)),
      }),
      fulfillment.request(orderPath(orderId)),
      fulfillment.request(reviewPath(orderId), { method: "POST" }),
      fulfillment.request(approvalPath(orderId), { method: "POST" }),
      fulfillment.request(rejectionPath(orderId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ reason: "No verificable" }),
      }),
      fulfillment.request(cancellationPath(orderId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ reason: "Cliente desistió" }),
      }),
      fulfillment.request(settingsPath),
      fulfillment.request(settingsPath, {
        method: "PUT",
        headers: jsonHeaders,
        body: JSON.stringify({ expiryHours: 2 }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await countOrders(database)).toBe(1);
  });

  it("limits sales to orders:manage and rejects cancellation beyond awaiting payment", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    const sales = appFor(database, "sales");
    const created = await createViaHttp(sales, catalog);
    expect(created.status).toBe(201);
    const orderId = ((await created.json()) as { id: string }).id;
    expect((await sales.request(reviewPath(orderId), { method: "POST" })).status).toBe(200);

    expect((await sales.request(listPath)).status).toBe(200);
    expect((await sales.request(orderPath(orderId))).status).toBe(200);
    const denied = await Promise.all([
      sales.request(approvalPath(orderId), { method: "POST" }),
      sales.request(rejectionPath(orderId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ reason: "No verificable" }),
      }),
      sales.request(settingsPath),
      sales.request(settingsPath, {
        method: "PUT",
        headers: jsonHeaders,
        body: JSON.stringify({ expiryHours: 2 }),
      }),
    ]);
    for (const response of denied) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }

    const cancel = await sales.request(cancellationPath(orderId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ reason: "Cliente desistió" }),
    });
    expect(cancel.status).toBe(403);
    await expect(cancel.json()).resolves.toEqual({ message: "Permission denied" });
    const unchanged = await sales.request(orderPath(orderId));
    expect(unchanged.status).toBe(200);
    await expect(unchanged.json()).resolves.toMatchObject({
      status: "payment_review",
    });
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 1,
      available: 9,
    });
  });
});

describe("orders API creation and idempotency", () => {
  it("creates with 201, replays the same key and rejects a conflicting request", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    const sales = appFor(database, "sales");
    const key = randomUUID();

    const created = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(key),
      body: JSON.stringify(orderBody(catalog.presentationId, 2)),
    });
    expect(created.status).toBe(201);
    const body = (await created.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      status: "awaiting_payment",
      totalCentavos: 2_468,
      expiresAt: 10_000 + 24 * 3_600_000,
      remainingMs: null,
      customer: {
        kind: "guest",
        name: "Carlos Ruiz",
        phone: "3333-4444",
        taxIdType: "consumidor_final",
        taxId: null,
      },
      events: [
        {
          fromStatus: null,
          toStatus: "awaiting_payment",
          reason: null,
          createdAt: 10_000,
        },
      ],
    });
    expect(JSON.stringify(body)).not.toContain("actorId");
    expect(JSON.stringify(body)).not.toContain("cost");
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 2,
      available: 8,
    });

    const replay = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(key),
      body: JSON.stringify(orderBody(catalog.presentationId, 2)),
    });
    expect(replay.status).toBe(201);
    await expect(replay.json()).resolves.toEqual(body);
    expect(await countOrders(database)).toBe(1);
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 2,
      available: 8,
    });

    const conflict = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(key),
      body: JSON.stringify(orderBody(catalog.presentationId, 3)),
    });
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toEqual({
      message: "Idempotency key already used with a different request",
    });
    expect(await countOrders(database)).toBe(1);
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 2,
      available: 8,
    });
  });

  it("rejects strict body violations and missing or malformed idempotency keys", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    const sales = appFor(database, "sales");
    const valid = orderBody(catalog.presentationId);
    const cases: Array<{ headers?: Record<string, string>; body: unknown }> = [
      { headers: jsonHeaders, body: valid },
      { headers: { ...jsonHeaders, "Idempotency-Key": "not-a-uuid" }, body: valid },
      { headers: createHeaders(), body: { ...valid, actorId: "spoofed" } },
      { headers: createHeaders(), body: { ...valid, status: "confirmed" } },
      { headers: createHeaders(), body: { ...valid, totalCentavos: 1 } },
      {
        headers: createHeaders(),
        body: {
          ...valid,
          lines: [{ ...valid.lines[0], unitPriceCentavos: 1 }],
        },
      },
      {
        headers: createHeaders(),
        body: {
          ...valid,
          customer: { ...guestCustomer, extra: true },
        },
      },
      { headers: createHeaders(), body: { ...valid, lines: [] } },
      {
        headers: createHeaders(),
        body: {
          ...valid,
          lines: [
            { presentationId: catalog.presentationId, quantity: 1 },
            { presentationId: catalog.presentationId, quantity: 1 },
          ],
        },
      },
    ];
    for (const candidate of cases) {
      const response = await sales.request(listPath, {
        method: "POST",
        headers: candidate.headers,
        body: JSON.stringify(candidate.body),
      });
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ message: "Invalid request" });
    }
    expect(await countOrders(database)).toBe(0);
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 0,
      available: 10,
    });
  });
});

describe("orders API lifecycle, listing and settings", () => {
  it("runs create, review, reject, review, approve and administration cancellation with stock checked", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    const admin = appFor(database, "administration");
    const sales = appFor(database, "sales");
    const key = randomUUID();

    const createdResponse = await createViaHttp(sales, catalog, { key, quantity: 3 });
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as { id: string };
    const orderId = created.id;
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
      available: 7,
    });

    const review = await sales.request(reviewPath(orderId), { method: "POST" });
    expect(review.status).toBe(200);
    const reviewing = (await review.json()) as { status: string; remainingMs: number };
    expect(reviewing).toMatchObject({ status: "payment_review", expiresAt: null });
    expect(reviewing.remainingMs).toBeGreaterThan(0);

    const rejected = await admin.request(rejectionPath(orderId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ reason: "  Comprobante ilegible  " }),
    });
    expect(rejected.status).toBe(200);
    await expect(rejected.json()).resolves.toMatchObject({
      status: "awaiting_payment",
      remainingMs: null,
      events: [
        { fromStatus: null, toStatus: "awaiting_payment", reason: null },
        { fromStatus: "awaiting_payment", toStatus: "payment_review", reason: null },
        {
          fromStatus: "payment_review",
          toStatus: "awaiting_payment",
          reason: "Comprobante ilegible",
        },
      ],
    });

    expect((await sales.request(reviewPath(orderId), { method: "POST" })).status).toBe(200);
    const approved = await admin.request(approvalPath(orderId), { method: "POST" });
    expect(approved.status).toBe(200);
    const confirmed = (await approved.json()) as {
      status: string;
      events: Array<Record<string, unknown>>;
    };
    expect(confirmed.status).toBe("confirmed");
    expect(confirmed.events.map((event) => event.toStatus)).toEqual([
      "awaiting_payment",
      "payment_review",
      "awaiting_payment",
      "payment_review",
      "confirmed",
    ]);
    expect(confirmed.events.every((event) => !("actorId" in event))).toBe(true);
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 3,
      available: 7,
    });

    const cancelled = await admin.request(cancellationPath(orderId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ reason: "  Devolución total  " }),
    });
    expect(cancelled.status).toBe(200);
    await expect(cancelled.json()).resolves.toMatchObject({
      status: "cancelled",
      events: [
        {},
        {},
        {},
        {},
        {},
        {
          fromStatus: "confirmed",
          toStatus: "cancelled",
          reason: "Devolución total",
        },
      ],
    });
    await expect(readOrderStock(database, catalog.presentationId)).resolves.toEqual({
      onHand: 10,
      reserved: 0,
      available: 10,
    });
    const actors = await database.client.execute(
      "SELECT actor_id FROM sales_order_event ORDER BY position",
    );
    expect(actors.rows.map((row) => row.actor_id)).toEqual([
      "sales-1",
      "sales-1",
      "admin-1",
      "sales-1",
      "admin-1",
      "admin-1",
    ]);
    const stockMovement = await database.client.execute({
      sql: "SELECT kind, order_id, actor_id, reason FROM inventory_stock_movement WHERE kind = 'reservation_release'",
      args: [],
    });
    expect(stockMovement.rows).toEqual([
      {
        kind: "reservation_release",
        order_id: orderId,
        actor_id: "admin-1",
        reason: "Devolución total",
      },
    ]);
  });

  it("filters by status, lists newest first and reads and changes settings", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database);
    let clock = 10_000;
    const now = () => clock;
    const admin = appFor(database, "administration", now);
    const sales = appFor(database, "sales", now);
    const first = await createViaHttp(sales, catalog, { quantity: 1 });
    clock = 11_000;
    const second = await createViaHttp(sales, catalog, { quantity: 1 });
    clock = 12_000;
    const third = await createViaHttp(sales, catalog, { quantity: 1 });
    const firstId = ((await first.json()) as { id: string }).id;
    const secondId = ((await second.json()) as { id: string }).id;
    const thirdId = ((await third.json()) as { id: string }).id;

    expect((await admin.request(reviewPath(secondId), { method: "POST" })).status).toBe(200);
    expect((await admin.request(approvalPath(secondId), { method: "POST" })).status).toBe(200);

    const confirmed = await admin.request(`${listPath}?status=confirmed`);
    expect(confirmed.status).toBe(200);
    await expect(confirmed.json()).resolves.toMatchObject([{ id: secondId, status: "confirmed" }]);

    const awaiting = await admin.request(`${listPath}?status=awaiting_payment&limit=2`);
    expect(awaiting.status).toBe(200);
    const awaitingBody = (await awaiting.json()) as Array<{ id: string }>;
    expect(awaitingBody.map((order) => order.id)).toEqual([thirdId, firstId]);

    const paged = await admin.request(`${listPath}?limit=1&after=${thirdId}`);
    await expect(paged.json()).resolves.toMatchObject([{ id: secondId }]);
    expect((await admin.request(`${listPath}?status=paid`)).status).toBe(400);

    const initialSettings = await admin.request(settingsPath);
    expect(initialSettings.status).toBe(200);
    await expect(initialSettings.json()).resolves.toEqual({ expiryHours: 24 });

    const invalidSettings = await admin.request(settingsPath, {
      method: "PUT",
      headers: jsonHeaders,
      body: JSON.stringify({ expiryHours: 0 }),
    });
    expect(invalidSettings.status).toBe(400);
    const strictSettings = await admin.request(settingsPath, {
      method: "PUT",
      headers: jsonHeaders,
      body: JSON.stringify({ expiryHours: 2, actorId: "spoofed" }),
    });
    expect(strictSettings.status).toBe(400);

    const updated = await admin.request(settingsPath, {
      method: "PUT",
      headers: jsonHeaders,
      body: JSON.stringify({ expiryHours: 2 }),
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toEqual({ expiryHours: 2 });
    await expect((await admin.request(settingsPath)).json()).resolves.toEqual({ expiryHours: 2 });

    const later = await createViaHttp(sales, catalog);
    expect(later.status).toBe(201);
    await expect(later.json()).resolves.toMatchObject({
      expiresAt: clock + 2 * 3_600_000,
    });
  });

  it("maps domain failures to status codes and never leaks customer data", async () => {
    const database = await openDatabase();
    const catalog = await seeded(database, { stock: 1 });
    const expiringCatalog = await seeded(database, { stock: 5 });
    const missingPrice = await seeded(database, { price: null, stock: 2 });
    const archivedCatalog = await seeded(database, { stock: 2 });
    await archivePresentation(database.db, {
      presentationId: archivedCatalog.presentationId,
      now: 9_000,
    });
    const { customerId, addressId } = await seedOrderCustomer(database);
    const admin = appFor(database, "administration");
    const sales = appFor(database, "sales");
    const secretCustomer = {
      kind: "guest",
      name: "Cliente Secreto Único",
      phone: "7777-8888",
      addressLine: "Calle Confidencial 123",
    };

    const insufficient = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify(orderBody(catalog.presentationId, 2, secretCustomer)),
    });
    expect(insufficient.status).toBe(409);
    const insufficientBody = await insufficient.json();
    expect(insufficientBody).toEqual({
      message: "Available stock cannot cover the order line",
    });
    expect(JSON.stringify(insufficientBody)).not.toMatch(/Cliente Secreto|7777-8888|Calle Confidencial/);

    const noPrice = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify(orderBody(missingPrice.presentationId, 1, secretCustomer)),
    });
    expect(noPrice.status).toBe(409);
    await expect(noPrice.json()).resolves.toEqual({
      message: "Catalog presentation has no selling price",
    });

    const archived = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify(orderBody(archivedCatalog.presentationId, 1, secretCustomer)),
    });
    expect(archived.status).toBe(409);
    await expect(archived.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });

    const unknownPresentation = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify(orderBody(MISSING_ID, 1, secretCustomer)),
    });
    expect(unknownPresentation.status).toBe(404);
    await expect(unknownPresentation.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });

    const unknownCustomer = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify(
        orderBody(catalog.presentationId, 1, {
          kind: "registered",
          customerId: MISSING_ID,
          addressId,
        }),
      ),
    });
    expect(unknownCustomer.status).toBe(404);
    await expect(unknownCustomer.json()).resolves.toEqual({ message: "Customer not found" });

    const unknownAddress = await sales.request(listPath, {
      method: "POST",
      headers: createHeaders(),
      body: JSON.stringify(
        orderBody(catalog.presentationId, 1, {
          kind: "registered",
          customerId,
          addressId: MISSING_ID,
        }),
      ),
    });
    expect(unknownAddress.status).toBe(404);
    await expect(unknownAddress.json()).resolves.toEqual({
      message: "Customer delivery address not found",
    });

    const unknownOrder = await admin.request(orderPath(MISSING_ID));
    expect(unknownOrder.status).toBe(404);
    await expect(unknownOrder.json()).resolves.toEqual({ message: "Order not found" });

    const created = await createViaHttp(sales, catalog);
    expect(created.status).toBe(201);
    const orderId = ((await created.json()) as { id: string }).id;
    const conflict = await admin.request(approvalPath(orderId), { method: "POST" });
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toEqual({
      message: "Order state does not allow this operation",
    });

    const strictRejection = await admin.request(rejectionPath(orderId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ reason: "Motivo válido", actorId: "spoofed" }),
    });
    expect(strictRejection.status).toBe(400);
    const strictCancellation = await admin.request(cancellationPath(orderId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ reason: "Motivo válido", status: "cancelled" }),
    });
    expect(strictCancellation.status).toBe(400);

    let clock = 10_000;
    const expiring = appFor(database, "sales", () => clock);
    const expiringOrder = await createViaHttp(expiring, expiringCatalog);
    expect(expiringOrder.status).toBe(201);
    const expiringId = ((await expiringOrder.json()) as { id: string }).id;
    clock = 10_000 + 24 * 3_600_000;
    const expired = await expiring.request(reviewPath(expiringId), { method: "POST" });
    expect(expired.status).toBe(409);
    await expect(expired.json()).resolves.toEqual({ message: "Order deadline has passed" });
  });
});
