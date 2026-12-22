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
const catalogClient = db.$client;
const inventoryClient = db.$client;
const customersClient = db.$client;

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
      ? listCatalogForAdministration(catalogClient, input)
      : listCatalogForSales(catalogClient, input),
  getProduct: (productId, projection) =>
    projection === "administration"
      ? getProductForAdministration(catalogClient, productId)
      : getProductForSales(catalogClient, productId),
  createProduct: (input) => createProduct(catalogClient, input),
  addVariant: (input) => addVariant(catalogClient, input),
  addPresentation: (input) => addPresentation(catalogClient, input),
  updatePresentationPrices: (input) => updatePresentationPrices(catalogClient, input),
  updateProduct: (input) => updateProduct(catalogClient, input),
  updateVariant: (input) => updateVariant(catalogClient, input),
  updatePresentation: (input) => updatePresentation(catalogClient, input),
  archiveProduct: (input) => archiveProduct(catalogClient, input),
  unarchiveProduct: (input) => unarchiveProduct(catalogClient, input),
  archiveVariant: (input) => archiveVariant(catalogClient, input),
  unarchiveVariant: (input) => unarchiveVariant(catalogClient, input),
  archivePresentation: (input) => archivePresentation(catalogClient, input),
  unarchivePresentation: (input) => unarchivePresentation(catalogClient, input),
  getPresentationStock: (presentationId) => readInventoryStock(inventoryClient, presentationId),
  listInventoryStock: (input) => listInventoryStockRows(inventoryClient, input),
  listInventoryMovements: (presentationId, input) =>
    readInventoryMovements(inventoryClient, presentationId, input),
  recordStockMovement: (input) => recordInventoryMovement(inventoryClient, input),
  listCustomers: (input) => listCustomers(customersClient, input),
  getCustomer: (customerId) => getCustomer(customersClient, customerId),
  createCustomer: (input) => createCustomer(customersClient, input),
  updateCustomer: (input) => updateCustomer(customersClient, input),
  archiveCustomer: (customerId) => archiveCustomer(customersClient, { customerId }),
  unarchiveCustomer: (customerId) => unarchiveCustomer(customersClient, { customerId }),
  addCustomerAddress: (input) => addCustomerAddress(customersClient, input),
  updateCustomerAddress: (input) => updateCustomerAddress(customersClient, input),
  archiveCustomerAddress: (input) => archiveCustomerAddress(customersClient, input),
  unarchiveCustomerAddress: (input) => unarchiveCustomerAddress(customersClient, input),
});

export default app;
