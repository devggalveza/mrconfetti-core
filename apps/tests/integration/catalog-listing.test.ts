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
  type AdministrationPresentationView,
  type ProductView,
  type VariantView,
} from "../../../packages/db/src/catalog/catalog";
import {
  getPresentationStock,
  recordStockMovement,
} from "../../../packages/db/src/inventory/inventory";
import {
  catalogDatabaseForClient,
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";

const LIST_PATH = "/api/catalog/products";
const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const BULK_MATCHING_PRODUCTS = 32_767;
const BULK_SEARCH_QUERY = "muñeco masivo";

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
  const created = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: now + 20,
  });
  const presentation = await updatePresentationPrices(database.db, {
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

async function seedBulkProducts(
  database: CatalogTestDatabase,
  count: number,
): Promise<void> {
  await database.client.execute({
    sql: `WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM seq WHERE n < ?)
      INSERT INTO catalog_product (id, name, created_at, updated_at)
      SELECT printf('00000000-0000-4000-8000-%012d', n),
        printf('MUÑECO MASIVO %05d', n),
        1000 + n,
        1000 + n
      FROM seq`,
    args: [count],
  });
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

function observeCatalogReads(client: CatalogTestDatabase["client"]) {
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
  return { client: observed, db: catalogDatabaseForClient(observed), counters };
}

function holdReadSnapshot(client: CatalogTestDatabase["client"]) {
  let releaseSnapshot = (): void => {};
  let markSnapshotCaptured = (): void => {};
  const snapshotCaptured = new Promise<void>((resolve) => {
    markSnapshotCaptured = resolve;
  });
  const releaseGate = new Promise<void>((resolve) => {
    releaseSnapshot = resolve;
  });
  const held = new Proxy(client, {
    get(target, property) {
      if (property === "transaction") {
        return async (mode?: "read" | "write" | "deferred") => {
          const transaction = await target.transaction(mode);
          if (mode !== "read") return transaction;
          let captured = false;
          return new Proxy(transaction, {
            get(transactionTarget, transactionProperty) {
              if (transactionProperty === "execute") {
                return async (...args: Parameters<typeof transactionTarget.execute>) => {
                  const result = await transactionTarget.execute(...args);
                  if (!captured) {
                    captured = true;
                    markSnapshotCaptured();
                    await releaseGate;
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
      if (property === "batch") {
        return async (
          statements: Array<{ sql: string; args?: Array<string | number> }>,
          mode?: "read" | "write" | "deferred",
        ) => {
          const resultSets = await target.batch(statements, mode);
          if (mode !== "write") {
            markSnapshotCaptured();
            await releaseGate;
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
    db: catalogDatabaseForClient(held),
    snapshotCaptured,
    release: () => {
      releaseSnapshot();
    },
  };
}

function holdWriteTransaction(client: CatalogTestDatabase["client"]) {
  let releaseWrite = (): void => {};
  let markWriteHeld = (): void => {};
  const writeHeld = new Promise<void>((resolve) => {
    markWriteHeld = resolve;
  });
  const releaseGate = new Promise<void>((resolve) => {
    releaseWrite = resolve;
  });
  const held = new Proxy(client, {
    get(target, property) {
      if (property === "transaction") {
        return async (mode?: "read" | "write" | "deferred") => {
          const transaction = await target.transaction(mode);
          if (mode !== "write" && mode !== undefined) return transaction;
          let heldOnce = false;
          return new Proxy(transaction, {
            get(transactionTarget, transactionProperty) {
              if (transactionProperty === "execute") {
                return async (...args: Parameters<typeof transactionTarget.execute>) => {
                  const result = await transactionTarget.execute(...args);
                  if (!heldOnce) {
                    heldOnce = true;
                    markWriteHeld();
                    await releaseGate;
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
  return {
    client: held,
    db: catalogDatabaseForClient(held),
    writeHeld,
    release: () => {
      releaseWrite();
    },
  };
}

function injectMissingListingCandidate(client: CatalogTestDatabase["client"]) {
  let injections = 0;
  const candidatePattern =
    /^select "catalog_product"\."id", "catalog_product"\."name", "catalog_variant"\."id"/i;
  const observed = new Proxy(client, {
    get(target, property) {
      if (property === "batch") {
        return async (
          statements: Array<{ sql: string; args?: Array<string | number> }>,
          mode?: "read" | "write" | "deferred",
        ) => {
          const resultSets = await target.batch(statements, mode);
          if (mode === "write") return resultSets;
          return resultSets.map((resultSet, index) => {
            const statement = statements[index]?.sql;
            if (statement === undefined || !candidatePattern.test(statement)) {
              return resultSet;
            }
            injections += 1;
            const injectedRow = {
              0: MISSING_ID,
              1: "MUÑECO FANTASMA",
              2: null,
            };
            Object.defineProperty(injectedRow, "length", { value: 3 });
            return {
              ...resultSet,
              rows: [injectedRow, ...resultSet.rows],
            };
          });
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  return {
    client: observed,
    db: catalogDatabaseForClient(observed),
    injections: () => injections,
  };
}

function observeCatalogStatementRows(client: CatalogTestDatabase["client"]) {
  const batches: Array<{ statements: string[]; rowCounts: number[] }> = [];
  const observed = new Proxy(client, {
    get(target, property) {
      if (property === "batch") {
        return async (
          statements: Array<{ sql: string; args?: Array<string | number> }>,
          mode?: "read" | "write" | "deferred",
        ) => {
          const resultSets = await target.batch(statements, mode);
          if (mode !== "write") {
            batches.push({
              statements: statements.map((statement) => statement.sql),
              rowCounts: resultSets.map((resultSet) => resultSet.rows.length),
            });
          }
          return resultSets;
        };
      }
      const value = Reflect.get(target, property, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  const tableOf = (statement: string): string | undefined =>
    /^select\b[^()]*?\bfrom\s+"?(catalog_product|catalog_variant|catalog_presentation)"?(?=\s|$)/i.exec(statement)?.[1];
  const rowCount = (table: string) =>
    batches.reduce(
      (total, batch) =>
        total +
        batch.statements.reduce(
          (sum, sql, index) =>
            tableOf(sql) === table ? sum + (batch.rowCounts[index] ?? 0) : sum,
          0,
        ),
      0,
    );
  return {
    client: observed,
    db: catalogDatabaseForClient(observed),
    productRows: () => rowCount("catalog_product"),
    variantRows: () => rowCount("catalog_variant"),
    presentationRows: () => rowCount("catalog_presentation"),
  };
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

  it("matches the trimmed product name case-insensitively and finds variant attributes", async () => {
    const database = await openDatabase();
    const globo = await seedProduct(database, "Globo tamaño #5", 1_000);
    const inflador = await seedProduct(database, "Inflador azul", 2_000);
    const app = administrationApp(database);

    const matched = await app.request(`${LIST_PATH}?query=${encodeURIComponent("  GLOBO  ")}`);
    expect(matched.status).toBe(200);
    await expect(matched.json()).resolves.toEqual([administrationProduct(globo)]);

    const variantAttribute = await app.request(`${LIST_PATH}?query=plateado`);
    expect(variantAttribute.status).toBe(200);
    await expect(variantAttribute.json()).resolves.toEqual([
      administrationProduct(globo),
      administrationProduct(inflador),
    ]);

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

  it("matches every word within one visible variant ignoring accents", async () => {
    const database = await openDatabase();
    const balloon = await createProduct(database.db, {
      name: "Globo metálico",
      variantAttributes: [
        { name: "Talla" },
        { name: "Color" },
        { name: "Diseño" },
        { name: "Material" },
      ],
      now: 1_000,
    });
    const attributeId = (attributeName: string): string => {
      const attribute = balloon.variantAttributes.find((entry) => entry.name === attributeName);
      if (attribute === undefined) throw new Error(`Missing attribute ${attributeName}`);
      return attribute.id;
    };
    await addVariant(database.db, {
      productId: balloon.id,
      attributes: [
        { attributeId: attributeId("Talla"), value: "#5" },
        { attributeId: attributeId("Color"), value: "Azul marino" },
      ],
      now: 1_010,
    });
    const goldVariant = await addVariant(database.db, {
      productId: balloon.id,
      attributes: [
        { attributeId: attributeId("Talla"), value: "#7" },
        { attributeId: attributeId("Color"), value: "Dorado" },
        { attributeId: attributeId("Diseño"), value: "Corazón" },
        { attributeId: attributeId("Material"), value: "Látex" },
      ],
      now: 1_020,
    });
    const curtain = await createProduct(database.db, { name: "Cortina metálica", now: 2_000 });
    const app = administrationApp(database);
    const search = async (query: string, extra = "") => {
      const response = await app.request(
        `${LIST_PATH}?query=${encodeURIComponent(query)}${extra}`,
      );
      expect(response.status).toBe(200);
      const products = (await response.json()) as { id: string; variants: unknown[] }[];
      return products.map(({ id, variants }) => [id, variants.length]);
    };

    expect(await search("metalica")).toEqual([[curtain.id, 0]]);
    expect(await search("METALIC")).toEqual([[balloon.id, 2], [curtain.id, 0]]);
    expect(await search("azul marino")).toEqual([[balloon.id, 2]]);
    expect(await search("dorado   globo")).toEqual([[balloon.id, 2]]);
    expect(await search("corazon latex")).toEqual([[balloon.id, 2]]);
    expect(await search("azul dorado")).toEqual([]);
    expect(await search("metalic", "&limit=1")).toEqual([[balloon.id, 2]]);
    expect(await search("metalic", `&limit=1&after=${balloon.id}`)).toEqual([[curtain.id, 0]]);

    await archiveVariant(database.db, { variantId: goldVariant.id, now: 3_000 });
    expect(await search("dorado")).toEqual([]);
    expect(await search("dorado", "&includeArchived=true")).toEqual([[balloon.id, 2]]);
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
    const archivedVariant = await archiveVariant(database.db, {
      variantId: first.variant.id,
      now: 3_000,
    });
    const archivedPresentation = await archivePresentation(database.db, {
      presentationId: first.presentation.id,
      now: 3_100,
    });
    const archivedProduct = await archiveProduct(database.db, {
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

  it("returns every matching product when unbounded search exceeds the bound-variable ceiling", async () => {
    const database = await openDatabase();
    const first = await seedProduct(database, "Muñeco masivo inicial", 1);
    await seedBulkProducts(database, BULK_MATCHING_PRODUCTS - 1);

    const listed = await listCatalogForAdministration(database.db, {
      query: BULK_SEARCH_QUERY,
    });

    expect(listed).toHaveLength(BULK_MATCHING_PRODUCTS);
    expect(listed[0]).toEqual(administrationProduct(first));
    expect(listed[1]?.id).toBe("00000000-0000-4000-8000-000000000001");
    expect(listed[1]?.createdAt).toBe(1001);
    expect(listed.at(-1)?.id).toBe(
      `00000000-0000-4000-8000-${String(BULK_MATCHING_PRODUCTS - 1).padStart(12, "0")}`,
    );
    expect(listed.at(-1)?.createdAt).toBe(1000 + BULK_MATCHING_PRODUCTS - 1);
    expect(listed.every((product, index) =>
      index === 0 || product.createdAt > (listed[index - 1]?.createdAt ?? 0),
    )).toBe(true);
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
    const { db: observedDb, counters } = observeCatalogReads(database.client);

    const first = await listCatalogForAdministration(observedDb);
    const second = await listCatalogForAdministration(observedDb);

    expect(first).toHaveLength(1);
    expect(second).toEqual(first);
    expect(counters.batchReads).toBe(2);
    expect(counters.batchStatements).toBe(10);
    expect(counters.readTransactions).toBe(0);
    expect(counters.transactionReads).toBe(0);
    expect(counters.directReads).toBe(0);
  });

  it("bounds product, variant and presentation rows to the returned page", async () => {
    const database = await openDatabase();
    const first = await seedProduct(database, "MUÑECO ROJO", 1_000);
    const second = await seedProduct(database, "MUÑECO AZUL", 2_000);
    const third = await seedProduct(database, "MUÑECO VERDE", 3_000);

    const page = observeCatalogStatementRows(database.client);
    const listed = await listCatalogForAdministration(page.db, { limit: 1 });
    expect(listed).toEqual([administrationProduct(first)]);
    expect(page.productRows()).toBe(1);
    expect(page.variantRows()).toBe(1);
    expect(page.presentationRows()).toBe(1);

    const queryPage = observeCatalogStatementRows(database.client);
    const matched = await listCatalogForAdministration(queryPage.db, {
      query: "muñeco",
      limit: 1,
    });
    expect(matched).toEqual([administrationProduct(first)]);
    expect(queryPage.productRows()).toBe(4);
    expect(queryPage.variantRows()).toBe(1);
    expect(queryPage.presentationRows()).toBe(1);
    expect(second.product.id).not.toBe(first.product.id);
    expect(third.product.id).not.toBe(first.product.id);
  });

  it("returns a retryable conflict instead of an underfilled page when revalidation is exhausted", async () => {
    const database = await openDatabase();
    await seedProduct(database, "MUÑECO REAL", 1_000);
    const before = await listCatalogForAdministration(database.db);
    const injected = injectMissingListingCandidate(database.client);
    const app = createCatalogApp(database, {
      db: injected.db,
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });

    const response = await app.request(
      `${LIST_PATH}?query=${encodeURIComponent("muñeco")}&limit=1`,
    );

    expect(injected.injections()).toBe(3);
    expect(response.status).toBe(409);
    expect(response.headers.get("content-type")).toContain("application/json");
    await expect(response.json()).resolves.toEqual({ message: "Conflict" });
    await expect(listCatalogForAdministration(database.db)).resolves.toEqual(before);
  });

  it("overlaps a catalog archive with a listing snapshot while both succeed", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const held = holdReadSnapshot(database.client);

    const listingPromise = listCatalogForAdministration(held.db);
    await held.snapshotCaptured;
    const archived = await archiveProduct(held.db, {
      productId: seed.product.id,
      now: 2_000,
    }).finally(() => {
      held.release();
    });
    const listed = await listingPromise;

    expect(archived).toEqual({
      ...seed.product,
      archivedAt: 2_000,
      updatedAt: 2_000,
    });
    expect(listed).toEqual([administrationProduct(seed)]);
    await expect(listCatalogForAdministration(database.db)).resolves.toEqual([]);
  });

  it("keeps a listing succeeding while a catalog archive is in progress", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const held = holdWriteTransaction(database.client);

    const archivePromise = archiveProduct(held.db, {
      productId: seed.product.id,
      now: 2_000,
    });
    await held.writeHeld;
    const listed = await listCatalogForAdministration(held.db).finally(() => {
      held.release();
    });
    const archived = await archivePromise;

    expect(listed).toEqual([administrationProduct(seed)]);
    expect(archived).toEqual({
      ...seed.product,
      archivedAt: 2_000,
      updatedAt: 2_000,
    });
  });

  it("overlaps an inventory movement with a listing snapshot while both succeed", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const held = holdReadSnapshot(database.client);
    const idempotencyKey = randomUUID();

    const listingPromise = listCatalogForAdministration(held.db);
    await held.snapshotCaptured;
    const movement = await recordStockMovement(held.db, {
      presentationId: seed.presentation.id,
      kind: "receipt",
      quantity: 5,
      idempotencyKey,
      now: 2_000,
    }).finally(() => {
      held.release();
    });
    const listed = await listingPromise;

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
    expect(listed).toEqual([administrationProduct(seed)]);
    await expect(getPresentationStock(database.db, seed.presentation.id)).resolves.toEqual({
      presentationId: seed.presentation.id,
      onHand: 5,
      reserved: 0,
      available: 5,
    });
  });

  it("keeps a listing succeeding while an inventory movement is in progress", async () => {
    const database = await openDatabase();
    const seed = await seedProduct(database, "Globo tamaño #5", 1_000);
    const held = holdWriteTransaction(database.client);

    const movementPromise = recordStockMovement(held.db, {
      presentationId: seed.presentation.id,
      kind: "receipt",
      quantity: 5,
      idempotencyKey: randomUUID(),
      now: 2_000,
    });
    await held.writeHeld;
    const listed = await listCatalogForAdministration(held.db).finally(() => {
      held.release();
    });
    const movement = await movementPromise;

    expect(listed).toEqual([administrationProduct(seed)]);
    expect(movement).toMatchObject({
      presentationId: seed.presentation.id,
      kind: "receipt",
      quantity: 5,
      createdAt: 2_000,
    });
  });
});
