import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { addPresentation, addVariant, createProduct } from "../../../packages/db/src/catalog/catalog";
import {
  InventoryError,
  getInventoryStock,
  getPresentationStock,
  isInventoryError,
  listInventoryMovements,
  listInventoryStock,
  recordStockMovement,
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

async function seedPresentation(database: InventoryTestDatabase): Promise<string> {
  const product = await createProduct(database.db, {
    name: "Globo plateado tamaño #5",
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
  return presentation.id;
}

const movement = (presentationId: string, quantity = 1) => ({
  presentationId,
  idempotencyKey: randomUUID(),
  kind: "receipt" as const,
  quantity,
  now: 2_000,
});

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("inventory write transaction contract", () => {
  it("fails closed on disabled foreign keys and remote databases and maps lock conflicts", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await database.client.execute("PRAGMA foreign_keys = OFF");
    await expectCode(recordStockMovement(database.db, movement(presentationId)), "FOREIGN_KEYS_DISABLED");

    const remote = { $client: { protocol: "http" } } as unknown as Parameters<
      typeof recordStockMovement
    >[0];
    await expectCode(recordStockMovement(remote, movement(presentationId)), "INVALID_DATABASE_PATH");
    await expectCode(getInventoryStock(remote, MISSING_ID), "INVALID_DATABASE_PATH");
    await expectCode(getPresentationStock(remote, MISSING_ID), "INVALID_DATABASE_PATH");
    await expectCode(listInventoryStock(remote), "INVALID_DATABASE_PATH");
    await expectCode(listInventoryMovements(remote, MISSING_ID), "INVALID_DATABASE_PATH");

    const blocked = await openDatabase();
    const blockedPresentationId = await seedPresentation(blocked);
    const blocker = blocked.open(1);
    const blockerTransaction = await blocker.transaction();
    try {
      await expectCode(
        recordStockMovement(blocked.db, movement(blockedPresentationId)),
        "CONCURRENCY_CONFLICT",
      );
    } finally {
      await blockerTransaction.rollback();
      blocker.close();
    }
    await expect(getPresentationStock(blocked.db, blockedPresentationId)).resolves.toEqual({
      presentationId: blockedPresentationId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
  });

  it("rolls back failures, releases the queue and preserves the original failure after automatic rollback", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await database.client.execute(
      "CREATE TRIGGER inventory_movement_rollback BEFORE INSERT ON inventory_stock_movement WHEN NEW.quantity = 999 BEGIN SELECT RAISE(ROLLBACK, 'synthetic transaction rollback'); END",
    );
    await expectCode(recordStockMovement(database.db, movement(presentationId, 999)), "PERSISTENCE_FAILED");
    await expect(getPresentationStock(database.db, presentationId)).resolves.toMatchObject({
      onHand: 0,
      reserved: 0,
    });

    const accepted = await recordStockMovement(database.db, movement(presentationId, 3));
    expect(accepted).toMatchObject({ quantity: 3, actorId: null, createdAt: 2_000 });
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 3,
      reserved: 0,
      available: 3,
    });

    const restricted = await openDatabase();
    const restrictedPresentationId = await seedPresentation(restricted);
    await restricted.client.execute(
      "CREATE TRIGGER inventory_movement_locked BEFORE INSERT ON inventory_stock_movement WHEN NEW.quantity = 777 BEGIN SELECT RAISE(ABORT, 'database is locked'); END",
    );
    await expectCode(
      recordStockMovement(restricted.db, movement(restrictedPresentationId, 777)),
      "CONCURRENCY_CONFLICT",
    );
    await expect(getPresentationStock(restricted.db, restrictedPresentationId)).resolves.toMatchObject({
      onHand: 0,
      reserved: 0,
    });

    const unique = await openDatabase();
    const uniquePresentationId = await seedPresentation(unique);
    await unique.client.execute(
      "CREATE TRIGGER inventory_idempotency_unique BEFORE INSERT ON inventory_movement_idempotency BEGIN SELECT RAISE(ABORT, 'UNIQUE constraint failed: inventory_movement_idempotency.idempotency_key'); END",
    );
    await expectCode(
      recordStockMovement(unique.db, movement(uniquePresentationId, 4)),
      "PERSISTENCE_FAILED",
    );
    await expect(getPresentationStock(unique.db, uniquePresentationId)).resolves.toMatchObject({
      onHand: 0,
      reserved: 0,
    });
    const afterFailure = await unique.client.execute(
      "SELECT COUNT(*) AS total FROM inventory_stock_movement",
    );
    expect(Number(afterFailure.rows[0]?.total ?? 0)).toBe(0);
  });
});
