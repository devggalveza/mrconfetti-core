import { afterEach, describe, expect, it } from "vitest";

import {
  CatalogError,
  addPresentation,
  addVariant,
  createProduct,
  getProductForAdministration,
  getProductForSales,
  isCatalogError,
  listCatalogForAdministration,
  listCatalogForSales,
  updatePresentationPrices,
  type CatalogErrorCode,
} from "../../../packages/db/src/catalog/catalog";
import type { Database } from "../../../packages/db/src/database";
import {
  catalogDatabaseForClient,
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<CatalogTestDatabase> => {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

const expectCode = async (action: Promise<unknown>, code: CatalogErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CatalogError);
  expect(isCatalogError(caught)).toBe(true);
  expect((caught as CatalogError).code).toBe(code);
};

const seedPresentation = async (
  db: Database,
): Promise<{ productId: string; variantId: string; presentationId: string }> => {
  const product = await createProduct(db, {
    name: "Globo plateado tamaño #5",
    variantAttributes: [
      { name: "Talla" },
      { name: "Color" },
      { name: "Diseño" },
      { name: "Material" },
    ],
    now: 1_000,
  });
  const attributeId = (name: string): string => {
    const attribute = product.variantAttributes.find((entry) => entry.name === name);
    if (attribute === undefined) throw new Error(`Missing attribute ${name}`);
    return attribute.id;
  };
  const variant = await addVariant(db, {
    productId: product.id,
    attributes: [
      { attributeId: attributeId("Talla"), value: "#5" },
      { attributeId: attributeId("Color"), value: "plateado" },
      { attributeId: attributeId("Diseño"), value: "liso" },
      { attributeId: attributeId("Material"), value: "látex" },
    ],
    now: 1_100,
  });
  const presentation = await addPresentation(db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: 1_200,
  });
  await updatePresentationPrices(db, {
    presentationId: presentation.id,
    sellingPriceCentavos: 500,
    costCentavos: 300,
    now: 1_300,
  });
  return { productId: product.id, variantId: variant.id, presentationId: presentation.id };
};

function recordCatalogStatements(client: CatalogTestDatabase["client"]) {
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
  return { db: catalogDatabaseForClient(observed), statements };
}

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

describe("catalog persistence lifecycle", () => {
  it("stores products, variants and presentations with cost only in administration projections", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, {
      name: "  Globo plateado tamaño #5  ",
      variantAttributes: [
        { name: "Talla" },
        { name: "Color" },
        { name: "Diseño" },
        { name: "Material" },
      ],
      now: 1_000,
    });
    expect(product.name).toBe("Globo plateado tamaño #5");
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
        { attributeId: attributeId("Diseño"), value: "liso" },
        { attributeId: attributeId("Material"), value: "látex" },
      ],
      now: 1_100,
    });
    expect(variant).toMatchObject({
      productId: product.id,
      attributes: [
        { attributeId: attributeId("Talla"), name: "Talla", value: "#5" },
        { attributeId: attributeId("Color"), name: "Color", value: "plateado" },
        { attributeId: attributeId("Diseño"), name: "Diseño", value: "liso" },
        { attributeId: attributeId("Material"), name: "Material", value: "látex" },
      ],
      createdAt: 1_100,
      updatedAt: 1_100,
    });
    const bag = await addPresentation(database.db, {
      variantId: variant.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: false,
      now: 1_200,
    });
    const loose = await addPresentation(database.db, {
      variantId: variant.id,
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      now: 1_300,
    });
    const priced = await updatePresentationPrices(database.db, {
      presentationId: bag.id,
      sellingPriceCentavos: 1_250,
      costCentavos: 800,
      now: 1_400,
    });
    expect(priced).toMatchObject({ sellingPriceCentavos: 1_250, costCentavos: 800, updatedAt: 1_400 });
    const inflator = await createProduct(database.db, { name: "Inflador", now: 1_500 });
    const inflatorVariant = await addVariant(database.db, { productId: inflator.id, now: 1_600 });
    const box = await addPresentation(database.db, {
      variantId: inflatorVariant.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
      now: 1_700,
    });

    const salesProduct = await getProductForSales(database.db, product.id);
    expect(salesProduct).toMatchObject({ id: product.id, name: product.name });
    const salesBag = salesProduct?.variants[0]?.presentations.find((entry) => entry.id === bag.id);
    expect(salesBag).toMatchObject({
      id: bag.id,
      variantId: variant.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: false,
      sellingPriceCentavos: 1_250,
    });
    expect(salesBag).not.toHaveProperty("costCentavos");
    expect(salesProduct?.variants[0]?.presentations.find((entry) => entry.id === loose.id)).toMatchObject({
      packagingType: "loose_units",
      unitsPerPresentation: 1,
    });
    const sales = await listCatalogForSales(database.db);
    expect(sales).toHaveLength(2);
    expect(sales.flatMap((entry) => entry.variants.flatMap((item) => item.presentations)).every((entry) => !("costCentavos" in entry))).toBe(true);

    const administrationProduct = await getProductForAdministration(database.db, product.id);
    const administrationBag = administrationProduct?.variants[0]?.presentations.find((entry) => entry.id === bag.id);
    expect(administrationBag).toMatchObject({ costCentavos: 800, sellingPriceCentavos: 1_250 });
    expect(administrationBag).toHaveProperty("costCentavos", 800);
    const administration = await listCatalogForAdministration(database.db);
    const administrationInflator = administration.find((entry) => entry.id === inflator.id);
    expect(administrationInflator?.variants[0]?.presentations[0]).toMatchObject({
      id: box.id,
      soldOnlyComplete: true,
    });
    await expect(getProductForSales(database.db, MISSING_ID)).resolves.toBeNull();
    await expect(getProductForAdministration(database.db, MISSING_ID)).resolves.toBeNull();
  });

  it("returns empty classification without variants for name-only database creates", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, { name: "Globo", now: 1_000 });
    expect(product).toEqual({
      id: expect.any(String),
      name: "Globo",
      variantAttributes: [],
      category: null,
      tags: [],
      archivedAt: null,
      createdAt: 1_000,
      updatedAt: 1_000,
    });
    expect("variants" in product).toBe(false);
  });

  it("updates selling price and cost independently with monotonic timestamps", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, { name: "Globo", now: 1_000 });
    const variant = await addVariant(database.db, { productId: product.id, now: 1_000 });
    const presentation = await addPresentation(database.db, {
      variantId: variant.id,
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      now: 1_000,
    });

    await expect(
      updatePresentationPrices(database.db, { presentationId: presentation.id, sellingPriceCentavos: 1_000, now: 2_000 }),
    ).resolves.toMatchObject({ sellingPriceCentavos: 1_000, costCentavos: null, updatedAt: 2_000 });
    await expect(
      updatePresentationPrices(database.db, { presentationId: presentation.id, costCentavos: 650, now: 1_500 }),
    ).resolves.toMatchObject({ sellingPriceCentavos: 1_000, costCentavos: 650, updatedAt: 2_001 });
    await expect(
      updatePresentationPrices(database.db, { presentationId: presentation.id, sellingPriceCentavos: 0, now: 3_000 }),
    ).resolves.toMatchObject({ sellingPriceCentavos: 0, costCentavos: 650, updatedAt: 3_000 });
  });

  it("rejects invalid input and missing references without changing stored data", async () => {
    const database = await openDatabase();
    const { productId, variantId, presentationId } = await seedPresentation(database.db);
    const product = await getProductForAdministration(database.db, productId);
    const attributeId = product?.variantAttributes.find((entry) => entry.name === "Color")?.id;
    if (attributeId === undefined) throw new Error("Missing Color attribute");
    const before = await listCatalogForAdministration(database.db);

    await expectCode(createProduct(database.db, { name: "" }), "INVALID_INPUT");
    await expectCode(createProduct(database.db, { name: "   " }), "INVALID_INPUT");
    await expectCode(createProduct(database.db, { name: "Válido", now: -1 }), "INVALID_INPUT");
    await expectCode(addVariant(database.db, { productId: MISSING_ID }), "PRODUCT_NOT_FOUND");
    await expectCode(addVariant(database.db, { productId: "not-a-uuid" }), "INVALID_INPUT");
    await expectCode(addVariant(database.db, { productId, attributes: [{ attributeId, value: "" }] }), "INVALID_INPUT");
    await expectCode(addVariant(database.db, { productId, attributes: [{ attributeId, value: "#7" }, { attributeId, value: "#8" }] }), "INVALID_INPUT");
    await expectCode(addPresentation(database.db, { variantId: MISSING_ID, packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), "VARIANT_NOT_FOUND");
    await expectCode(addPresentation(database.db, { variantId: "not-a-uuid", packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.db, { variantId, packagingType: "loose_units", unitsPerPresentation: 0, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.db, { variantId, packagingType: "loose_units", unitsPerPresentation: -5, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.db, { variantId, packagingType: "loose_units", unitsPerPresentation: 1.5, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.db, { variantId, packagingType: "open_box" as never, unitsPerPresentation: 1, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.db, { variantId, packagingType: "closed_packaging", unitsPerPresentation: 1, soldOnlyComplete: "yes" as never }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.db, { presentationId: MISSING_ID, sellingPriceCentavos: 100 }), "PRESENTATION_NOT_FOUND");
    await expectCode(updatePresentationPrices(database.db, { presentationId, sellingPriceCentavos: -1 }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.db, { presentationId, costCentavos: -100 }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.db, { presentationId }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.db, { presentationId, sellingPriceCentavos: 100, now: -5 }), "INVALID_INPUT");

    await expect(listCatalogForAdministration(database.db)).resolves.toEqual(before);
  });

  it("enforces unique variant attribute combinations per product including empty attributes", async () => {
    const database = await openDatabase();
    const first = await createProduct(database.db, {
      name: "Globo rojo",
      variantAttributes: [{ name: "Talla" }, { name: "Color" }, { name: "Diseño" }],
    });
    const second = await createProduct(database.db, {
      name: "Globo azul",
      variantAttributes: [{ name: "Talla" }, { name: "Color" }, { name: "Diseño" }],
    });
    const attributeId = (product: typeof first, name: string): string => {
      const attribute = product.variantAttributes.find((entry) => entry.name === name);
      if (attribute === undefined) throw new Error(`Missing attribute ${name}`);
      return attribute.id;
    };
    const firstTalla = attributeId(first, "Talla");
    const firstColor = attributeId(first, "Color");
    const firstDesign = attributeId(first, "Diseño");
    const secondTalla = attributeId(second, "Talla");
    const secondColor = attributeId(second, "Color");
    const secondDesign = attributeId(second, "Diseño");
    await addVariant(database.db, {
      productId: first.id,
      attributes: [
        { attributeId: firstTalla, value: "#5" },
        { attributeId: firstColor, value: "rojo" },
        { attributeId: firstDesign, value: "liso" },
      ],
    });
    await expectCode(
      addVariant(database.db, {
        productId: first.id,
        attributes: [
          { attributeId: firstDesign, value: "liso" },
          { attributeId: firstTalla, value: "#5" },
          { attributeId: firstColor, value: "rojo" },
        ],
      }),
      "DUPLICATE_VARIANT",
    );
    await expect(
      addVariant(database.db, {
        productId: first.id,
        attributes: [
          { attributeId: firstTalla, value: "#5" },
          { attributeId: firstColor, value: "rojo" },
          { attributeId: firstDesign, value: "estampado" },
        ],
      }),
    ).resolves.toMatchObject({
      attributes: expect.arrayContaining([
        { attributeId: expect.any(String), name: "Diseño", value: "estampado" },
      ]),
    });
    await expect(
      addVariant(database.db, {
        productId: second.id,
        attributes: [
          { attributeId: secondTalla, value: "#5" },
          { attributeId: secondColor, value: "rojo" },
          { attributeId: secondDesign, value: "liso" },
        ],
      }),
    ).resolves.toMatchObject({ productId: second.id });
    await addVariant(database.db, { productId: first.id });
    await expectCode(addVariant(database.db, { productId: first.id }), "DUPLICATE_VARIANT");
  });

  it("does not read the cost column for sales listings or detail", async () => {
    const database = await openDatabase();
    const { productId } = await seedPresentation(database.db);
    const recorded = recordCatalogStatements(database.client);

    await listCatalogForSales(recorded.db);
    const listingStatements = recorded.statements.splice(0);
    expect(listingStatements.some((statement) => statement.includes('from "catalog_presentation"'))).toBe(true);
    expect(listingStatements.every((statement) => !statement.includes("cost_centavos"))).toBe(true);

    await getProductForSales(recorded.db, productId);
    const detailStatements = recorded.statements.splice(0);
    expect(detailStatements.some((statement) => statement.includes('from "catalog_presentation"'))).toBe(true);
    expect(detailStatements.every((statement) => !statement.includes("cost_centavos"))).toBe(true);

    await listCatalogForAdministration(recorded.db);
    expect(recorded.statements.some((statement) => statement.includes("cost_centavos"))).toBe(true);
    recorded.statements.splice(0);

    await getProductForAdministration(recorded.db, productId);
    expect(recorded.statements.some((statement) => statement.includes("cost_centavos"))).toBe(true);
  });

  it("reports duplicate presentation combinations as duplicate presentation errors", async () => {
    const database = await openDatabase();
    const { variantId } = await seedPresentation(database.db);
    const before = await listCatalogForAdministration(database.db);
    await expectCode(
      addPresentation(database.db, {
        variantId,
        packagingType: "closed_packaging",
        unitsPerPresentation: 100,
        soldOnlyComplete: false,
      }),
      "DUPLICATE_PRESENTATION",
    );
    await expect(listCatalogForAdministration(database.db)).resolves.toEqual(before);
  });
});
