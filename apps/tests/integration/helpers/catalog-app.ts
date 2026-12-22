import type { CatalogTestDatabase } from "./catalog";
import type { StaffLookup, StaffRole } from "../../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../../server/src/modules/private";
import { createApp } from "../../../server/src/app";
import {
  addPresentation,
  addVariant,
  archivePresentation,
  archiveProduct,
  archiveVariant,
  createProduct,
  getProductForAdministration,
  getProductForSales,
  listCatalogForAdministration,
  listCatalogForSales,
  unarchivePresentation,
  unarchiveProduct,
  unarchiveVariant,
  updatePresentation,
  updatePresentationPrices,
  updateProduct,
  updateVariant,
  type CatalogClient,
} from "../../../../packages/db/src/catalog/catalog";

export const sessionFor = (userId: string | null): SessionLookup => async () =>
  userId === null ? null : { user: { id: userId, email: `${userId}@example.test`, name: "Person" } };

export const membershipFor = (roles: readonly StaffRole[]): StaffLookup => async () => ({
  active: true,
  invitation: { source: "administration", accepted: true },
  roles,
});

export function createCatalogApp(
  database: CatalogTestDatabase,
  options: { client?: CatalogClient; session?: SessionLookup; lookup?: StaffLookup } = {},
) {
  const client = options.client ?? database.client;
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    listCatalog: (projection, input) =>
      projection === "administration"
        ? listCatalogForAdministration(client, input)
        : listCatalogForSales(client, input),
    getProduct: (productId, projection) =>
      projection === "administration"
        ? getProductForAdministration(client, productId)
        : getProductForSales(client, productId),
    createProduct: (input) => createProduct(client, input),
    addVariant: (input) => addVariant(client, input),
    addPresentation: (input) => addPresentation(client, input),
    updatePresentationPrices: (input) => updatePresentationPrices(client, input),
    updateProduct: (input) => updateProduct(client, input),
    updateVariant: (input) => updateVariant(client, input),
    updatePresentation: (input) => updatePresentation(client, input),
    archiveProduct: (input) => archiveProduct(client, input),
    unarchiveProduct: (input) => unarchiveProduct(client, input),
    archiveVariant: (input) => archiveVariant(client, input),
    unarchiveVariant: (input) => unarchiveVariant(client, input),
    archivePresentation: (input) => archivePresentation(client, input),
    unarchivePresentation: (input) => unarchivePresentation(client, input),
  });
}
