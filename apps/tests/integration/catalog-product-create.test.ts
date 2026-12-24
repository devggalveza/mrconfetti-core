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

describe("catalog product creation with optional variants", () => {
  it("creates the product and its variants in one save and returns them with empty presentations", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);
    const response = await postProduct(app, {
      name: "  Globo metálico  ",
      variants: [
        { size: " #5 ", color: " plateado ", design: " liso ", material: " látex " },
        { color: "rojo" },
        {},
      ],
    });
    expect(response.status).toBe(201);
    const body = CatalogProductResponseSchema.parse(await response.json());
    expect(body).toMatchObject({
      name: "Globo metálico",
      archivedAt: null,
    });
    expect(body.variants).toHaveLength(3);
    expect(body.variants[0]).toMatchObject({
      productId: body.id,
      size: "#5",
      color: "plateado",
      design: "liso",
      material: "látex",
      archivedAt: null,
      presentations: [],
    });
    expect(body.variants[1]).toMatchObject({
      productId: body.id,
      size: null,
      color: "rojo",
      design: null,
      material: null,
      presentations: [],
    });
    expect(body.variants[2]).toMatchObject({
      productId: body.id,
      size: null,
      color: null,
      design: null,
      material: null,
      presentations: [],
    });
    expect(new Set(body.variants.map((variant) => variant.id)).size).toBe(3);
    expect(await countRows(database.client, "catalog_product")).toBe(1);
    expect(await countRows(database.client, "catalog_variant")).toBe(3);

    const detail = await app.request(`${LIST_PATH}/${body.id}`);
    expect(detail.status).toBe(200);
    const detailBody = CatalogProductResponseSchema.parse(await detail.json());
    expect(detailBody).toMatchObject({ id: body.id, name: body.name, archivedAt: null });
    const sortById = <T extends { id: string }>(items: T[]): T[] =>
      [...items].sort((first, second) => first.id.localeCompare(second.id));
    expect(sortById(detailBody.variants)).toEqual(sortById(body.variants));
  });

  it("keeps the legacy name-only contract and accepts an empty variant list", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);

    const legacy = await postProduct(app, { name: "Inflador" });
    expect(legacy.status).toBe(201);
    const legacyBody = CatalogProductResponseSchema.parse(await legacy.json());
    expect(legacyBody).toMatchObject({
      name: "Inflador",
      archivedAt: null,
      variants: [],
    });

    const empty = await postProduct(app, { name: "Caja", variants: [] });
    expect(empty.status).toBe(201);
    const emptyBody = CatalogProductResponseSchema.parse(await empty.json());
    expect(emptyBody).toMatchObject({ name: "Caja", archivedAt: null, variants: [] });

    expect(await countRows(database.client, "catalog_product")).toBe(2);
    expect(await countRows(database.client, "catalog_variant")).toBe(0);
  });

  it("rejects invalid products and variant payloads without writing data", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);
    const requests = [
      { name: "   ", variants: [{ color: "rojo" }] },
      { name: "Globo", variants: [{ color: "" }] },
      { name: "Globo", variants: [{ color: "   " }] },
      { name: "Globo", variants: [{ size: 5 }] },
      { name: "Globo", variants: "rojo" },
      { name: "Globo", variants: [null] },
      { name: "Globo", variants: [{ material: false }] },
    ];
    for (const body of requests) {
      const response = await postProduct(app, body);
      expect(response.status).toBe(400);
    }
    expect(await countRows(database.client, "catalog_product")).toBe(0);
    expect(await countRows(database.client, "catalog_variant")).toBe(0);
    const listed = await app.request(LIST_PATH);
    await expect(listed.json()).resolves.toEqual([]);
  });

  it("returns 409 and rolls back the product and earlier variants on duplicates", async () => {
    const database = await openDatabase();
    const app = administrationApp(database);

    const trimmedDuplicate = await postProduct(app, {
      name: "Globo arcoíris",
      variants: [
        { size: "#5", color: "rojo" },
        { size: " #5 ", color: " rojo " },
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
    const listed = await app.request(LIST_PATH);
    await expect(listed.json()).resolves.toEqual([]);

    const valid = await postProduct(app, {
      name: "Globo arcoíris",
      variants: [{ size: "#5", color: "rojo" }],
    });
    expect(valid.status).toBe(201);
    expect(await countRows(database.client, "catalog_product")).toBe(1);
    expect(await countRows(database.client, "catalog_variant")).toBe(1);
  });

  it("keeps manage guard and permissions for creation with variants", async () => {
    const database = await openDatabase();
    const body = {
      name: "Globo protegido",
      variants: [{ size: "#5", color: "rojo" }],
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

    const admin = administrationApp(database);
    const accepted = await postProduct(admin, body);
    expect(accepted.status).toBe(201);
    expect(await countRows(database.client, "catalog_product")).toBe(1);
    expect(await countRows(database.client, "catalog_variant")).toBe(1);
  });
});
