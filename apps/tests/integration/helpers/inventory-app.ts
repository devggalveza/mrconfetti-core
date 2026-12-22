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
  const product = await createProduct(database.client, {
    name: "Globo plateado tamaño #5",
    now: 1_000,
  });
  const variant = await addVariant(database.client, {
    productId: product.id,
    size: "#5",
    color: "plateado",
    design: "liso",
    material: "látex",
    now: 1_100,
  });
  const presentation = await addPresentation(database.client, {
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
  const client = database.client;
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    getPresentationStock: (presentationId) => getInventoryStock(client, presentationId),
    listInventoryStock: (input) => listInventoryStock(client, input),
    listInventoryMovements: (presentationId, input) =>
      listInventoryMovements(client, presentationId, input),
    recordStockMovement: (input) => recordStockMovement(client, input),
  });
}

export { membershipFor, sessionFor, type StaffRole };
