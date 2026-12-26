import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  createProduct,
} from "../../../packages/db/src/catalog/catalog";
import {
  getInventoryStock,
  listInventoryStock,
  recordStockMovement,
} from "../../../packages/db/src/inventory/inventory";
import {
  createInventoryTestDatabase,
  disposeInventoryDatabases,
  type InventoryTestDatabase,
} from "./helpers/inventory";

const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<InventoryTestDatabase> => {
  const database = await createInventoryTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

const attributeId = (
  product: { variantAttributes: Array<{ id: string; name: string }> },
  name: string,
): string => {
  const attribute = product.variantAttributes.find((entry) => entry.name === name);
  if (attribute === undefined) throw new Error(`Missing attribute ${name}`);
  return attribute.id;
};

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("inventory dynamic variant attributes", () => {
  it("returns ordered dynamic attributes and searches values of the same variant", async () => {
    const database = await openDatabase();
    const balloon = await createProduct(database.db, {
      name: "Globo metálico",
      variantAttributes: [
        { name: "Talla" },
        { name: "Color" },
        { name: "Diseño" },
      ],
      now: 1_000,
    });
    const navy = await addVariant(database.db, {
      productId: balloon.id,
      attributes: [
        { attributeId: attributeId(balloon, "Diseño"), value: "Corazón" },
        { attributeId: attributeId(balloon, "Talla"), value: "#5" },
        { attributeId: attributeId(balloon, "Color"), value: "Azul marino" },
      ],
      now: 1_100,
    });
    const gold = await addVariant(database.db, {
      productId: balloon.id,
      attributes: [
        { attributeId: attributeId(balloon, "Talla"), value: "#7" },
        { attributeId: attributeId(balloon, "Color"), value: "Dorado" },
      ],
      now: 1_200,
    });
    const inflator = await createProduct(database.db, {
      name: "Inflador",
      variantAttributes: [{ name: "Color" }, { name: "Medida" }],
      now: 2_000,
    });
    const small = await addVariant(database.db, {
      productId: inflator.id,
      attributes: [
        { attributeId: attributeId(inflator, "Medida"), value: "Pequeño" },
        { attributeId: attributeId(inflator, "Color"), value: "Plateado" },
      ],
      now: 2_100,
    });

    const navyPresentation = await addPresentation(database.db, {
      variantId: navy.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: false,
      now: 1_300,
    });
    const goldPresentation = await addPresentation(database.db, {
      variantId: gold.id,
      packagingType: "closed_packaging",
      unitsPerPresentation: 100,
      soldOnlyComplete: false,
      now: 1_400,
    });
    const smallPresentation = await addPresentation(database.db, {
      variantId: small.id,
      packagingType: "loose_units",
      unitsPerPresentation: 1,
      soldOnlyComplete: false,
      now: 2_200,
    });

    await expect(getInventoryStock(database.db, navyPresentation.id)).resolves.toMatchObject({
      variantAttributes: [
        { name: "Talla", value: "#5" },
        { name: "Color", value: "Azul marino" },
        { name: "Diseño", value: "Corazón" },
      ],
    });
    await expect(getInventoryStock(database.db, goldPresentation.id)).resolves.toMatchObject({
      variantAttributes: [
        { name: "Talla", value: "#7" },
        { name: "Color", value: "Dorado" },
      ],
    });
    await expect(getInventoryStock(database.db, smallPresentation.id)).resolves.toMatchObject({
      variantAttributes: [
        { name: "Color", value: "Plateado" },
        { name: "Medida", value: "Pequeño" },
      ],
    });

    await recordStockMovement(database.db, {
      presentationId: navyPresentation.id,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: 8,
      now: 3_000,
    });
    const stockWithMovement = await getInventoryStock(database.db, navyPresentation.id);
    expect(stockWithMovement).toMatchObject({
      onHand: 8,
      reserved: 0,
      available: 8,
      variantAttributes: [
        { name: "Talla", value: "#5" },
        { name: "Color", value: "Azul marino" },
        { name: "Diseño", value: "Corazón" },
      ],
    });

    const all = await listInventoryStock(database.db);
    expect(
      all.map((row) => ({ id: row.presentationId, attributes: row.variantAttributes })),
    ).toEqual([
      { id: navyPresentation.id, attributes: stockWithMovement.variantAttributes },
      {
        id: goldPresentation.id,
        attributes: [
          { name: "Talla", value: "#7" },
          { name: "Color", value: "Dorado" },
        ],
      },
      {
        id: smallPresentation.id,
        attributes: [
          { name: "Color", value: "Plateado" },
          { name: "Medida", value: "Pequeño" },
        ],
      },
    ]);

    const search = async (query: string) =>
      (await listInventoryStock(database.db, { query })).map((row) => row.presentationId);
    expect(await search("corazon globo")).toEqual([navyPresentation.id]);
    expect(await search("CORAZÓN")).toEqual([navyPresentation.id]);
    expect(await search("DISENO")).toEqual([]);
    expect(await search("pequeno")).toEqual([smallPresentation.id]);
    expect(await search("azul dorado")).toEqual([]);
    expect(await search("plateado")).toEqual([smallPresentation.id]);
    expect(await search("globito")).toEqual([]);
  });
});
