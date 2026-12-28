import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  createProduct,
  updatePresentationPrices,
} from "../../../packages/db/src/catalog/catalog";
import { recordStockMovement } from "../../../packages/db/src/inventory/inventory";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const productPath = (id: string) => `/api/catalog/products/${id}`;
const variantPath = (id: string) => `/api/catalog/variants/${id}`;
const presentationPath = (id: string) => `/api/catalog/presentations/${id}`;
const jsonHeaders = { "content-type": "application/json" };
const PRESENTATION_LOCK_MESSAGE =
  "Catalog presentation with stock movements cannot change packaging or units";
const DUPLICATE_VARIANT_MESSAGE = "Catalog variant combination already exists for product";
const DUPLICATE_PRESENTATION_MESSAGE =
  "Catalog presentation combination already exists for variant";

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

function expectedVariantAttributes(
  seeded: SeededCatalog,
  overrides: Partial<
    Record<"Talla" | "Color" | "Diseño" | "Material", string | null>
  > = {},
  omitted: Array<"Talla" | "Color" | "Diseño" | "Material"> = [],
) {
  const defaults: Record<"Talla" | "Color" | "Diseño" | "Material", string> = {
    Talla: "#5",
    Color: "plateado",
    Diseño: "liso",
    Material: "látex",
  };
  const values = { ...defaults, ...overrides };
  return (["Talla", "Color", "Diseño", "Material"] as const)
    .filter((name) => !omitted.includes(name) && values[name] !== null)
    .map((name) => ({
      attributeId: seeded.attributes[name],
      name,
      value: values[name] as string,
    }));
}

function expectedAdministrationProduct(
  seeded: SeededCatalog,
  variantOverrides: {
    attributes?: ReturnType<typeof expectedVariantAttributes>;
    updatedAt?: number;
  } = {},
) {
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
        attributes: variantOverrides.attributes ?? expectedVariantAttributes(seeded),
        archivedAt: null,
        createdAt: 1_100,
        updatedAt: variantOverrides.updatedAt ?? 1_100,
        presentations: [
          {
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
          },
        ],
      },
    ],
  };
}

async function readProduct(app: ReturnType<typeof createCatalogApp>, productId: string) {
  const response = await app.request(productPath(productId));
  expect(response.status).toBe(200);
  return response.json();
}

describe("catalog editing API", () => {
  it("edits a product name and returns the administration projection", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);
    expect(await readProduct(app, seeded.productId)).toEqual(before);

    const response = await app.request(productPath(seeded.productId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "  Globo premium  " }),
    });
    expect(response.status).toBe(200);
    const updated = await response.json();
    expect(updated).toEqual({
      ...before,
      name: "Globo premium",
      updatedAt: expect.any(Number),
    });
    expect(updated.updatedAt).toBeGreaterThan(1_000);
    expect(await readProduct(app, seeded.productId)).toEqual(updated);
  });

  it("edits variant attributes, preserves omitted attributes and allows clearing", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);

    const response = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [
          { attributeId: seeded.attributes.Talla, value: " #7 " },
          { attributeId: seeded.attributes.Color, value: " rojo " },
        ],
      }),
    });
    expect(response.status).toBe(200);
    const updated = await response.json();
    expect(updated).toEqual({
      ...before.variants[0],
      attributes: expectedVariantAttributes(seeded, { Talla: "#7", Color: "rojo" }),
      updatedAt: expect.any(Number),
    });
    expect(updated.updatedAt).toBeGreaterThan(1_100);
    expect(updated.presentations).toEqual(before.variants[0]?.presentations);

    const clearedResponse = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: seeded.attributes.Diseño, value: null }],
      }),
    });
    expect(clearedResponse.status).toBe(200);
    const cleared = await clearedResponse.json();
    expect(cleared).toEqual({
      ...updated,
      attributes: expectedVariantAttributes(
        seeded,
        { Talla: "#7", Color: "rojo" },
        ["Diseño"],
      ),
      updatedAt: expect.any(Number),
    });
    expect(cleared.updatedAt).toBeGreaterThan(updated.updatedAt);
    expect(await readProduct(app, seeded.productId)).toEqual({
      ...before,
      variants: [cleared],
    });
  });

  it("rejects duplicate variant edits and invalid variant bodies without changing data", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    await addVariant(seeded.database.db, {
      productId: seeded.productId,
      attributes: [
        { attributeId: seeded.attributes.Talla, value: "#9" },
        { attributeId: seeded.attributes.Color, value: "azul" },
        { attributeId: seeded.attributes.Diseño, value: "liso" },
        { attributeId: seeded.attributes.Material, value: "látex" },
      ],
      now: 1_400,
    });
    const before = await readProduct(app, seeded.productId);

    const duplicate = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [
          { attributeId: seeded.attributes.Talla, value: "#9" },
          { attributeId: seeded.attributes.Color, value: "azul" },
        ],
      }),
    });
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toEqual({ message: DUPLICATE_VARIANT_MESSAGE });

    const emptyBody = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({}),
    });
    expect(emptyBody.status).toBe(400);
    expect(emptyBody.headers.get("content-type")).toContain("application/json");

    const emptyAttributes = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ attributes: [] }),
    });
    expect(emptyAttributes.status).toBe(400);

    const invalidAttribute = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: seeded.attributes.Color, value: "" }],
      }),
    });
    expect(invalidAttribute.status).toBe(400);
    expect(invalidAttribute.headers.get("content-type")).toContain("application/json");

    const duplicateAttributeIds = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [
          { attributeId: seeded.attributes.Color, value: "rojo" },
          { attributeId: seeded.attributes.Color, value: null },
        ],
      }),
    });
    expect(duplicateAttributeIds.status).toBe(400);

    const invalidProductName = await app.request(productPath(seeded.productId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ name: "   " }),
    });
    expect(invalidProductName.status).toBe(400);

    expect(await readProduct(app, seeded.productId)).toEqual(before);
  });

  it("edits presentation packaging, units and sold-only flag without movements", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = expectedAdministrationProduct(seeded);

    const response = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "loose_units",
        unitsPerPresentation: 1,
        soldOnlyComplete: true,
      }),
    });
    expect(response.status).toBe(200);
    const updated = await response.json();
    expect(updated).toEqual({
      ...before.variants[0]?.presentations[0],
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: true,
      updatedAt: expect.any(Number),
    });
    expect(updated.updatedAt).toBeGreaterThan(1_300);
    expect(await readProduct(app, seeded.productId)).toEqual({
      ...before,
      variants: [{ ...before.variants[0], presentations: [updated] }],
    });

    for (const body of [
      {},
      { unitsPerPresentation: 0 },
      { packagingType: "open_box" },
    ]) {
      const invalid = await app.request(presentationPath(seeded.presentationId), {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify(body),
      });
      expect(invalid.status).toBe(400);
    }
    expect(await readProduct(app, seeded.productId)).toEqual({
      ...before,
      variants: [{ ...before.variants[0], presentations: [updated] }],
    });
  });

  it("rejects packaging edits with stock movements, keeps sold-only editable and leaves data unchanged", async () => {
    const seeded = await seedCatalog();
    await recordStockMovement(seeded.database.db, {
      presentationId: seeded.presentationId,
      kind: "receipt",
      quantity: 10,
      idempotencyKey: randomUUID(),
      now: 2_000,
    });
    const app = administrationApp(seeded.database);
    const before = await readProduct(app, seeded.productId);

    const packagingChange = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ packagingType: "loose_units" }),
    });
    expect(packagingChange.status).toBe(409);
    await expect(packagingChange.json()).resolves.toEqual({
      message: PRESENTATION_LOCK_MESSAGE,
    });

    const unitsChange = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ unitsPerPresentation: 50 }),
    });
    expect(unitsChange.status).toBe(409);
    await expect(unitsChange.json()).resolves.toEqual({
      message: PRESENTATION_LOCK_MESSAGE,
    });

    const combinedChange = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "loose_units",
        unitsPerPresentation: 1,
        soldOnlyComplete: true,
      }),
    });
    expect(combinedChange.status).toBe(409);
    await expect(combinedChange.json()).resolves.toEqual({
      message: PRESENTATION_LOCK_MESSAGE,
    });
    expect(await readProduct(app, seeded.productId)).toEqual(before);

    const soldOnly = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ soldOnlyComplete: true }),
    });
    expect(soldOnly.status).toBe(200);
    const soldOnlyBody = await soldOnly.json();
    expect(soldOnlyBody).toEqual({
      ...before.variants[0]?.presentations[0],
      soldOnlyComplete: true,
      updatedAt: expect.any(Number),
    });
    expect(soldOnlyBody.updatedAt).toBeGreaterThan(before.variants[0].presentations[0].updatedAt);

    const unchangedPackaging = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        packagingType: "closed_packaging",
        unitsPerPresentation: 100,
        soldOnlyComplete: false,
      }),
    });
    expect(unchangedPackaging.status).toBe(200);
    const unchangedBody = await unchangedPackaging.json();
    expect(unchangedBody).toEqual({
      ...soldOnlyBody,
      soldOnlyComplete: false,
      updatedAt: expect.any(Number),
    });
    expect(unchangedBody.updatedAt).toBeGreaterThan(soldOnlyBody.updatedAt);
  });

  it("keeps the duplicate presentation rule on edits without changing data", async () => {
    const seeded = await seedCatalog();
    await addPresentation(seeded.database.db, {
      variantId: seeded.variantId,
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: true,
      now: 1_400,
    });
    await addPresentation(seeded.database.db, {
      variantId: seeded.variantId,
      packagingType: "loose_units",
      unitsPerPresentation: 100,
      soldOnlyComplete: false,
      now: 1_500,
    });
    const app = administrationApp(seeded.database);
    const before = await readProduct(app, seeded.productId);

    const soldOnlyDuplicate = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ soldOnlyComplete: true }),
    });
    expect(soldOnlyDuplicate.status).toBe(409);
    await expect(soldOnlyDuplicate.json()).resolves.toEqual({
      message: DUPLICATE_PRESENTATION_MESSAGE,
    });

    const packagingDuplicate = await app.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ packagingType: "loose_units" }),
    });
    expect(packagingDuplicate.status).toBe(409);
    await expect(packagingDuplicate.json()).resolves.toEqual({
      message: DUPLICATE_PRESENTATION_MESSAGE,
    });
    expect(await readProduct(app, seeded.productId)).toEqual(before);
  });

  it("requires authentication and catalog:manage for edits and leaves data unchanged", async () => {
    const seeded = await seedCatalog();
    const admin = administrationApp(seeded.database);
    const before = await readProduct(admin, seeded.productId);

    const anonymous = createCatalogApp(seeded.database, { session: sessionFor(null) });
    const sales = createCatalogApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const requests = [
      (app: ReturnType<typeof createCatalogApp>, method: "PATCH" = "PATCH") =>
        app.request(productPath(seeded.productId), {
          method,
          headers: jsonHeaders,
          body: JSON.stringify({ name: "Nuevo" }),
        }),
      (app: ReturnType<typeof createCatalogApp>, method: "PATCH" = "PATCH") =>
        app.request(variantPath(seeded.variantId), {
          method,
          headers: jsonHeaders,
          body: JSON.stringify({
            attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }],
          }),
        }),
      (app: ReturnType<typeof createCatalogApp>, method: "PATCH" = "PATCH") =>
        app.request(presentationPath(seeded.presentationId), {
          method,
          headers: jsonHeaders,
          body: JSON.stringify({ soldOnlyComplete: true }),
        }),
    ];

    for (const request of requests) {
      const unauthorized = await request(anonymous);
      expect(unauthorized.status).toBe(401);
      await expect(unauthorized.json()).resolves.toEqual({ message: "Authentication required" });
      const forbidden = await request(sales);
      expect(forbidden.status).toBe(403);
      await expect(forbidden.json()).resolves.toEqual({ message: "Permission denied" });
    }
    expect(await readProduct(admin, seeded.productId)).toEqual(before);
  });

  it("returns 404 for unknown products, attributes, variants and presentations on edit", async () => {
    const seeded = await seedCatalog();
    const app = administrationApp(seeded.database);
    const before = await readProduct(app, seeded.productId);

    const cases = [
      [
        productPath(MISSING_ID),
        { name: "Nuevo" },
        "Catalog product not found",
      ],
      [
        variantPath(MISSING_ID),
        {
          attributes: [{ attributeId: seeded.attributes.Talla, value: "#7" }],
        },
        "Catalog variant not found",
      ],
      [
        presentationPath(MISSING_ID),
        { soldOnlyComplete: true },
        "Catalog presentation not found",
      ],
    ] as const;

    for (const [path, body, message] of cases) {
      const response = await app.request(path, {
        method: "PATCH",
        headers: jsonHeaders,
        body: JSON.stringify(body),
      });
      expect(response.status).toBe(404);
      await expect(response.json()).resolves.toEqual({ message });
    }

    const otherProduct = await createProduct(seeded.database.db, {
      name: "Ajeno",
      variantAttributes: [{ name: "Color" }],
      now: 2_000,
    });
    const foreignAttributeId = otherProduct.variantAttributes[0]?.id ?? MISSING_ID;
    const foreignAttribute = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: foreignAttributeId, value: "rojo" }],
      }),
    });
    expect(foreignAttribute.status).toBe(404);
    await expect(foreignAttribute.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    const missingAttribute = await app.request(variantPath(seeded.variantId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({
        attributes: [{ attributeId: MISSING_ID, value: "rojo" }],
      }),
    });
    expect(missingAttribute.status).toBe(404);
    await expect(missingAttribute.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    expect(await readProduct(app, seeded.productId)).toEqual(before);
  });

  it("keeps cost out of sales reads after an edit and includes it with costs:read", async () => {
    const seeded = await seedCatalog();
    const admin = administrationApp(seeded.database);
    const updated = await admin.request(presentationPath(seeded.presentationId), {
      method: "PATCH",
      headers: jsonHeaders,
      body: JSON.stringify({ soldOnlyComplete: true }),
    });
    expect(updated.status).toBe(200);
    const updatedBody = await updated.json();
    expect(updatedBody).toEqual({
      ...expectedAdministrationProduct(seeded).variants[0]?.presentations[0],
      soldOnlyComplete: true,
      updatedAt: expect.any(Number),
    });

    const sales = createCatalogApp(seeded.database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const salesProduct = await readProduct(sales, seeded.productId);
    expect(JSON.stringify(salesProduct)).not.toContain("costCentavos");
    expect(salesProduct).toEqual({
      ...expectedAdministrationProduct(seeded),
      variants: [
        {
          ...expectedAdministrationProduct(seeded).variants[0],
          presentations: [
            {
              id: seeded.presentationId,
              variantId: seeded.variantId,
              packagingType: "closed_packaging",
              unitsPerPresentation: 100,
              soldOnlyComplete: true,
              sellingPriceCentavos: 500,
              archivedAt: null,
              createdAt: 1_200,
              updatedAt: updatedBody.updatedAt,
            },
          ],
        },
      ],
    });
  });
});
