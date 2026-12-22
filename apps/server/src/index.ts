import { auth } from "@mrconfetti-core/auth";
import { db } from "@mrconfetti-core/db";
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
} from "@mrconfetti-core/db/catalog/catalog";
import { acceptStaffInvitation, createStaffInvitation } from "@mrconfetti-core/db/staff/invitations";
import {
  getInventoryStock as readInventoryStock,
  listInventoryMovements as readInventoryMovements,
  listInventoryStock as listInventoryStockRows,
  recordStockMovement as recordInventoryMovement,
} from "@mrconfetti-core/db/inventory/inventory";
import {
  addCustomerAddress,
  archiveCustomer,
  archiveCustomerAddress,
  createCustomer,
  getCustomer,
  listCustomers,
  unarchiveCustomer,
  unarchiveCustomerAddress,
  updateCustomer,
  updateCustomerAddress,
} from "@mrconfetti-core/db/customers/customers";
import { deactivateStaffMember } from "@mrconfetti-core/db/staff/lifecycle";
import { env, parseManagerOrigin } from "@mrconfetti-core/env/server";

import { createApp } from "./app";
import { createStaffLookup } from "./lib/staff-lookup";

const staffClient = db.$client;
const inventoryClient = db.$client;

const app = createApp({
  corsOrigin: env.CORS_ORIGIN,
  managerOrigin: parseManagerOrigin(env.MANAGER_ORIGIN),
  auth: {
    handler: (request) => auth.handler(request),
    getSession: (headers) => auth.api.getSession({ headers }),
  },
  getStaffMembership: createStaffLookup(staffClient),
  deactivateStaffMember: (input) => deactivateStaffMember(staffClient, input),
  createStaffInvitation: (input) => createStaffInvitation(staffClient, input),
  acceptStaffInvitation: (input) => acceptStaffInvitation(staffClient, input),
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
  getPresentationStock: (presentationId) => readInventoryStock(inventoryClient, presentationId),
  listInventoryStock: (input) => listInventoryStockRows(inventoryClient, input),
  listInventoryMovements: (presentationId, input) =>
    readInventoryMovements(inventoryClient, presentationId, input),
  recordStockMovement: (input) => recordInventoryMovement(inventoryClient, input),
  listCustomers: (input) => listCustomers(db, input),
  getCustomer: (customerId) => getCustomer(db, customerId),
  createCustomer: (input) => createCustomer(db, input),
  updateCustomer: (input) => updateCustomer(db, input),
  archiveCustomer: (customerId) => archiveCustomer(db, { customerId }),
  unarchiveCustomer: (customerId) => unarchiveCustomer(db, { customerId }),
  addCustomerAddress: (input) => addCustomerAddress(db, input),
  updateCustomerAddress: (input) => updateCustomerAddress(db, input),
  archiveCustomerAddress: (input) => archiveCustomerAddress(db, input),
  unarchiveCustomerAddress: (input) => unarchiveCustomerAddress(db, input),
});

export default app;
