import { afterEach, describe, expect, it } from "vitest";

import {
  CatalogError,
  addVariant,
  addVariantAttribute,
  archiveProduct,
  archiveVariant,
  createProduct,
  deleteVariantAttribute,
  getProductForAdministration,
  isCatalogError,
  listCatalogForAdministration,
  renameVariantAttribute,
  updateVariant,
  type CatalogErrorCode,
} from "../../../packages/db/src/catalog/catalog";
import {
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";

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

const attributeId = (
  product: { variantAttributes: Array<{ id: string; name: string }> },
  name: string,
): string => {
  const attribute = product.variantAttributes.find((entry) => entry.name === name);
  if (attribute === undefined) throw new Error(`Missing attribute ${name}`);
  return attribute.id;
};

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

describe("flexible variant attribute domain", () => {
  it("creates products atomically with ordered attributes and rolls back invalid variants", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, {
      name: "Globo",
      variantAttributes: [{ name: "Color" }, { name: "Diseño" }],
      variants: [
        {
          attributes: [
            { attributeName: "color", value: " rojo " },
            { attributeName: "DISEÑO", value: " liso " },
          ],
        },
        { attributes: [{ attributeName: "Color", value: "azul" }] },
        {},
      ],
      now: 1_000,
    });
    expect(product.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Color",
      "Diseño",
    ]);
    if (!("variants" in product)) throw new Error("Missing created variants");
    expect(product.variants).toHaveLength(3);
    expect(product.variants[0]?.attributes).toEqual([
      { attributeId: attributeId(product, "Color"), name: "Color", value: "rojo" },
      { attributeId: attributeId(product, "Diseño"), name: "Diseño", value: "liso" },
    ]);
    expect(product.variants[1]?.attributes).toEqual([
      { attributeId: attributeId(product, "Color"), name: "Color", value: "azul" },
    ]);
    expect(product.variants[2]?.attributes).toEqual([]);

    const saved = await getProductForAdministration(database.db, product.id);
    expect(saved?.variantAttributes).toEqual(product.variantAttributes);
    const byId = <T extends { id: string }>(items: T[]): T[] =>
      [...items].sort((first, second) => first.id.localeCompare(second.id));
    expect(byId(saved?.variants ?? []).map((variant) => variant.attributes)).toEqual(
      byId(product.variants).map((variant) => variant.attributes),
    );

    await expectCode(
      createProduct(database.db, {
        name: "Atributo ajeno",
        variantAttributes: [{ name: "Color" }],
        variants: [{ attributes: [{ attributeName: "Talla", value: "#5" }] }],
      }),
      "ATTRIBUTE_NOT_FOUND",
    );
    await expectCode(
      createProduct(database.db, {
        name: "Atributos repetidos",
        variantAttributes: [{ name: "Diseño" }, { name: "diseno" }],
      }),
      "DUPLICATE_ATTRIBUTE",
    );
    await expectCode(
      createProduct(database.db, {
        name: "Valor repetido",
        variantAttributes: [{ name: "Color" }],
        variants: [
          {
            attributes: [
              { attributeName: "Color", value: "rojo" },
              { attributeName: "color", value: "azul" },
            ],
          },
        ],
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      createProduct(database.db, {
        name: "Combinación repetida",
        variantAttributes: [{ name: "Color" }, { name: "Diseño" }],
        variants: [
          {
            attributes: [
              { attributeName: "Color", value: "rojo" },
              { attributeName: "Diseño", value: "liso" },
            ],
          },
          {
            attributes: [
              { attributeName: "Diseño", value: "liso" },
              { attributeName: "Color", value: "rojo" },
            ],
          },
        ],
      }),
      "DUPLICATE_VARIANT",
    );

    const products = await listCatalogForAdministration(database.db);
    expect(products).toHaveLength(1);
    expect(products[0]?.id).toBe(product.id);
  });

  it("manages per-product attributes while preserving values and archived guards", async () => {
    const database = await openDatabase();
    const productA = await createProduct(database.db, {
      name: "Producto A",
      variantAttributes: [{ name: "Talla" }],
      now: 100,
    });
    const productB = await createProduct(database.db, {
      name: "Producto B",
      variantAttributes: [{ name: "Talla" }],
      now: 200,
    });
    const tallaA = attributeId(productA, "Talla");
    const tallaB = attributeId(productB, "Talla");
    const diseno = await addVariantAttribute(database.db, {
      productId: productA.id,
      name: "Diseño",
      now: 300,
    });
    expect(diseno).toEqual({ id: expect.any(String), name: "Diseño" });
    const view = await getProductForAdministration(database.db, productA.id);
    expect(view?.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Diseño",
    ]);

    await expectCode(
      addVariantAttribute(database.db, { productId: productA.id, name: "DISENO" }),
      "DUPLICATE_ATTRIBUTE",
    );
    const variant = await addVariant(database.db, {
      productId: productA.id,
      attributes: [{ attributeId: diseno.id, value: "liso" }],
      now: 400,
    });
    expect(variant.attributes).toEqual([
      { attributeId: diseno.id, name: "Diseño", value: "liso" },
    ]);

    await expectCode(
      addVariant(database.db, {
        productId: productA.id,
        attributes: [{ attributeId: tallaB, value: "#5" }],
      }),
      "ATTRIBUTE_NOT_FOUND",
    );

    const renamed = await renameVariantAttribute(database.db, {
      productId: productA.id,
      attributeId: diseno.id,
      name: "Estampado",
      now: 500,
    });
    expect(renamed).toEqual({ id: diseno.id, name: "Estampado" });
    const afterRename = await getProductForAdministration(database.db, productA.id);
    expect(afterRename?.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
      "Estampado",
    ]);
    expect(afterRename?.variants[0]?.attributes).toEqual([
      { attributeId: diseno.id, name: "Estampado", value: "liso" },
    ]);

    await expectCode(
      renameVariantAttribute(database.db, {
        productId: productA.id,
        attributeId: diseno.id,
        name: "Talla",
      }),
      "DUPLICATE_ATTRIBUTE",
    );
    await expectCode(
      renameVariantAttribute(database.db, {
        productId: productA.id,
        attributeId: tallaB,
        name: "Otro",
      }),
      "ATTRIBUTE_NOT_FOUND",
    );
    await expectCode(
      deleteVariantAttribute(database.db, {
        productId: productA.id,
        attributeId: diseno.id,
      }),
      "ATTRIBUTE_HAS_VALUES",
    );
    await expectCode(
      deleteVariantAttribute(database.db, {
        productId: productA.id,
        attributeId: tallaB,
      }),
      "ATTRIBUTE_NOT_FOUND",
    );
    const deleted = await deleteVariantAttribute(database.db, {
      productId: productA.id,
      attributeId: tallaA,
    });
    expect(deleted).toEqual({ id: tallaA, name: "Talla" });
    const afterDelete = await getProductForAdministration(database.db, productA.id);
    expect(afterDelete?.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Estampado",
    ]);
    await expectCode(
      addVariant(database.db, {
        productId: productA.id,
        attributes: [{ attributeId: tallaA, value: "#5" }],
      }),
      "ATTRIBUTE_NOT_FOUND",
    );

    const productBView = await getProductForAdministration(database.db, productB.id);
    expect(productBView?.variantAttributes.map((attribute) => attribute.name)).toEqual([
      "Talla",
    ]);

    const archivedVariant = await addVariant(database.db, {
      productId: productB.id,
      attributes: [{ attributeId: tallaB, value: "#7" }],
      now: 600,
    });
    await archiveVariant(database.db, { variantId: archivedVariant.id, now: 700 });
    await expectCode(
      updateVariant(database.db, {
        variantId: archivedVariant.id,
        attributes: [{ attributeId: tallaB, value: "#8" }],
      }),
      "VARIANT_ARCHIVED",
    );
    await expectCode(
      deleteVariantAttribute(database.db, {
        productId: productB.id,
        attributeId: tallaB,
      }),
      "ATTRIBUTE_HAS_VALUES",
    );

    await archiveProduct(database.db, { productId: productA.id, now: 1_000 });
    await expectCode(
      addVariantAttribute(database.db, { productId: productA.id, name: "Nuevo" }),
      "PRODUCT_ARCHIVED",
    );
    await expectCode(
      renameVariantAttribute(database.db, {
        productId: productA.id,
        attributeId: diseno.id,
        name: "Otro",
      }),
      "PRODUCT_ARCHIVED",
    );
    await expectCode(
      deleteVariantAttribute(database.db, {
        productId: productA.id,
        attributeId: diseno.id,
      }),
      "PRODUCT_ARCHIVED",
    );
    await expectCode(
      addVariant(database.db, { productId: productA.id }),
      "PRODUCT_ARCHIVED",
    );
  });

  it("updates and clears variant attribute values with duplicate and scope checks", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, {
      name: "Detalle",
      variantAttributes: [{ name: "Talla" }, { name: "Color" }, { name: "Diseño" }],
      now: 1_000,
    });
    const talla = await addVariantAttribute(database.db, {
      productId: product.id,
      name: "Temporal",
    });
    const tallaId = attributeId(product, "Talla");
    const colorId = attributeId(product, "Color");
    const disenoId = attributeId(product, "Diseño");
    await deleteVariantAttribute(database.db, {
      productId: product.id,
      attributeId: talla.id,
    });
    const first = await addVariant(database.db, {
      productId: product.id,
      attributes: [
        { attributeId: colorId, value: "rojo" },
        { attributeId: tallaId, value: "#5" },
      ],
      now: 1_100,
    });
    const second = await addVariant(database.db, {
      productId: product.id,
      attributes: [
        { attributeId: tallaId, value: "#5" },
        { attributeId: colorId, value: "azul" },
      ],
      now: 1_200,
    });

    await expectCode(
      updateVariant(database.db, {
        variantId: first.id,
        attributes: [{ attributeId: colorId, value: "azul" }],
        now: 1_300,
      }),
      "DUPLICATE_VARIANT",
    );
    const unchanged = await getProductForAdministration(database.db, product.id);
    expect(
      unchanged?.variants.find((variant) => variant.id === first.id)?.attributes,
    ).toEqual([
      { attributeId: tallaId, name: "Talla", value: "#5" },
      { attributeId: colorId, name: "Color", value: "rojo" },
    ]);

    const updated = await updateVariant(database.db, {
      variantId: first.id,
      attributes: [
        { attributeId: colorId, value: null },
        { attributeId: disenoId, value: " liso " },
      ],
      now: 2_000,
    });
    expect(updated.attributes).toEqual([
      { attributeId: tallaId, name: "Talla", value: "#5" },
      { attributeId: disenoId, name: "Diseño", value: "liso" },
    ]);
    expect(updated.updatedAt).toBe(2_000);

    const cleared = await updateVariant(database.db, {
      variantId: first.id,
      attributes: [{ attributeId: tallaId, value: null }],
      now: 2_100,
    });
    expect(cleared.attributes).toEqual([
      { attributeId: disenoId, name: "Diseño", value: "liso" },
    ]);
    const empty = await updateVariant(database.db, {
      variantId: first.id,
      attributes: [{ attributeId: disenoId, value: null }],
      now: 2_200,
    });
    expect(empty.attributes).toEqual([]);
    await expectCode(addVariant(database.db, { productId: product.id }), "DUPLICATE_VARIANT");

    const other = await createProduct(database.db, {
      name: "Otro",
      variantAttributes: [{ name: "Talla" }],
    });
    await expectCode(
      updateVariant(database.db, {
        variantId: second.id,
        attributes: [
          { attributeId: attributeId(other, "Talla"), value: "#7" },
        ],
      }),
      "ATTRIBUTE_NOT_FOUND",
    );
    await expectCode(
      updateVariant(database.db, {
        variantId: second.id,
        attributes: [
          { attributeId: tallaId, value: "#7" },
          { attributeId: tallaId, value: null },
        ],
      }),
      "INVALID_INPUT",
    );
    await expectCode(
      updateVariant(database.db, {
        variantId: second.id,
        attributes: [
          { attributeId: tallaId, value: null },
          { attributeId: colorId, value: null },
        ],
      }),
      "DUPLICATE_VARIANT",
    );
    const afterConflict = await getProductForAdministration(database.db, product.id);
    expect(
      afterConflict?.variants.find((variant) => variant.id === second.id)?.attributes,
    ).toEqual([
      { attributeId: tallaId, name: "Talla", value: "#5" },
      { attributeId: colorId, name: "Color", value: "azul" },
    ]);
  });
});
