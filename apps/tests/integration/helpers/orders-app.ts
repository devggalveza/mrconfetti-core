import { randomUUID } from "node:crypto";

import type { OrdersTestDatabase } from "./orders";
import type { StaffLookup, StaffRole } from "../../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../../server/src/modules/private";
import { createApp } from "../../../server/src/app";
import {
  addPresentation,
  addVariant,
  createProduct,
  updatePresentationPrices,
} from "../../../../packages/db/src/catalog/catalog";
import {
  addCustomerAddress,
  createCustomer,
} from "../../../../packages/db/src/customers/customers";
import { getInventoryStock, recordStockMovement } from "../../../../packages/db/src/inventory/inventory";
import {
  approveOrderPayment,
  cancelOrder,
  createOrder,
  getOrder,
  getOrderSettings,
  listOrders,
  rejectOrderPayment,
  submitOrderForPaymentReview,
  updateOrderSettings,
} from "../../../../packages/db/src/orders/orders";
import { membershipFor, sessionFor } from "./catalog-app";

export { membershipFor, sessionFor, type StaffRole };

export interface SeededOrderCatalog {
  productId: string;
  variantId: string;
  presentationId: string;
}

export async function seedOrderCatalog(
  database: OrdersTestDatabase,
  options: { name?: string; price?: number | null; stock?: number; now?: number } = {},
): Promise<SeededOrderCatalog> {
  const now = options.now ?? 1_000;
  const product = await createProduct(database.db, {
    name: options.name ?? "Globo plateado tamaño #5",
    variantAttributes: [{ name: "Talla" }, { name: "Color" }],
    now,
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
    now: now + 100,
  });
  const presentation = await addPresentation(database.db, {
    variantId: variant.id,
    packagingType: "closed_packaging",
    unitsPerPresentation: 100,
    soldOnlyComplete: false,
    now: now + 200,
  });
  if (options.price !== null) {
    await updatePresentationPrices(database.db, {
      presentationId: presentation.id,
      sellingPriceCentavos: options.price ?? 1_234,
      now: now + 300,
    });
  }
  const stock = options.stock ?? 10;
  if (stock > 0) {
    await recordStockMovement(database.db, {
      presentationId: presentation.id,
      idempotencyKey: randomUUID(),
      kind: "receipt",
      quantity: stock,
      now: now + 1_000,
    });
  }
  return {
    productId: product.id,
    variantId: variant.id,
    presentationId: presentation.id,
  };
}

export async function seedOrderCustomer(
  database: OrdersTestDatabase,
): Promise<{ customerId: string; addressId: string }> {
  const customer = await createCustomer(database.db, {
    type: "individual",
    name: "Ana Pérez",
    phone: "5555-1234",
    taxIdType: "consumidor_final",
    now: 1_100,
  });
  const address = await addCustomerAddress(database.db, {
    customerId: customer.id,
    addressLine: "5a avenida 10-20 zona 1",
    municipio: "Guatemala",
    departamento: "Guatemala",
    reference: "Casa verde",
    now: 1_200,
  });
  return { customerId: customer.id, addressId: address.id };
}

export function createOrdersApp(
  database: OrdersTestDatabase,
  options: {
    session?: SessionLookup;
    lookup?: StaffLookup;
    now?: () => number;
  } = {},
) {
  const db = database.db;
  const now = options.now ?? (() => Date.now());
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    createOrder: (input) => createOrder(db, { ...input, now: now() }),
    listOrders: (input) => listOrders(db, input),
    getOrder: (orderId) => getOrder(db, orderId),
    submitOrderForPaymentReview: (input) =>
      submitOrderForPaymentReview(db, { ...input, now: now() }),
    approveOrderPayment: (input) => approveOrderPayment(db, { ...input, now: now() }),
    rejectOrderPayment: (input) => rejectOrderPayment(db, { ...input, now: now() }),
    cancelOrder: (input) => cancelOrder(db, { ...input, now: now() }),
    getOrderSettings: () => getOrderSettings(db),
    updateOrderSettings: (input) => updateOrderSettings(db, { ...input, now: now() }),
  });
}

export async function readOrderStock(
  database: OrdersTestDatabase,
  presentationId: string,
): Promise<{ onHand: number; reserved: number; available: number }> {
  const stock = await getInventoryStock(database.db, presentationId);
  return { onHand: stock.onHand, reserved: stock.reserved, available: stock.available };
}
