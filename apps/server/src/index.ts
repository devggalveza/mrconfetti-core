import { auth } from "@mrconfetti-core/auth";
import { db } from "@mrconfetti-core/db";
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
} from "@mrconfetti-core/db/catalog/catalog";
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
} from "@mrconfetti-core/db/catalog/classification";
import { acceptStaffInvitation, createStaffInvitation } from "@mrconfetti-core/db/staff/invitations";
import {
  getInventoryStock as readInventoryStock,
  listInventoryMovements as readInventoryMovements,
  listInventoryStock as listInventoryStockRows,
  openInventoryPackage as openInventoryPackageDomain,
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
import {
  approveOrderPayment,
  cancelOrder,
  createOrder,
  expireOverdueOrders,
  getOrder,
  getOrderSettings,
  listOrders,
  rejectOrderPayment,
  submitOrderForPaymentReview,
  updateOrderSettings,
} from "@mrconfetti-core/db/orders/orders";
import { deactivateStaffMember } from "@mrconfetti-core/db/staff/lifecycle";
import { env, parseManagerOrigin } from "@mrconfetti-core/env/server";

import { createApp } from "./app";
import { startOrderExpiryTimer } from "./lib/order-expiry";
import { createStaffLookup } from "./lib/staff-lookup";

const app = createApp({
  corsOrigin: env.CORS_ORIGIN,
  managerOrigin: parseManagerOrigin(env.MANAGER_ORIGIN),
  auth: {
    handler: (request) => auth.handler(request),
    getSession: (headers) => auth.api.getSession({ headers }),
  },
  getStaffMembership: createStaffLookup(db),
  deactivateStaffMember: (input) => deactivateStaffMember(db, input),
  createStaffInvitation: (input) => createStaffInvitation(db, input),
  acceptStaffInvitation: (input) => acceptStaffInvitation(db, input),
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
  getPresentationStock: (presentationId) => readInventoryStock(db, presentationId),
  listInventoryStock: (input) => listInventoryStockRows(db, input),
  listInventoryMovements: (presentationId, input) =>
    readInventoryMovements(db, presentationId, input),
  recordStockMovement: (input) => recordInventoryMovement(db, input),
  openInventoryPackage: (input) => openInventoryPackageDomain(db, input),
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
  createOrder: (input) => createOrder(db, input),
  listOrders: (input) => listOrders(db, input),
  getOrder: (orderId) => getOrder(db, orderId),
  submitOrderForPaymentReview: (input) => submitOrderForPaymentReview(db, input),
  approveOrderPayment: (input) => approveOrderPayment(db, input),
  rejectOrderPayment: (input) => rejectOrderPayment(db, input),
  cancelOrder: (input) => cancelOrder(db, input),
  getOrderSettings: () => getOrderSettings(db),
  updateOrderSettings: (input) => updateOrderSettings(db, input),
});

if (import.meta.main) {
  startOrderExpiryTimer({
    expireOverdueOrders: () => expireOverdueOrders(db),
  });
}

export default app;
