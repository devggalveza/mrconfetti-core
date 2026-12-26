import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import { addPresentation, addVariant, createProduct, updatePresentationPrices } from "../../../packages/db/src/catalog/catalog";
import {
  InventoryError,
  getPresentationStock,
  isInventoryError,
  recordStockMovement,
  type InventoryErrorCode,
} from "../../../packages/db/src/inventory/inventory";
import { createOrder } from "../../../packages/db/src/orders/orders";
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

const expectCode = async (action: Promise<unknown>, code: InventoryErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(InventoryError);
  expect(isInventoryError(caught)).toBe(true);
  expect((caught as InventoryError).code).toBe(code);
};

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("orders inventory link", () => {
  it("bounds manual release to manual reservations and tags order movements with the order id", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, {
      name: "Globo",
      variantAttributes: [{ name: "Talla" }, { name: "Color" }],
      now: 1_000,
    });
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
      now: 1_300,
    });
    const presentationId = presentation.id;
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: 10,
      now: 2_000,
    });
    await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "reservation",
      quantity: 3,
      reason: "manual",
      actorId: "sales-1",
      now: 2_100,
    });
    const order = await createOrder(database.db, {
      idempotencyKey: randomUUID(),
      actorId: "sales-1",
      customer: {
        kind: "guest",
        name: "Carlos",
        phone: "3333-4444",
        addressLine: "Zona 1",
      },
      lines: [{ presentationId, quantity: 4 }],
      now: 2_200,
    });

    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 7,
      available: 3,
    });
    const movements = await database.client.execute(
      "SELECT kind, order_id FROM inventory_stock_movement ORDER BY created_at",
    );
    expect(movements.rows).toMatchObject([
      { kind: "receipt", order_id: null },
      { kind: "reservation", order_id: null },
      { kind: "reservation", order_id: order.id },
    ]);

    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: randomUUID(),
        kind: "reservation_release",
        quantity: 4,
        now: 2_300,
      }),
      "RELEASE_EXCEEDS_RESERVED",
    );
    const manualRelease = await recordStockMovement(database.db, {
      presentationId,
      idempotencyKey: randomUUID(),
      kind: "reservation_release",
      quantity: 3,
      now: 2_400,
    });
    expect("orderId" in manualRelease).toBe(false);
    await expectCode(
      recordStockMovement(database.db, {
        presentationId,
        idempotencyKey: randomUUID(),
        kind: "reservation_release",
        quantity: 1,
        now: 2_500,
      }),
      "RELEASE_EXCEEDS_RESERVED",
    );
    await expect(getPresentationStock(database.db, presentationId)).resolves.toEqual({
      presentationId,
      onHand: 10,
      reserved: 4,
      available: 6,
    });
  });
});
