import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  archiveProduct,
  archiveVariant,
  createProduct,
  type AdministrationPresentationView,
} from "../../../packages/db/src/catalog/catalog";
import { recordStockMovement } from "../../../packages/db/src/inventory/inventory";
import {
  createInventoryTestDatabase,
  disposeInventoryDatabases,
  inventoryDatabaseForClient,
  type InventoryTestDatabase,
} from "./helpers/inventory";
import {
  createInventoryApp,
  membershipFor,
  sessionFor,
} from "./helpers/inventory-app";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

const historyPath = (presentationId: string) =>
  `/api/inventory/presentations/${presentationId}/movements`;
const stockPath = (presentationId: string) =>
  `/api/inventory/presentations/${presentationId}/stock`;

async function openDatabase(): Promise<InventoryTestDatabase> {
  const database = await createInventoryTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

interface Seed {
  productId: string;
  variantId: string;
  presentation: AdministrationPresentationView;
}

async function seedPresentation(
  database: InventoryTestDatabase,
  name = "Globo plateado tamaño #5",
  now = 1_000,
): Promise<Seed> {
  const product = await createProduct(database.db, {
    name,
    variantAttributes: [
      { name: "Talla" },
      { name: "Color" },
      { name: "Diseño" },
      { name: "Material" },
    ],
    now,
  });
  const attributeId = (attributeName: string): string => {
    const attribute = product.variantAttributes.find((entry) => entry.name === attributeName);
    if (attribute === undefined) throw new Error(`Missing attribute ${attributeName}`);
    return attribute.id;
  };
  const variant = await addVariant(database.db, {
    productId: product.id,
    attributes: [
      { attributeId: attributeId("Talla"), value: "#5" },
      { attributeId: attributeId("Color"), value: "plateado" },
      { attributeId: attributeId("Diseño"), value: "liso" },
      { attributeId: attributeId("Material"), value: "látex" },
    ],
    now: now + 10,
  });
  const presentation = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: now + 20,
  });
  return { productId: product.id, variantId: variant.id, presentation };
}

function administrationApp(database: InventoryTestDatabase) {
  return createInventoryApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
}

async function record(
  database: InventoryTestDatabase,
  presentationId: string,
  input: {
    kind: "receipt" | "reservation" | "reservation_release" | "adjustment";
    quantity: number;
    direction?: "increase" | "decrease";
    reason?: string;
    actorId?: string;
    now: number;
  },
) {
  return recordStockMovement(database.db, {
    presentationId,
    idempotencyKey: randomUUID(),
    ...input,
  } as Parameters<typeof recordStockMovement>[1]);
}

function observeReads(client: InventoryTestDatabase["client"]) {
  const counters = {
    batchReads: 0,
    batchStatements: 0,
    readTransactions: 0,
    transactionReads: 0,
    directReads: 0,
  };
  const observed = new Proxy(client, {
    get(target, property) {
      if (property === "transaction") {
        return async (mode?: "read" | "write" | "deferred") => {
          if (mode === "read") counters.readTransactions += 1;
          const transaction = await target.transaction(mode);
          if (mode !== "read") return transaction;
          return new Proxy(transaction, {
            get(transactionTarget, transactionProperty) {
              if (transactionProperty === "execute") {
                return async (...args: Parameters<typeof transactionTarget.execute>) => {
                  counters.transactionReads += 1;
                  return transactionTarget.execute(...args);
                };
              }
              const value = Reflect.get(transactionTarget, transactionProperty, transactionTarget);
              return typeof value === "function" ? value.bind(transactionTarget) : value;
            },
          });
        };
      }
      if (property === "execute") {
        return async (...args: Parameters<typeof target.execute>) => {
          counters.directReads += 1;
          return target.execute(...args);
        };
      }
      if (property === "batch") {
        return async (
          statements: Array<{ sql: string; args?: Array<string | number> }>,
          mode?: "read" | "write" | "deferred",
        ) => {
          if (mode !== "write") {
            counters.batchReads += 1;
            counters.batchStatements += statements.length;
          }
          return target.batch(statements, mode);
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return { client: observed, db: inventoryDatabaseForClient(observed), counters };
}

function holdBatchRead(client: InventoryTestDatabase["client"]) {
  let release = (): void => {};
  let markCaptured = (): void => {};
  const captured = new Promise<void>((resolve) => {
    markCaptured = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const held = new Proxy(client, {
    get(target, property) {
      if (property === "batch") {
        return async (
          statements: Array<{ sql: string; args?: Array<string | number> }>,
          mode?: "read" | "write" | "deferred",
        ) => {
          const resultSets = await target.batch(statements, mode);
          if (mode !== "write") {
            markCaptured();
            await gate;
          }
          return resultSets;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return {
    client: held,
    db: inventoryDatabaseForClient(held),
    captured,
    release: () => release(),
  };
}

describe("inventory movement history API", () => {
  it("lists every stored kind newest first with the movement fields and no staff or idempotency data", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database);
    const presentationId = seed.presentation.id;
    await record(database, presentationId, {
      kind: "receipt",
      quantity: 10,
      reason: "compra",
      actorId: "staff-1",
      now: 2_000,
    });
    await record(database, presentationId, {
      kind: "reservation",
      quantity: 4,
      reason: "pedido",
      actorId: "staff-2",
      now: 3_000,
    });
    await record(database, presentationId, {
      kind: "reservation_release",
      quantity: 1,
      now: 4_000,
    });
    await record(database, presentationId, {
      kind: "adjustment",
      direction: "decrease",
      quantity: 2,
      reason: "merma",
      actorId: "staff-3",
      now: 5_000,
    });
    await record(database, presentationId, {
      kind: "adjustment",
      direction: "increase",
      quantity: 3,
      reason: "reingreso",
      now: 5_000,
    });
    const app = administrationApp(database);

    const response = await app.request(historyPath(presentationId));
    expect(response.status).toBe(200);
    const entries = (await response.json()) as Array<Record<string, unknown>>;
    expect(entries).toHaveLength(5);
    expect(new Set(entries.map((entry) => entry.kind))).toEqual(
      new Set(["receipt", "adjustment", "reservation", "reservation_release"]),
    );
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      expect(Object.keys(entry ?? {}).sort()).toEqual([
        "createdAt",
        "direction",
        "id",
        "kind",
        "openingId",
        "presentationId",
        "quantity",
        "reason",
      ]);
      const next = entries[index + 1];
      if (next !== undefined) {
        expect(Number(entry?.createdAt)).toBeGreaterThanOrEqual(Number(next.createdAt));
        if (Number(entry?.createdAt) === Number(next.createdAt)) {
          expect(String(entry?.id) > String(next.id)).toBe(true);
        }
      }
    }
    expect(entries[0]).toMatchObject({
      presentationId,
      kind: "adjustment",
      createdAt: 5_000,
    });
    expect(entries[1]).toMatchObject({
      presentationId,
      kind: "adjustment",
      createdAt: 5_000,
    });
    expect(
      [entries[0], entries[1]]
        .map((entry) => ({
          direction: entry?.direction,
          quantity: entry?.quantity,
          reason: entry?.reason,
        }))
        .sort((left, right) => String(left.reason).localeCompare(String(right.reason))),
    ).toEqual([
      { direction: "decrease", quantity: 2, reason: "merma" },
      { direction: "increase", quantity: 3, reason: "reingreso" },
    ]);
    expect(entries[4]).toMatchObject({
      kind: "receipt",
      direction: null,
      quantity: 10,
      reason: "compra",
      createdAt: 2_000,
    });
    const serialized = JSON.stringify(entries);
    expect(serialized).not.toContain("staff-1");
    expect(serialized).not.toContain("staff-2");
    expect(serialized).not.toContain("staff-3");
    expect(serialized).not.toContain("actorId");
    expect(serialized).not.toContain("idempotency");
  });

  it("paginates stably with limit and after over tied timestamps and validates the cursor", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database);
    const presentationId = seed.presentation.id;
    await record(database, presentationId, { kind: "receipt", quantity: 1, now: 1_000 });
    await record(database, presentationId, { kind: "receipt", quantity: 2, now: 2_000 });
    await record(database, presentationId, { kind: "receipt", quantity: 3, now: 2_000 });
    await record(database, presentationId, { kind: "receipt", quantity: 4, now: 3_000 });
    await record(database, presentationId, { kind: "receipt", quantity: 5, now: 4_000 });
    const other = await seedPresentation(database, "Otro producto", 2_000);
    const foreignMovement = await record(database, other.presentation.id, {
      kind: "receipt",
      quantity: 1,
      now: 5_000,
    });
    const app = administrationApp(database);

    const allResponse = await app.request(`${historyPath(presentationId)}?limit=100`);
    expect(allResponse.status).toBe(200);
    const all = (await allResponse.json()) as Array<{ id: string }>;
    expect(all).toHaveLength(5);

    const collected: string[] = [];
    let after: string | null = null;
    for (let guard = 0; guard < 10; guard += 1) {
      const suffix = after === null ? "" : `&after=${after}`;
      const pageResponse = await app.request(
        `${historyPath(presentationId)}?limit=2${suffix}`,
      );
      expect(pageResponse.status).toBe(200);
      const page = (await pageResponse.json()) as Array<{ id: string }>;
      collected.push(...page.map((entry) => entry.id));
      if (page.length < 2) break;
      after = page[page.length - 1]?.id ?? null;
    }
    expect(collected).toEqual(all.map((entry) => entry.id));
    expect(new Set(collected).size).toBe(5);

    const invalidQueries = [
      "limit=0",
      "limit=101",
      "limit=abc",
      "limit=1.5",
      "after=",
      "after=not-a-uuid",
      `after=${MISSING_ID}`,
      `after=${foreignMovement.id}`,
    ];
    for (const search of invalidQueries) {
      const response = await app.request(`${historyPath(presentationId)}?${search}`);
      expect(response.status).toBe(400);
      expect(response.headers.get("content-type")).toContain("application/json");
      await expect(response.json()).resolves.toEqual({ message: "Invalid request" });
    }
  });

  it("returns 404 for an unknown presentation like the stock read and keeps archived history readable", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database);
    const presentationId = seed.presentation.id;
    const app = administrationApp(database);

    const empty = await app.request(historyPath(presentationId));
    expect(empty.status).toBe(200);
    await expect(empty.json()).resolves.toEqual([]);

    const missingHistory = await app.request(historyPath(MISSING_ID));
    const missingStock = await app.request(stockPath(MISSING_ID));
    expect(missingHistory.status).toBe(404);
    expect(missingStock.status).toBe(404);
    await expect(missingHistory.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });
    await expect(missingStock.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });

    const movement = await record(database, presentationId, {
      kind: "receipt",
      quantity: 7,
      reason: "compra",
      now: 2_000,
    });
    await archivePresentation(database.db, { presentationId, now: 5_000 });
    const archivedHistory = await app.request(historyPath(presentationId));
    expect(archivedHistory.status).toBe(200);
    await expect(archivedHistory.json()).resolves.toEqual([
      {
        id: movement.id,
        presentationId,
        kind: "receipt",
        direction: null,
        quantity: 7,
        reason: "compra",
        openingId: null,
        createdAt: 2_000,
      },
    ]);

    await archiveVariant(database.db, { variantId: seed.variantId, now: 6_000 });
    await archiveProduct(database.db, { productId: seed.productId, now: 7_000 });
    const ancestorArchived = await app.request(historyPath(presentationId));
    expect(ancestorArchived.status).toBe(200);
    const ancestorBody = (await ancestorArchived.json()) as unknown[];
    expect(ancestorBody).toHaveLength(1);
  });

  it("requires stock:read only and works for profiles without costs:read", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database);

    const anonymous = createInventoryApp(database, { session: sessionFor(null) });
    const unauthorized = await anonymous.request(historyPath(seed.presentation.id));
    expect(unauthorized.status).toBe(401);
    await expect(unauthorized.json()).resolves.toEqual({ message: "Authentication required" });

    const fulfillment = createInventoryApp(database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const forbidden = await fulfillment.request(historyPath(seed.presentation.id));
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({ message: "Permission denied" });

    const sales = createInventoryApp(database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const allowed = await sales.request(historyPath(seed.presentation.id));
    expect(allowed.status).toBe(200);
    await expect(allowed.json()).resolves.toEqual([]);
  });

  it("bounds the default history page and reads it from one batch snapshot", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database);
    const presentationId = seed.presentation.id;
    await database.client.execute({
      sql: `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 105)
        INSERT INTO inventory_stock_movement
          (id, presentation_id, kind, direction, quantity, reason, actor_id, created_at)
        SELECT printf('00000000-0000-4000-8000-%012d', n), ?, 'receipt', NULL, 1, NULL, NULL, 1000 + n
        FROM seq`,
      args: [presentationId],
    });
    const observed = observeReads(database.client);
    const app = createInventoryApp(
      { ...database, db: observed.db },
      {
        session: sessionFor("admin-1"),
        lookup: membershipFor(["administration"]),
      },
    );

    const defaultResponse = await app.request(historyPath(presentationId));
    expect(defaultResponse.status).toBe(200);
    const defaultPage = (await defaultResponse.json()) as Array<{ createdAt: number }>;
    expect(defaultPage).toHaveLength(50);
    expect(defaultPage[0]?.createdAt).toBe(1_105);
    expect(defaultPage[49]?.createdAt).toBe(1_056);
    expect(observed.counters.batchReads).toBe(1);
    expect(observed.counters.batchStatements).toBe(2);
    expect(observed.counters.readTransactions).toBe(0);
    expect(observed.counters.transactionReads).toBe(0);
    expect(observed.counters.directReads).toBe(0);

    const maximumResponse = await app.request(`${historyPath(presentationId)}?limit=100`);
    expect(maximumResponse.status).toBe(200);
    const maximumPage = (await maximumResponse.json()) as unknown[];
    expect(maximumPage).toHaveLength(100);

    const held = holdBatchRead(database.client);
    const heldApp = createInventoryApp(
      { ...database, db: held.db },
      {
        session: sessionFor("admin-1"),
        lookup: membershipFor(["administration"]),
      },
    );
    const pending = heldApp.request(historyPath(presentationId));
    await held.captured;
    const appended = await record(database, presentationId, {
      kind: "receipt",
      quantity: 2,
      now: 9_000,
    }).finally(() => {
      held.release();
    });
    const snapshot = await pending;
    expect(snapshot.status).toBe(200);
    const snapshotEntries = (await snapshot.json()) as Array<{ id: string }>;
    expect(snapshotEntries).toHaveLength(50);
    expect(snapshotEntries.map((entry) => entry.id)).not.toContain(appended.id);

    const afterwards = await heldApp.request(historyPath(presentationId));
    expect(afterwards.status).toBe(200);
    const afterwardsEntries = (await afterwards.json()) as Array<{ id: string }>;
    expect(afterwardsEntries[0]?.id).toBe(appended.id);
  });
});
