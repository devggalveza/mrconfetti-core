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
  type CatalogClient,
  type CatalogErrorCode,
} from "../../../packages/db/src/catalog/catalog";
import {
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
  client: CatalogClient,
): Promise<{ productId: string; variantId: string; presentationId: string }> => {
  const product = await createProduct(client, { name: "Globo plateado tamaño #5", now: 1_000 });
  const variant = await addVariant(client, {
    productId: product.id,
    size: "#5",
    color: "plateado",
    design: "liso",
    material: "látex",
    now: 1_100,
  });
  const presentation = await addPresentation(client, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: 1_200,
  });
  await updatePresentationPrices(client, {
    presentationId: presentation.id,
    sellingPriceCentavos: 500,
    costCentavos: 300,
    now: 1_300,
  });
  return { productId: product.id, variantId: variant.id, presentationId: presentation.id };
};

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

describe("catalog persistence lifecycle", () => {
  it("stores products, variants and presentations with cost only in administration projections", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.client, { name: "  Globo plateado tamaño #5  ", now: 1_000 });
    expect(product.name).toBe("Globo plateado tamaño #5");
    const variant = await addVariant(database.client, {
      productId: product.id,
      size: "#5",
      color: "plateado",
      design: "liso",
      material: "látex",
      now: 1_100,
    });
    expect(variant).toMatchObject({
      productId: product.id,
      size: "#5",
      color: "plateado",
      design: "liso",
      material: "látex",
      createdAt: 1_100,
      updatedAt: 1_100,
    });
    const bag = await addPresentation(database.client, {
      variantId: variant.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: false,
      now: 1_200,
    });
    const loose = await addPresentation(database.client, {
      variantId: variant.id,
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      now: 1_300,
    });
    const priced = await updatePresentationPrices(database.client, {
      presentationId: bag.id,
      sellingPriceCentavos: 1_250,
      costCentavos: 800,
      now: 1_400,
    });
    expect(priced).toMatchObject({ sellingPriceCentavos: 1_250, costCentavos: 800, updatedAt: 1_400 });
    const inflator = await createProduct(database.client, { name: "Inflador", now: 1_500 });
    const inflatorVariant = await addVariant(database.client, { productId: inflator.id, now: 1_600 });
    const box = await addPresentation(database.client, {
      variantId: inflatorVariant.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
      now: 1_700,
    });

    const salesProduct = await getProductForSales(database.client, product.id);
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
    const sales = await listCatalogForSales(database.client);
    expect(sales).toHaveLength(2);
    expect(sales.flatMap((entry) => entry.variants.flatMap((item) => item.presentations)).every((entry) => !("costCentavos" in entry))).toBe(true);

    const administrationProduct = await getProductForAdministration(database.client, product.id);
    const administrationBag = administrationProduct?.variants[0]?.presentations.find((entry) => entry.id === bag.id);
    expect(administrationBag).toMatchObject({ costCentavos: 800, sellingPriceCentavos: 1_250 });
    expect(administrationBag).toHaveProperty("costCentavos", 800);
    const administration = await listCatalogForAdministration(database.client);
    const administrationInflator = administration.find((entry) => entry.id === inflator.id);
    expect(administrationInflator?.variants[0]?.presentations[0]).toMatchObject({
      id: box.id,
      soldOnlyComplete: true,
    });
    await expect(getProductForSales(database.client, MISSING_ID)).resolves.toBeNull();
    await expect(getProductForAdministration(database.client, MISSING_ID)).resolves.toBeNull();
  });

  it("updates selling price and cost independently with monotonic timestamps", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.client, { name: "Globo", now: 1_000 });
    const variant = await addVariant(database.client, { productId: product.id, now: 1_000 });
    const presentation = await addPresentation(database.client, {
      variantId: variant.id,
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      now: 1_000,
    });

    await expect(
      updatePresentationPrices(database.client, { presentationId: presentation.id, sellingPriceCentavos: 1_000, now: 2_000 }),
    ).resolves.toMatchObject({ sellingPriceCentavos: 1_000, costCentavos: null, updatedAt: 2_000 });
    await expect(
      updatePresentationPrices(database.client, { presentationId: presentation.id, costCentavos: 650, now: 1_500 }),
    ).resolves.toMatchObject({ sellingPriceCentavos: 1_000, costCentavos: 650, updatedAt: 2_001 });
    await expect(
      updatePresentationPrices(database.client, { presentationId: presentation.id, sellingPriceCentavos: 0, now: 3_000 }),
    ).resolves.toMatchObject({ sellingPriceCentavos: 0, costCentavos: 650, updatedAt: 3_000 });
  });

  it("rejects invalid input and missing references without changing stored data", async () => {
    const database = await openDatabase();
    const { productId, variantId, presentationId } = await seedPresentation(database.client);
    const before = await listCatalogForAdministration(database.client);

    await expectCode(createProduct(database.client, { name: "" }), "INVALID_INPUT");
    await expectCode(createProduct(database.client, { name: "   " }), "INVALID_INPUT");
    await expectCode(createProduct(database.client, { name: "Válido", now: -1 }), "INVALID_INPUT");
    await expectCode(addVariant(database.client, { productId: MISSING_ID }), "PRODUCT_NOT_FOUND");
    await expectCode(addVariant(database.client, { productId: "not-a-uuid" }), "INVALID_INPUT");
    await expectCode(addVariant(database.client, { productId, color: "" }), "INVALID_INPUT");
    await expectCode(addPresentation(database.client, { variantId: MISSING_ID, packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), "VARIANT_NOT_FOUND");
    await expectCode(addPresentation(database.client, { variantId: "not-a-uuid", packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.client, { variantId, packagingType: "loose_units", unitsPerPresentation: 0, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.client, { variantId, packagingType: "loose_units", unitsPerPresentation: -5, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.client, { variantId, packagingType: "loose_units", unitsPerPresentation: 1.5, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.client, { variantId, packagingType: "open_box" as never, unitsPerPresentation: 1, soldOnlyComplete: false }), "INVALID_INPUT");
    await expectCode(addPresentation(database.client, { variantId, packagingType: "closed_packaging", unitsPerPresentation: 1, soldOnlyComplete: "yes" as never }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.client, { presentationId: MISSING_ID, sellingPriceCentavos: 100 }), "PRESENTATION_NOT_FOUND");
    await expectCode(updatePresentationPrices(database.client, { presentationId, sellingPriceCentavos: -1 }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.client, { presentationId, costCentavos: -100 }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.client, { presentationId }), "INVALID_INPUT");
    await expectCode(updatePresentationPrices(database.client, { presentationId, sellingPriceCentavos: 100, now: -5 }), "INVALID_INPUT");

    await expect(listCatalogForAdministration(database.client)).resolves.toEqual(before);
  });

  it("enforces unique variant attribute combinations per product including empty attributes", async () => {
    const database = await openDatabase();
    const first = await createProduct(database.client, { name: "Globo rojo" });
    const second = await createProduct(database.client, { name: "Globo azul" });
    await addVariant(database.client, { productId: first.id, size: "#5", color: "rojo", design: "liso" });
    await expectCode(
      addVariant(database.client, { productId: first.id, size: "#5", color: "rojo", design: "liso" }),
      "DUPLICATE_VARIANT",
    );
    await expect(
      addVariant(database.client, { productId: first.id, size: "#5", color: "rojo", design: "estampado" }),
    ).resolves.toMatchObject({ design: "estampado", material: null });
    await expect(
      addVariant(database.client, { productId: second.id, size: "#5", color: "rojo", design: "liso" }),
    ).resolves.toMatchObject({ productId: second.id });
    await addVariant(database.client, { productId: first.id });
    await expectCode(addVariant(database.client, { productId: first.id }), "DUPLICATE_VARIANT");
  });

  it("reports duplicate presentation combinations as duplicate presentation errors", async () => {
    const database = await openDatabase();
    const { variantId } = await seedPresentation(database.client);
    const before = await listCatalogForAdministration(database.client);
    await expectCode(
      addPresentation(database.client, {
        variantId,
        packagingType: "closed_packaging",
        unitsPerPresentation: 100,
        soldOnlyComplete: false,
      }),
      "DUPLICATE_PRESENTATION",
    );
    await expect(listCatalogForAdministration(database.client)).resolves.toEqual(before);
  });
});
