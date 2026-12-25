import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  createProduct,
} from "../../../packages/db/src/catalog/catalog";
import {
  InventoryError,
  getPresentationStock,
  isInventoryError,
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
const movementKey = () => randomUUID();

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

const seedPresentation = async (database: InventoryTestDatabase): Promise<string> => {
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
};

const countMovements = async (client: InventoryTestDatabase["client"], presentationId: string): Promise<number> => {
  const result = await client.execute({
    sql: "SELECT COUNT(*) AS total FROM inventory_stock_movement WHERE presentation_id = ?",
    args: [presentationId],
  });
  return Number(result.rows[0]?.total ?? 0);
};

const countIdempotency = async (client: InventoryTestDatabase["client"]): Promise<number> => {
  const result = await client.execute(
    "SELECT COUNT(*) AS total FROM inventory_movement_idempotency",
  );
  return Number(result.rows[0]?.total ?? 0);
};

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("inventory stock movement ledger", () => {
  it("records receipt, reservation and release and derives on-hand, reserved and available", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);

    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });

    const receipt = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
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

    const reservation = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "reservation",
      quantity: 4,
      now: 2_100,
    });
    expect(reservation).toMatchObject({ kind: "reservation", quantity: 4, direction: null });

    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 4,
      available: 6,
    });

    const release = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "reservation_release",
      quantity: 1,
      now: 2_200,
    });
    expect(release).toMatchObject({ kind: "reservation_release", quantity: 1 });

    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 3,
      available: 7,
    });
    await expect(countMovements(database.client, presentationId)).resolves.toBe(3);
  });

  it("shares stock across channels so any reservation reduces availability for everyone", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt",
      quantity: 100,
      now: 2_000,
    });
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "reservation",
      quantity: 60,
      reason: "pedido WhatsApp",
      now: 2_100,
    });

    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 100,
      reserved: 60,
      available: 40,
    });
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "reservation",
        quantity: 41,
        reason: "pedido tienda",
        now: 2_200,
      }),
      "INSUFFICIENT_AVAILABLE",
    );
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 100,
      reserved: 60,
      available: 40,
    });
    await expect(countMovements(database.client, presentationId)).resolves.toBe(2);

    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "reservation",
      quantity: 40,
      reason: "pedido tienda",
      now: 2_300,
    });
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 100,
      reserved: 100,
      available: 0,
    });
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "reservation",
        quantity: 1,
        now: 2_400,
      }),
      "INSUFFICIENT_AVAILABLE",
    );
  });

  it("applies signed adjustments with a required reason and blocks going below reserved", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt",
      quantity: 10,
      now: 2_000,
    });
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "reservation",
      quantity: 6,
      now: 2_100,
    });

    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "adjustment",
        direction: "decrease",
        quantity: 5,
        reason: "merma",
        now: 2_200,
      }),
      "ADJUSTMENT_BELOW_RESERVED",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "reservation_release",
        quantity: 7,
        now: 2_250,
      }),
      "RELEASE_EXCEEDS_RESERVED",
    );
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 6,
      available: 4,
    });
    await expect(countMovements(database.client, presentationId)).resolves.toBe(2);

    const decrease = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "adjustment",
      direction: "decrease",
      quantity: 4,
      reason: "  merma  ",
      now: 2_300,
    });
    expect(decrease).toMatchObject({ kind: "adjustment", direction: "decrease", reason: "merma" });
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 6,
      reserved: 6,
      available: 0,
    });

    const increase = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "adjustment",
      direction: "increase",
      quantity: 3,
      reason: "reingreso",
      now: 2_400,
    });
    expect(increase).toMatchObject({ direction: "increase", quantity: 3 });
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 9,
      reserved: 6,
      available: 3,
    });
  });

  it("rejects invalid input and unknown presentations without changing the ledger or derived stock", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt",
      quantity: 5,
      now: 2_000,
    });
    const before = await getPresentationStock(database.db, presentationId);
    const beforeCount = await countMovements(database.client, presentationId);

    await expectCode(
      recordStockMovement(database.db, {
        presentationId: MISSING_ID,
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: 1,
      }),
      "PRESENTATION_NOT_FOUND",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId: MISSING_ID,
        idempotencyKey: movementKey(),
        kind: "reservation",
        quantity: 1,
      }),
      "PRESENTATION_NOT_FOUND",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId: MISSING_ID,
        idempotencyKey: movementKey(),
        kind: "adjustment",
        direction: "increase",
        quantity: 1,
        reason: "conteo",
      }),
      "PRESENTATION_NOT_FOUND",
    );
    await expect(getPresentationStock(database.db, MISSING_ID)).rejects.toMatchObject({
      code: "PRESENTATION_NOT_FOUND",
    });

    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: 0,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: -3,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: 1.5,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId: "not-a-uuid",
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: 1,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "sale" as never,
        quantity: 1,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: 1,
        actorId: "   ",
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "receipt",
        quantity: 1,
        now: -1,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
      } as never),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
        reason: "   ",
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "adjustment",
        quantity: 1,
        reason: "merma",
      } as never),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: "not-a-uuid",
        kind: "receipt",
        quantity: 1,
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        kind: "receipt",
        quantity: 1,
      } as never),
      "INVALID_INPUT",
    );

    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual(before);
    await expect(countMovements(database.client, presentationId)).resolves.toBe(beforeCount);
  });

  it("replays the same idempotency key and payload without recording or changing stock", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    const idempotencyKey = movementKey();
    const input = {
      presentationId,
      idempotencyKey,
      kind: "receipt" as const,
      quantity: 7,
      reason: "compra",
      actorId: "admin-1",
    };

    const first = await recordStockMovement(database.db, { ...input, now: 2_000 });
    const stockAfterFirst = await getPresentationStock(database.db, presentationId);
    const countAfterFirst = await countMovements(database.client, presentationId);
    const keysAfterFirst = await countIdempotency(database.client);

    const replay = await recordStockMovement(database.db, { ...input, now: 9_999 });
    expect(replay).toEqual(first);
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual(
      stockAfterFirst,
    );
    await expect(countMovements(database.client, presentationId)).resolves.toBe(countAfterFirst);
    await expect(countIdempotency(database.client)).resolves.toBe(keysAfterFirst);
  });

  it("rejects reusing an idempotency key with a different payload without changing the ledger", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    const idempotencyKey = movementKey();
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey,
      kind: "receipt",
      quantity: 7,
      actorId: "admin-1",
      now: 2_000,
    });
    const before = await getPresentationStock(database.db, presentationId);

    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey,
        kind: "receipt",
        quantity: 8,
        actorId: "admin-1",
        now: 2_100,
      }),
      "IDEMPOTENCY_KEY_CONFLICT",
    );
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey,
        kind: "receipt",
        quantity: 7,
        actorId: "admin-2",
        now: 2_100,
      }),
      "IDEMPOTENCY_KEY_CONFLICT",
    );
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual(before);
    await expect(countMovements(database.client, presentationId)).resolves.toBe(1);
  });

  it("records separate movements for distinct keys with the same payload", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);

    const first = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt",
      quantity: 5,
      now: 2_000,
    });
    const second = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt",
      quantity: 5,
      now: 2_100,
    });

    expect(second.id).not.toBe(first.id);
    await expect(countMovements(database.client, presentationId)).resolves.toBe(2);
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 0,
      available: 10,
    });
  });

  it("creates one movement when duplicate submissions with the same key run concurrently", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    const input = {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt" as const,
      quantity: 9,
      actorId: "admin-1",
    };

    const [first, second] = await Promise.all([
      recordStockMovement(database.db, { ...input, now: 2_000 }),
      recordStockMovement(database.db, { ...input, now: 2_100 }),
    ]);

    expect(second).toEqual(first);
    await expect(countMovements(database.client, presentationId)).resolves.toBe(1);
    await expect(countIdempotency(database.client)).resolves.toBe(1);
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 9,
      reserved: 0,
      available: 9,
    });
  });

  it("rejects movements on an archived presentation without changing the ledger or stock reads", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: movementKey(),
      kind: "receipt",
      quantity: 5,
      now: 2_000,
    });
    await archivePresentation(database.db, { presentationId, now: 5_000 });

    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: movementKey(),
        kind: "reservation",
        quantity: 1,
      }),
      "PRESENTATION_ARCHIVED",
    );
    await expect(countMovements(database.client, presentationId)).resolves.toBe(1);
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 5,
      reserved: 0,
      available: 5,
    });
  });
});
