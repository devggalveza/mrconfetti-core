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
  AddCustomerAddressBodySchema,
  addCustomerAddressRoute,
  archiveCustomerAddressRoute,
  archiveCustomerRoute,
  createCustomerRoute,
  CreateCustomerBodySchema,
  CustomerAddressParamsSchema,
  CustomerAddressResponseSchema,
  CustomerDetailResponseSchema,
  CustomerErrorResponseSchema,
  CustomerListResponseSchema,
  CustomerParamsSchema,
  CustomerResponseSchema,
  CustomerTaxIdTypeSchema,
  CustomerTypeSchema,
  getCustomerRoute,
  ListCustomersQuerySchema,
  listCustomersRoute,
  UpdateCustomerAddressBodySchema,
  updateCustomerAddressRoute,
  UpdateCustomerBodySchema,
  updateCustomerRoute,
} from "./contracts/customers";
export type {
  AddCustomerAddressBody,
  AddCustomerAddressRoute,
  ArchiveCustomerAddressRoute,
  ArchiveCustomerRoute,
  CreateCustomerBody,
  CreateCustomerRoute,
  CustomerAddressResponse,
  CustomerDetailResponse,
  CustomerErrorResponse,
  CustomerListResponse,
  CustomerResponse,
  CustomerTaxIdType,
  CustomerType,
  GetCustomerRoute,
  ListCustomersQuery,
  ListCustomersRoute,
  UpdateCustomerAddressBody,
  UpdateCustomerAddressRoute,
  UpdateCustomerBody,
  UpdateCustomerRoute,
} from "./contracts/customers";

export {
  createOpenApiDocument,
  openApiDocument,
} from "./document";
