import type { CatalogTestDatabase } from "./catalog";
import type { Database } from "../../../../packages/db/src/database";
import type { StaffLookup, StaffRole } from "../../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../../server/src/modules/private";
import { createApp } from "../../../server/src/app";
import {
  addPresentation,
  addVariant,
  addVariantAttribute,
  archivePresentation,
  archiveProduct,
  archiveVariant,
  createProduct,
  deleteVariantAttribute,
  getProductForAdministration,
  getProductForSales,
  listCatalogForAdministration,
  listCatalogForSales,
  renameVariantAttribute,
  unarchivePresentation,
  unarchiveProduct,
  unarchiveVariant,
  updatePresentation,
  updatePresentationPrices,
  updateProduct,
  updateVariant,
} from "../../../../packages/db/src/catalog/catalog";
import {
  createCategory,
  createTag,
  getCategory,
  listCategories,
  listTags,
  setCategoryArchived,
  setTagArchived,
  updateCategory,
  updateTag,
} from "../../../../packages/db/src/catalog/classification";

export const sessionFor = (userId: string | null): SessionLookup => async () =>
  userId === null ? null : { user: { id: userId, email: `${userId}@example.test`, name: "Person" } };

export const membershipFor = (roles: readonly StaffRole[]): StaffLookup => async () => ({
  active: true,
  invitation: { source: "administration", accepted: true },
  roles,
});

export function createCatalogApp(
  database: CatalogTestDatabase,
  options: { db?: Database; session?: SessionLookup; lookup?: StaffLookup } = {},
) {
  const db = options.db ?? database.db;
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? membershipFor([]),
    listCatalog: (projection, input) =>
      projection === "administration"
        ? listCatalogForAdministration(db, input)
        : listCatalogForSales(db, input),
    getProduct: (productId, projection) =>
      projection === "administration"
        ? getProductForAdministration(db, productId)
        : getProductForSales(db, productId),
    createProduct: (input) => createProduct(db, input),
    addVariant: (input) => addVariant(db, input),
    addVariantAttribute: (input) => addVariantAttribute(db, input),
    renameVariantAttribute: (input) => renameVariantAttribute(db, input),
    deleteVariantAttribute: (input) => deleteVariantAttribute(db, input),
    addPresentation: (input) => addPresentation(db, input),
    updatePresentationPrices: (input) => updatePresentationPrices(db, input),
    updateProduct: (input) => updateProduct(db, input),
    updateVariant: (input) => updateVariant(db, input),
    updatePresentation: (input) => updatePresentation(db, input),
    archiveProduct: (input) => archiveProduct(db, input),
    unarchiveProduct: (input) => unarchiveProduct(db, input),
    archiveVariant: (input) => archiveVariant(db, input),
    unarchiveVariant: (input) => unarchiveVariant(db, input),
    archivePresentation: (input) => archivePresentation(db, input),
    unarchivePresentation: (input) => unarchivePresentation(db, input),
    listCategories: (input) => listCategories(db, input),
    getCategory: (categoryId) => getCategory(db, categoryId),
    createCategory: (input) => createCategory(db, input),
    updateCategory: (categoryId, input) => updateCategory(db, categoryId, input),
    archiveCategory: (categoryId) => setCategoryArchived(db, categoryId, true),
    unarchiveCategory: (categoryId) => setCategoryArchived(db, categoryId, false),
    listTags: (input) => listTags(db, input),
    createTag: (input) => createTag(db, input),
    updateTag: (tagId, input) => updateTag(db, tagId, input),
    archiveTag: (tagId) => setTagArchived(db, tagId, true),
    unarchiveTag: (tagId) => setTagArchived(db, tagId, false),
  });
}
