import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  createProduct,
  updatePresentationPrices,
} from "../../../packages/db/src/catalog/catalog";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const LIST_PATH = "/api/catalog/products";
const productPath = (id: string) => `/api/catalog/products/${id}`;
const variantPath = (id: string) => `/api/catalog/variants/${id}`;
const presentationPath = (id: string) => `/api/catalog/presentations/${id}`;
const productArchivePath = (id: string) => `/api/catalog/products/${id}/archive`;
const productUnarchivePath = (id: string) => `/api/catalog/products/${id}/unarchive`;
const variantArchivePath = (id: string) => `/api/catalog/variants/${id}/archive`;
const variantUnarchivePath = (id: string) => `/api/catalog/variants/${id}/unarchive`;
const presentationArchivePath = (id: string) => `/api/catalog/presentations/${id}/archive`;
const presentationUnarchivePath = (id: string) => `/api/catalog/presentations/${id}/unarchive`;
const jsonHeaders = { "content-type": "application/json" };
const PRODUCT_ARCHIVED_MESSAGE = "Catalog product is archived";
const VARIANT_ARCHIVED_MESSAGE = "Catalog variant is archived";
const PRESENTATION_ARCHIVED_MESSAGE = "Catalog presentation is archived";

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

interface SeededCatalog {
  database: CatalogTestDatabase;
  productId: string;
  variantId: string;
  presentationId: string;
  attributes: Record<"Talla" | "Color" | "Diseño" | "Material", string>;
}

async function seedCatalog(): Promise<SeededCatalog> {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  const product = await createProduct(database.db, {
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
  const attributes = {
    Talla: attributeId("Talla"),
    Color: attributeId("Color"),
    Diseño: attributeId("Diseño"),
    Material: attributeId("Material"),
  };
  const variant = await addVariant(database.db, {
    productId: product.id,
    attributes: [
      { attributeId: attributes.Talla, value: "#5" },
      { attributeId: attributes.Color, value: "plateado" },
      { attributeId: attributes.Diseño, value: "liso" },
      { attributeId: attributes.Material, value: "látex" },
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
  await updatePresentationPrices(database.db, {
    presentationId: presentation.id,
    sellingPriceCentavos: 500,
    costCentavos: 300,
    now: 1_300,
  });
  return {
    database,
    productId: product.id,
    variantId: variant.id,
    presentationId: presentation.id,
    attributes,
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

function activePresentation(seeded: SeededCatalog) {
  return {
    id: seeded.presentationId,
    variantId: seeded.variantId,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    sellingPriceCentavos: 500,
    costCentavos: 300,
    archivedAt: null,
    createdAt: 1_200,
    updatedAt: 1_300,
  };
}

function expectedVariantAttributes(
  seeded: SeededCatalog,
  values: {
    Talla?: string | null;
    Color?: string | null;
    Diseño?: string | null;
    Material?: string | null;
  } = {},
) {
  const resolved = {
    Talla: "#5",
    Color: "plateado",
    Diseño: "liso",
    Material: "látex",
    ...values,
  };
  return (["Talla", "Color", "Diseño", "Material"] as const)
    .filter((name) => resolved[name] !== null)
    .map((name) => ({
      attributeId: seeded.attributes[name],
      name,
      value: resolved[name] as string,
    }));
}

function expectedAdministrationProduct(seeded: SeededCatalog) {
  return {
    id: seeded.productId,
    name: "Globo plateado tamaño #5",
    variantAttributes: [
      { id: seeded.attributes.Talla, name: "Talla" },
      { id: seeded.attributes.Color, name: "Color" },
      { id: seeded.attributes.Diseño, name: "Diseño" },
      { id: seeded.attributes.Material, name: "Material" },
    ],
    category: null,
    tags: [],
    archivedAt: null,
    createdAt: 1_000,
    updatedAt: 1_000,
    variants: [
      {
        id: seeded.variantId,
        productId: seeded.productId,
        attributes: expectedVariantAttributes(seeded),
        archivedAt: null,
        createdAt: 1_100,
        updatedAt: 1_100,
        presentations: [activePresentation(seeded)],
      },
    ],
  };
}

async function readProduct(app: ReturnType<typeof createCatalogApp>, productId: string) {
  const response = await app.request(productPath(productId));
  expect(response.status).toBe(200);
  return response.json();
}

describe("catalog archive API", () => {
  it("returns nullable archivedAt on created products, variants and presentations", async () => {
    const database = await createCatalogTestDatabase();
    databases.push(database);
    roots.push(database.root);
    const app = administrationApp(database);

    const productResponse = await app.request(LIST_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Globo", variantAttributes: [{ name: "Talla" }] }),
    });
    expect(productResponse.status).toBe(201);
    const product = (await productResponse.json()) as {
      id: string;
      variantAttributes: Array<{ id: string; name: string }>;
    };
    expect(product).toMatchObject({
      name: "Globo",
      variantAttributes: [{ id: expect.any(String), name: "Talla" }],
      archivedAt: null,
      variants: [],
    });

    const variantResponse = await app.request(`/api/catalog/products/${product.id}/variants`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: product.variantAttributes[0]?.id, value: "#5" }],
      }),
    });
    expect(variantResponse.status).toBe(201);
    const variant = (await variantResponse.json()) as {
      id: string;
      attributes: Array<{ attributeId: string; name: string; value: string }>;
    };
    expect(variant).toMatchObject({
      attributes: [
        {
          attributeId: product.variantAttributes[0]?.id,
          name: "Talla",
          value: "#5",
        },
      ],
      archivedAt: null,
      presentations: [],
    });

    const presentationResponse = await app.request(
      `/api/catalog/variants/${variant.id}/presentations`,
      {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          packagingType: "loose_units",
          unitsPerPresentation: 1,
          soldOnlyComplete: false,
        }),
      },
    );
    expect(presentationResponse.status).toBe(201);
    const presentation = await presentationResponse.json();
    expect(presentation).toMatchObject({ archivedAt: null, unitsPerPresentation: 1 });
  });

  it("archives and unarchives a product idempotently and hides it from the default list", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);
    expect(await readProduct(app, seeded.productId)).toEqual(before);

    const archivedResponse = await app.request(productArchivePath(seeded.productId), {
      method: "POST",
    });
    expect(archivedResponse.status).toBe(200);
    const archived = await archivedResponse.json();
    expect(archived).toEqual({
      ...before,
      archivedAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(archived.archivedAt).toBe(archived.updatedAt);
    expect(archived.archivedAt).toBeGreaterThan(1_000);
    expect(await readProduct(app, seeded.productId)).toEqual(archived);

    const archivedAgain = await app.request(productArchivePath(seeded.productId), {
      method: "POST",
    });
    expect(archivedAgain.status).toBe(200);
    await expect(archivedAgain.json()).resolves.toEqual(archived);

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    await expect(list.json()).resolves.toEqual([]);

    const unarchivedResponse = await app.request(productUnarchivePath(seeded.productId), {
      method: "POST",
    });
    expect(unarchivedResponse.status).toBe(200);
    const unarchived = await unarchivedResponse.json();
    expect(unarchived).toEqual({
      ...before,
      updatedAt: expect.any(Number),
    });
    expect(unarchived.updatedAt).toBeGreaterThan(archived.updatedAt);
    expect(await readProduct(app, seeded.productId)).toEqual(unarchived);

    const unarchivedAgain = await app.request(productUnarchivePath(seeded.productId), {
      method: "POST",
    });
    expect(unarchivedAgain.status).toBe(200);
    await expect(unarchivedAgain.json()).resolves.toEqual(unarchived);

    const listedAfterUnarchive = await app.request(LIST_PATH);
    expect(listedAfterUnarchive.status).toBe(200);
    await expect(listedAfterUnarchive.json()).resolves.toEqual([unarchived]);
  });

  it("archives and unarchives a variant idempotently and hides its presentations from the default list", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);
    const expectedVariant = before.variants[0];

    const archivedResponse = await app.request(variantArchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(archivedResponse.status).toBe(200);
    const archived = await archivedResponse.json();
    expect(archived).toEqual({
      ...expectedVariant,
      archivedAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(archived.archivedAt).toBe(archived.updatedAt);
    expect(archived.archivedAt).toBeGreaterThan(1_100);
    expect(archived.presentations).toEqual(expectedVariant?.presentations);

    const archivedAgain = await app.request(variantArchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(archivedAgain.status).toBe(200);
    await expect(archivedAgain.json()).resolves.toEqual(archived);

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    await expect(list.json()).resolves.toEqual([
      {
        ...before,
        variants: [],
      },
    ]);

    const detail = await readProduct(app, seeded.productId);
    expect(detail).toEqual({ ...before, variants: [archived] });

    const unarchivedResponse = await app.request(variantUnarchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(unarchivedResponse.status).toBe(200);
    const unarchived = await unarchivedResponse.json();
    expect(unarchived).toEqual({
      ...expectedVariant,
      updatedAt: expect.any(Number),
    });
    expect(unarchived.updatedAt).toBeGreaterThan(archived.updatedAt);

    const unarchivedAgain = await app.request(variantUnarchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(unarchivedAgain.status).toBe(200);
    await expect(unarchivedAgain.json()).resolves.toEqual(unarchived);

    const listedAfterUnarchive = await app.request(LIST_PATH);
    await expect(listedAfterUnarchive.json()).resolves.toEqual([
      { ...before, variants: [unarchived] },
    ]);
  });

  it("archives and unarchives a presentation idempotently and hides it from the default list", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);
    const expectedPresentation = activePresentation(seeded);

    const archivedResponse = await app.request(presentationArchivePath(seeded.presentationId), {
      method: "POST",
    });
    expect(archivedResponse.status).toBe(200);
    const archived = await archivedResponse.json();
    expect(archived).toEqual({
      ...expectedPresentation,
      archivedAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(archived.archivedAt).toBe(archived.updatedAt);
    expect(archived.archivedAt).toBeGreaterThan(1_300);
    expect(archived.costCentavos).toBe(300);

    const archivedAgain = await app.request(presentationArchivePath(seeded.presentationId), {
      method: "POST",
    });
    expect(archivedAgain.status).toBe(200);
    await expect(archivedAgain.json()).resolves.toEqual(archived);

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    await expect(list.json()).resolves.toEqual([
      {
        ...before,
        variants: [{ ...before.variants[0], presentations: [] }],
      },
    ]);

    const detail = await readProduct(app, seeded.productId);
    expect(detail).toEqual({
      ...before,
      variants: [{ ...before.variants[0], presentations: [archived] }],
    });

    const unarchivedResponse = await app.request(presentationUnarchivePath(seeded.presentationId), {
      method: "POST",
    });
    expect(unarchivedResponse.status).toBe(200);
    const unarchived = await unarchivedResponse.json();
    expect(unarchived).toEqual({
      ...expectedPresentation,
      updatedAt: expect.any(Number),
    });
    expect(unarchived.updatedAt).toBeGreaterThan(archived.updatedAt);

    const unarchivedAgain = await app.request(
      presentationUnarchivePath(seeded.presentationId),
      { method: "POST" },
    );
    expect(unarchivedAgain.status).toBe(200);
    await expect(unarchivedAgain.json()).resolves.toEqual(unarchived);

    const listedAfterUnarchive = await app.request(LIST_PATH);
    await expect(listedAfterUnarchive.json()).resolves.toEqual([
      {
        ...before,
        variants: [{ ...before.variants[0], presentations: [unarchived] }],
      },
    ]);
  });

  it("hides archived descendants and archived products from the default listing while the detail stays complete", async () => {
    const seeded = await seedCatalog();
    const database = seeded.database;
    const secondVariant = await addVariant(database.db, {
      productId: seeded.productId,
      attributes: expectedVariantAttributes(seeded, { Talla: "#7", Color: "rojo" }),
      now: 1_400,
    });
    const secondPresentation = await addPresentation(database.db, {
      variantId: secondVariant.id,
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      now: 1_500,
    });
    const otherProduct = await createProduct(database.db, {
      name: "Inflador",
      variantAttributes: [{ name: "Talla" }],
      now: 1_600,
    });
    const otherAttributeId = otherProduct.variantAttributes[0]?.id ?? MISSING_ID;
    const otherVariant = await addVariant(database.db, {
      productId: otherProduct.id,
      attributes: [{ attributeId: otherAttributeId, value: "único" }],
      now: 1_700,
    });
    const otherPresentation = await addPresentation(database.db, {
      variantId: otherVariant.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
      now: 1_800,
    });
    const app = administrationApp(database);

    const archivedOther = await app.request(presentationArchivePath(otherPresentation.id), {
      method: "POST",
    });
    expect(archivedOther.status).toBe(200);
    const archivedOtherPresentation = await archivedOther.json();
    const archivedOtherProduct = await app.request(productArchivePath(otherProduct.id), {
      method: "POST",
    });
    expect(archivedOtherProduct.status).toBe(200);

    const archivedVariant = await app.request(variantArchivePath(secondVariant.id), {
      method: "POST",
    });
    expect(archivedVariant.status).toBe(200);
    const archivedSecondVariant = await archivedVariant.json();
    expect(archivedSecondVariant.presentations).toEqual([
      expect.objectContaining({ id: secondPresentation.id, archivedAt: null }),
    ]);

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    await expect(list.json()).resolves.toEqual([
      {
        ...expectedAdministrationProduct(seeded),
        variants: [expectedAdministrationProduct(seeded).variants[0]],
      },
    ]);

    const archivedProductDetail = await readProduct(app, otherProduct.id);
    expect(archivedProductDetail).toEqual({
      id: otherProduct.id,
      name: "Inflador",
      variantAttributes: otherProduct.variantAttributes,
      category: null,
      tags: [],
      archivedAt: expect.any(Number),
      createdAt: 1_600,
      updatedAt: expect.any(Number),
      variants: [
        {
          id: otherVariant.id,
          productId: otherProduct.id,
          attributes: [
            { attributeId: otherAttributeId, name: "Talla", value: "único" },
          ],
          archivedAt: null,
          createdAt: 1_700,
          updatedAt: 1_700,
          presentations: [archivedOtherPresentation],
        },
      ],
    });
    expect(archivedProductDetail.archivedAt).toBe(archivedProductDetail.updatedAt);

    const activeProductDetail = await readProduct(app, seeded.productId);
    expect(activeProductDetail.variants).toHaveLength(2);
    expect(activeProductDetail.variants[1]).toMatchObject({
      id: secondVariant.id,
      archivedAt: archivedSecondVariant.archivedAt,
      presentations: [expect.objectContaining({ id: secondPresentation.id })],
    });
  });

  it("rejects edits, price changes and child creation with 409 on archived records without changing data", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);

    const archiveProduct = await app.request(productArchivePath(seeded.productId), {
      method: "POST",
    });
    expect(archiveProduct.status).toBe(200);
    const archivedProduct = await archiveProduct.json();

    const productEdit = await app.request(productPath(seeded.productId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Nuevo nombre" }),
    });
    expect(productEdit.status).toBe(409);
    await expect(productEdit.json()).resolves.toEqual({ message: PRODUCT_ARCHIVED_MESSAGE });

    const variantEdit = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }],
      }),
    });
    expect(variantEdit.status).toBe(409);
    await expect(variantEdit.json()).resolves.toEqual({ message: VARIANT_ARCHIVED_MESSAGE });

    const presentationEdit = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ soldOnlyComplete: true }),
    });
    expect(presentationEdit.status).toBe(409);
    await expect(presentationEdit.json()).resolves.toEqual({
      message: PRESENTATION_ARCHIVED_MESSAGE,
    });

    const presentationPrices = await app.request(
      `/api/catalog/presentations/${seeded.presentationId}/prices`,
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ sellingPriceCentavos: 900 }),
      },
    );
    expect(presentationPrices.status).toBe(409);
    await expect(presentationPrices.json()).resolves.toEqual({
      message: PRESENTATION_ARCHIVED_MESSAGE,
    });

    const newVariant = await app.request(`/api/catalog/products/${seeded.productId}/variants`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: seeded.attributes.Talla, value: "#9" }],
      }),
    });
    expect(newVariant.status).toBe(409);
    await expect(newVariant.json()).resolves.toEqual({ message: PRODUCT_ARCHIVED_MESSAGE });

    const newPresentation = await app.request(
      `/api/catalog/variants/${seeded.variantId}/presentations`,
      {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          packagingType: "loose_units",
          unitsPerPresentation: 1,
          soldOnlyComplete: false,
        }),
      },
    );
    expect(newPresentation.status).toBe(409);
    await expect(newPresentation.json()).resolves.toEqual({
      message: VARIANT_ARCHIVED_MESSAGE,
    });

    expect(await readProduct(app, seeded.productId)).toEqual(archivedProduct);
  });

  it("records the own archive mark under an archived ancestor and keeps children archived after unarchiving the product", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);
    const expectedVariant = before.variants[0];
    const expectedPresentation = activePresentation(seeded);

    const archivedProductResponse = await app.request(productArchivePath(seeded.productId), {
      method: "POST",
    });
    expect(archivedProductResponse.status).toBe(200);
    const archivedProduct = await archivedProductResponse.json();

    const archivedVariantResponse = await app.request(variantArchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(archivedVariantResponse.status).toBe(200);
    const archivedVariant = await archivedVariantResponse.json();
    expect(archivedVariant).toEqual({
      ...expectedVariant,
      archivedAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(archivedVariant.archivedAt).toBe(archivedVariant.updatedAt);
    expect(archivedVariant.archivedAt).toBeGreaterThan(1_100);

    const archivedVariantAgain = await app.request(variantArchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(archivedVariantAgain.status).toBe(200);
    await expect(archivedVariantAgain.json()).resolves.toEqual(archivedVariant);

    const archivedPresentationResponse = await app.request(
      presentationArchivePath(seeded.presentationId),
      { method: "POST" },
    );
    expect(archivedPresentationResponse.status).toBe(200);
    const archivedPresentation = await archivedPresentationResponse.json();
    expect(archivedPresentation).toEqual({
      ...expectedPresentation,
      archivedAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
    expect(archivedPresentation.archivedAt).toBe(archivedPresentation.updatedAt);
    expect(archivedPresentation.archivedAt).toBeGreaterThan(1_300);

    const archivedPresentationAgain = await app.request(
      presentationArchivePath(seeded.presentationId),
      { method: "POST" },
    );
    expect(archivedPresentationAgain.status).toBe(200);
    await expect(archivedPresentationAgain.json()).resolves.toEqual(archivedPresentation);

    const detailWithArchivedChildren = {
      ...archivedProduct,
      variants: [
        {
          ...archivedVariant,
          presentations: [archivedPresentation],
        },
      ],
    };
    expect(await readProduct(app, seeded.productId)).toEqual(detailWithArchivedChildren);

    const unarchivedProductResponse = await app.request(productUnarchivePath(seeded.productId), {
      method: "POST",
    });
    expect(unarchivedProductResponse.status).toBe(200);
    const unarchivedProduct = await unarchivedProductResponse.json();
    expect(unarchivedProduct).toEqual({
      ...before,
      updatedAt: expect.any(Number),
      variants: [
        {
          ...archivedVariant,
          presentations: [archivedPresentation],
        },
      ],
    });
    expect(unarchivedProduct.updatedAt).toBeGreaterThan(archivedProduct.updatedAt);

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    await expect(list.json()).resolves.toEqual([
      {
        ...before,
        updatedAt: unarchivedProduct.updatedAt,
        variants: [],
      },
    ]);

    const variantEdit = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }],
      }),
    });
    expect(variantEdit.status).toBe(409);
    await expect(variantEdit.json()).resolves.toEqual({ message: VARIANT_ARCHIVED_MESSAGE });

    const presentationEdit = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ soldOnlyComplete: true }),
    });
    expect(presentationEdit.status).toBe(409);
    await expect(presentationEdit.json()).resolves.toEqual({
      message: PRESENTATION_ARCHIVED_MESSAGE,
    });

    const prices = await app.request(
      `/api/catalog/presentations/${seeded.presentationId}/prices`,
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ sellingPriceCentavos: 900 }),
      },
    );
    expect(prices.status).toBe(409);
    await expect(prices.json()).resolves.toEqual({ message: PRESENTATION_ARCHIVED_MESSAGE });

    expect(await readProduct(app, seeded.productId)).toEqual({
      ...unarchivedProduct,
    });
  });

  it("clears only the own archive mark under an archived ancestor and stays effectively archived until unarchiving the ancestor", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);
    const expectedPresentation = activePresentation(seeded);

    const archivedPresentationResponse = await app.request(
      presentationArchivePath(seeded.presentationId),
      { method: "POST" },
    );
    expect(archivedPresentationResponse.status).toBe(200);
    const archivedPresentation = await archivedPresentationResponse.json();

    const archivedVariantResponse = await app.request(variantArchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(archivedVariantResponse.status).toBe(200);
    const archivedVariant = await archivedVariantResponse.json();
    expect(archivedVariant).toEqual({
      ...before.variants[0],
      archivedAt: expect.any(Number),
      updatedAt: expect.any(Number),
      presentations: [archivedPresentation],
    });

    const unarchivedPresentationResponse = await app.request(
      presentationUnarchivePath(seeded.presentationId),
      { method: "POST" },
    );
    expect(unarchivedPresentationResponse.status).toBe(200);
    const unarchivedPresentation = await unarchivedPresentationResponse.json();
    expect(unarchivedPresentation).toEqual({
      ...expectedPresentation,
      updatedAt: expect.any(Number),
    });
    expect(unarchivedPresentation.updatedAt).toBeGreaterThan(archivedPresentation.updatedAt);

    const detail = await readProduct(app, seeded.productId);
    expect(detail).toEqual({
      ...before,
      variants: [
        {
          ...before.variants[0],
          archivedAt: archivedVariant.archivedAt,
          updatedAt: archivedVariant.updatedAt,
          presentations: [unarchivedPresentation],
        },
      ],
    });

    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    await expect(list.json()).resolves.toEqual([
      {
        ...before,
        variants: [],
      },
    ]);

    const variantEdit = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: seeded.attributes.Color, value: "rojo" }],
      }),
    });
    expect(variantEdit.status).toBe(409);
    await expect(variantEdit.json()).resolves.toEqual({ message: VARIANT_ARCHIVED_MESSAGE });

    const presentationEdit = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ soldOnlyComplete: true }),
    });
    expect(presentationEdit.status).toBe(409);
    await expect(presentationEdit.json()).resolves.toEqual({
      message: PRESENTATION_ARCHIVED_MESSAGE,
    });

    const prices = await app.request(
      `/api/catalog/presentations/${seeded.presentationId}/prices`,
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ costCentavos: 250 }),
      },
    );
    expect(prices.status).toBe(409);
    await expect(prices.json()).resolves.toEqual({ message: PRESENTATION_ARCHIVED_MESSAGE });

    const unarchivedVariantResponse = await app.request(variantUnarchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(unarchivedVariantResponse.status).toBe(200);
    const unarchivedVariant = await unarchivedVariantResponse.json();
    expect(unarchivedVariant).toEqual({
      ...before.variants[0],
      updatedAt: expect.any(Number),
      presentations: [unarchivedPresentation],
    });
    expect(unarchivedVariant.updatedAt).toBeGreaterThan(archivedVariant.updatedAt);

    const listAfterAncestorUnarchive = await app.request(LIST_PATH);
    await expect(listAfterAncestorUnarchive.json()).resolves.toEqual([
      {
        ...before,
        variants: [unarchivedVariant],
      },
    ]);

    const presentationEditAfterUnarchive = await app.request(
      presentationPath(seeded.presentationId),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ soldOnlyComplete: true }),
      },
    );
    expect(presentationEditAfterUnarchive.status).toBe(200);
  });

  it("rejects edits with 409 on directly archived variants and presentations without changing data", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);

    const archivedPresentation = await app.request(
      presentationArchivePath(seeded.presentationId),
      { method: "POST" },
    );
    expect(archivedPresentation.status).toBe(200);
    const archivedVariant = await app.request(variantArchivePath(seeded.variantId), {
      method: "POST",
    });
    expect(archivedVariant.status).toBe(200);
    const before = await readProduct(app, seeded.productId);

    const variantEdit = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [
          { attributeId: seeded.attributes.Talla, value: "#7" },
          { attributeId: seeded.attributes.Color, value: "rojo" },
        ],
      }),
    });
    expect(variantEdit.status).toBe(409);
    await expect(variantEdit.json()).resolves.toEqual({ message: VARIANT_ARCHIVED_MESSAGE });

    const presentationEdit = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1 }),
    });
    expect(presentationEdit.status).toBe(409);
    await expect(presentationEdit.json()).resolves.toEqual({
      message: PRESENTATION_ARCHIVED_MESSAGE,
    });

    const prices = await app.request(`/api/catalog/presentations/${seeded.presentationId}/prices`, {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ costCentavos: 250 }),
    });
    expect(prices.status).toBe(409);
    await expect(prices.json()).resolves.toEqual({ message: PRESENTATION_ARCHIVED_MESSAGE });

    expect(await readProduct(app, seeded.productId)).toEqual(before);
  });

  it("requires authentication and catalog:manage for archive and unarchive routes", async () => {
    const seeded = await seedCatalog();
    const admin = administrationApp(seeded.database);
    const before = await readProduct(admin, seeded.productId);
    const anonymous = createCatalogApp(seeded.database, { session: sessionFor(null) });
    const sales = salesApp(seeded.database);

    const targets = [
      productArchivePath(seeded.productId),
      productUnarchivePath(seeded.productId),
      variantArchivePath(seeded.variantId),
      variantUnarchivePath(seeded.variantId),
      presentationArchivePath(seeded.presentationId),
      presentationUnarchivePath(seeded.presentationId),
    ];

    for (const path of targets) {
      const unauthorized = await anonymous.request(path, { method: "POST" });
      expect(unauthorized.status).toBe(401);
      await expect(unauthorized.json()).resolves.toEqual({ message: "Authentication required" });

      const forbidden = await sales.request(path, { method: "POST" });
      expect(forbidden.status).toBe(403);
      await expect(forbidden.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await readProduct(admin, seeded.productId)).toEqual(before);
  });

  it("returns 404 for unknown products, variants and presentations on archive and unarchive", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const cases = [
      [productArchivePath(MISSING_ID), "Catalog product not found"],
      [productUnarchivePath(MISSING_ID), "Catalog product not found"],
      [variantArchivePath(MISSING_ID), "Catalog variant not found"],
      [variantUnarchivePath(MISSING_ID), "Catalog variant not found"],
      [presentationArchivePath(MISSING_ID), "Catalog presentation not found"],
      [presentationUnarchivePath(MISSING_ID), "Catalog presentation not found"],
    ] as const;

    for (const [path, message] of cases) {
      const response = await app.request(path, { method: "POST" });
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ message });
    }
  });

  it("keeps cost out of sales reads of archived records and includes it for costs:read", async () => {
    const seeded = await seedCatalog();
    const admin = administrationApp(seeded.database);
    const sales = salesApp(seeded.database);

    const archivedResponse = await admin.request(productArchivePath(seeded.productId), {
      method: "POST",
    });
    expect(archivedResponse.status).toBe(200);
    const archived = await archivedResponse.json();
    expect(archived.variants[0]?.presentations[0]).toMatchObject({ costCentavos: 300 });
    expect(archived.archivedAt).toEqual(expect.any(Number));

    const salesDetail = await sales.request(productPath(seeded.productId));
    expect(salesDetail.status).toBe(200);
    const salesProduct = await salesDetail.json();
    expect(salesProduct).toMatchObject({
      id: seeded.productId,
      archivedAt: archived.archivedAt,
      updatedAt: archived.updatedAt,
    });
    expect(salesProduct.variants[0]?.presentations[0]).not.toHaveProperty("costCentavos");
    expect(JSON.stringify(salesProduct)).not.toContain("costCentavos");

    const salesList = await sales.request(LIST_PATH);
    expect(salesList.status).toBe(200);
    await expect(salesList.json()).resolves.toEqual([]);
  });
});
