import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  archivePresentation,
  archiveProduct,
  archiveVariant,
  unarchivePresentation,
  unarchiveProduct,
  unarchiveVariant,
} from "../../../packages/db/src/catalog/catalog";
import {
  createInventoryApp,
  createSeededInventory,
  membershipFor,
  sessionFor,
  type SeededInventory,
} from "./helpers/inventory-app";
import {
  disposeInventoryDatabases,
  type InventoryTestDatabase,
} from "./helpers/inventory";
import type { StaffLookup } from "../../server/src/lib/staff-authorization";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const stockPath = (id: string) => `/api/inventory/presentations/${id}/stock`;
const movementsPath = (id: string) => `/api/inventory/presentations/${id}/movements`;
const headers = { "content-type": "application/json" };
const movementHeaders = () => ({ ...headers, "Idempotency-Key": randomUUID() });
const movementHeadersWithKey = (key: string) => ({ ...headers, "Idempotency-Key": key });

const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

function stockRow(
  seeded: SeededInventory,
  totals: { onHand: number; reserved: number; available: number },
  overrides: Record<string, unknown> = {},
) {
  return {
    presentationId: seeded.presentationId,
    ...totals,
    productId: seeded.productId,
    productName: "Globo plateado tamaño #5",
    variantId: seeded.variantId,
    variantAttributes: [
      { name: "Talla", value: "#5" },
      { name: "Color", value: "plateado" },
      { name: "Diseño", value: "liso" },
      { name: "Material", value: "látex" },
    ],
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    archivedAt: null,
    variantArchivedAt: null,
    productArchivedAt: null,
    ...overrides,
  };
}

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

async function seedInventory(): Promise<SeededInventory> {
  const seeded = await createSeededInventory();
  databases.push(seeded.database);
  roots.push(seeded.database.root);
  return seeded;
}

async function countMovements(database: InventoryTestDatabase): Promise<number> {
  const result = await database.client.execute("SELECT COUNT(*) AS total FROM inventory_stock_movement");
  return Number(result.rows[0]?.total ?? 0);
}

describe("inventory API authorization", () => {
  it("returns 401 without a session on reads and movements", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, { session: sessionFor(null) });
    const responses = await Promise.all([
      app.request(stockPath(seeded.presentationId)),
      app.request(movementsPath(seeded.presentationId), {
        method: "POST",
        headers: movementHeaders(),
        body: JSON.stringify({ kind: "receipt", quantity: 1 }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
    }
    expect(await countMovements(seeded.database)).toBe(0);
  });

  it("lets sales read stock but rejects movement recording", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const stock = await app.request(stockPath(seeded.presentationId));
    expect(stock.status).toBe(200);
    await expect(stock.json()).resolves.toEqual(
      stockRow(seeded, { onHand: 0, reserved: 0, available: 0 }),
    );

    const movement = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 5 }),
    });
    expect(movement.status).toBe(403);
    await expect(movement.json()).resolves.toEqual({ message: "Permission denied" });
    expect(await countMovements(seeded.database)).toBe(0);
  });

  it("rejects fulfillment on stock reads and movements", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const responses = await Promise.all([
      app.request(stockPath(seeded.presentationId)),
      app.request(movementsPath(seeded.presentationId), {
        method: "POST",
        headers: movementHeaders(),
        body: JSON.stringify({ kind: "receipt", quantity: 5 }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await countMovements(seeded.database)).toBe(0);
  });

  it("returns 403 when membership lookup fails", async () => {
    const seeded = await seedInventory();
    const failingLookup: StaffLookup = async () => {
      throw new Error("staff store unavailable");
    };
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: failingLookup,
    });
    expect((await app.request(stockPath(seeded.presentationId))).status).toBe(403);
  });
});

describe("inventory API administration flows", () => {
  it("records receipt, reservation and release with exact totals and the session actor", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });

    const receipt = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 10 }),
    });
    expect(receipt.status).toBe(201);
    const receiptBody = (await receipt.json()) as Record<string, unknown>;
    expect(receiptBody).toMatchObject({
      presentationId: seeded.presentationId,
      kind: "receipt",
      direction: null,
      quantity: 10,
      reason: null,
      actorId: "admin-1",
    });
    expect(typeof receiptBody.id).toBe("string");
    expect(typeof receiptBody.createdAt).toBe("number");

    const afterReceipt = await app.request(stockPath(seeded.presentationId));
    expect(afterReceipt.status).toBe(200);
    await expect(afterReceipt.json()).resolves.toEqual(
      stockRow(seeded, { onHand: 10, reserved: 0, available: 10 }),
    );

    const reservation = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({
        kind: "reservation",
        quantity: 4,
        reason: "pedido WhatsApp",
        actorId: "spoofed",
      }),
    });
    expect(reservation.status).toBe(201);
    await expect(reservation.json()).resolves.toMatchObject({
      kind: "reservation",
      quantity: 4,
      reason: "pedido WhatsApp",
      actorId: "admin-1",
    });

    const afterReservation = await app.request(stockPath(seeded.presentationId));
    const reservedStock = (await afterReservation.json()) as Record<string, unknown>;
    expect(reservedStock).toEqual(
      stockRow(seeded, { onHand: 10, reserved: 4, available: 6 }),
    );
    expect(JSON.stringify(reservedStock)).not.toContain("cost");

    const release = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "reservation_release", quantity: 2 }),
    });
    expect(release.status).toBe(201);
    await expect(release.json()).resolves.toMatchObject({
      kind: "reservation_release",
      quantity: 2,
      actorId: "admin-1",
    });

    const afterRelease = await app.request(stockPath(seeded.presentationId));
    await expect(afterRelease.json()).resolves.toEqual(
      stockRow(seeded, { onHand: 10, reserved: 2, available: 8 }),
    );

    const actors = await seeded.database.client.execute(
      "SELECT actor_id FROM inventory_stock_movement ORDER BY actor_id",
    );
    expect(actors.rows.map((row) => row.actor_id)).toEqual(["admin-1", "admin-1", "admin-1"]);
  });

  it("returns 409 for over-reservation and leaves stock unchanged", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const receipt = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 5 }),
    });
    expect(receipt.status).toBe(201);

    const overReservation = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "reservation", quantity: 6 }),
    });
    expect(overReservation.status).toBe(409);
    await expect(overReservation.json()).resolves.toEqual({
      message: "Available stock cannot cover the reservation",
    });
    const stock = await app.request(stockPath(seeded.presentationId));
    await expect(stock.json()).resolves.toEqual(
      stockRow(seeded, { onHand: 5, reserved: 0, available: 5 }),
    );
    expect(await countMovements(seeded.database)).toBe(1);
  });

  it("returns 400 when an adjustment lacks a reason and leaves stock unchanged", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const receipt = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 5 }),
    });
    expect(receipt.status).toBe(201);

    const invalidAdjustment = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "adjustment", direction: "decrease", quantity: 2 }),
    });
    expect(invalidAdjustment.status).toBe(400);
    expect(invalidAdjustment.headers.get("content-type")).toContain("application/json");
    await expect(invalidAdjustment.json()).resolves.toEqual({ message: "Invalid request" });
    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockRow(seeded, { onHand: 5, reserved: 0, available: 5 }),
    );
    expect(await countMovements(seeded.database)).toBe(1);

    const adjustment = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({
        kind: "adjustment",
        direction: "decrease",
        quantity: 2,
        reason: "merma",
      }),
    });
    expect(adjustment.status).toBe(201);
    await expect(adjustment.json()).resolves.toMatchObject({
      kind: "adjustment",
      direction: "decrease",
      quantity: 2,
      reason: "merma",
      actorId: "admin-1",
    });
    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockRow(seeded, { onHand: 3, reserved: 0, available: 3 }),
    );
  });

  it("replays the same Idempotency-Key and payload with the original movement and unchanged stock", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const key = randomUUID();
    const body = JSON.stringify({ kind: "receipt", quantity: 10 });
    const first = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body,
    });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const stockAfterFirst = await (await app.request(stockPath(seeded.presentationId))).json();
    const countAfterFirst = await countMovements(seeded.database);

    const replay = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body,
    });
    expect(replay.status).toBe(201);
    await expect(replay.json()).resolves.toEqual(firstBody);
    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockAfterFirst,
    );
    expect(await countMovements(seeded.database)).toBe(countAfterFirst);
  });

  it("returns 409 when an Idempotency-Key is reused with a different payload", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const key = randomUUID();
    const first = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body: JSON.stringify({ kind: "receipt", quantity: 10 }),
    });
    expect(first.status).toBe(201);
    const conflict = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body: JSON.stringify({ kind: "receipt", quantity: 11 }),
    });
    expect(conflict.status).toBe(409);
    await expect(conflict.json()).resolves.toEqual({
      message: "Idempotency key already used with a different request",
    });
    expect(await countMovements(seeded.database)).toBe(1);
    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockRow(seeded, { onHand: 10, reserved: 0, available: 10 }),
    );
  });

  it("returns 400 with the error contract when the Idempotency-Key is missing or invalid", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const body = JSON.stringify({ kind: "receipt", quantity: 5 });
    const missing = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers,
      body,
    });
    expect(missing.status).toBe(400);
    await expect(missing.json()).resolves.toEqual({ message: "Invalid request" });

    const invalid = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey("not-a-uuid"),
      body,
    });
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toEqual({ message: "Invalid request" });
    expect(await countMovements(seeded.database)).toBe(0);
  });

  it("creates exactly one movement for concurrent duplicate submissions with the same key", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const key = randomUUID();
    const body = JSON.stringify({ kind: "receipt", quantity: 6 });
    const responses = await Promise.all([
      app.request(movementsPath(seeded.presentationId), {
        method: "POST",
        headers: movementHeadersWithKey(key),
        body,
      }),
      app.request(movementsPath(seeded.presentationId), {
        method: "POST",
        headers: movementHeadersWithKey(key),
        body,
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(201);
    }
    const payloads = await Promise.all(responses.map((response) => response.json()));
    expect(payloads[1]).toEqual(payloads[0]);
    expect(await countMovements(seeded.database)).toBe(1);
    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockRow(seeded, { onHand: 6, reserved: 0, available: 6 }),
    );
  });

  it("accepts lowercase and mixed-case Idempotency-Key headers", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const body = JSON.stringify({ kind: "receipt", quantity: 1 });
    const lower = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": randomUUID() },
      body,
    });
    expect(lower.status).toBe(201);
    const mixed = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: { "content-type": "application/json", "Idempotency-Key": randomUUID() },
      body,
    });
    expect(mixed.status).toBe(201);
    expect(await countMovements(seeded.database)).toBe(2);
  });

  it("normalizes uppercase Idempotency-Key values and replays them in lowercase", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const key = randomUUID().toUpperCase();
    const body = JSON.stringify({ kind: "receipt", quantity: 4 });
    const first = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body,
    });
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const replay = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key.toLowerCase()),
      body,
    });
    expect(replay.status).toBe(201);
    await expect(replay.json()).resolves.toEqual(firstBody);
    expect(await countMovements(seeded.database)).toBe(1);
  });

  it("returns 404 for an unknown presentation on reads and movements", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const stock = await app.request(stockPath(MISSING_ID));
    expect(stock.status).toBe(404);
    await expect(stock.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });

    const movement = await app.request(movementsPath(MISSING_ID), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 1 }),
    });
    expect(movement.status).toBe(404);
    await expect(movement.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });
    expect(await countMovements(seeded.database)).toBe(0);
  });

  it("fails safely with 500 when inventory dependencies are unavailable", async () => {
    const seeded = await seedInventory();
    const { createApp } = await import("../../server/src/app");
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: sessionFor("admin-1"),
      },
      getStaffMembership: vi.fn(membershipFor(["administration"])),
    });
    expect((await app.request(stockPath(seeded.presentationId))).status).toBe(500);
    const movement = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 1 }),
    });
    expect(movement.status).toBe(500);
    expect(await countMovements(seeded.database)).toBe(0);
  });
});

describe("inventory API archived presentations", () => {
  it("rejects new movements on an archived presentation while stock reads and history remain", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const receipt = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 10 }),
    });
    expect(receipt.status).toBe(201);
    await archivePresentation(seeded.database.db, {
      presentationId: seeded.presentationId,
      now: 5_000,
    });

    const rejected = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 5 }),
    });
    expect(rejected.status).toBe(409);
    await expect(rejected.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });

    const stock = await app.request(stockPath(seeded.presentationId));
    expect(stock.status).toBe(200);
    await expect(stock.json()).resolves.toEqual(
      stockRow(seeded, { onHand: 10, reserved: 0, available: 10 }, { archivedAt: 5_000 }),
    );
    expect(await countMovements(seeded.database)).toBe(1);
  });

  it("keeps a child effectively archived after unarchiving it under an archived ancestor until the ancestor is unarchived", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    await archivePresentation(seeded.database.db, {
      presentationId: seeded.presentationId,
      now: 5_000,
    });
    await archiveVariant(seeded.database.db, { variantId: seeded.variantId, now: 6_000 });
    await unarchivePresentation(seeded.database.db, {
      presentationId: seeded.presentationId,
      now: 7_000,
    });

    const rejected = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 1 }),
    });
    expect(rejected.status).toBe(409);
    await expect(rejected.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });

    await unarchiveVariant(seeded.database.db, { variantId: seeded.variantId, now: 8_000 });
    const accepted = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 1 }),
    });
    expect(accepted.status).toBe(201);
    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockRow(seeded, { onHand: 1, reserved: 0, available: 1 }),
    );
    expect(await countMovements(seeded.database)).toBe(1);
  });

  it("keeps an explicitly archived child effectively archived after unarchiving its archived product", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    await archiveProduct(seeded.database.db, { productId: seeded.productId, now: 5_000 });
    await archivePresentation(seeded.database.db, {
      presentationId: seeded.presentationId,
      now: 6_000,
    });
    await unarchiveProduct(seeded.database.db, { productId: seeded.productId, now: 7_000 });

    const rejected = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 1 }),
    });
    expect(rejected.status).toBe(409);
    await expect(rejected.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });
    expect(await countMovements(seeded.database)).toBe(0);

    await unarchivePresentation(seeded.database.db, {
      presentationId: seeded.presentationId,
      now: 8_000,
    });
    const accepted = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 1 }),
    });
    expect(accepted.status).toBe(201);
    expect(await countMovements(seeded.database)).toBe(1);
  });

  it("rejects new movements when an ancestor is archived and replays accepted keys unchanged", async () => {
    const seeded = await seedInventory();
    const app = createInventoryApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const key = randomUUID();
    const body = JSON.stringify({ kind: "receipt", quantity: 10 });
    const first = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body,
    });
    expect(first.status).toBe(201);
    const firstBody = await first.json();

    await archiveVariant(seeded.database.db, { variantId: seeded.variantId, now: 5_000 });
    const variantArchived = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "receipt", quantity: 3 }),
    });
    expect(variantArchived.status).toBe(409);
    await expect(variantArchived.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });

    const replay = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeadersWithKey(key),
      body,
    });
    expect(replay.status).toBe(201);
    await expect(replay.json()).resolves.toEqual(firstBody);

    await unarchiveVariant(seeded.database.db, { variantId: seeded.variantId, now: 6_000 });
    await archiveProduct(seeded.database.db, { productId: seeded.productId, now: 7_000 });
    const productArchived = await app.request(movementsPath(seeded.presentationId), {
      method: "POST",
      headers: movementHeaders(),
      body: JSON.stringify({ kind: "reservation", quantity: 1 }),
    });
    expect(productArchived.status).toBe(409);
    await expect(productArchived.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });

    await expect((await app.request(stockPath(seeded.presentationId))).json()).resolves.toEqual(
      stockRow(seeded, { onHand: 10, reserved: 0, available: 10 }, { productArchivedAt: 7_000 }),
    );
    expect(await countMovements(seeded.database)).toBe(1);
  });
});
