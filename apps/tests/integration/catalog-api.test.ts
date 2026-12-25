import { afterEach, describe, expect, it, vi } from "vitest";

import {
  addPresentation,
  addVariant,
  createProduct,
  updatePresentationPrices,
} from "../../../packages/db/src/catalog/catalog";
import type { Database } from "../../../packages/db/src/database";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";
import type { StaffLookup } from "../../server/src/lib/staff-authorization";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const LIST_PATH = "/api/catalog/products";
const productPath = (id: string) => `/api/catalog/products/${id}`;
const archiveProductPath = (id: string) => `/api/catalog/products/${id}/archive`;
const variantsPath = (id: string) => `/api/catalog/products/${id}/variants`;
const variantAttributesPath = (id: string) =>
  `/api/catalog/products/${id}/variant-attributes`;
const variantAttributePath = (productId: string, attributeId: string) =>
  `/api/catalog/products/${productId}/variant-attributes/${attributeId}`;
const presentationsPath = (id: string) => `/api/catalog/variants/${id}/presentations`;
const pricesPath = (id: string) => `/api/catalog/presentations/${id}/prices`;
const jsonHeaders = { "content-type": "application/json" };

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
    now: 1000,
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
    now: 1100,
  });
  const presentation = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: 1200,
  });
  await updatePresentationPrices(database.db, {
    presentationId: presentation.id,
    sellingPriceCentavos: 500,
    costCentavos: 300,
    now: 1300,
  });
  return {
    database,
    productId: product.id,
    variantId: variant.id,
    presentationId: presentation.id,
    attributes,
  };
}

async function countProducts(client: Database["$client"]): Promise<number> {
  const result = await client.execute("SELECT COUNT(*) AS total FROM catalog_product");
  return Number(result.rows[0]?.total ?? 0);
}

async function countAttributes(client: Database["$client"]): Promise<number> {
  const result = await client.execute("SELECT COUNT(*) AS total FROM catalog_variant_attribute");
  return Number(result.rows[0]?.total ?? 0);
}

function administrationApp(database: CatalogTestDatabase) {
  return createCatalogApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
}

describe("catalog API authorization", () => {
  it("returns 401 without a session on reads and writes", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, { session: sessionFor(null) });
    const requests = [
      app.request(LIST_PATH),
      app.request(productPath(seeded.productId)),
      app.request(LIST_PATH, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ name: "Nuevo" }) }),
      app.request(variantsPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }] }),
      }),
      app.request(variantAttributesPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nuevo" }),
      }),
      app.request(variantAttributePath(seeded.productId, seeded.attributes.Talla), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrado" }),
      }),
      app.request(variantAttributePath(seeded.productId, seeded.attributes.Talla), {
        method: "DELETE",
      }),
      app.request(presentationsPath(seeded.variantId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }),
      }),
      app.request(pricesPath(seeded.presentationId), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ sellingPriceCentavos: 600 }),
      }),
    ];
    const responses = await Promise.all(requests);
    for (const response of responses) {
      expect(response.status).toBe(401);
      await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
    }
  });

  it("returns 403 for sales on every write and leaves data unchanged", async () => {
    const seeded = await seedCatalog();
    const before = await countProducts(seeded.database.client);
    const beforeAttributes = await countAttributes(seeded.database.client);
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const responses = await Promise.all([
      app.request(LIST_PATH, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ name: "Nuevo" }) }),
      app.request(variantsPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }] }),
      }),
      app.request(variantAttributesPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nuevo" }),
      }),
      app.request(variantAttributePath(seeded.productId, seeded.attributes.Talla), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrado" }),
      }),
      app.request(variantAttributePath(seeded.productId, seeded.attributes.Talla), {
        method: "DELETE",
      }),
      app.request(presentationsPath(seeded.variantId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }),
      }),
      app.request(pricesPath(seeded.presentationId), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ sellingPriceCentavos: 600, costCentavos: 200 }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await countProducts(seeded.database.client)).toBe(before);
    expect(await countAttributes(seeded.database.client)).toBe(beforeAttributes);
    const prices = await seeded.database.client.execute({
      sql: "SELECT selling_price_centavos, cost_centavos FROM catalog_presentation WHERE id = ?",
      args: [seeded.presentationId],
    });
    expect(prices.rows[0]).toMatchObject({ selling_price_centavos: 500, cost_centavos: 300 });
  });

  it("returns 403 for fulfillment on writes and catalog reads", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const responses = await Promise.all([
      app.request(LIST_PATH),
      app.request(LIST_PATH, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ name: "Nuevo" }) }),
      app.request(variantsPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }] }),
      }),
      app.request(variantAttributesPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Nuevo" }),
      }),
      app.request(presentationsPath(seeded.variantId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }),
      }),
      app.request(pricesPath(seeded.presentationId), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ sellingPriceCentavos: 600 }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
    }
  });

  it("returns 403 when membership lookup throws", async () => {
    const seeded = await seedCatalog();
    const failingLookup: StaffLookup = async () => {
      throw new Error("staff store unavailable");
    };
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: failingLookup,
    });
    expect((await app.request(LIST_PATH)).status).toBe(403);
  });
});

describe("catalog API projections", () => {
  it("never returns cost fields to sales on list or get", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    const listed = (await list.json()) as Array<{
      variantAttributes: Array<{ id: string; name: string }>;
      variants: Array<{ attributes: Array<Record<string, unknown>>; presentations: Array<Record<string, unknown>> }>;
    }>;
    expect(listed[0]?.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Color",
      "Diseño",
      "Material",
    ]);
    expect(listed[0]?.variants[0]?.attributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Color",
      "Diseño",
      "Material",
    ]);
    const listedPresentation = listed[0]?.variants[0]?.presentations[0];
    expect(listedPresentation).toMatchObject({ sellingPriceCentavos: 500 });
    expect(listedPresentation).not.toHaveProperty("costCentavos");
    expect(JSON.stringify(listed)).not.toContain("costCentavos");
    expect(JSON.stringify(listed)).not.toContain("\"size\"");

    const single = await app.request(productPath(seeded.productId));
    expect(single.status).toBe(200);
    const product = (await single.json()) as {
      variants: Array<{ presentations: Array<Record<string, unknown>> }>;
    };
    expect(product.variants[0]?.presentations[0]).not.toHaveProperty("costCentavos");
    expect(JSON.stringify(product)).not.toContain("costCentavos");
  });

  it("returns cost fields to administration on list and get", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const list = await app.request(LIST_PATH);
    expect(list.status).toBe(200);
    const listed = (await list.json()) as Array<{ variants: Array<{ presentations: Array<Record<string, unknown>> }> }>;
    expect(listed[0]?.variants[0]?.presentations[0]).toMatchObject({
      sellingPriceCentavos: 500,
      costCentavos: 300,
    });
    const single = await app.request(productPath(seeded.productId));
    expect(single.status).toBe(200);
    const product = (await single.json()) as { variants: Array<{ presentations: Array<Record<string, unknown>> }> };
    expect(product.variants[0]?.presentations[0]).toMatchObject({ costCentavos: 300 });
  });
});

describe("catalog API attribute management", () => {
  it("adds, renames and deletes product variant attributes in order", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);

    const added = await app.request(variantAttributesPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "  Acabado  " }),
    });
    expect(added.status).toBe(201);
    const addedBody = (await added.json()) as { id: string; name: string };
    expect(addedBody).toEqual({ id: expect.any(String), name: "Acabado" });

    const listed = await app.request(productPath(seeded.productId));
    const listedBody = (await listed.json()) as {
      variantAttributes: Array<{ id: string; name: string }>;
    };
    expect(listedBody.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Color",
      "Diseño",
      "Material",
      "Acabado",
    ]);

    const variantResponse = await app.request(variantsPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: addedBody.id, value: "  brillante  " }],
      }),
    });
    expect(variantResponse.status).toBe(201);
    const createdVariant = (await variantResponse.json()) as {
      id: string;
      attributes: Array<{ attributeId: string; name: string; value: string }>;
      presentations: unknown[];
    };
    expect(createdVariant.attributes).toEqual([
      { attributeId: addedBody.id, name: "Acabado", value: "brillante" },
    ]);
    expect(createdVariant.presentations).toEqual([]);

    const renamed = await app.request(
      variantAttributePath(seeded.productId, addedBody.id),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "  Barniz  " }),
      },
    );
    expect(renamed.status).toBe(200);
    await expect(renamed.json()).resolves.toEqual({ id: addedBody.id, name: "Barniz" });

    const afterRename = await app.request(productPath(seeded.productId));
    const afterRenameBody = (await afterRename.json()) as {
      variantAttributes: Array<{ id: string; name: string }>;
      variants: Array<{
        id: string;
        attributes: Array<{ attributeId: string; name: string; value: string }>;
      }>;
    };
    expect(afterRenameBody.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Color",
      "Diseño",
      "Material",
      "Barniz",
    ]);
    expect(
      afterRenameBody.variants.find((variant) => variant.id === createdVariant.id)?.attributes,
    ).toEqual([{ attributeId: addedBody.id, name: "Barniz", value: "brillante" }]);

    const deleteWithValues = await app.request(
      variantAttributePath(seeded.productId, addedBody.id),
      { method: "DELETE" },
    );
    expect(deleteWithValues.status).toBe(409);
    await expect(deleteWithValues.json()).resolves.toEqual({
      message: "Catalog variant attribute with values cannot be deleted",
    });

    const duplicate = await app.request(variantAttributesPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "COLOR" }),
    });
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toEqual({
      message: "Catalog variant attribute name already exists for product",
    });

    const duplicateRename = await app.request(
      variantAttributePath(seeded.productId, addedBody.id),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "color" }),
      },
    );
    expect(duplicateRename.status).toBe(409);
    await expect(duplicateRename.json()).resolves.toEqual({
      message: "Catalog variant attribute name already exists for product",
    });

    const otherProduct = await createProduct(seeded.database.db, {
      name: "Otro producto",
      variantAttributes: [{ name: "Material" }],
      now: 2_000,
    });
    const foreignAttributeId = otherProduct.variantAttributes[0]?.id ?? MISSING_ID;
    const foreignRename = await app.request(
      variantAttributePath(seeded.productId, foreignAttributeId),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Ajeno" }),
      },
    );
    expect(foreignRename.status).toBe(404);
    await expect(foreignRename.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    const missingRename = await app.request(variantAttributePath(seeded.productId, MISSING_ID), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Fantasma" }),
    });
    expect(missingRename.status).toBe(404);
    await expect(missingRename.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    const missingDelete = await app.request(variantAttributePath(seeded.productId, MISSING_ID), {
      method: "DELETE",
    });
    expect(missingDelete.status).toBe(404);
    await expect(missingDelete.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    const unusedProduct = await createProduct(seeded.database.db, {
      name: "Sin valores",
      variantAttributes: [{ name: "Color" }],
      now: 3_000,
    });
    const unusedAttributeId = unusedProduct.variantAttributes[0]?.id ?? MISSING_ID;
    const deleted = await app.request(
      variantAttributePath(unusedProduct.id, unusedAttributeId),
      { method: "DELETE" },
    );
    expect(deleted.status).toBe(200);
    await expect(deleted.json()).resolves.toEqual({ id: unusedAttributeId, name: "Color" });
    const afterDelete = await app.request(productPath(unusedProduct.id));
    const afterDeleteBody = (await afterDelete.json()) as {
      variantAttributes: Array<{ id: string; name: string }>;
    };
    expect(afterDeleteBody.variantAttributes).toEqual([]);

    const missingForeignDelete = await app.request(
      variantAttributePath(unusedProduct.id, addedBody.id),
      { method: "DELETE" },
    );
    expect(missingForeignDelete.status).toBe(404);
  });

  it("validates attribute management bodies and rejects archived products with 409", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = await countAttributes(seeded.database.client);

    const invalidAdd = await app.request(variantAttributesPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "   " }),
    });
    expect(invalidAdd.status).toBe(400);
    await expect(invalidAdd.json()).resolves.toEqual({ message: "Invalid request" });

    const invalidRename = await app.request(
      variantAttributePath(seeded.productId, seeded.attributes.Talla),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "" }),
      },
    );
    expect(invalidRename.status).toBe(400);
    expect(await countAttributes(seeded.database.client)).toBe(before);

    const archived = await app.request(archiveProductPath(seeded.productId), {
      method: "POST",
    });
    expect(archived.status).toBe(200);

    const archivedAdd = await app.request(variantAttributesPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Nuevo" }),
    });
    expect(archivedAdd.status).toBe(409);
    await expect(archivedAdd.json()).resolves.toEqual({
      message: "Catalog product is archived",
    });

    const archivedRename = await app.request(
      variantAttributePath(seeded.productId, seeded.attributes.Talla),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Renombrado" }),
      },
    );
    expect(archivedRename.status).toBe(409);
    await expect(archivedRename.json()).resolves.toEqual({
      message: "Catalog product is archived",
    });

    const archivedDelete = await app.request(
      variantAttributePath(seeded.productId, seeded.attributes.Diseño),
      { method: "DELETE" },
    );
    expect(archivedDelete.status).toBe(409);
    await expect(archivedDelete.json()).resolves.toEqual({
      message: "Catalog product is archived",
    });
  });
});

describe("catalog API mutations and validation", () => {
  it("creates products, variants and presentations and updates prices for administration", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);

    const createdProduct = await app.request(LIST_PATH, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        name: "Inflador",
        variantAttributes: [{ name: "Talla" }, { name: "Material" }],
      }),
    });
    expect(createdProduct.status).toBe(201);
    const product = (await createdProduct.json()) as {
      id: string;
      name: string;
      variantAttributes: Array<{ id: string; name: string }>;
      variants: unknown[];
    };
    expect(product).toMatchObject({ name: "Inflador", variants: [] });
    expect(product.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Material",
    ]);
    const talla = product.variantAttributes.find((attribute) => attribute.name === "Talla")?.id;
    const material = product.variantAttributes.find((attribute) => attribute.name === "Material")?.id;
    expect(talla).toBeTruthy();
    expect(material).toBeTruthy();

    const createdVariant = await app.request(variantsPath(product.id), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [
          { attributeId: talla, value: " único " },
          { attributeId: material, value: " plástico " },
        ],
      }),
    });
    expect(createdVariant.status).toBe(201);
    const variant = (await createdVariant.json()) as {
      id: string;
      attributes: Array<{ attributeId: string; name: string; value: string }>;
      presentations: unknown[];
    };
    expect(variant).toMatchObject({
      attributes: [
        { attributeId: talla, name: "Talla", value: "único" },
        { attributeId: material, name: "Material", value: "plástico" },
      ],
      presentations: [],
    });

    const createdPresentation = await app.request(presentationsPath(variant.id), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "closed_packaging",
        unitsPerPresentation: 1,
        soldOnlyComplete: true,
      }),
    });
    expect(createdPresentation.status).toBe(201);
    const presentation = (await createdPresentation.json()) as {
      id: string;
      packagingType: string;
      unitsPerPresentation: number;
      soldOnlyComplete: boolean;
      sellingPriceCentavos: number | null;
      costCentavos: number | null;
    };
    expect(presentation).toMatchObject({
      packagingType: "closed_packaging",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
      sellingPriceCentavos: null,
      costCentavos: null,
    });

    const createdLoosePresentation = await app.request(presentationsPath(variant.id), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "loose_units",
        unitsPerPresentation: 1,
        soldOnlyComplete: false,
      }),
    });
    expect(createdLoosePresentation.status).toBe(201);
    const loosePresentation = (await createdLoosePresentation.json()) as {
      id: string;
      packagingType: string;
      unitsPerPresentation: number;
      soldOnlyComplete: boolean;
      sellingPriceCentavos: number | null;
      costCentavos: number | null;
    };
    expect(loosePresentation).toMatchObject({
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      sellingPriceCentavos: null,
      costCentavos: null,
    });

    const updated = await app.request(pricesPath(presentation.id), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ sellingPriceCentavos: 1500, costCentavos: 900 }),
    });
    expect(updated.status).toBe(200);
    await expect(updated.json()).resolves.toMatchObject({
      sellingPriceCentavos: 1500,
      costCentavos: 900,
    });

    const reloaded = await app.request(productPath(product.id));
    expect(reloaded.status).toBe(200);
    const persisted = (await reloaded.json()) as {
      variants: Array<{
        attributes: Array<{ attributeId: string; name: string; value: string }>;
        presentations: Array<Record<string, unknown>>;
      }>;
    };
    expect(persisted.variants[0]).toMatchObject({
      attributes: [
        { attributeId: talla, name: "Talla", value: "único" },
        { attributeId: material, name: "Material", value: "plástico" },
      ],
    });
    const persistedPresentations = persisted.variants[0]?.presentations ?? [];
    expect(persistedPresentations).toHaveLength(2);
    expect(persistedPresentations.find((item) => item.id === presentation.id)).toMatchObject({
      packagingType: "closed_packaging",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
      sellingPriceCentavos: 1500,
      costCentavos: 900,
    });
    expect(persistedPresentations.find((item) => item.id === loosePresentation.id)).toMatchObject({
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      sellingPriceCentavos: null,
      costCentavos: null,
    });
    expect(seeded.productId).toBeTruthy();
  });

  it("updates prices without clearing the omitted price field", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);

    const updatedSelling = await app.request(pricesPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ sellingPriceCentavos: 700 }),
    });
    expect(updatedSelling.status).toBe(200);
    await expect(updatedSelling.json()).resolves.toMatchObject({
      sellingPriceCentavos: 700,
      costCentavos: 300,
    });

    const updatedCost = await app.request(pricesPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ costCentavos: 250 }),
    });
    expect(updatedCost.status).toBe(200);
    await expect(updatedCost.json()).resolves.toMatchObject({
      sellingPriceCentavos: 700,
      costCentavos: 250,
    });
  });

  it("returns 400 for validation errors and leaves stored data unchanged", async () => {
    const seeded = await seedCatalog();
    const before = await countProducts(seeded.database.client);
    const app = administrationApp(seeded.database);
    const responses = await Promise.all([
      app.request(LIST_PATH, { method: "POST", headers: jsonHeaders, body: JSON.stringify({ name: "   " }) }),
      app.request(variantsPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({ attributes: [{ attributeId: seeded.attributes.Color, value: "" }] }),
      }),
      app.request(variantsPath(seeded.productId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          attributes: [
            { attributeId: seeded.attributes.Color, value: "rojo" },
            { attributeId: seeded.attributes.Color, value: "azul" },
          ],
        }),
      }),
      app.request(presentationsPath(seeded.variantId), {
        method: "POST",
        headers: jsonHeaders,
        body: JSON.stringify({
          packagingType: "closed_packaging",
          unitsPerPresentation: 0,
          soldOnlyComplete: false,
        }),
      }),
      app.request(pricesPath(seeded.presentationId), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({}),
      }),
      app.request(pricesPath(seeded.presentationId), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ sellingPriceCentavos: -1 }),
      }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(400);
      expect(response.headers.get("content-type")).toContain("application/json");
    }
    expect(await countProducts(seeded.database.client)).toBe(before);
    const prices = await seeded.database.client.execute({
      sql: "SELECT selling_price_centavos, cost_centavos FROM catalog_presentation WHERE id = ?",
      args: [seeded.presentationId],
    });
    expect(prices.rows[0]).toMatchObject({ selling_price_centavos: 500, cost_centavos: 300 });
  });

  it("returns 404 for unknown products, attributes, variants and presentations", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const missingProduct = await app.request(productPath(MISSING_ID));
    expect(missingProduct.status).toBe(404);
    await expect(missingProduct.json()).resolves.toEqual({ message: "Catalog product not found" });

    const missingVariantParent = await app.request(variantsPath(MISSING_ID), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(missingVariantParent.status).toBe(404);

    const missingAttributeParent = await app.request(variantAttributesPath(MISSING_ID), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "Color" }),
    });
    expect(missingAttributeParent.status).toBe(404);
    await expect(missingAttributeParent.json()).resolves.toEqual({
      message: "Catalog product not found",
    });

    const missingRenameParent = await app.request(
      variantAttributePath(MISSING_ID, seeded.attributes.Talla),
      {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify({ name: "Color" }),
      },
    );
    expect(missingRenameParent.status).toBe(404);
    await expect(missingRenameParent.json()).resolves.toEqual({
      message: "Catalog product not found",
    });

    const missingDeleteParent = await app.request(
      variantAttributePath(MISSING_ID, seeded.attributes.Talla),
      { method: "DELETE" },
    );
    expect(missingDeleteParent.status).toBe(404);
    await expect(missingDeleteParent.json()).resolves.toEqual({
      message: "Catalog product not found",
    });

    const foreignAttributeVariant = await app.request(variantsPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: MISSING_ID, value: "#5" }],
      }),
    });
    expect(foreignAttributeVariant.status).toBe(404);
    await expect(foreignAttributeVariant.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    const missingVariant = await app.request(presentationsPath(MISSING_ID), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "loose_units",
        unitsPerPresentation: 1,
        soldOnlyComplete: false,
      }),
    });
    expect(missingVariant.status).toBe(404);

    const missingPresentation = await app.request(pricesPath(MISSING_ID), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ sellingPriceCentavos: 100 }),
    });
    expect(missingPresentation.status).toBe(404);
    expect(seeded.variantId).toBeTruthy();
  });

  it("returns 409 for duplicate variant combinations", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const response = await app.request(variantsPath(seeded.productId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [
          { attributeId: seeded.attributes.Talla, value: "#5" },
          { attributeId: seeded.attributes.Color, value: "plateado" },
          { attributeId: seeded.attributes.Diseño, value: "liso" },
          { attributeId: seeded.attributes.Material, value: "látex" },
        ],
      }),
    });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      message: "Catalog variant combination already exists for product",
    });
  });

  it("returns 409 for duplicate presentation combinations without changing data", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const countPresentations = async () => {
      const result = await seeded.database.client.execute({
        sql: "SELECT COUNT(*) AS total FROM catalog_presentation WHERE variant_id = ?",
        args: [seeded.variantId],
      });
      return Number(result.rows[0]?.total ?? 0);
    };
    const before = await countPresentations();
    const response = await app.request(presentationsPath(seeded.variantId), {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "closed_packaging",
        unitsPerPresentation: 100,
        soldOnlyComplete: false,
      }),
    });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      message: "Catalog presentation combination already exists for variant",
    });
    expect(await countPresentations()).toBe(before);
    const prices = await seeded.database.client.execute({
      sql: "SELECT selling_price_centavos, cost_centavos FROM catalog_presentation WHERE id = ?",
      args: [seeded.presentationId],
    });
    expect(prices.rows[0]).toMatchObject({ selling_price_centavos: 500, cost_centavos: 300 });
  });

  it("fails safely with 500 when catalog dependencies are unavailable", async () => {
    const seeded = await seedCatalog();
    const { createApp } = await import("../../server/src/app");
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: sessionFor("admin-1"),
      },
      getStaffMembership: vi.fn(membershipFor(["administration"])),
    });
    expect((await app.request(LIST_PATH)).status).toBe(500);
    expect(seeded.productId).toBeTruthy();
  });
});
