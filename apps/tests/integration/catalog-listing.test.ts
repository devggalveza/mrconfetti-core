import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  archiveProduct,
  archiveVariant,
  createProduct,
  listCatalogForAdministration,
  updatePresentationPrices,
  type CatalogClient,
  type AdministrationPresentationView,
  type ProductView,
  type VariantView,
} from "../../../packages/db/src/catalog/catalog";
import {
  getPresentationStock,
  recordStockMovement,
} from "../../../packages/db/src/inventory/inventory";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";

const LIST_PATH = "/api/catalog/products";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

interface Seed {
  product: ProductView;
  variant: VariantView;
  presentation: AdministrationPresentationView;
}

async function openDatabase(): Promise<CatalogTestDatabase> {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

async function seedProduct(
  database: CatalogTestDatabase,
  name: string,
  now: number,
): Promise<Seed> {
  const product = await createProduct(database.client, { name, now });
  const variant = await addVariant(database.client, {
    productId: product.id,
    size: "#5",
    color: "plateado",
    design: "liso",
    material: "látex",
    now: now + 10,
  });
  const created = await addPresentation(database.client, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: now + 20,
  });
  const presentation = await updatePresentationPrices(database.client, {
    presentationId: created.id,
    sellingPriceCentavos: 500,
    costCentavos: 300,
    now: now + 30,
  });
  return { product, variant, presentation };
}

function salesPresentation(presentation: AdministrationPresentationView) {
  return {
    id: presentation.id,
    variantId: presentation.variantId,
    packagingType: presentation.packagingType,
    unitsPerPresentation: presentation.unitsPerPresentation,
    soldOnlyComplete: presentation.soldOnlyComplete,
    sellingPriceCentavos: presentation.sellingPriceCentavos,
    archivedAt: presentation.archivedAt,
    createdAt: presentation.createdAt,
    updatedAt: presentation.updatedAt,
  };
}

function administrationProduct(seed: Seed) {
  return {
    ...seed.product,
    variants: [
      {
        ...seed.variant,
        presentations: [seed.presentation],
      },
    ],
  };
}

function salesProduct(seed: Seed) {
  return {
    ...seed.product,
    variants: [
      {
        ...seed.variant,
        presentations: [salesPresentation(seed.presentation)],
      },
    ],
  };
}

function administrationApp(database: CatalogTestDatabase) {
  return createCatalogApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
}

function salesApp(database: CatalogTestDatabase) {
  return createCatalogApp(database, {
    session: sessionFor("sales-1"),
    lookup: membershipFor(["sales"]),
  });
}

function observeCatalogReads(client: CatalogClient) {
  const counters = {
    readTransactions: 0,
    transactionReads: 0,
    directReads: 0,
    batchReads: 0,
    batchStatements: 0,
  };
  const observed = new Proxy(client, {
    get(target, property) {
      if (property === "transaction") {
        return async (mode?: "read" | "write" | "deferred") => {
          const transaction = await target.transaction(mode);
          if (mode === "read") counters.readTransactions += 1;
          return new Proxy(transaction, {
            get(transactionTarget, transactionProperty) {
              if (transactionProperty === "execute" && mode === "read") {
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
          if (mode === "read") {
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
  return { observed, counters };
}

function delayReadTransactionExecute(client: CatalogClient, delayMs: number) {
  return new Proxy(client, {
    get(target, property) {
      if (property === "transaction") {
        return async (mode?: "read" | "write" | "deferred") => {
          const transaction = await target.transaction(mode);
          if (mode !== "read") return transaction;
          return new Proxy(transaction, {
            get(transactionTarget, transactionProperty) {
              if (transactionProperty === "execute") {
                return async (...args: Parameters<typeof transactionTarget.execute>) => {
                  const result = await transactionTarget.execute(...args);
                  await new Promise<void>((resolve) => {
                    setTimeout(resolve, delayMs);
                  });
                  return result;
                };
              }
              const value = Reflect.get(transactionTarget, transactionProperty, transactionTarget);
              return typeof value === "function" ? value.bind(transactionTarget) : value;
            },
          });
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

function delayWriteTransactionFirstExecute(client: CatalogClient, delayMs: number) {
  return new Proxy(client, {
    get(target, property) {
      if (property === "transaction") {
        return async (mode?: "read" | "write" | "deferred") => {
          const transaction = await target.transaction(mode);
          if (mode !== "write") return transaction;
          let delayed = false;
          return new Proxy(transaction, {
            get(transactionTarget, transactionProperty) {
              if (transactionProperty === "execute") {
                return async (...args: Parameters<typeof transactionTarget.execute>) => {
                  const result = await transactionTarget.execute(...args);
                  if (!delayed) {
                    delayed = true;
                    await new Promise<void>((resolve) => {
                      setTimeout(resolve, delayMs);
                    });
                  }
                  return result;
                };
              }
              const value = Reflect.get(transactionTarget, transactionProperty, transactionTarget);
              return typeof value === "function" ? value.bind(transactionTarget) : value;
            },
          });
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
}

describe("catalog listing parameters", () => {
  it("keeps the unparameterized listing unchanged for sales and administration", async () => {
    const database = await openDatabase();
    const first = await seedProduct(database, "Globo tamaño #5", 1_000);
    const second = await seedProduct(database, "Inflador azul", 2_000);
    const administration = administrationApp(database);

    const defaultList = await administration.request(LIST_PATH);
    expect(defaultList.status).toBe(200);
    await expect(defaultList.json()).resolves.toEqual([
      administrationProduct(first),
      administrationProduct(second),
    ]);

    const sales = salesApp(database);
    const salesList = await sales.request(LIST_PATH);
    expect(salesList.status).toBe(200);
    const salesBody = await salesList.json();
    expect(salesBody).toEqual([salesProduct(first), salesProduct(second)]);
    expect(JSON.stringify(salesBody)).not.toContain("costCentavos");
  });

  it("matches the trimmed product name case-insensitively and ignores variant attributes", async () => {
    const database = await openDatabase();
    const globo = await seedProduct(database, "Globo tamaño #5", 1_000);
    const inflador = await seedProduct(database, "Inflador azul", 2_000);
    const app = administrationApp(database);

    const matched = await app.request(`${LIST_PATH}?query=${encodeURIComponent("  GLOBO  ")}`);
    expect(matched.status).toBe(200);
    await expect(matched.json()).resolves.toEqual([administrationProduct(globo)]);

    const variantAttribute = await app.request(`${LIST_PATH}?query=plateado`);
    expect(variantAttribute.status).toBe(200);
    await expect(variantAttribute.json()).resolves.toEqual([]);

    const missing = await app.request(`${LIST_PATH}?query=inexistente`);
    expect(missing.status).toBe(200);
    await expect(missing.json()).resolves.toEqual([]);

    const blank = await app.request(`${LIST_PATH}?query=${encodeURIComponent("   ")}`);
    expect(blank.status).toBe(200);
    await expect(blank.json()).resolves.toEqual([
      administrationProduct(globo),
      administrationProduct(inflador),
    ]);
  });

  it("matches accented and Ñ product names case-insensitively with Unicode folding", async () => {
    const database = await openDatabase();
    const tamano = await seedProduct(database, "GLOBO TAMAÑO #5", 1_000);
    const arbol = await seedProduct(database, "ÁRBOL DE NAVIDAD", 2_000);
    const muneco = await seedProduct(database, "Muñeco de nieve", 3_000);
    const app = administrationApp(database);

    const tamanoLower = await app.request(`${LIST_PATH}?query=${encodeURIComponent("tamaño")}`);
    expect(tamanoLower.status).toBe(200);
    await expect(tamanoLower.json()).resolves.toEqual([administrationProduct(tamano)]);

    const tamanoUpper = await app.request(`${LIST_PATH}?query=${encodeURIComponent("TAMAÑO")}`);
    expect(tamanoUpper.status).toBe(200);
    await expect(tamanoUpper.json()).resolves.toEqual([administrationProduct(tamano)]);

    const arbolLower = await app.request(`${LIST_PATH}?query=${encodeURIComponent("árbol")}`);
    expect(arbolLower.status).toBe(200);
    await expect(arbolLower.json()).resolves.toEqual([administrationProduct(arbol)]);

    const arbolMixed = await app.request(`${LIST_PATH}?query=${encodeURIComponent("Árbol")}`);
    expect(arbolMixed.status).toBe(200);
    await expect(arbolMixed.json()).resolves.toEqual([administrationProduct(arbol)]);

    const munecoUpper = await app.request(`${LIST_PATH}?query=${encodeURIComponent("MUÑECO")}`);
    expect(munecoUpper.status).toBe(200);
    await expect(munecoUpper.json()).resolves.toEqual([administrationProduct(muneco)]);
  });

  it("applies Unicode query matching before limit and after cursor paging", async () => {
    const database = await openDatabase();
    const first = await seedProduct(database, "MUÑECO ROJO", 1_000);
    const second = await seedProduct(database, "MUÑECO AZUL", 2_000);
    const third = await seedProduct(database, "MUÑECO VERDE", 3_000);
    await seedProduct(database, "Globo plateado", 4_000);
    const app = administrationApp(database);

    const firstPage = await app.request(
      `${LIST_PATH}?query=${encodeURIComponent("muñeco")}&limit=2`,
    );
    expect(firstPage.status).toBe(200);
    await expect(firstPage.json()).resolves.toEqual([
      administrationProduct(first),
      administrationProduct(second),
    ]);

    const secondPage = await app.request(
      `${LIST_PATH}?query=${encodeURIComponent("muñeco")}&limit=2&after=${second.product.id}`,
    );
    expect(secondPage.status).toBe(200);
    await expect(secondPage.json()).resolves.toEqual([administrationProduct(third)]);
  });

  it("includes archived products and effectively archived children only with includeArchived", async () => {
    const database = await openDatabase();
    const first = await seedProduct(database, "Globo activo", 1_000);
    const second = await seedProduct(database, "Globo archivado", 2_000);
    const archivedVariant = await archiveVariant(database.client, {
      variantId: first.variant.id,
      now: 3_000,
    });
    const archivedPresentation = await archivePresentation(database.client, {
      presentationId: first.presentation.id,
      now: 3_100,
    });
    const archivedProduct = await archiveProduct(database.client, {
      productId: second.product.id,
      now: 3_200,
    });
    const app = administrationApp(database);

    const defaultList = await app.request(LIST_PATH);
    expect(defaultList.status).toBe(200);
    await expect(defaultList.json()).resolves.toEqual([
      {
        ...first.product,
        variants: [],
      },
    ]);

    const explicitDefault = await app.request(`${LIST_PATH}?includeArchived=false`);
    expect(explicitDefault.status).toBe(200);
    await expect(explicitDefault.json()).resolves.toEqual([
      {
        ...first.product,
        variants: [],
      },
    ]);

    const all = await app.request(`${LIST_PATH}?includeArchived=true`);
    expect(all.status).toBe(200);
    await expect(all.json()).resolves.toEqual([
      {
        ...first.product,
        variants: [
          {
            ...archivedVariant,
            presentations: [archivedPresentation],
          },
        ],
      },
      {
        ...archivedProduct,
        variants: [
          {
            ...second.variant,
            presentations: [second.presentation],
          },
        ],
      },
    ]);

    const archivedSearch = await app.request(
      `${LIST_PATH}?query=archivado&includeArchived=true`,
    );
    expect(archivedSearch.status).toBe(200);
    await expect(archivedSearch.json()).resolves.toEqual([
      {
        ...archivedProduct,
        variants: [
          {
            ...second.variant,
            presentations: [second.presentation],
          },
        ],
      },
    ]);

    const hiddenArchivedSearch = await app.request(`${LIST_PATH}?query=archivado`);
    expect(hiddenArchivedSearch.status).toBe(200);
    await expect(hiddenArchivedSearch.json()).resolves.toEqual([]);
  });

  it("paginates over every product in the default order until fewer than limit return", async () => {
    const database = await openDatabase();
    const seeds: Seed[] = [];
    for (const index of [0, 1, 2, 3, 4]) {
      seeds.push(await seedProduct(database, `Producto ${index + 1}`, 1_000 + index * 1_000));
    }
    const app = administrationApp(database);

    const allResponse = await app.request(LIST_PATH);
    expect(allResponse.status).toBe(200);
    const all = (await allResponse.json()) as Array<{ id: string }>;
    expect(all.map((product) => product.id)).toEqual(seeds.map((seed) => seed.product.id));

    const firstPageResponse = await app.request(`${LIST_PATH}?limit=2`);
    expect(firstPageResponse.status).toBe(200);
    await expect(firstPageResponse.json()).resolves.toEqual([
      administrationProduct(seeds[0] as Seed),
      administrationProduct(seeds[1] as Seed),
    ]);

    const secondPageResponse = await app.request(
      `${LIST_PATH}?limit=2&after=${seeds[1]?.product.id}`,
    );
    expect(secondPageResponse.status).toBe(200);
    await expect(secondPageResponse.json()).resolves.toEqual([
      administrationProduct(seeds[2] as Seed),
      administrationProduct(seeds[3] as Seed),
    ]);

    const thirdPageResponse = await app.request(
      `${LIST_PATH}?limit=2&after=${seeds[3]?.product.id}`,
    );
    expect(thirdPageResponse.status).toBe(200);
    const thirdPage = (await thirdPageResponse.json()) as unknown[];
    expect(thirdPage).toEqual([administrationProduct(seeds[4] as Seed)]);
    expect(thirdPage.length).toBeLessThan(2);

    const endResponse = await app.request(
      `${LIST_PATH}?limit=2&after=${seeds[4]?.product.id}`,
    );
    expect(endResponse.status).toBe(200);
    await expect(endResponse.json()).resolves.toEqual([]);
  });

  it("paginates products sharing created_at without duplicates or gaps", async () => {
    const database = await openDatabase();
    const seeds: Seed[] = [];
    for (const index of [0, 1, 2, 3, 4]) {
      seeds.push(await seedProduct(database, `Producto ${index + 1}`, 5_000));
    }
    const app = administrationApp(database);

    const allResponse = await app.request(LIST_PATH);
    expect(allResponse.status).toBe(200);
    const all = (await allResponse.json()) as Array<{ id: string }>;
    const allIds = all.map((product) => product.id);
    expect(allIds).toHaveLength(5);
    expect(new Set(allIds).size).toBe(5);

    const firstPage = await app.request(`${LIST_PATH}?limit=2`);
    expect(firstPage.status).toBe(200);
    const firstIds = ((await firstPage.json()) as Array<{ id: string }>).map(
      (product) => product.id,
    );
    expect(firstIds).toHaveLength(2);

    const secondPage = await app.request(`${LIST_PATH}?limit=2&after=${firstIds[1]}`);
    expect(secondPage.status).toBe(200);
    const secondIds = ((await secondPage.json()) as Array<{ id: string }>).map(
      (product) => product.id,
    );
    expect(secondIds).toHaveLength(2);

    const thirdPage = await app.request(`${LIST_PATH}?limit=2&after=${secondIds[1]}`);
    expect(thirdPage.status).toBe(200);
    const thirdBody = (await thirdPage.json()) as Array<{ id: string }>;
    const thirdIds = thirdBody.map((product) => product.id);
    expect(thirdIds).toHaveLength(1);
    expect(thirdBody.length).toBeLessThan(2);

    const collected = [...firstIds, ...secondIds, ...thirdIds];
    expect(collected).toEqual(allIds);
    expect(new Set(collected).size).toBe(5);

    const endPage = await app.request(`${LIST_PATH}?limit=2&after=${thirdIds[0]}`);
    expect(endPage.status).toBe(200);
    await expect(endPage.json()).resolves.toEqual([]);
  });

  it("returns 400 with the contract error for invalid listing parameters", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const app = administrationApp(database);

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

    const unchanged = await app.request(LIST_PATH);
    expect(unchanged.status).toBe(200);
    await expect(unchanged.json()).resolves.toEqual([administrationProduct(seed)]);
  });

  it("requires an authenticated staff member with catalog:read", async () => {
    const database = await openDatabase();
    await seedProduct(database, "Globo tamaño #5", 1_000);

    const anonymous = createCatalogApp(database, { session: sessionFor(null) });
    const unauthorized = await anonymous.request(`${LIST_PATH}?query=globo&limit=1`);
    expect(unauthorized.status).toBe(401);
    await expect(unauthorized.json()).resolves.toEqual({ message: "Authentication required" });

    const fulfillment = createCatalogApp(database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const forbidden = await fulfillment.request(
      `${LIST_PATH}?query=globo&includeArchived=true&limit=1`,
    );
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({ message: "Permission denied" });

    const sales = salesApp(database);
    const allowed = await sales.request(`${LIST_PATH}?query=globo&limit=1`);
    expect(allowed.status).toBe(200);
  });

  it("keeps cost visibility tied to costs:read for parameterized listings", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);

    const sales = salesApp(database);
    const salesResponse = await sales.request(`${LIST_PATH}?query=globo&limit=1`);
    expect(salesResponse.status).toBe(200);
    const salesBody = await salesResponse.json();
    expect(salesBody).toEqual([salesProduct(seed)]);
    expect(JSON.stringify(salesBody)).not.toContain("costCentavos");

    const administration = administrationApp(database);
    const administrationResponse = await administration.request(
      `${LIST_PATH}?query=globo&limit=1`,
    );
    expect(administrationResponse.status).toBe(200);
    await expect(administrationResponse.json()).resolves.toEqual([administrationProduct(seed)]);
  });

  it("reads the listing in one read batch without detaching a transaction connection", async () => {
    const database = await openDatabase();
    await seedProduct(database, "Globo tamaño #5", 1_000);
    const { observed, counters } = observeCatalogReads(database.client);

    const first = await listCatalogForAdministration(observed);
    const second = await listCatalogForAdministration(observed);

    expect(first).toHaveLength(1);
    expect(second).toEqual(first);
    expect(counters.batchReads).toBe(2);
    expect(counters.batchStatements).toBe(6);
    expect(counters.readTransactions).toBe(0);
    expect(counters.transactionReads).toBe(0);
    expect(counters.directReads).toBe(0);
  });

  it("keeps a concurrent catalog archive succeeding while a listing snapshot is delayed", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const client = delayReadTransactionExecute(database.client, 10);

    const results = await Promise.allSettled([
      listCatalogForAdministration(client),
      archiveProduct(client, { productId: seed.product.id, now: 2_000 }),
    ]);

    expect(results[0]?.status).toBe("fulfilled");
    expect(results[1]?.status).toBe("fulfilled");
    const listed = results[0]?.status === "fulfilled" ? results[0].value : [];
    const archived = results[1]?.status === "fulfilled" ? results[1].value : null;
    expect(listed).toEqual([administrationProduct(seed)]);
    expect(archived).toEqual({
      ...seed.product,
      archivedAt: 2_000,
      updatedAt: 2_000,
    });
    await expect(listCatalogForAdministration(database.client)).resolves.toEqual([]);
  });

  it("keeps a listing succeeding while a catalog archive is in progress", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const client = delayWriteTransactionFirstExecute(database.client, 10);

    const archivePromise = archiveProduct(client, { productId: seed.product.id, now: 2_000 });
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 1);
    });
    const listingPromise = listCatalogForAdministration(client);
    const [archived, listed] = await Promise.all([archivePromise, listingPromise]);

    expect(archived).toEqual({
      ...seed.product,
      archivedAt: 2_000,
      updatedAt: 2_000,
    });
    expect(listed).toEqual([administrationProduct(seed)]);
  });

  it("keeps a concurrent inventory movement succeeding while a listing snapshot is delayed", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const client = delayReadTransactionExecute(database.client, 10);
    const idempotencyKey = randomUUID();

    const results = await Promise.allSettled([
      listCatalogForAdministration(client),
      recordStockMovement(client, {
        presentationId: seed.presentation.id,
        kind: "receipt",
        quantity: 5,
        idempotencyKey,
        now: 2_000,
      }),
    ]);

    expect(results[0]?.status).toBe("fulfilled");
    expect(results[1]?.status).toBe("fulfilled");
    const listed = results[0]?.status === "fulfilled" ? results[0].value : [];
    const movement = results[1]?.status === "fulfilled" ? results[1].value : null;
    expect(listed).toEqual([administrationProduct(seed)]);
    expect(movement).toEqual({
      id: expect.any(String),
      presentationId: seed.presentation.id,
      kind: "receipt",
      direction: null,
      quantity: 5,
      reason: null,
      actorId: null,
      createdAt: 2_000,
    });
    await expect(getPresentationStock(database.client, seed.presentation.id)).resolves.toEqual({
      presentationId: seed.presentation.id,
      onHand: 5,
      reserved: 0,
      available: 5,
    });
  });

  it("keeps a listing succeeding while an inventory movement is in progress", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const client = delayWriteTransactionFirstExecute(database.client, 10);

    const movementPromise = recordStockMovement(client, {
      presentationId: seed.presentation.id,
      kind: "receipt",
      quantity: 5,
      idempotencyKey: randomUUID(),
      now: 2_000,
    });
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 1);
    });
    const listingPromise = listCatalogForAdministration(client);
    const [movement, listed] = await Promise.all([movementPromise, listingPromise]);

    expect(movement).toMatchObject({
      presentationId: seed.presentation.id,
      kind: "receipt",
      quantity: 5,
      createdAt: 2_000,
    });
    expect(listed).toEqual([administrationProduct(seed)]);
  });
});
