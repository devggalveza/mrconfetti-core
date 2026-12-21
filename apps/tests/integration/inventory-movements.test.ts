import { afterEach, describe, expect, it } from "vitest";

import { addPresentation, addVariant, createProduct } from "../../../packages/db/src/catalog/catalog";
import {
  InventoryError,
  getPresentationStock,
  isInventoryError,
  recordStockMovement,
  type InventoryClient,
  type InventoryErrorCode,
} from "../../../packages/db/src/inventory/inventory";
import {
  createInventoryTestDatabase,
  disposeInventoryDatabases,
  type InventoryTestDatabase,
} from "./helpers/inventory";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<InventoryTestDatabase> => {
  const database = await createInventoryTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

const expectCode = async (action: Promise<unknown>, code: InventoryErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(InventoryError);
  expect(isInventoryError(caught)).toBe(true);
  expect((caught as InventoryError).code).toBe(code);
};

const seedPresentation = async (client: InventoryClient): Promise<string> => {
  const product = await createProduct(client, { name: "Globo plateado tamaño #5", now: 1_000 });
  const variant = await addVariant(client, {
    productId: product.id,
    size: "#5",
    color: "plateado",
    now: 1_100,
  });
  const presentation = await addPresentation(client, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: 1_200,
  });
  return presentation.id;
};

const countMovements = async (client: InventoryClient, presentationId: string): Promise<number> => {
  const result = await client.execute({
    sql: "SELECT COUNT(*) AS total FROM inventory_stock_movement WHERE presentation_id = ?",
    args: [presentationId],
  });
  return Number(result.rows[0]?.total ?? 0);
};

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("inventory stock movement ledger", () => {
  it("records receipt, reservation and release and derives on-hand, reserved and available", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database.client);

    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });

    const receipt = await recordStockMovement(database.client, {
      presentationId,
      kind: "receipt",
      quantity: 10,
      actorId: "  vendedor-1  ",
      now: 2_000,
    });
    expect(receipt).toMatchObject({
      presentationId,
      kind: "receipt",
      direction: null,
      quantity: 10,
      reason: null,
      actorId: "vendedor-1",
      createdAt: 2_000,
    });

    const reservation = await recordStockMovement(database.client, {
      presentationId,
      kind: "reservation",
      quantity: 4,
      now: 2_100,
    });
    expect(reservation).toMatchObject({ kind: "reservation", quantity: 4, direction: null });

    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 4,
      available: 6,
    });

    const release = await recordStockMovement(database.client, {
      presentationId,
      kind: "reservation_release",
      quantity: 1,
      now: 2_200,
    });
    expect(release).toMatchObject({ kind: "reservation_release", quantity: 1 });

    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 3,
      available: 7,
    });
    await expect(countMovements(database.client, presentationId)).resolves.toBe(3);
  });

  it("shares stock across channels so any reservation reduces availability for everyone", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database.client);
    await recordStockMovement(database.client, {
      presentationId,
      kind: "receipt",
      quantity: 100,
      now: 2_000,
    });
    await recordStockMovement(database.client, {
      presentationId,
      kind: "reservation",
      quantity: 60,
      reason: "pedido WhatsApp",
      now: 2_100,
    });

    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 100,
      reserved: 60,
      available: 40,
    });
    await expectCode(
      recordStockMovement(database.client, {
        presentationId,
        kind: "reservation",
        quantity: 41,
        reason: "pedido tienda",
        now: 2_200,
      }),
      "INSUFFICIENT_AVAILABLE",
    );
    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 100,
      reserved: 60,
      available: 40,
    });
    await expect(countMovements(database.client, presentationId)).resolves.toBe(2);

    await recordStockMovement(database.client, {
      presentationId,
      kind: "reservation",
      quantity: 40,
      reason: "pedido tienda",
      now: 2_300,
    });
    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 100,
      reserved: 100,
      available: 0,
    });
    await expectCode(
      recordStockMovement(database.client, {
        presentationId,
        kind: "reservation",
        quantity: 1,
        now: 2_400,
      }),
      "INSUFFICIENT_AVAILABLE",
    );
  });

  it("applies signed adjustments with a required reason and blocks going below reserved", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database.client);
    await recordStockMovement(database.client, {
      presentationId,
      kind: "receipt",
      quantity: 10,
      now: 2_000,
    });
    await recordStockMovement(database.client, {
      presentationId,
      kind: "reservation",
      quantity: 6,
      now: 2_100,
    });

    await expectCode(
      recordStockMovement(database.client, {
        presentationId,
        kind: "adjustment",
        direction: "decrease",
        quantity: 5,
        reason: "merma",
        now: 2_200,
      }),
      "ADJUSTMENT_BELOW_RESERVED",
    );
    await expectCode(
      recordStockMovement(database.client, {
        presentationId,
        kind: "reservation_release",
        quantity: 7,
        now: 2_250,
      }),
      "RELEASE_EXCEEDS_RESERVED",
    );
    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 6,
      available: 4,
    });
    await expect(countMovements(database.client, presentationId)).resolves.toBe(2);

    const decrease = await recordStockMovement(database.client, {
      presentationId,
      kind: "adjustment",
      direction: "decrease",
      quantity: 4,
      reason: "  merma  ",
      now: 2_300,
    });
    expect(decrease).toMatchObject({ kind: "adjustment", direction: "decrease", reason: "merma" });
    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 6,
      reserved: 6,
      available: 0,
    });

    const increase = await recordStockMovement(database.client, {
      presentationId,
      kind: "adjustment",
      direction: "increase",
      quantity: 3,
      reason: "reingreso",
      now: 2_400,
    });
    expect(increase).toMatchObject({ direction: "increase", quantity: 3 });
    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 9,
      reserved: 6,
      available: 3,
    });
  });

  it("rejects invalid input and unknown presentations without changing the ledger or derived stock", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database.client);
    await recordStockMovement(database.client, {
      presentationId,
      kind: "receipt",
      quantity: 5,
      now: 2_000,
    });
    const before = await getPresentationStock(database.client, presentationId);
    const beforeCount = await countMovements(database.client, presentationId);

    await expectCode(
      recordStockMovement(database.client, { presentationId: MISSING_ID, kind: "receipt", quantity: 1 }),
      "PRESENTATION_NOT_FOUND",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId: MISSING_ID, kind: "reservation", quantity: 1 }),
      "PRESENTATION_NOT_FOUND",
    );
    await expectCode(
      recordStockMovement(database.client, {
        presentationId: MISSING_ID,
        kind: "adjustment",
        direction: "increase",
        quantity: 1,
        reason: "conteo",
      }),
      "PRESENTATION_NOT_FOUND",
    );
    await expect(getPresentationStock(database.client, MISSING_ID)).rejects.toMatchObject({
      code: "PRESENTATION_NOT_FOUND",
    });

    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "receipt", quantity: 0 }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "receipt", quantity: -3 }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "receipt", quantity: 1.5 }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId: "not-a-uuid", kind: "receipt", quantity: 1 }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "sale" as never, quantity: 1 }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "receipt", quantity: 1, actorId: "   " }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "receipt", quantity: 1, now: -1 }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, { presentationId, kind: "adjustment", direction: "decrease", quantity: 1 } as never),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, {
        presentationId,
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
        reason: "   ",
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.client, {
        presentationId,
        kind: "adjustment",
        quantity: 1,
        reason: "merma",
      } as never),
      "INVALID_INPUT",
    );

    await expect(getPresentationStock(database.client, presentationId)).resolves.toEqual(before);
    await expect(countMovements(database.client, presentationId)).resolves.toBe(beforeCount);
  });
});
