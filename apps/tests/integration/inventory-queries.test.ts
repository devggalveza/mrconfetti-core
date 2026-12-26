import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { addPresentation, addVariant, createProduct } from "../../../packages/db/src/catalog/catalog";
import {
  getInventoryStock,
  getPresentationStock,
  listInventoryMovements,
  listInventoryStock,
  recordStockMovement,
} from "../../../packages/db/src/inventory/inventory";
import {
  createInventoryTestDatabase,
  disposeInventoryDatabases,
  inventoryDatabaseForClient,
  type InventoryTestDatabase,
} from "./helpers/inventory";

const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<InventoryTestDatabase> => {
  const database = await createInventoryTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

async function seedPresentation(database: InventoryTestDatabase) {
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

function recordInventoryStatements(client: InventoryTestDatabase["client"]) {
  const statements: string[] = [];
  const observed = new Proxy(client, {
    get(target, property) {
      if (property === "execute") {
        return async (...args: Parameters<typeof target.execute>) => {
          const first: unknown = args[0];
          const statement =
            typeof first === "string"
              ? first
              : typeof first === "object" &&
                  first !== null &&
                  "sql" in first &&
                  typeof first.sql === "string"
                ? first.sql
                : undefined;
          if (statement !== undefined) statements.push(statement);
          return target.execute(...args);
        };
      }
      if (property === "batch") {
        return async (
          batchStatements: Array<{ sql: string; args?: Array<string | number> }>,
          mode?: "read" | "write" | "deferred",
        ) => {
          statements.push(...batchStatements.map((entry) => entry.sql));
          return target.batch(batchStatements, mode);
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { client: observed, db: inventoryDatabaseForClient(observed), statements };
}

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("inventory query statement contract", () => {
  it("never selects cost columns and keeps movement history free of actor and idempotency columns", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    const recorded = recordInventoryStatements(database.client);
    const first = await recordStockMovement(recorded.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: 5,
      actorId: "staff-1",
      now: 2_000,
    });
    await recordStockMovement(recorded.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "reservation",
      quantity: 2,
      actorId: "staff-2",
      now: 2_100,
    });

    await getPresentationStock(recorded.db, presentationId);
    await getInventoryStock(recorded.db, presentationId);
    await listInventoryStock(recorded.db);
    await listInventoryStock(recorded.db, { query: "globo", limit: 1 });
    expect(recorded.statements.length).toBeGreaterThan(0);
    expect(recorded.statements.every((statement) => !statement.includes("cost_centavos"))).toBe(true);

    recorded.statements.splice(0);
    await listInventoryMovements(recorded.db, presentationId);
    const defaultHistory = recorded.statements.splice(0);
    expect(defaultHistory.some((statement) => statement.includes("inventory_stock_movement"))).toBe(true);
    expect(defaultHistory.every((statement) => !statement.includes("actor_id"))).toBe(true);
    expect(defaultHistory.every((statement) => !statement.includes("idempotency_key"))).toBe(true);

    await listInventoryMovements(recorded.db, presentationId, { after: first.id, limit: 1 });
    const cursorHistory = recorded.statements.splice(0);
    expect(cursorHistory.some((statement) => statement.includes("inventory_stock_movement"))).toBe(true);
    expect(cursorHistory.every((statement) => !statement.includes("actor_id"))).toBe(true);
    expect(cursorHistory.every((statement) => !statement.includes("idempotency_key"))).toBe(true);
  });

  it("keeps safe-integer sum precision for derived stock totals", async () => {
    const database = await openDatabase();
    const presentationId = await seedPresentation(database);
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: Number.MAX_SAFE_INTEGER,
      now: 2_000,
    });
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "reservation",
      quantity: 1,
      now: 2_100,
    });
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: Number.MAX_SAFE_INTEGER,
      reserved: 1,
      available: Number.MAX_SAFE_INTEGER - 1,
    });
    await expect(getInventoryStock(database.db, presentationId)).resolves.toMatchObject({
      presentationId,
      onHand: Number.MAX_SAFE_INTEGER,
      reserved: 1,
      available: Number.MAX_SAFE_INTEGER - 1,
    });
  });
});
