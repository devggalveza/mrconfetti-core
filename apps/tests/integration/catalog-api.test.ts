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
const variantsPath = (id: string) => `/api/catalog/products/${id}/variants`;
const presentationsPath = (id: string) => `/api/catalog/variants/${id}/presentations`;
const pricesPath = (id: string) => `/api/catalog/presentations/${id}/prices`;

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
}

async function seedCatalog(): Promise<SeededCatalog> {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  const product = await createProduct(database.db, { name: "Globo plateado tamaño #5", now: 1000 });
  const variant = await addVariant(database.db, {
    productId: product.id,
    size: "#5",
    color: "plateado",
    design: "liso",
    material: "látex",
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
  };
}

async function countProducts(client: Database["$client"]): Promise<number> {
  const result = await client.execute("SELECT COUNT(*) AS total FROM catalog_product");
  return Number(result.rows[0]?.total ?? 0);
}

describe("catalog API authorization", () => {
  it("returns 401 without a session on reads and writes", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, { session: sessionFor(null) });
    const requests = [
      app.request(LIST_PATH),
      app.request(productPath(seeded.productId)),
      app.request(LIST_PATH, { method: "POST", body: JSON.stringify({ name: "Nuevo" }), headers: { "content-type": "application/json" } }),
      app.request(variantsPath(seeded.productId), { method: "POST", body: JSON.stringify({ size: "#7" }), headers: { "content-type": "application/json" } }),
      app.request(presentationsPath(seeded.variantId), { method: "POST", body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), headers: { "content-type": "application/json" } }),
      app.request(pricesPath(seeded.presentationId), { method: "PATCH", body: JSON.stringify({ sellingPriceCentavos: 600 }), headers: { "content-type": "application/json" } }),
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
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const responses = await Promise.all([
      app.request(LIST_PATH, { method: "POST", body: JSON.stringify({ name: "Nuevo" }), headers: { "content-type": "application/json" } }),
      app.request(variantsPath(seeded.productId), { method: "POST", body: JSON.stringify({ size: "#7" }), headers: { "content-type": "application/json" } }),
      app.request(presentationsPath(seeded.variantId), { method: "POST", body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), headers: { "content-type": "application/json" } }),
      app.request(pricesPath(seeded.presentationId), { method: "PATCH", body: JSON.stringify({ sellingPriceCentavos: 600, costCentavos: 200 }), headers: { "content-type": "application/json" } }),
    ]);
    for (const response of responses) {
      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await countProducts(seeded.database.client)).toBe(before);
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
      app.request(LIST_PATH, { method: "POST", body: JSON.stringify({ name: "Nuevo" }), headers: { "content-type": "application/json" } }),
      app.request(variantsPath(seeded.productId), { method: "POST", body: JSON.stringify({ size: "#7" }), headers: { "content-type": "application/json" } }),
      app.request(presentationsPath(seeded.variantId), { method: "POST", body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }), headers: { "content-type": "application/json" } }),
      app.request(pricesPath(seeded.presentationId), { method: "PATCH", body: JSON.stringify({ sellingPriceCentavos: 600 }), headers: { "content-type": "application/json" } }),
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
    const listed = (await list.json()) as Array<{ variants: Array<{ presentations: Array<Record<string, unknown>> }> }>;
    const listedPresentation = listed[0]?.variants[0]?.presentations[0];
    expect(listedPresentation).toMatchObject({ sellingPriceCentavos: 500 });
    expect(listedPresentation).not.toHaveProperty("costCentavos");
    expect(JSON.stringify(listed)).not.toContain("costCentavos");

    const single = await app.request(productPath(seeded.productId));
    expect(single.status).toBe(200);
    const product = (await single.json()) as { variants: Array<{ presentations: Array<Record<string, unknown>> }> };
    expect(product.variants[0]?.presentations[0]).not.toHaveProperty("costCentavos");
    expect(JSON.stringify(product)).not.toContain("costCentavos");
  });

  it("returns cost fields to administration on list and get", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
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

describe("catalog API mutations and validation", () => {
  it("creates products, variants and presentations and updates prices for administration", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const headers = { "content-type": "application/json" };

    const createdProduct = await app.request(LIST_PATH, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Inflador" }),
    });
    expect(createdProduct.status).toBe(201);
    const product = (await createdProduct.json()) as { id: string; name: string; variants: unknown[] };
    expect(product).toMatchObject({ name: "Inflador", variants: [] });

    const createdVariant = await app.request(variantsPath(product.id), {
      method: "POST",
      headers,
      body: JSON.stringify({ size: "único", material: "plástico" }),
    });
    expect(createdVariant.status).toBe(201);
    const variant = (await createdVariant.json()) as { id: string; size: string; material: string; presentations: unknown[] };
    expect(variant).toMatchObject({ size: "único", material: "plástico", presentations: [] });

    const createdPresentation = await app.request(presentationsPath(variant.id), {
      method: "POST",
      headers,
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
      headers,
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
      headers,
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
        size: string | null;
        material: string | null;
        presentations: Array<Record<string, unknown>>;
      }>;
    };
    expect(persisted.variants[0]).toMatchObject({ size: "único", material: "plástico" });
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
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const headers = { "content-type": "application/json" };

    const updatedSelling = await app.request(pricesPath(seeded.presentationId), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sellingPriceCentavos: 700 }),
    });
    expect(updatedSelling.status).toBe(200);
    await expect(updatedSelling.json()).resolves.toMatchObject({
      sellingPriceCentavos: 700,
      costCentavos: 300,
    });

    const updatedCost = await app.request(pricesPath(seeded.presentationId), {
      method: "PATCH",
      headers,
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
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const headers = { "content-type": "application/json" };
    const responses = await Promise.all([
      app.request(LIST_PATH, { method: "POST", headers, body: JSON.stringify({ name: "   " }) }),
      app.request(variantsPath(seeded.productId), { method: "POST", headers, body: JSON.stringify({ color: "" }) }),
      app.request(presentationsPath(seeded.variantId), { method: "POST", headers, body: JSON.stringify({ packagingType: "closed_packaging", unitsPerPresentation: 0, soldOnlyComplete: false }) }),
      app.request(pricesPath(seeded.presentationId), { method: "PATCH", headers, body: JSON.stringify({}) }),
      app.request(pricesPath(seeded.presentationId), { method: "PATCH", headers, body: JSON.stringify({ sellingPriceCentavos: -1 }) }),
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

  it("returns 404 for unknown products, variants and presentations", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const headers = { "content-type": "application/json" };
    const missingProduct = await app.request(productPath(MISSING_ID));
    expect(missingProduct.status).toBe(404);
    await expect(missingProduct.json()).resolves.toEqual({ message: "Catalog product not found" });

    const missingVariantParent = await app.request(variantsPath(MISSING_ID), {
      method: "POST",
      headers,
      body: JSON.stringify({ size: "#7" }),
    });
    expect(missingVariantParent.status).toBe(404);

    const missingVariant = await app.request(presentationsPath(MISSING_ID), {
      method: "POST",
      headers,
      body: JSON.stringify({ packagingType: "loose_units", unitsPerPresentation: 1, soldOnlyComplete: false }),
    });
    expect(missingVariant.status).toBe(404);

    const missingPresentation = await app.request(pricesPath(MISSING_ID), {
      method: "PATCH",
      headers,
      body: JSON.stringify({ sellingPriceCentavos: 100 }),
    });
    expect(missingPresentation.status).toBe(404);
    expect(seeded.variantId).toBeTruthy();
  });

  it("returns 409 for duplicate variant combinations", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
    const response = await app.request(variantsPath(seeded.productId), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ size: "#5", color: "plateado", design: "liso", material: "látex" }),
    });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      message: "Catalog variant combination already exists for product",
    });
  });

  it("returns 409 for duplicate presentation combinations without changing data", async () => {
    const seeded = await seedCatalog();
    const app = createCatalogApp(seeded.database, {
      session: sessionFor("admin-1"),
      lookup: membershipFor(["administration"]),
    });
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
      headers: { "content-type": "application/json" },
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
