import { OpenAPIHono } from "@hono/zod-openapi";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import type { StaffLookup } from "./lib/staff-authorization";
import {
  registerCatalogRoutes,
  type CatalogCategoryArchiver,
  type CatalogCategoryCreator,
  type CatalogCategoryLister,
  type CatalogCategoryReader,
  type CatalogCategoryUnarchiver,
  type CatalogCategoryUpdater,
  type CatalogLister,
  type CatalogTagArchiver,
  type CatalogTagCreator,
  type CatalogTagLister,
  type CatalogTagUnarchiver,
  type CatalogTagUpdater,
  type CatalogPresentationArchiver,
  type CatalogPresentationCreator,
  type CatalogPresentationPriceUpdater,
  type CatalogPresentationUnarchiver,
  type CatalogPresentationUpdater,
  type CatalogProductArchiver,
  type CatalogProductCreator,
  type CatalogProductReader,
  type CatalogProductUnarchiver,
  type CatalogProductUpdater,
  type CatalogVariantArchiver,
  type CatalogVariantAttributeCreator,
  type CatalogVariantAttributeDeleter,
  type CatalogVariantAttributeRenamer,
  type CatalogVariantCreator,
  type CatalogVariantUnarchiver,
  type CatalogVariantUpdater,
} from "./modules/catalog";
import {
  registerCustomersRoutes,
  type CustomerAddressArchiver,
  type CustomerAddressCreator,
  type CustomerAddressUnarchiver,
  type CustomerAddressUpdater,
  type CustomerArchiver,
  type CustomerCreator,
  type CustomerLister,
  type CustomerReader,
  type CustomerUnarchiver,
  type CustomerUpdater,
} from "./modules/customers";
import {
  registerInventoryRoutes,
  type InventoryLister,
  type InventoryMovementHistoryReader,
  type InventoryMovementRecorder,
  type InventoryPackageOpener,
  type InventoryStockReader,
} from "./modules/inventory";
import {
  registerOrdersRoutes,
  type OrderCanceller,
  type OrderCreator,
  type OrderLister,
  type OrderPaymentApprover,
  type OrderPaymentRejecter,
  type OrderPaymentReviewSubmitter,
  type OrderReader,
  type OrderSettingsReader,
  type OrderSettingsUpdater,
} from "./modules/orders";
import { registerPrivateRoutes, type SessionLookup } from "./modules/private";
import {
  registerStaffRoutes,
  type StaffDeactivation,
  type StaffInvitationAcceptor,
  type StaffInvitationCreator,
} from "./modules/staff";
import { registerSystemDocumentation, registerSystemRoutes } from "./modules/system";

export type AuthDependency = {
  handler: (request: Request) => Promise<Response> | Response;
  getSession: SessionLookup;
};

export type CreateAppDependencies = {
  corsOrigin: string;
  managerOrigin?: string;
  auth: AuthDependency;
  getStaffMembership?: StaffLookup;
  deactivateStaffMember?: StaffDeactivation;
  createStaffInvitation?: StaffInvitationCreator;
  acceptStaffInvitation?: StaffInvitationAcceptor;
  listCatalog?: CatalogLister;
  getProduct?: CatalogProductReader;
  createProduct?: CatalogProductCreator;
  addVariant?: CatalogVariantCreator;
  addVariantAttribute?: CatalogVariantAttributeCreator;
  renameVariantAttribute?: CatalogVariantAttributeRenamer;
  deleteVariantAttribute?: CatalogVariantAttributeDeleter;
  addPresentation?: CatalogPresentationCreator;
  updatePresentationPrices?: CatalogPresentationPriceUpdater;
  updateProduct?: CatalogProductUpdater;
  updateVariant?: CatalogVariantUpdater;
  updatePresentation?: CatalogPresentationUpdater;
  archiveProduct?: CatalogProductArchiver;
  unarchiveProduct?: CatalogProductUnarchiver;
  archiveVariant?: CatalogVariantArchiver;
  unarchiveVariant?: CatalogVariantUnarchiver;
  archivePresentation?: CatalogPresentationArchiver;
  unarchivePresentation?: CatalogPresentationUnarchiver;
  listCategories?: CatalogCategoryLister;
  getCategory?: CatalogCategoryReader;
  createCategory?: CatalogCategoryCreator;
  updateCategory?: CatalogCategoryUpdater;
  archiveCategory?: CatalogCategoryArchiver;
  unarchiveCategory?: CatalogCategoryUnarchiver;
  listTags?: CatalogTagLister;
  createTag?: CatalogTagCreator;
  updateTag?: CatalogTagUpdater;
  archiveTag?: CatalogTagArchiver;
  unarchiveTag?: CatalogTagUnarchiver;
  getPresentationStock?: InventoryStockReader;
  listInventoryStock?: InventoryLister;
  listInventoryMovements?: InventoryMovementHistoryReader;
  recordStockMovement?: InventoryMovementRecorder;
  openInventoryPackage?: InventoryPackageOpener;
  listCustomers?: CustomerLister;
  getCustomer?: CustomerReader;
  createCustomer?: CustomerCreator;
  updateCustomer?: CustomerUpdater;
  archiveCustomer?: CustomerArchiver;
  unarchiveCustomer?: CustomerUnarchiver;
  addCustomerAddress?: CustomerAddressCreator;
  updateCustomerAddress?: CustomerAddressUpdater;
  archiveCustomerAddress?: CustomerAddressArchiver;
  unarchiveCustomerAddress?: CustomerAddressUnarchiver;
  createOrder?: OrderCreator;
  listOrders?: OrderLister;
  getOrder?: OrderReader;
  submitOrderForPaymentReview?: OrderPaymentReviewSubmitter;
  approveOrderPayment?: OrderPaymentApprover;
  rejectOrderPayment?: OrderPaymentRejecter;
  cancelOrder?: OrderCanceller;
  getOrderSettings?: OrderSettingsReader;
  updateOrderSettings?: OrderSettingsUpdater;
};

const denyAllStaffLookup: StaffLookup = async () => null;

const unavailableStaffDeactivation: StaffDeactivation = async () => {
  throw new Error("Staff deactivation is unavailable");
};

const unavailableStaffInvitationCreation: StaffInvitationCreator = async () => {
  throw new Error("Staff invitation creation is unavailable");
};

const unavailableStaffInvitationAcceptance: StaffInvitationAcceptor = async () => {
  throw new Error("Staff invitation acceptance is unavailable");
};

const unavailableCatalogOperation = async (): Promise<never> => {
  throw new Error("Catalog is unavailable");
};

const unavailableInventoryOperation = async (): Promise<never> => {
  throw new Error("Inventory is unavailable");
};

const unavailableCustomerOperation = async (): Promise<never> => {
  throw new Error("Customers are unavailable");
};

const unavailableOrderOperation = async (): Promise<never> => {
  throw new Error("Orders are unavailable");
};

function normalizeOrigin(value: string, message: string): string {
  const candidate = value.trim();
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error(message);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(message);
  }
  if (url.username !== "" || url.password !== "") {
    throw new Error(message);
  }
  const origin = url.origin;
  if (candidate !== origin && candidate !== `${origin}/`) {
    throw new Error(message);
  }
  return origin;
}

export function createApp({
  corsOrigin,
  managerOrigin = corsOrigin,
  auth,
  getStaffMembership = denyAllStaffLookup,
  deactivateStaffMember = unavailableStaffDeactivation,
  createStaffInvitation = unavailableStaffInvitationCreation,
  acceptStaffInvitation = unavailableStaffInvitationAcceptance,
  listCatalog = unavailableCatalogOperation,
  getProduct = unavailableCatalogOperation,
  createProduct = unavailableCatalogOperation,
  addVariant = unavailableCatalogOperation,
  addVariantAttribute = unavailableCatalogOperation,
  renameVariantAttribute = unavailableCatalogOperation,
  deleteVariantAttribute = unavailableCatalogOperation,
  addPresentation = unavailableCatalogOperation,
  updatePresentationPrices = unavailableCatalogOperation,
  updateProduct = unavailableCatalogOperation,
  updateVariant = unavailableCatalogOperation,
  updatePresentation = unavailableCatalogOperation,
  archiveProduct = unavailableCatalogOperation,
  unarchiveProduct = unavailableCatalogOperation,
  archiveVariant = unavailableCatalogOperation,
  unarchiveVariant = unavailableCatalogOperation,
  archivePresentation = unavailableCatalogOperation,
  unarchivePresentation = unavailableCatalogOperation,
  listCategories = unavailableCatalogOperation,
  getCategory = unavailableCatalogOperation,
  createCategory = unavailableCatalogOperation,
  updateCategory = unavailableCatalogOperation,
  archiveCategory = unavailableCatalogOperation,
  unarchiveCategory = unavailableCatalogOperation,
  listTags = unavailableCatalogOperation,
  createTag = unavailableCatalogOperation,
  updateTag = unavailableCatalogOperation,
  archiveTag = unavailableCatalogOperation,
  unarchiveTag = unavailableCatalogOperation,
  getPresentationStock = unavailableInventoryOperation,
  listInventoryStock = unavailableInventoryOperation,
  listInventoryMovements = unavailableInventoryOperation,
  recordStockMovement = unavailableInventoryOperation,
  openInventoryPackage = unavailableInventoryOperation,
  listCustomers = unavailableCustomerOperation,
  getCustomer = unavailableCustomerOperation,
  createCustomer = unavailableCustomerOperation,
  updateCustomer = unavailableCustomerOperation,
  archiveCustomer = unavailableCustomerOperation,
  unarchiveCustomer = unavailableCustomerOperation,
  addCustomerAddress = unavailableCustomerOperation,
  updateCustomerAddress = unavailableCustomerOperation,
  archiveCustomerAddress = unavailableCustomerOperation,
  unarchiveCustomerAddress = unavailableCustomerOperation,
  createOrder = unavailableOrderOperation,
  listOrders = unavailableOrderOperation,
  getOrder = unavailableOrderOperation,
  submitOrderForPaymentReview = unavailableOrderOperation,
  approveOrderPayment = unavailableOrderOperation,
  rejectOrderPayment = unavailableOrderOperation,
  cancelOrder = unavailableOrderOperation,
  getOrderSettings = unavailableOrderOperation,
  updateOrderSettings = unavailableOrderOperation,
}: CreateAppDependencies) {
  const resolvedCorsOrigin = normalizeOrigin(corsOrigin, "Invalid CORS origin");
  const resolvedManagerOrigin = normalizeOrigin(managerOrigin, "Invalid manager origin");
  const allowedOrigins = [...new Set([resolvedCorsOrigin, resolvedManagerOrigin])];
  const app = new Hono();

  app.use(logger());
  app.use(
    "/*",
    cors({
      origin: allowedOrigins,
      allowMethods: ["GET", "POST", "PUT", "PATCH", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization", "Idempotency-Key"],
      credentials: true,
    }),
  );

  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  const openApiApp = new OpenAPIHono();
  registerSystemRoutes(openApiApp);
  registerPrivateRoutes(openApiApp, auth.getSession);
  registerStaffRoutes(openApiApp, {
    getSession: auth.getSession,
    getStaffMembership,
    deactivateStaffMember,
    createStaffInvitation,
    acceptStaffInvitation,
    managerOrigin: resolvedManagerOrigin,
  });
  registerCatalogRoutes(openApiApp, {
    getSession: auth.getSession,
    getStaffMembership,
    listCatalog,
    getProduct,
    createProduct,
    addVariant,
    addVariantAttribute,
    renameVariantAttribute,
    deleteVariantAttribute,
    addPresentation,
    updatePresentationPrices,
    updateProduct,
    updateVariant,
    updatePresentation,
    archiveProduct,
    unarchiveProduct,
    archiveVariant,
    unarchiveVariant,
    archivePresentation,
    unarchivePresentation,
    listCategories,
    getCategory,
    createCategory,
    updateCategory,
    archiveCategory,
    unarchiveCategory,
    listTags,
    createTag,
    updateTag,
    archiveTag,
    unarchiveTag,
  });
  registerInventoryRoutes(openApiApp, {
    getSession: auth.getSession,
    getStaffMembership,
    getPresentationStock,
    listInventoryStock,
    listInventoryMovements,
    recordStockMovement,
    openInventoryPackage,
  });
  registerOrdersRoutes(openApiApp, {
    getSession: auth.getSession,
    getStaffMembership,
    createOrder,
    listOrders,
    getOrder,
    submitOrderForPaymentReview,
    approveOrderPayment,
    rejectOrderPayment,
    cancelOrder,
    getOrderSettings,
    updateOrderSettings,
  });
  registerCustomersRoutes(openApiApp, {
    getSession: auth.getSession,
    getStaffMembership,
    listCustomers,
    getCustomer,
    createCustomer,
    updateCustomer,
    archiveCustomer,
    unarchiveCustomer,
    addCustomerAddress,
    updateCustomerAddress,
    archiveCustomerAddress,
    unarchiveCustomerAddress,
  });
  registerSystemDocumentation(openApiApp);
  app.route("/", openApiApp);

  app.get("/", (c) => {
    return c.text("OK");
  });

  return app;
}
