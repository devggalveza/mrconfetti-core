export {
  healthRoute,
  HealthResponseSchema,
} from "./contracts/system";
export type {
  HealthResponse,
  HealthRoute,
} from "./contracts/system";

export {
  privateRoute,
  PrivateDataResponseSchema,
  UnauthorizedResponseSchema,
} from "./contracts/private";
export type {
  PrivateDataResponse,
  PrivateRoute,
  UnauthorizedResponse,
} from "./contracts/private";

export {
  deactivateStaffMemberRoute,
  DeactivateStaffMemberResponseSchema,
  StaffCapabilitySchema,
  StaffErrorResponseSchema,
  StaffProfileResponseSchema,
  StaffRoleSchema,
  staffProfileRoute,
} from "./contracts/staff";
export type {
  DeactivateStaffMemberResponse,
  DeactivateStaffMemberRoute,
  StaffCapability,
  StaffErrorResponse,
  StaffProfileResponse,
  StaffProfileRoute,
  StaffRole,
} from "./contracts/staff";

export {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantBodySchema,
  addCatalogPresentationRoute,
  addCatalogVariantRoute,
  CatalogAdministrationPresentationSchema,
  CatalogAdministrationProductSchema,
  CatalogAdministrationVariantSchema,
  CatalogErrorResponseSchema,
  CatalogPackagingTypeSchema,
  CatalogPresentationParamsSchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductParamsSchema,
  CatalogProductResponseSchema,
  CatalogSalesPresentationSchema,
  CatalogSalesProductSchema,
  CatalogSalesVariantSchema,
  CatalogVariantParamsSchema,
  CatalogVariantResponseSchema,
  CreateCatalogProductBodySchema,
  createCatalogProductRoute,
  getCatalogProductRoute,
  listCatalogRoute,
  UpdateCatalogPresentationPricesBodySchema,
  updateCatalogPresentationPricesRoute,
} from "./contracts/catalog";
export type {
  AddCatalogPresentationBody,
  AddCatalogPresentationRoute,
  AddCatalogVariantBody,
  AddCatalogVariantRoute,
  CatalogAdministrationPresentation,
  CatalogAdministrationProduct,
  CatalogAdministrationVariant,
  CatalogErrorResponse,
  CatalogPackagingType,
  CatalogPresentationResponse,
  CatalogProductListResponse,
  CatalogProductResponse,
  CatalogSalesPresentation,
  CatalogSalesProduct,
  CatalogSalesVariant,
  CatalogVariantResponse,
  CreateCatalogProductBody,
  CreateCatalogProductRoute,
  GetCatalogProductRoute,
  ListCatalogRoute,
  UpdateCatalogPresentationPricesBody,
  UpdateCatalogPresentationPricesRoute,
} from "./contracts/catalog";

export {
  InventoryAdjustmentDirectionSchema,
  InventoryErrorResponseSchema,
  InventoryMovementKindSchema,
  InventoryMovementResponseSchema,
  InventoryPresentationParamsSchema,
  InventoryStockResponseSchema,
  RecordInventoryMovementBodySchema,
  getInventoryStockRoute,
  recordInventoryMovementRoute,
} from "./contracts/inventory";
export type {
  GetInventoryStockRoute,
  InventoryAdjustmentDirection,
  InventoryErrorResponse,
  InventoryMovementKind,
  InventoryMovementResponse,
  InventoryStockResponse,
  RecordInventoryMovementBody,
  RecordInventoryMovementRoute,
} from "./contracts/inventory";

export {
  createOpenApiDocument,
  openApiDocument,
} from "./document";
