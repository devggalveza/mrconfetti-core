import type { InventoryTestDatabase } from "./inventory";
import type { StaffLookup, StaffRole } from "../../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../../server/src/modules/private";
import { createApp } from "../../../server/src/app";
import {
  addPresentation,
  addVariant,
  createProduct,
} from "../../../../packages/db/src/catalog/catalog";
import {
  getInventoryStock,
  listInventoryMovements,
  listInventoryStock,
  openInventoryPackage,
  recordStockMovement,
} from "../../../../packages/db/src/inventory/inventory";
import { createInventoryTestDatabase } from "./inventory";
import { membershipFor, sessionFor } from "./catalog-app";

export interface SeededInventory {
  database: InventoryTestDatabase;
  productId: string;
  variantId: string;
  presentationId: string;
}

export async function createSeededInventory(): Promise<SeededInventory> {
  const database = await createInventoryTestDatabase();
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
  const variant = await addVariant(database.db, {
    productId: product.id,
    attributes: [
      { attributeId: attributeId("Talla"), value: "#5" },
      { attributeId: attributeId("Color"), value: "plateado" },
      { attributeId: attributeId("Diseño"), value: "liso" },
      { attributeId: attributeId("Material"), value: "látex" },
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
  return {
    database,
    productId: product.id,
    variantId: variant.id,
    presentationId: presentation.id,
  };
}

export function createInventoryApp(
  database: InventoryTestDatabase,
  options: { session?: SessionLookup; lookup?: StaffLookup } = {},
) {
  const db = database.db;
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    getPresentationStock: (presentationId) => getInventoryStock(db, presentationId),
    listInventoryStock: (input) => listInventoryStock(db, input),
    listInventoryMovements: (presentationId, input) =>
      listInventoryMovements(db, presentationId, input),
    recordStockMovement: (input) => recordStockMovement(db, input),
    openInventoryPackage: (input) => openInventoryPackage(db, input),
  });
}

export { membershipFor, sessionFor, type StaffRole };
