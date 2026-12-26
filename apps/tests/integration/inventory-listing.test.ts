import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  archiveProduct,
  archiveVariant,
  createProduct,
  updatePresentationPrices,
  type AdministrationPresentationView,
  type CatalogPackagingType,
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

const LIST_PATH = "/api/inventory/presentations";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

interface SeedInput {
  productName: string;
  now?: number;
  presentationNow?: number;
  attributes?: Array<{ name: string; value: string }>;
  packagingType?: CatalogPackagingType;
  unitsPerPresentation?: number;
  soldOnlyComplete?: boolean;
}

interface Seed {
  product: { id: string; name: string };
  variant: {
    id: string;
    attributes: Array<{ attributeId: string; name: string; value: string }>;
  };
  presentation: AdministrationPresentationView;
}

async function openDatabase(): Promise<InventoryTestDatabase> {
  const database = await createInventoryTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

async function seedPresentation(
  database: InventoryTestDatabase,
  input: SeedInput,
): Promise<Seed> {
  const now = input.now ?? 1_000;
  const definitions = input.attributes ?? [];
  const product = await createProduct(database.db, {
    name: input.productName,
    variantAttributes: definitions.map((definition) => ({ name: definition.name })),
    now,
  });
  const attributeIds = new Map(
    product.variantAttributes.map((attribute) => [attribute.name, attribute.id] as const),
  );
  const variant = await addVariant(database.db, {
    productId: product.id,
    attributes: definitions.map((definition) => ({
      attributeId: attributeIds.get(definition.name) as string,
      value: definition.value,
    })),
    now: now + 10,
  });
  const presentation = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: input.packagingType ?? "closed_packaging",
    unitsPerPresentation: input.unitsPerPresentation ?? 100,
    soldOnlyComplete: input.soldOnlyComplete ?? false,
    now: input.presentationNow ?? now + 20,
  });
  return { product, variant, presentation };
}

function expectedRow(
  seed: Seed,
  stock: { onHand: number; reserved: number; available: number },
  overrides: Record<string, unknown> = {},
) {
  return {
    presentationId: seed.presentation.id,
    ...stock,
    productId: seed.product.id,
    productName: seed.product.name,
    variantId: seed.variant.id,
    variantAttributes: seed.variant.attributes.map(({ name, value }) => ({ name, value })),
    packagingType: seed.presentation.packagingType,
    unitsPerPresentation: seed.presentation.unitsPerPresentation,
    soldOnlyComplete: seed.presentation.soldOnlyComplete,
    archivedAt: null,
    variantArchivedAt: null,
    productArchivedAt: null,
    ...overrides,
  };
}

function administrationApp(database: InventoryTestDatabase) {
  return createInventoryApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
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

describe("inventory stock listing API", () => {
  it("lists one row per presentation with metadata, zero stock without movements and the single stock read totals", async () => {
    const database = await openDatabase();
    const first = await seedPresentation(database, {
      productName: "Globo plateado tamaño #5",
      now: 1_000,
      presentationNow: 1_200,
      attributes: [
        { name: "Talla", value: "#5" },
        { name: "Color", value: "plateado" },
        { name: "Diseño", value: "liso" },
        { name: "Material", value: "látex" },
      ],
    });
    const second = await seedPresentation(database, {
      productName: "Inflador azul",
      now: 2_000,
      presentationNow: 2_200,
      attributes: [{ name: "Color", value: "azul" }],
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
    });
    await updatePresentationPrices(database.db, {
      presentationId: first.presentation.id,
      sellingPriceCentavos: 500,
      costCentavos: 300,
      now: 2_500,
    });
    await recordStockMovement(database.db, {
      presentationId: first.presentation.id,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: 10,
      actorId: "staff-1",
      now: 3_000,
    });
    await recordStockMovement(database.db, {
      presentationId: first.presentation.id,
      idempotencyKey: randomUUID(),
      kind: "reservation",
      quantity: 4,
      now: 3_100,
    });
    await recordStockMovement(database.db, {
      presentationId: first.presentation.id,
      idempotencyKey: randomUUID(),
      kind: "reservation_release",
      quantity: 1,
      now: 3_200,
    });
    const app = administrationApp(database);

    const response = await app.request(LIST_PATH);
    expect(response.status).toBe(200);
    const body = (await response.json()) as unknown[];
    expect(body).toEqual([
      expectedRow(first, { onHand: 10, reserved: 3, available: 7 }),
      expectedRow(second, { onHand: 0, reserved: 0, available: 0 }),
    ]);
    expect(JSON.stringify(body).toLowerCase()).not.toContain("cost");

    for (const [index, seed] of [first, second].entries()) {
      const stock = await app.request(
        `/api/inventory/presentations/${seed.presentation.id}/stock`,
      );
      expect(stock.status).toBe(200);
      await expect(stock.json()).resolves.toEqual(body[index]);
    }
  });

  it("returns arbitrary per-product variant attributes in order on list and stock rows", async () => {
    const database = await openDatabase();
    const seeded = await seedPresentation(database, {
      productName: "Pastel personalizado",
      now: 1_000,
      presentationNow: 1_100,
      attributes: [
        { name: "Sabor", value: "Fresa" },
        { name: "Tamaño", value: "Grande" },
        { name: "Relleno", value: "Chocolate" },
      ],
    });
    const app = administrationApp(database);
    const expected = expectedRow(seeded, { onHand: 0, reserved: 0, available: 0 });
    expect(expected.variantAttributes).toEqual([
      { name: "Sabor", value: "Fresa" },
      { name: "Tamaño", value: "Grande" },
      { name: "Relleno", value: "Chocolate" },
    ]);

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    const listBody = await list.json();
    expect(listBody).toEqual([expected]);
    expect(JSON.stringify(listBody)).not.toContain("\"size\"");

    const stock = await app.request(
      `/api/inventory/presentations/${seeded.presentation.id}/stock`,
    );
    expect(stock.status).toBe(200);
    await expect(stock.json()).resolves.toEqual(expected);
  });

  it("matches trimmed Unicode product names case-insensitively and finds variant attributes", async () => {
    const database = await openDatabase();
    const rojo = await seedPresentation(database, {
      productName: "Muñeco rojo",
      now: 1_000,
      presentationNow: 1_020,
      attributes: [{ name: "Color", value: "plateado" }],
    });
    const azul = await seedPresentation(database, {
      productName: "MUÑECO AZUL",
      now: 2_000,
      presentationNow: 2_020,
      attributes: [{ name: "Color", value: "plateado" }],
    });
    const arbol = await seedPresentation(database, {
      productName: "Árbol verde",
      now: 3_000,
      presentationNow: 3_020,
    });
    const app = administrationApp(database);

    const muneco = await app.request(
      `${LIST_PATH}?query=${encodeURIComponent("  MUÑECO  ")}`,
    );
    expect(muneco.status).toBe(200);
    await expect(muneco.json()).resolves.toEqual([
      expectedRow(rojo, { onHand: 0, reserved: 0, available: 0 }),
      expectedRow(azul, { onHand: 0, reserved: 0, available: 0 }),
    ]);

    const accented = await app.request(
      `${LIST_PATH}?query=${encodeURIComponent("árbol")}`,
    );
    expect(accented.status).toBe(200);
    await expect(accented.json()).resolves.toEqual([
      expectedRow(arbol, { onHand: 0, reserved: 0, available: 0 }),
    ]);

    const variantAttribute = await app.request(`${LIST_PATH}?query=plateado`);
    expect(variantAttribute.status).toBe(200);
    await expect(variantAttribute.json()).resolves.toEqual([
      expectedRow(rojo, { onHand: 0, reserved: 0, available: 0 }),
      expectedRow(azul, { onHand: 0, reserved: 0, available: 0 }),
    ]);

    const missing = await app.request(`${LIST_PATH}?query=inexistente`);
    expect(missing.status).toBe(200);
    await expect(missing.json()).resolves.toEqual([]);

    const blank = await app.request(`${LIST_PATH}?query=${encodeURIComponent("   ")}`);
    expect(blank.status).toBe(200);
    const all = (await blank.json()) as unknown[];
    expect(all).toHaveLength(3);
  });

  it("matches every word across product and variant fields ignoring accents", async () => {
    const database = await openDatabase();
    const curtain = await seedPresentation(database, {
      productName: "Cortina metálica",
      now: 1_000,
      attributes: [{ name: "Color", value: "Dorado" }],
    });
    const navy = await seedPresentation(database, {
      productName: "Globo látex",
      now: 2_000,
      attributes: [
        { name: "Talla", value: "12 pulgadas" },
        { name: "Color", value: "Azul marino" },
        { name: "Diseño", value: "Corazón" },
        { name: "Material", value: "Látex" },
      ],
    });
    const silver = await seedPresentation(database, {
      productName: "Globo número 5",
      now: 3_000,
      attributes: [
        { name: "Color", value: "Plateado" },
        { name: "Material", value: "Aluminio" },
      ],
    });
    const app = administrationApp(database);
    const search = async (query: string, extra = "") => {
      const response = await app.request(
        `${LIST_PATH}?query=${encodeURIComponent(query)}${extra}`,
      );
      expect(response.status).toBe(200);
      const rows = (await response.json()) as { presentationId: string }[];
      return rows.map((row) => row.presentationId);
    };

    expect(await search("metalica")).toEqual([curtain.presentation.id]);
    expect(await search("METÁLICA")).toEqual([curtain.presentation.id]);
    expect(await search("numéro")).toEqual([silver.presentation.id]);
    expect(await search("azul marino")).toEqual([navy.presentation.id]);
    expect(await search("globo plateado")).toEqual([silver.presentation.id]);
    expect(await search("plateado   globo")).toEqual([silver.presentation.id]);
    expect(await search("12 corazon latex")).toEqual([navy.presentation.id]);
    expect(await search("aluminio")).toEqual([silver.presentation.id]);
    expect(await search("globo dorado")).toEqual([]);
    expect(await search("globo", "&limit=1")).toEqual([navy.presentation.id]);
    expect(await search("globo", `&limit=1&after=${navy.presentation.id}`)).toEqual([
      silver.presentation.id,
    ]);
  });

  it("paginates with limit and after without duplicates or gaps when presentations share created_at", async () => {
    const database = await openDatabase();
    for (let index = 0; index < 5; index += 1) {
      await seedPresentation(database, {
        productName: `Producto ${index + 1}`,
        now: 1_000 + index * 100,
        presentationNow: 5_000,
      });
    }
    const app = administrationApp(database);

    const allResponse = await app.request(`${LIST_PATH}?limit=100`);
    expect(allResponse.status).toBe(200);
    const all = (await allResponse.json()) as Array<{ presentationId: string }>;
    expect(all).toHaveLength(5);

    const collected: string[] = [];
    let after: string | null = null;
    for (let guard = 0; guard < 10; guard += 1) {
      const suffix = after === null ? "" : `&after=${after}`;
      const pageResponse = await app.request(`${LIST_PATH}?limit=2${suffix}`);
      expect(pageResponse.status).toBe(200);
      const page = (await pageResponse.json()) as Array<{ presentationId: string }>;
      collected.push(...page.map((row) => row.presentationId));
      if (page.length < 2) break;
      after = page[page.length - 1]?.presentationId ?? null;
    }

    expect(collected).toEqual(all.map((row) => row.presentationId));
    expect(new Set(collected).size).toBe(5);
  });

  it("hides effectively archived presentations by default and returns archived state when requested", async () => {
    const database = await openDatabase();
    const active = await seedPresentation(database, {
      productName: "Activo",
      now: 1_000,
      presentationNow: 1_020,
    });
    const ownArchived = await seedPresentation(database, {
      productName: "Archivado propio",
      now: 2_000,
      presentationNow: 2_020,
    });
    const variantArchived = await seedPresentation(database, {
      productName: "Variante archivada",
      now: 3_000,
      presentationNow: 3_020,
    });
    const productArchived = await seedPresentation(database, {
      productName: "Producto archivado",
      now: 4_000,
      presentationNow: 4_020,
    });
    await archivePresentation(database.db, {
      presentationId: ownArchived.presentation.id,
      now: 5_000,
    });
    await archiveVariant(database.db, {
      variantId: variantArchived.variant.id,
      now: 6_000,
    });
    await archiveProduct(database.db, {
      productId: productArchived.product.id,
      now: 7_000,
    });
    const app = administrationApp(database);

    const defaultResponse = await app.request(LIST_PATH);
    expect(defaultResponse.status).toBe(200);
    await expect(defaultResponse.json()).resolves.toEqual([
      expectedRow(active, { onHand: 0, reserved: 0, available: 0 }),
    ]);

    const explicitDefault = await app.request(`${LIST_PATH}?includeArchived=false`);
    expect(explicitDefault.status).toBe(200);
    await expect(explicitDefault.json()).resolves.toEqual([
      expectedRow(active, { onHand: 0, reserved: 0, available: 0 }),
    ]);

    const allResponse = await app.request(`${LIST_PATH}?includeArchived=true`);
    expect(allResponse.status).toBe(200);
    await expect(allResponse.json()).resolves.toEqual([
      expectedRow(active, { onHand: 0, reserved: 0, available: 0 }),
      expectedRow(
        ownArchived,
        { onHand: 0, reserved: 0, available: 0 },
        { archivedAt: 5_000 },
      ),
      expectedRow(
        variantArchived,
        { onHand: 0, reserved: 0, available: 0 },
        { variantArchivedAt: 6_000 },
      ),
      expectedRow(
        productArchived,
        { onHand: 0, reserved: 0, available: 0 },
        { productArchivedAt: 7_000 },
      ),
    ]);
  });

  it("bounds the default page and rejects invalid listing parameters with 400", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database, {
      productName: "Globo inicial",
      now: 1_000,
      presentationNow: 1_020,
    });
    await database.client.execute({
      sql: `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < 50)
        INSERT INTO catalog_presentation
          (id, variant_id, packaging_type, units_per_presentation, sold_only_complete, created_at, updated_at)
        SELECT printf('00000000-0000-4000-8000-%012d', n), ?, 'loose_units', n, 0, 1000 + n, 1000 + n
        FROM seq`,
      args: [seed.variant.id],
    });
    const app = administrationApp(database);

    const defaultResponse = await app.request(LIST_PATH);
    expect(defaultResponse.status).toBe(200);
    const defaultPage = (await defaultResponse.json()) as unknown[];
    expect(defaultPage).toHaveLength(50);

    const maximumResponse = await app.request(`${LIST_PATH}?limit=100`);
    expect(maximumResponse.status).toBe(200);
    const maximumPage = (await maximumResponse.json()) as unknown[];
    expect(maximumPage).toHaveLength(51);

    const invalidQueries = [
      "limit=0",
      "limit=101",
      "limit=abc",
      "limit=1.5",
      `query=${"q".repeat(101)}`,
      "includeArchived=maybe",
      "includeArchived=1",
      "after=",
      "after=not-a-uuid",
      `after=${MISSING_ID}`,
    ];
    for (const search of invalidQueries) {
      const response = await app.request(`${LIST_PATH}?${search}`);
      expect(response.status).toBe(400);
      expect(response.headers.get("content-type")).toContain("application/json");
      await expect(response.json()).resolves.toEqual({ message: "Invalid request" });
    }
  });

  it("requires stock:read and never exposes costs to a profile without costs:read", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database, {
      productName: "Globo plateado tamaño #5",
      now: 1_000,
      presentationNow: 1_200,
      attributes: [{ name: "Color", value: "plateado" }],
    });
    await updatePresentationPrices(database.db, {
      presentationId: seed.presentation.id,
      sellingPriceCentavos: 500,
      costCentavos: 300,
      now: 1_300,
    });

    const anonymous = createInventoryApp(database, { session: sessionFor(null) });
    const unauthorized = await anonymous.request(LIST_PATH);
    expect(unauthorized.status).toBe(401);
    await expect(unauthorized.json()).resolves.toEqual({ message: "Authentication required" });

    const fulfillment = createInventoryApp(database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const forbidden = await fulfillment.request(LIST_PATH);
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({ message: "Permission denied" });

    const sales = createInventoryApp(database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const allowed = await sales.request(LIST_PATH);
    expect(allowed.status).toBe(200);
    const body = await allowed.json();
    expect(JSON.stringify(body).toLowerCase()).not.toContain("cost");
    expect(body).toEqual([expectedRow(seed, { onHand: 0, reserved: 0, available: 0 })]);

    const stock = await sales.request(
      `/api/inventory/presentations/${seed.presentation.id}/stock`,
    );
    expect(stock.status).toBe(200);
    const stockBody = await stock.json();
    expect(JSON.stringify(stockBody).toLowerCase()).not.toContain("cost");
  });

  it("reads a listing page from one batch snapshot while a concurrent movement succeeds", async () => {
    const database = await openDatabase();
    const seed = await seedPresentation(database, {
      productName: "Globo plateado tamaño #5",
      now: 1_000,
      presentationNow: 1_200,
    });

    const observed = observeReads(database.client);
    const observedApp = createInventoryApp(
      { ...database, db: observed.db },
      {
        session: sessionFor("admin-1"),
        lookup: membershipFor(["administration"]),
      },
    );
    const listResponse = await observedApp.request(LIST_PATH);
    expect(listResponse.status).toBe(200);
    await expect(listResponse.json()).resolves.toEqual([
      expectedRow(seed, { onHand: 0, reserved: 0, available: 0 }),
    ]);
    expect(observed.counters.batchReads).toBe(1);
    expect(observed.counters.batchStatements).toBe(3);
    expect(observed.counters.readTransactions).toBe(0);
    expect(observed.counters.transactionReads).toBe(0);

    const held = holdBatchRead(database.client);
    const heldApp = createInventoryApp(
      { ...database, db: held.db },
      {
        session: sessionFor("admin-1"),
        lookup: membershipFor(["administration"]),
      },
    );
    const pending = heldApp.request(LIST_PATH);
    await held.captured;
    const movement = await recordStockMovement(database.db, {
      presentationId: seed.presentation.id,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: 5,
      now: 2_000,
    }).finally(() => {
      held.release();
    });
    const snapshot = await pending;
    expect(snapshot.status).toBe(200);
    await expect(snapshot.json()).resolves.toEqual([
      expectedRow(seed, { onHand: 0, reserved: 0, available: 0 }),
    ]);
    expect(movement.quantity).toBe(5);

    const afterwards = await heldApp.request(
      `/api/inventory/presentations/${seed.presentation.id}/stock`,
    );
    expect(afterwards.status).toBe(200);
    await expect(afterwards.json()).resolves.toEqual(
      expectedRow(seed, { onHand: 5, reserved: 0, available: 5 }),
    );
  });
});
