import { afterEach, describe, expect, it } from "vitest";

import { CatalogProductResponseSchema } from "@mrconfetti-core/api";

import type { Database } from "../../../packages/db/src/database";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";
import { createCatalogApp, membershipFor, sessionFor } from "./helpers/catalog-app";
import type { StaffLookup } from "../../server/src/lib/staff-authorization";

const LIST_PATH = "/api/catalog/products";
const DUPLICATE_VARIANT_MESSAGE = "Catalog variant combination already exists for product";
const DUPLICATE_ATTRIBUTE_MESSAGE = "Catalog variant attribute name already exists for product";
const jsonHeaders = { "content-type": "application/json" };

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

async function openDatabase(): Promise<CatalogTestDatabase> {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

function administrationApp(database: CatalogTestDatabase) {
  return createCatalogApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
}

async function countRows(client: Database["$client"], table: string): Promise<number> {
  const result = await client.execute(`SELECT COUNT(*) AS total FROM ${table}`);
  return Number(result.rows[0]?.total ?? 0);
}

async function postProduct(
  app: ReturnType<typeof createCatalogApp>,
  body: unknown,
): Promise<Response> {
  return app.request(LIST_PATH, {
    method: "POST",
    headers: jsonHeaders,
    body: JSON.stringify(body),
  });
}

const attributeId = (
  product: { variantAttributes: Array<{ id: string; name: string }> },
  name: string,
): string => {
  const attribute = product.variantAttributes.find((entry) => entry.name === name);
  if (attribute === undefined) throw new Error(`Missing attribute ${name}`);
  return attribute.id;
};

describe("catalog product creation with flexible variant attributes", () => {
  it("creates the product, attributes and variants in one save and returns empty presentations", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);
    const response = await postProduct(app, {
      name: "  Globo metálico  ",
      variantAttributes: [{ name: " Talla " }, { name: "Color" }, { name: "Diseño" }, { name: "Material" }],
      variants: [
        {
          attributes: [
            { attributeName: " talla ", value: " #5 " },
            { attributeName: "COLOR", value: " plateado " },
            { attributeName: "Diseño", value: " liso " },
            { attributeName: "Material", value: " látex " },
          ],
        },
        { attributes: [{ attributeName: "Color", value: "rojo" }] },
        {},
      ],
    });
    expect(response.status).toBe(201);
    const body = CatalogProductResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      name: "Globo metálico",
      archivedAt: null,
    });
    expect(body.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Color",
      "Diseño",
      "Material",
    ]);
    expect(body.variants).toHaveLength(3);
    expect(body.variants[0]).toMatchObject({
      productId: body.id,
      archivedAt: null,
      presentations: [],
    });
    expect(body.variants[0]?.attributes).toEqual([
      { attributeId: attributeId(body, "Talla"), name: "Talla", value: "#5" },
      { attributeId: attributeId(body, "Color"), name: "Color", value: "plateado" },
      { attributeId: attributeId(body, "Diseño"), name: "Diseño", value: "liso" },
      { attributeId: attributeId(body, "Material"), name: "Material", value: "látex" },
    ]);
    expect(body.variants[1]).toMatchObject({
      productId: body.id,
      archivedAt: null,
      presentations: [],
      attributes: [
        { attributeId: attributeId(body, "Color"), name: "Color", value: "rojo" },
      ],
    });
    expect(body.variants[2]).toMatchObject({
      productId: body.id,
      attributes: [],
      presentations: [],
    });
    expect(new Set(body.variants.map((variant) => variant.id)).size).toBe(3);
    expect(await countRows(database.client, "catalog_product")).toBe(1);
    expect(await countRows(database.client, "catalog_variant")).toBe(3);
    expect(await countRows(database.client, "catalog_variant_attribute")).toBe(4);
    expect(await countRows(database.client, "catalog_variant_attribute_value")).toBe(5);

    const detail = await app.request(`${LIST_PATH}/${body.id}`);
    expect(detail.status).toBe(200);
    const detailBody = CatalogProductResponseSchema.parse(await detail.json());
    expect(detailBody).toMatchObject({
      id: body.id,
      name: body.name,
      variantAttributes: body.variantAttributes,
      archivedAt: null,
    });
    const sortById = <T extends { id: string }>(items: T[]): T[] =>
      [...items].sort((first, second) => first.id.localeCompare(second.id));
    expect(sortById(detailBody.variants)).toEqual(sortById(body.variants));
  });

  it("keeps the name-only contract and accepts empty attribute and variant lists", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);

    const legacy = await postProduct(app, { name: "Inflador" });
    expect(legacy.status).toBe(201);
    const legacyBody = CatalogProductResponseSchema.parse(await legacy.json());
    expect(legacyBody).toMatchObject({
      name: "Inflador",
      variantAttributes: [],
      archivedAt: null,
      variants: [],
    });

    const empty = await postProduct(app, { name: "Caja", variantAttributes: [], variants: [] });
    expect(empty.status).toBe(201);
    const emptyBody = CatalogProductResponseSchema.parse(await empty.json());
    expect(emptyBody).toMatchObject({
      name: "Caja",
      variantAttributes: [],
      archivedAt: null,
      variants: [],
    });

    const attributesOnly = await postProduct(app, {
      name: "Globo",
      variantAttributes: [{ name: "Color" }],
    });
    expect(attributesOnly.status).toBe(201);
    const attributesBody = CatalogProductResponseSchema.parse(await attributesOnly.json());
    expect(attributesBody.variantAttributes).toEqual([
      { id: expect.any(String), name: "Color" },
    ]);
    expect(attributesBody.variants).toEqual([]);

    expect(await countRows(database.client, "catalog_product")).toBe(3);
    expect(await countRows(database.client, "catalog_variant")).toBe(0);
    expect(await countRows(database.client, "catalog_variant_attribute")).toBe(1);
  });

  it("rejects invalid products, attributes and variant payloads without writing data", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);
    const requests = [
      { name: "   ", variants: [{ attributes: [{ attributeName: "Color", value: "rojo" }] }] },
      { name: "Globo", variantAttributes: [{ name: "   " }] },
      { name: "Globo", variantAttributes: [{ name: 5 }] },
      { name: "Globo", variantAttributes: "Color" },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "Color", value: "" }] }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "Color", value: "   " }] }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "", value: "rojo" }] }] },
      { name: "Globo", variants: [{ attributes: [{ attributeName: "Color", value: 5 }] }] },
      { name: "Globo", variants: [{ attributes: "rojo" }] },
      { name: "Globo", variants: "rojo" },
      { name: "Globo", variants: [null] },
    ];
    for (const body of requests) {
      const response = await postProduct(app, body);
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ message: "Invalid request" });
    }
    expect(await countRows(database.client, "catalog_product")).toBe(0);
    expect(await countRows(database.client, "catalog_variant")).toBe(0);
    expect(await countRows(database.client, "catalog_variant_attribute")).toBe(0);
    const listed = await app.request(LIST_PATH);
    await expect(listed.json()).resolves.toEqual([]);
  });

  it("rolls back products and attributes on duplicate attributes, missing attributes and duplicate variants", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);

    const duplicateAttribute = await postProduct(app, {
      name: "Globo atributos repetidos",
      variantAttributes: [{ name: "Diseño" }, { name: "diseno" }],
    });
    expect(duplicateAttribute.status).toBe(409);
    await expect(duplicateAttribute.json()).resolves.toEqual({
      message: DUPLICATE_ATTRIBUTE_MESSAGE,
    });

    const missingAttribute = await postProduct(app, {
      name: "Globo atributo ajeno",
      variantAttributes: [{ name: "Color" }],
      variants: [{ attributes: [{ attributeName: "Talla", value: "#5" }] }],
    });
    expect(missingAttribute.status).toBe(404);
    await expect(missingAttribute.json()).resolves.toEqual({
      message: "Catalog variant attribute not found",
    });

    const duplicateValue = await postProduct(app, {
      name: "Globo valor repetido",
      variantAttributes: [{ name: "Color" }],
      variants: [
        {
          attributes: [
            { attributeName: "Color", value: "rojo" },
            { attributeName: "color", value: "azul" },
          ],
        },
      ],
    });
    expect(duplicateValue.status).toBe(400);
    await expect(duplicateValue.json()).resolves.toEqual({ message: "Invalid request" });

    const trimmedDuplicate = await postProduct(app, {
      name: "Globo arcoíris",
      variantAttributes: [{ name: "Talla" }, { name: "Color" }],
      variants: [
        {
          attributes: [
            { attributeName: "Talla", value: "#5" },
            { attributeName: "Color", value: "rojo" },
          ],
        },
        {
          attributes: [
            { attributeName: "Color", value: " rojo " },
            { attributeName: "Talla", value: " #5 " },
          ],
        },
      ],
    });
    expect(trimmedDuplicate.status).toBe(409);
    await expect(trimmedDuplicate.json()).resolves.toEqual({
      message: DUPLICATE_VARIANT_MESSAGE,
    });

    const emptyDuplicate = await postProduct(app, {
      name: "Globo sin atributos",
      variants: [{}, {}],
    });
    expect(emptyDuplicate.status).toBe(409);
    await expect(emptyDuplicate.json()).resolves.toEqual({
      message: DUPLICATE_VARIANT_MESSAGE,
    });

    expect(await countRows(database.client, "catalog_product")).toBe(0);
    expect(await countRows(database.client, "catalog_variant")).toBe(0);
    expect(await countRows(database.client, "catalog_variant_attribute")).toBe(0);
    expect(await countRows(database.client, "catalog_variant_attribute_value")).toBe(0);
    const listed = await app.request(LIST_PATH);
    await expect(listed.json()).resolves.toEqual([]);

    const valid = await postProduct(app, {
      name: "Globo arcoíris",
      variantAttributes: [{ name: "Color" }],
      variants: [
        { attributes: [{ attributeName: "Color", value: "rojo" }] },
      ],
    });
    expect(valid.status).toBe(201);
    const validBody = CatalogProductResponseSchema.parse(await valid.json());
    expect(validBody.variantAttributes).toHaveLength(1);
    expect(validBody.variants).toHaveLength(1);
    expect(await countRows(database.client, "catalog_product")).toBe(1);
    expect(await countRows(database.client, "catalog_variant")).toBe(1);
  });

  it("keeps manage guard and permissions for creation with attributes and variants", async () => {
    const database = await openDatabase();
    const body = {
      name: "Globo protegido",
      variantAttributes: [{ name: "Color" }],
      variants: [{ attributes: [{ attributeName: "Color", value: "rojo" }] }],
    };

    const anonymous = createCatalogApp(database, { session: sessionFor(null) });
    const unauthenticated = await postProduct(anonymous, body);
    expect(unauthenticated.status).toBe(401);
    await expect(unauthenticated.json()).resolves.toEqual({
      message: "Authentication required",
    });

    const sales = createCatalogApp(database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const salesResponse = await postProduct(sales, body);
    expect(salesResponse.status).toBe(403);
    await expect(salesResponse.json()).resolves.toEqual({ message: "Permission denied" });

    const fulfillment = createCatalogApp(database, {
      session: sessionFor("fulfill-1"),
      lookup: membershipFor(["fulfillment"]),
    });
    const fulfillmentResponse = await postProduct(fulfillment, body);
    expect(fulfillmentResponse.status).toBe(403);

    const failingLookup: StaffLookup = async () => {
      throw new Error("staff store unavailable");
    };
    const failing = createCatalogApp(database, {
      session: sessionFor("admin-1"),
      lookup: failingLookup,
    });
    const failingResponse = await postProduct(failing, body);
    expect(failingResponse.status).toBe(403);

    expect(await countRows(database.client, "catalog_product")).toBe(0);
    expect(await countRows(database.client, "catalog_variant")).toBe(0);
    expect(await countRows(database.client, "catalog_variant_attribute")).toBe(0);

    const admin = administrationApp(database);
    const accepted = await postProduct(admin, body);
    expect(accepted.status).toBe(201);
    expect(await countRows(database.client, "catalog_product")).toBe(1);
    expect(await countRows(database.client, "catalog_variant")).toBe(1);
    expect(await countRows(database.client, "catalog_variant_attribute")).toBe(1);
    expect(await countRows(database.client, "catalog_variant_attribute_value")).toBe(1);
  });
});
