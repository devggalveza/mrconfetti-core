import type { ResponseConfig } from "@asteasolutions/zod-to-openapi";

import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantAttributeBodySchema,
  AddCatalogVariantBodySchema,
  addCatalogPresentationRoute,
  addCatalogVariantAttributeRoute,
  addCatalogVariantRoute,
  archiveCatalogPresentationRoute,
  archiveCatalogProductRoute,
  archiveCatalogVariantRoute,
  archiveCategoryRoute,
  archiveTagRoute,
  CatalogAdministrationPresentationSchema,
  CatalogAdministrationProductSchema,
  CatalogAdministrationVariantSchema,
  CatalogCategoryListResponseSchema,
  CatalogCategoryRefSchema,
  CatalogCategorySchema,
  CatalogErrorResponseSchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductResponseSchema,
  CatalogSalesPresentationSchema,
  CatalogSalesProductSchema,
  CatalogSalesVariantSchema,
  CatalogTagBodySchema,
  CatalogTagListResponseSchema,
  CatalogTagRefSchema,
  CatalogTagSchema,
  CatalogVariantAttributeSchema,
  CatalogVariantAttributeValueSchema,
  CatalogVariantResponseSchema,
  CreateCatalogCategoryBodySchema,
  CreateCatalogProductBodySchema,
  createCatalogProductRoute,
  createCategoryRoute,
  createTagRoute,
  deleteCatalogVariantAttributeRoute,
  getCatalogProductRoute,
  getCategoryRoute,
  listCatalogRoute,
  listCategoriesRoute,
  listTagsRoute,
  RenameCatalogVariantAttributeBodySchema,
  renameCatalogVariantAttributeRoute,
  unarchiveCatalogPresentationRoute,
  unarchiveCatalogProductRoute,
  unarchiveCatalogVariantRoute,
  unarchiveCategoryRoute,
  unarchiveTagRoute,
  UpdateCatalogCategoryBodySchema,
  UpdateCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesBodySchema,
  UpdateCatalogProductBodySchema,
  UpdateCatalogVariantBodySchema,
  updateCatalogPresentationPricesRoute,
  updateCatalogPresentationRoute,
  updateCatalogProductRoute,
  updateCatalogVariantRoute,
  updateCategoryRoute,
  updateTagRoute,
} from "./contracts/catalog";
import {
  AddCustomerAddressBodySchema,
  addCustomerAddressRoute,
  archiveCustomerAddressRoute,
  archiveCustomerRoute,
  createCustomerRoute,
  CreateCustomerBodySchema,
  CustomerAddressResponseSchema,
  CustomerDetailResponseSchema,
  CustomerErrorResponseSchema,
  CustomerListResponseSchema,
  CustomerResponseSchema,
  getCustomerRoute,
  listCustomersRoute,
  unarchiveCustomerAddressRoute,
  unarchiveCustomerRoute,
  UpdateCustomerAddressBodySchema,
  updateCustomerAddressRoute,
  UpdateCustomerBodySchema,
  updateCustomerRoute,
} from "./contracts/customers";
import {
  getInventoryStockRoute,
  InventoryErrorResponseSchema,
  InventoryMovementHistoryEntrySchema,
  InventoryMovementHistoryResponseSchema,
  InventoryMovementResponseSchema,
  InventoryPackageOpeningResponseSchema,
  InventoryStockListResponseSchema,
  InventoryStockResponseSchema,
  InventoryVariantAttributeSchema,
  listInventoryMovementsRoute,
  listInventoryStockRoute,
  OpenInventoryPackageBodySchema,
  openInventoryPackageRoute,
  RecordInventoryMovementBodySchema,
  recordInventoryMovementRoute,
} from "./contracts/inventory";
import {
  CancelOrderBodySchema,
  CreateOrderBodySchema,
  OrderCustomerResponseSchema,
  OrderErrorResponseSchema,
  OrderEventResponseSchema,
  OrderLineResponseSchema,
  OrderListResponseSchema,
  OrderResponseSchema,
  OrderSettingsResponseSchema,
  RejectOrderPaymentBodySchema,
  UpdateOrderSettingsBodySchema,
  approveOrderPaymentRoute,
  cancelOrderRoute,
  createOrderRoute,
  getOrderRoute,
  getOrderSettingsRoute,
  listOrdersRoute,
  rejectOrderPaymentRoute,
  submitOrderPaymentReviewRoute,
  updateOrderSettingsRoute,
} from "./contracts/orders";
import { privateRoute, PrivateDataResponseSchema, UnauthorizedResponseSchema } from "./contracts/private";
import {
  AcceptStaffInvitationBodySchema,
  AcceptStaffInvitationResponseSchema,
  acceptStaffInvitationRoute,
  CreateStaffInvitationBodySchema,
  CreateStaffInvitationResponseSchema,
  createStaffInvitationRoute,
  deactivateStaffMemberRoute,
  DeactivateStaffMemberResponseSchema,
  StaffErrorResponseSchema,
  StaffProfileResponseSchema,
  staffProfileRoute,
} from "./contracts/staff";
import { healthRoute, HealthResponseSchema } from "./contracts/system";

const componentSchemas = {
  HealthResponse: HealthResponseSchema,
  PrivateDataResponse: PrivateDataResponseSchema,
  UnauthorizedResponse: UnauthorizedResponseSchema,
  StaffProfileResponse: StaffProfileResponseSchema,
  DeactivateStaffMemberResponse: DeactivateStaffMemberResponseSchema,
  CreateStaffInvitationRequest: CreateStaffInvitationBodySchema,
  CreateStaffInvitationResponse: CreateStaffInvitationResponseSchema,
  AcceptStaffInvitationRequest: AcceptStaffInvitationBodySchema,
  AcceptStaffInvitationResponse: AcceptStaffInvitationResponseSchema,
  StaffErrorResponse: StaffErrorResponseSchema,
  CatalogSalesPresentation: CatalogSalesPresentationSchema,
  CatalogAdministrationPresentation: CatalogAdministrationPresentationSchema,
  CatalogPresentationResponse: CatalogPresentationResponseSchema,
  CatalogVariantAttribute: CatalogVariantAttributeSchema,
  CatalogVariantAttributeValue: CatalogVariantAttributeValueSchema,
  CatalogSalesVariant: CatalogSalesVariantSchema,
  CatalogAdministrationVariant: CatalogAdministrationVariantSchema,
  CatalogVariantResponse: CatalogVariantResponseSchema,
  CatalogSalesProduct: CatalogSalesProductSchema,
  CatalogAdministrationProduct: CatalogAdministrationProductSchema,
  CatalogProductResponse: CatalogProductResponseSchema,
  CatalogProductListResponse: CatalogProductListResponseSchema,
  CatalogErrorResponse: CatalogErrorResponseSchema,
  CatalogTagRef: CatalogTagRefSchema,
  CatalogCategoryRef: CatalogCategoryRefSchema,
  CatalogTag: CatalogTagSchema,
  CatalogCategory: CatalogCategorySchema,
  CatalogTagListResponse: CatalogTagListResponseSchema,
  CatalogCategoryListResponse: CatalogCategoryListResponseSchema,
  CatalogTagRequest: CatalogTagBodySchema,
  CreateCatalogCategoryRequest: CreateCatalogCategoryBodySchema,
  UpdateCatalogCategoryRequest: UpdateCatalogCategoryBodySchema,
  CreateCatalogProductRequest: CreateCatalogProductBodySchema,
  AddCatalogVariantRequest: AddCatalogVariantBodySchema,
  AddCatalogVariantAttributeRequest: AddCatalogVariantAttributeBodySchema,
  RenameCatalogVariantAttributeRequest: RenameCatalogVariantAttributeBodySchema,
  AddCatalogPresentationRequest: AddCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesRequest: UpdateCatalogPresentationPricesBodySchema,
  UpdateCatalogProductRequest: UpdateCatalogProductBodySchema,
  UpdateCatalogVariantRequest: UpdateCatalogVariantBodySchema,
  UpdateCatalogPresentationRequest: UpdateCatalogPresentationBodySchema,
  CustomerResponse: CustomerResponseSchema,
  CustomerAddressResponse: CustomerAddressResponseSchema,
  CustomerDetailResponse: CustomerDetailResponseSchema,
  CustomerListResponse: CustomerListResponseSchema,
  CustomerErrorResponse: CustomerErrorResponseSchema,
  CreateCustomerRequest: CreateCustomerBodySchema,
  UpdateCustomerRequest: UpdateCustomerBodySchema,
  AddCustomerAddressRequest: AddCustomerAddressBodySchema,
  UpdateCustomerAddressRequest: UpdateCustomerAddressBodySchema,
  InventoryStockResponse: InventoryStockResponseSchema,
  InventoryStockListResponse: InventoryStockListResponseSchema,
  InventoryVariantAttribute: InventoryVariantAttributeSchema,
  InventoryMovementResponse: InventoryMovementResponseSchema,
  InventoryMovementHistoryEntry: InventoryMovementHistoryEntrySchema,
  InventoryMovementHistoryResponse: InventoryMovementHistoryResponseSchema,
  InventoryPackageOpeningResponse: InventoryPackageOpeningResponseSchema,
  InventoryRecordMovementRequest: RecordInventoryMovementBodySchema,
  InventoryOpenPackageRequest: OpenInventoryPackageBodySchema,
  InventoryErrorResponse: InventoryErrorResponseSchema,
  OrderCustomerResponse: OrderCustomerResponseSchema,
  OrderLineResponse: OrderLineResponseSchema,
  OrderEventResponse: OrderEventResponseSchema,
  OrderResponse: OrderResponseSchema,
  OrderListResponse: OrderListResponseSchema,
  OrderSettingsResponse: OrderSettingsResponseSchema,
  OrderErrorResponse: OrderErrorResponseSchema,
  CreateOrderRequest: CreateOrderBodySchema,
  RejectOrderPaymentRequest: RejectOrderPaymentBodySchema,
  CancelOrderRequest: CancelOrderBodySchema,
  UpdateOrderSettingsRequest: UpdateOrderSettingsBodySchema,
};

type ComponentSchemaName = keyof typeof componentSchemas;

type OpenApiResponse = {
  description: string;
  content: {
    "application/json": {
      schema: { $ref: string };
    };
  };
};

type OpenApiRequestBody = {
  required: true;
  content: {
    "application/json": {
      schema: { $ref: string };
    };
  };
};

type HealthOperation = {
  tags: string[];
  responses: {
    "200": OpenApiResponse;
  };
};

type PrivateOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  responses: {
    "200": OpenApiResponse;
    "401": OpenApiResponse;
  };
};

type StaffProfileOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  responses: {
    "200": OpenApiResponse;
    "401": OpenApiResponse;
    "403": OpenApiResponse;
  };
};

type DeactivateStaffMemberOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  parameters: Array<{
    name: string;
    in: "path";
    required: true;
    schema: { type: "string" };
  }>;
  responses: {
    "200": OpenApiResponse;
    "400": OpenApiResponse;
    "401": OpenApiResponse;
    "403": OpenApiResponse;
    "404": OpenApiResponse;
    "409": OpenApiResponse;
    "500": OpenApiResponse;
  };
};

type CreateStaffInvitationOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  requestBody: OpenApiRequestBody;
  responses: {
    "201": OpenApiResponse;
    "400": OpenApiResponse;
    "401": OpenApiResponse;
    "403": OpenApiResponse;
    "409": OpenApiResponse;
    "500": OpenApiResponse;
  };
};

type AcceptStaffInvitationOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  requestBody: OpenApiRequestBody;
  responses: {
    "200": OpenApiResponse;
    "400": OpenApiResponse;
    "401": OpenApiResponse;
    "403": OpenApiResponse;
    "409": OpenApiResponse;
    "410": OpenApiResponse;
    "500": OpenApiResponse;
  };
};

type JsonRequestBody = {
  required: true;
  content: {
    "application/json": {
      schema: unknown;
    };
  };
};

type ContractParameter = {
  name: string;
  in: "path" | "query" | "header";
  required: boolean;
  schema: Record<string, unknown>;
  description?: string;
};

type QueryParameterDefinition = {
  name: string;
  required?: boolean;
  schema: Record<string, unknown>;
  description?: string;
};

type ContractOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  parameters?: ContractParameter[];
  requestBody?: OpenApiRequestBody;
  responses: Record<string, OpenApiResponse>;
};

type ContractRouteDefinition = {
  tags: readonly string[];
  security: ReadonlyArray<Record<string, readonly string[]>>;
  request?: {
    params?: unknown;
    query?: unknown;
    headers?: unknown;
    body?: JsonRequestBody;
  };
  responses: Record<number, ResponseConfig>;
};

function toSchemaReference(schema: unknown) {
  const entry = (Object.entries(componentSchemas) as Array<[ComponentSchemaName, unknown]>).find(
    ([, candidate]) => candidate === schema,
  );

  if (!entry) {
    throw new Error("Contract response schema is not registered as an OpenAPI component.");
  }

  return { $ref: `#/components/schemas/${entry[0]}` };
}

function toOpenApiResponse(response: ResponseConfig): OpenApiResponse {
  const media = response.content?.["application/json"];

  if (!media) {
    throw new Error("Contract responses must declare application/json content.");
  }

  return {
    description: response.description,
    content: {
      "application/json": {
        schema: toSchemaReference(media.schema),
      },
    },
  };
}

function cloneSecurity(
  security: ReadonlyArray<Record<string, readonly string[]>>,
): Array<Record<string, string[]>> {
  return security.map((requirement) =>
    Object.fromEntries(
      Object.entries(requirement).map(([scheme, scopes]) => [scheme, [...scopes]]),
    ),
  );
}

function createHealthOperation(): HealthOperation {
  return {
    tags: [...healthRoute.tags],
    responses: {
      "200": toOpenApiResponse(healthRoute.responses[200]),
    },
  };
}

function createPrivateOperation(): PrivateOperation {
  return {
    tags: [...privateRoute.tags],
    security: cloneSecurity(privateRoute.security),
    responses: {
      "200": toOpenApiResponse(privateRoute.responses[200]),
      "401": toOpenApiResponse(privateRoute.responses[401]),
    },
  };
}

function createStaffProfileOperation(): StaffProfileOperation {
  return {
    tags: [...staffProfileRoute.tags],
    security: cloneSecurity(staffProfileRoute.security),
    responses: {
      "200": toOpenApiResponse(staffProfileRoute.responses[200]),
      "401": toOpenApiResponse(staffProfileRoute.responses[401]),
      "403": toOpenApiResponse(staffProfileRoute.responses[403]),
    },
  };
}

function createDeactivateStaffMemberOperation(): DeactivateStaffMemberOperation {
  return {
    tags: [...deactivateStaffMemberRoute.tags],
    security: cloneSecurity(deactivateStaffMemberRoute.security),
    parameters: [
      {
        name: "userId",
        in: "path",
        required: true,
        schema: { type: "string" },
      },
    ],
    responses: {
      "200": toOpenApiResponse(deactivateStaffMemberRoute.responses[200]),
      "400": toOpenApiResponse(deactivateStaffMemberRoute.responses[400]),
      "401": toOpenApiResponse(deactivateStaffMemberRoute.responses[401]),
      "403": toOpenApiResponse(deactivateStaffMemberRoute.responses[403]),
      "404": toOpenApiResponse(deactivateStaffMemberRoute.responses[404]),
      "409": toOpenApiResponse(deactivateStaffMemberRoute.responses[409]),
      "500": toOpenApiResponse(deactivateStaffMemberRoute.responses[500]),
    },
  };
}

function toOpenApiRequestBody(body: JsonRequestBody): OpenApiRequestBody {
  return {
    required: true,
    content: {
      "application/json": {
        schema: toSchemaReference(body.content["application/json"].schema),
      },
    },
  };
}

type ContractHeaderParameter = {
  name: string;
  schema: Record<string, unknown>;
};

function createContractOperation(
  route: ContractRouteDefinition,
  parameters: readonly string[] = [],
  queryParameters: readonly QueryParameterDefinition[] = [],
  headers: readonly ContractHeaderParameter[] = [],
): ContractOperation {
  const responses = Object.fromEntries(
    Object.entries(route.responses).map(([status, response]) => [
      status,
      toOpenApiResponse(response as ResponseConfig),
    ]),
  );
  const operation: ContractOperation = {
    tags: [...route.tags],
    security: cloneSecurity(route.security),
    responses,
  };
  const resolvedParameters: ContractParameter[] = [
    ...parameters.map((name) => ({
      name,
      in: "path" as const,
      required: true,
      schema: { type: "string", minLength: 1 },
    })),
    ...queryParameters.map((parameter) => {
      const resolved: ContractParameter = {
        name: parameter.name,
        in: "query" as const,
        required: parameter.required ?? false,
        schema: parameter.schema,
      };
      if (parameter.description !== undefined) {
        resolved.description = parameter.description;
      }
      return resolved;
    }),
    ...headers.map((header) => ({
      name: header.name,
      in: "header" as const,
      required: true,
      schema: header.schema,
    })),
  ];
  if (resolvedParameters.length > 0) {
    operation.parameters = resolvedParameters;
  }
  const body = route.request?.body;
  if (body !== undefined) {
    operation.requestBody = toOpenApiRequestBody(body);
  }
  return operation;
}

function createCreateStaffInvitationOperation(): CreateStaffInvitationOperation {
  return {
    tags: [...createStaffInvitationRoute.tags],
    security: cloneSecurity(createStaffInvitationRoute.security),
    requestBody: toOpenApiRequestBody(createStaffInvitationRoute.request.body),
    responses: {
      "201": toOpenApiResponse(createStaffInvitationRoute.responses[201]),
      "400": toOpenApiResponse(createStaffInvitationRoute.responses[400]),
      "401": toOpenApiResponse(createStaffInvitationRoute.responses[401]),
      "403": toOpenApiResponse(createStaffInvitationRoute.responses[403]),
      "409": toOpenApiResponse(createStaffInvitationRoute.responses[409]),
      "500": toOpenApiResponse(createStaffInvitationRoute.responses[500]),
    },
  };
}

function createAcceptStaffInvitationOperation(): AcceptStaffInvitationOperation {
  return {
    tags: [...acceptStaffInvitationRoute.tags],
    security: cloneSecurity(acceptStaffInvitationRoute.security),
    requestBody: toOpenApiRequestBody(acceptStaffInvitationRoute.request.body),
    responses: {
      "200": toOpenApiResponse(acceptStaffInvitationRoute.responses[200]),
      "400": toOpenApiResponse(acceptStaffInvitationRoute.responses[400]),
      "401": toOpenApiResponse(acceptStaffInvitationRoute.responses[401]),
      "403": toOpenApiResponse(acceptStaffInvitationRoute.responses[403]),
      "409": toOpenApiResponse(acceptStaffInvitationRoute.responses[409]),
      "410": toOpenApiResponse(acceptStaffInvitationRoute.responses[410]),
      "500": toOpenApiResponse(acceptStaffInvitationRoute.responses[500]),
    },
  };
}

function createComponents() {
  const catalogId = { type: "string", minLength: 1 };
  const catalogTimestamp = { type: "integer", minimum: 0 };
  const catalogNullableTimestamp = { type: ["integer", "null"], minimum: 0 };
  const maxSafeInteger = Number.MAX_SAFE_INTEGER;
  const catalogNullableCentavos = {
    type: ["integer", "null"],
    minimum: 0,
    maximum: maxSafeInteger,
  };
  const catalogNonNegativeCentavos = {
    type: "integer",
    minimum: 0,
    maximum: maxSafeInteger,
  };
  const catalogUnitsPerPresentation = {
    type: "integer",
    minimum: 1,
    maximum: maxSafeInteger,
  };
  const catalogPackagingType = {
    type: "string",
    enum: ["closed_packaging", "loose_units"],
  };
  const catalogTagRefRef = { $ref: "#/components/schemas/CatalogTagRef" };
  const catalogCategoryRefRef = { $ref: "#/components/schemas/CatalogCategoryRef" };
  const catalogTagRefProperties = {
    id: catalogId,
    name: { type: "string", minLength: 1 },
    archivedAt: catalogNullableTimestamp,
  };
  const catalogTagRefRequired = ["id", "name", "archivedAt"];
  const catalogTagCountProperties = {
    productCount: { type: "integer", minimum: 0 },
  };
  const catalogCategoryCountProperties = {
    parentId: { type: ["string", "null"], minLength: 1 },
    sortOrder: { type: "integer", minimum: 0 },
    productCount: { type: "integer", minimum: 0 },
  };
  const salesPresentationProperties = {
    id: catalogId,
    variantId: catalogId,
    packagingType: catalogPackagingType,
    unitsPerPresentation: catalogUnitsPerPresentation,
    soldOnlyComplete: { type: "boolean" },
    sellingPriceCentavos: catalogNullableCentavos,
    archivedAt: catalogNullableTimestamp,
    createdAt: catalogTimestamp,
    updatedAt: catalogTimestamp,
  };
  const salesPresentationRequired = [
    "id",
    "variantId",
    "packagingType",
    "unitsPerPresentation",
    "soldOnlyComplete",
    "sellingPriceCentavos",
    "archivedAt",
    "createdAt",
    "updatedAt",
  ];
  const administrationPresentationProperties = {
    ...salesPresentationProperties,
    costCentavos: catalogNullableCentavos,
  };
  const variantProperties = {
    id: catalogId,
    productId: catalogId,
    attributes: {
      type: "array",
      items: { $ref: "#/components/schemas/CatalogVariantAttributeValue" },
    },
    archivedAt: catalogNullableTimestamp,
    createdAt: catalogTimestamp,
    updatedAt: catalogTimestamp,
  };
  const variantRequired = [
    "id",
    "productId",
    "attributes",
    "archivedAt",
    "createdAt",
    "updatedAt",
    "presentations",
  ];
  const productProperties = {
    id: catalogId,
    name: { type: "string", minLength: 1 },
    variantAttributes: {
      type: "array",
      items: { $ref: "#/components/schemas/CatalogVariantAttribute" },
    },
    category: {
      anyOf: [catalogCategoryRefRef, { type: "null" }],
    },
    tags: {
      type: "array",
      items: catalogTagRefRef,
    },
    archivedAt: catalogNullableTimestamp,
    createdAt: catalogTimestamp,
    updatedAt: catalogTimestamp,
  };
  const productRequired = [
    "id",
    "name",
    "variantAttributes",
    "archivedAt",
    "createdAt",
    "updatedAt",
    "variants",
  ];
  const salesPresentationRef = { $ref: "#/components/schemas/CatalogSalesPresentation" };
  const administrationPresentationRef = {
    $ref: "#/components/schemas/CatalogAdministrationPresentation",
  };
  const salesVariantRef = { $ref: "#/components/schemas/CatalogSalesVariant" };
  const administrationVariantRef = { $ref: "#/components/schemas/CatalogAdministrationVariant" };
  const maxEpochMs = 8_640_000_000_000_000;
  const customerId = { type: "string", minLength: 1 };
  const customerTimestamp = { type: "integer", minimum: 0, maximum: maxEpochMs };
  const customerNullableTimestamp = {
    type: ["integer", "null"],
    minimum: 0,
    maximum: maxEpochMs,
  };
  const customerType = { type: "string", enum: ["individual", "business"] };
  const customerTaxIdType = { type: "string", enum: ["nit", "consumidor_final"] };
  const customerName = { type: "string", minLength: 1, maxLength: 200 };
  const customerPhone = {
    type: ["string", "null"],
    minLength: 1,
    maxLength: 40,
  };
  const customerTaxId = {
    type: ["string", "null"],
    minLength: 1,
    maxLength: 30,
  };
  const customerAddressLine = { type: "string", minLength: 1, maxLength: 300 };
  const customerMunicipio = {
    type: ["string", "null"],
    minLength: 1,
    maxLength: 100,
  };
  const customerDepartamento = {
    type: ["string", "null"],
    minLength: 1,
    maxLength: 100,
  };
  const customerReference = {
    type: ["string", "null"],
    minLength: 1,
    maxLength: 300,
  };
  const customerResponseProperties = {
    id: customerId,
    type: customerType,
    name: customerName,
    phone: customerPhone,
    taxIdType: customerTaxIdType,
    taxId: customerTaxId,
    archivedAt: customerNullableTimestamp,
    createdAt: customerTimestamp,
    updatedAt: customerTimestamp,
  };
  const customerRequired = [
    "id",
    "type",
    "name",
    "phone",
    "taxIdType",
    "taxId",
    "archivedAt",
    "createdAt",
    "updatedAt",
  ];
  const customerAddressProperties = {
    id: customerId,
    customerId,
    addressLine: customerAddressLine,
    municipio: customerMunicipio,
    departamento: customerDepartamento,
    reference: customerReference,
    archivedAt: customerNullableTimestamp,
    createdAt: customerTimestamp,
    updatedAt: customerTimestamp,
  };
  const customerAddressRequired = [
    "id",
    "customerId",
    "addressLine",
    "municipio",
    "departamento",
    "reference",
    "archivedAt",
    "createdAt",
    "updatedAt",
  ];
  const createCustomerProperties = {
    type: customerType,
    name: customerName,
    phone: customerPhone,
    taxIdType: customerTaxIdType,
    taxId: customerTaxId,
  };
  return {
    schemas: {
      OrderCustomerResponse: {
        type: "object",
        required: [
          "kind",
          "customerId",
          "addressId",
          "name",
          "phone",
          "taxIdType",
          "taxId",
          "addressLine",
          "municipio",
          "departamento",
          "reference",
        ],
        properties: {
          kind: { type: "string", enum: ["registered", "guest"] },
          customerId: { type: ["string", "null"], minLength: 1 },
          addressId: { type: ["string", "null"], minLength: 1 },
          name: customerName,
          phone: customerPhone,
          taxIdType: customerTaxIdType,
          taxId: customerTaxId,
          addressLine: customerAddressLine,
          municipio: customerMunicipio,
          departamento: customerDepartamento,
          reference: customerReference,
        },
      },
      OrderLineResponse: {
        type: "object",
        required: [
          "id",
          "presentationId",
          "quantity",
          "unitPriceCentavos",
          "lineTotalCentavos",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          presentationId: { type: "string", minLength: 1 },
          quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
          unitPriceCentavos: { type: "integer", minimum: 0, maximum: maxSafeInteger },
          lineTotalCentavos: { type: "integer", minimum: 0, maximum: maxSafeInteger },
        },
      },
      OrderEventResponse: {
        type: "object",
        required: ["id", "fromStatus", "toStatus", "reason", "createdAt"],
        properties: {
          id: { type: "string", minLength: 1 },
          fromStatus: {
            type: ["string", "null"],
            enum: [
              "awaiting_payment",
              "payment_review",
              "confirmed",
              "cancelled",
              "expired",
              null,
            ],
          },
          toStatus: {
            type: "string",
            enum: ["awaiting_payment", "payment_review", "confirmed", "cancelled", "expired"],
          },
          reason: { type: ["string", "null"], maxLength: 500 },
          createdAt: { type: "integer", minimum: 0, maximum: maxEpochMs },
        },
      },
      OrderResponse: {
        type: "object",
        required: [
          "id",
          "status",
          "customer",
          "lines",
          "totalCentavos",
          "expiresAt",
          "remainingMs",
          "createdAt",
          "updatedAt",
          "events",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          status: {
            type: "string",
            enum: ["awaiting_payment", "payment_review", "confirmed", "cancelled", "expired"],
          },
          customer: { $ref: "#/components/schemas/OrderCustomerResponse" },
          lines: {
            type: "array",
            items: { $ref: "#/components/schemas/OrderLineResponse" },
          },
          totalCentavos: { type: "integer", minimum: 0, maximum: maxSafeInteger },
          expiresAt: { type: ["integer", "null"], minimum: 0, maximum: maxEpochMs },
          remainingMs: { type: ["integer", "null"], minimum: 0, maximum: maxSafeInteger },
          createdAt: { type: "integer", minimum: 0, maximum: maxEpochMs },
          updatedAt: { type: "integer", minimum: 0, maximum: maxEpochMs },
          events: {
            type: "array",
            items: { $ref: "#/components/schemas/OrderEventResponse" },
          },
        },
      },
      OrderListResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/OrderResponse" },
      },
      OrderSettingsResponse: {
        type: "object",
        required: ["expiryHours"],
        properties: {
          expiryHours: { type: "integer", minimum: 1, maximum: 720 },
        },
      },
      OrderErrorResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      CreateOrderRequest: {
        type: "object",
        required: ["customer", "lines"],
        properties: {
          customer: {
            oneOf: [
              {
                type: "object",
                required: ["kind", "name", "phone", "addressLine"],
                properties: {
                  kind: { type: "string", enum: ["guest"] },
                  name: customerName,
                  phone: customerPhone,
                  addressLine: customerAddressLine,
                  municipio: customerMunicipio,
                  departamento: customerDepartamento,
                  reference: customerReference,
                  taxId: customerTaxId,
                },
              },
              {
                type: "object",
                required: ["kind", "customerId", "addressId"],
                properties: {
                  kind: { type: "string", enum: ["registered"] },
                  customerId: { type: "string", minLength: 1 },
                  addressId: { type: "string", minLength: 1 },
                },
              },
            ],
          },
          lines: {
            type: "array",
            minItems: 1,
            maxItems: 100,
            items: {
              type: "object",
              required: ["presentationId", "quantity"],
              properties: {
                presentationId: { type: "string", minLength: 1 },
                quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
              },
            },
          },
        },
      },
      RejectOrderPaymentRequest: {
        type: "object",
        required: ["reason"],
        properties: {
          reason: { type: "string", minLength: 1, maxLength: 500 },
        },
      },
      CancelOrderRequest: {
        type: "object",
        required: ["reason"],
        properties: {
          reason: { type: "string", minLength: 1, maxLength: 500 },
        },
      },
      UpdateOrderSettingsRequest: {
        type: "object",
        required: ["expiryHours"],
        properties: {
          expiryHours: { type: "integer", minimum: 1, maximum: 720 },
        },
      },
      HealthResponse: {
        type: "object",
        required: ["status"],
        properties: {
          status: {
            type: "string",
            enum: ["ok"],
          },
        },
      },
      PrivateDataResponse: {
        type: "object",
        required: ["message", "user"],
        properties: {
          message: { type: "string" },
          user: {
            type: "object",
            required: ["id", "email", "name"],
            properties: {
              id: { type: "string" },
              email: { type: "string" },
              name: { type: ["string", "null"] },
            },
          },
        },
      },
      UnauthorizedResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      StaffProfileResponse: {
        type: "object",
        required: ["userId", "roles", "capabilities"],
        properties: {
          userId: { type: "string" },
          roles: {
            type: "array",
            items: {
              type: "string",
              enum: ["administration", "sales", "fulfillment"],
            },
          },
          capabilities: {
            type: "array",
            items: {
              type: "string",
              enum: [
                "staff:manage",
                "staff:invite",
                "permissions:manage",
                "prices:manage",
                "costs:read",
                "catalog:read",
                "catalog:manage",
                "stock:read",
                "stock:manage",
                "customers:manage",
                "orders:manage",
                "orders:administer",
                "preparation:read",
                "dispatch:read",
              ],
            },
          },
        },
      },
      DeactivateStaffMemberResponse: {
        type: "object",
        required: ["userId", "active", "roles"],
        properties: {
          userId: { type: "string" },
          active: {
            type: "boolean",
            enum: [false],
          },
          roles: {
            type: "array",
            items: {
              type: "string",
              enum: ["administration", "sales", "fulfillment"],
            },
          },
        },
      },
      CreateStaffInvitationRequest: {
        type: "object",
        required: ["email", "roles"],
        properties: {
          email: { type: "string", minLength: 3, maxLength: 320 },
          roles: {
            type: "array",
            minItems: 1,
            maxItems: 3,
            items: {
              type: "string",
              enum: ["administration", "sales", "fulfillment"],
            },
          },
        },
      },
      CreateStaffInvitationResponse: {
        type: "object",
        required: ["invitationId", "expiresAt", "acceptanceLink"],
        properties: {
          invitationId: { type: "string" },
          expiresAt: { type: "integer" },
          acceptanceLink: { type: "string" },
        },
      },
      AcceptStaffInvitationRequest: {
        type: "object",
        required: ["token"],
        properties: {
          token: { type: "string", pattern: "^[A-Za-z0-9_-]{43}$" },
        },
      },
      AcceptStaffInvitationResponse: {
        type: "object",
        required: ["accepted"],
        properties: {
          accepted: { type: "boolean", enum: [true] },
        },
      },
      StaffErrorResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      CatalogSalesPresentation: {
        type: "object",
        required: salesPresentationRequired,
        properties: salesPresentationProperties,
      },
      CatalogAdministrationPresentation: {
        type: "object",
        required: [...salesPresentationRequired, "costCentavos"],
        properties: administrationPresentationProperties,
      },
      CatalogPresentationResponse: {
        anyOf: [administrationPresentationRef, salesPresentationRef],
      },
      CatalogVariantAttribute: {
        type: "object",
        required: ["id", "name"],
        properties: {
          id: catalogId,
          name: { type: "string", minLength: 1 },
        },
      },
      CatalogVariantAttributeValue: {
        type: "object",
        required: ["attributeId", "name", "value"],
        properties: {
          attributeId: catalogId,
          name: { type: "string", minLength: 1 },
          value: { type: "string", minLength: 1 },
        },
      },
      CatalogSalesVariant: {
        type: "object",
        required: variantRequired,
        properties: {
          ...variantProperties,
          presentations: { type: "array", items: salesPresentationRef },
        },
      },
      CatalogAdministrationVariant: {
        type: "object",
        required: variantRequired,
        properties: {
          ...variantProperties,
          presentations: { type: "array", items: administrationPresentationRef },
        },
      },
      CatalogVariantResponse: {
        anyOf: [administrationVariantRef, salesVariantRef],
      },
      CatalogSalesProduct: {
        type: "object",
        required: productRequired,
        properties: {
          ...productProperties,
          variants: { type: "array", items: salesVariantRef },
        },
      },
      CatalogAdministrationProduct: {
        type: "object",
        required: productRequired,
        properties: {
          ...productProperties,
          variants: { type: "array", items: administrationVariantRef },
        },
      },
      CatalogProductResponse: {
        anyOf: [
          { $ref: "#/components/schemas/CatalogAdministrationProduct" },
          { $ref: "#/components/schemas/CatalogSalesProduct" },
        ],
      },
      CatalogProductListResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/CatalogProductResponse" },
      },
      CatalogErrorResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      CatalogTagRef: {
        type: "object",
        required: catalogTagRefRequired,
        properties: catalogTagRefProperties,
      },
      CatalogCategoryRef: {
        type: "object",
        required: [...catalogTagRefRequired, "parent"],
        properties: {
          ...catalogTagRefProperties,
          parent: {
            anyOf: [catalogTagRefRef, { type: "null" }],
          },
        },
      },
      CatalogTag: {
        type: "object",
        required: [...catalogTagRefRequired, "productCount"],
        properties: {
          ...catalogTagRefProperties,
          ...catalogTagCountProperties,
        },
      },
      CatalogCategory: {
        type: "object",
        required: [...catalogTagRefRequired, "parentId", "sortOrder", "productCount"],
        properties: {
          ...catalogTagRefProperties,
          ...catalogCategoryCountProperties,
        },
      },
      CatalogTagListResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/CatalogTag" },
      },
      CatalogCategoryListResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/CatalogCategory" },
      },
      CatalogTagRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 },
        },
      },
      CreateCatalogCategoryRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 },
          parentId: { type: ["string", "null"], minLength: 1 },
          sortOrder: { type: "integer", minimum: 0 },
        },
      },
      UpdateCatalogCategoryRequest: {
        type: "object",
        minProperties: 1,
        properties: {
          name: { type: "string", minLength: 1 },
          parentId: { type: ["string", "null"], minLength: 1 },
          sortOrder: { type: "integer", minimum: 0 },
        },
      },
      CreateCatalogProductRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 },
          variantAttributes: {
            type: "array",
            items: {
              type: "object",
              required: ["name"],
              properties: {
                name: { type: "string", minLength: 1 },
              },
            },
          },
          variants: {
            type: "array",
            items: { $ref: "#/components/schemas/CreateCatalogProductVariantRequest" },
          },
          categoryId: { type: ["string", "null"], minLength: 1 },
          tagIds: {
            type: "array",
            items: catalogId,
          },
        },
      },
      CreateCatalogProductVariantRequest: {
        type: "object",
        properties: {
          attributes: {
            type: "array",
            items: {
              type: "object",
              required: ["attributeName", "value"],
              properties: {
                attributeName: { type: "string", minLength: 1 },
                value: { type: "string", minLength: 1 },
              },
            },
          },
        },
      },
      AddCatalogVariantRequest: {
        type: "object",
        properties: {
          attributes: {
            type: "array",
            items: {
              type: "object",
              required: ["attributeId", "value"],
              properties: {
                attributeId: catalogId,
                value: { type: "string", minLength: 1 },
              },
            },
          },
        },
      },
      AddCatalogVariantAttributeRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 },
        },
      },
      RenameCatalogVariantAttributeRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 },
        },
      },
      AddCatalogPresentationRequest: {
        type: "object",
        required: ["packagingType", "unitsPerPresentation", "soldOnlyComplete"],
        properties: {
          packagingType: catalogPackagingType,
          unitsPerPresentation: catalogUnitsPerPresentation,
          soldOnlyComplete: { type: "boolean" },
        },
      },
      UpdateCatalogPresentationPricesRequest: {
        type: "object",
        minProperties: 1,
        properties: {
          sellingPriceCentavos: catalogNonNegativeCentavos,
          costCentavos: catalogNonNegativeCentavos,
        },
      },
      UpdateCatalogProductRequest: {
        type: "object",
        minProperties: 1,
        properties: {
          name: { type: "string", minLength: 1 },
          categoryId: { type: ["string", "null"], minLength: 1 },
          tagIds: {
            type: "array",
            items: catalogId,
          },
        },
      },
      UpdateCatalogVariantRequest: {
        type: "object",
        required: ["attributes"],
        properties: {
          attributes: {
            type: "array",
            minItems: 1,
            items: {
              type: "object",
              required: ["attributeId", "value"],
              properties: {
                attributeId: catalogId,
                value: { type: ["string", "null"], minLength: 1 },
              },
            },
          },
        },
      },
      UpdateCatalogPresentationRequest: {
        type: "object",
        minProperties: 1,
        properties: {
          packagingType: catalogPackagingType,
          unitsPerPresentation: catalogUnitsPerPresentation,
          soldOnlyComplete: { type: "boolean" },
        },
      },
      InventoryVariantAttribute: {
        type: "object",
        required: ["name", "value"],
        properties: {
          name: { type: "string", minLength: 1 },
          value: { type: "string", minLength: 1 },
        },
      },
      InventoryStockResponse: {
        type: "object",
        required: [
          "presentationId",
          "onHand",
          "reserved",
          "available",
          "productId",
          "productName",
          "variantId",
          "variantAttributes",
          "packagingType",
          "unitsPerPresentation",
          "soldOnlyComplete",
          "archivedAt",
          "variantArchivedAt",
          "productArchivedAt",
        ],
        properties: {
          presentationId: { type: "string", minLength: 1 },
          onHand: { type: "integer", minimum: 0, maximum: maxSafeInteger },
          reserved: { type: "integer", minimum: 0, maximum: maxSafeInteger },
          available: { type: "integer", minimum: 0, maximum: maxSafeInteger },
          productId: { type: "string", minLength: 1 },
          productName: { type: "string", minLength: 1 },
          variantId: { type: "string", minLength: 1 },
          variantAttributes: {
            type: "array",
            items: { $ref: "#/components/schemas/InventoryVariantAttribute" },
          },
          packagingType: catalogPackagingType,
          unitsPerPresentation: catalogUnitsPerPresentation,
          soldOnlyComplete: { type: "boolean" },
          archivedAt: catalogNullableTimestamp,
          variantArchivedAt: catalogNullableTimestamp,
          productArchivedAt: catalogNullableTimestamp,
        },
      },
      InventoryStockListResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/InventoryStockResponse" },
      },
      InventoryMovementResponse: {
        type: "object",
        required: [
          "id",
          "presentationId",
          "kind",
          "direction",
          "quantity",
          "reason",
          "actorId",
          "createdAt",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          presentationId: { type: "string", minLength: 1 },
          kind: {
            type: "string",
            enum: ["receipt", "adjustment", "reservation", "reservation_release"],
          },
          direction: { type: ["string", "null"], enum: ["increase", "decrease", null] },
          quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
          reason: { type: ["string", "null"] },
          actorId: { type: ["string", "null"] },
          createdAt: { type: "integer", minimum: 0 },
        },
      },
      InventoryMovementHistoryEntry: {
        type: "object",
        required: [
          "id",
          "presentationId",
          "kind",
          "direction",
          "quantity",
          "reason",
          "openingId",
          "createdAt",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          presentationId: { type: "string", minLength: 1 },
          kind: {
            type: "string",
            enum: ["receipt", "adjustment", "reservation", "reservation_release"],
          },
          direction: { type: ["string", "null"], enum: ["increase", "decrease", null] },
          quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
          reason: { type: ["string", "null"] },
          openingId: { type: ["string", "null"], minLength: 1 },
          createdAt: { type: "integer", minimum: 0 },
        },
      },
      InventoryMovementHistoryResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/InventoryMovementHistoryEntry" },
      },
      InventoryPackageOpeningResponse: {
        type: "object",
        required: [
          "id",
          "sourcePresentationId",
          "targetPresentationId",
          "packagesOpened",
          "unitsAdded",
          "createdAt",
        ],
        properties: {
          id: { type: "string", minLength: 1 },
          sourcePresentationId: { type: "string", minLength: 1 },
          targetPresentationId: { type: "string", minLength: 1 },
          packagesOpened: { type: "integer", minimum: 1, maximum: maxSafeInteger },
          unitsAdded: { type: "integer", minimum: 1, maximum: maxSafeInteger },
          createdAt: { type: "integer", minimum: 0 },
        },
      },
      InventoryOpenPackageRequest: {
        type: "object",
        required: ["targetPresentationId", "quantity"],
        properties: {
          targetPresentationId: { type: "string", minLength: 1 },
          quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
        },
      },
      InventoryRecordMovementRequest: {
        oneOf: [
          {
            type: "object",
            required: ["kind", "quantity"],
            properties: {
              kind: { type: "string", enum: ["receipt"] },
              quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
              reason: { type: "string", minLength: 1 },
            },
          },
          {
            type: "object",
            required: ["kind", "direction", "quantity", "reason"],
            properties: {
              kind: { type: "string", enum: ["adjustment"] },
              direction: { type: "string", enum: ["increase", "decrease"] },
              quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
              reason: { type: "string", minLength: 1 },
            },
          },
          {
            type: "object",
            required: ["kind", "quantity"],
            properties: {
              kind: { type: "string", enum: ["reservation"] },
              quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
              reason: { type: "string", minLength: 1 },
            },
          },
          {
            type: "object",
            required: ["kind", "quantity"],
            properties: {
              kind: { type: "string", enum: ["reservation_release"] },
              quantity: { type: "integer", minimum: 1, maximum: maxSafeInteger },
              reason: { type: "string", minLength: 1 },
            },
          },
        ],
      },
      InventoryErrorResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      CustomerResponse: {
        type: "object",
        required: customerRequired,
        properties: customerResponseProperties,
      },
      CustomerAddressResponse: {
        type: "object",
        required: customerAddressRequired,
        properties: customerAddressProperties,
      },
      CustomerDetailResponse: {
        type: "object",
        required: [...customerRequired, "addresses"],
        properties: {
          ...customerResponseProperties,
          addresses: {
            type: "array",
            items: { $ref: "#/components/schemas/CustomerAddressResponse" },
          },
        },
      },
      CustomerListResponse: {
        type: "array",
        items: { $ref: "#/components/schemas/CustomerResponse" },
      },
      CustomerErrorResponse: {
        type: "object",
        required: ["message"],
        properties: {
          message: { type: "string" },
        },
      },
      CreateCustomerRequest: {
        type: "object",
        required: ["type", "name", "taxIdType"],
        properties: createCustomerProperties,
        oneOf: [
          {
            required: ["taxIdType", "taxId"],
            properties: {
              taxIdType: { type: "string", enum: ["nit"] },
              taxId: { type: "string", minLength: 1, maxLength: 30 },
            },
          },
          {
            required: ["taxIdType"],
            properties: {
              taxIdType: { type: "string", enum: ["consumidor_final"] },
              taxId: { type: ["null"] },
            },
          },
        ],
      },
      UpdateCustomerRequest: {
        type: "object",
        minProperties: 1,
        properties: createCustomerProperties,
      },
      AddCustomerAddressRequest: {
        type: "object",
        required: ["addressLine"],
        properties: {
          addressLine: customerAddressLine,
          municipio: customerMunicipio,
          departamento: customerDepartamento,
          reference: customerReference,
        },
      },
      UpdateCustomerAddressRequest: {
        type: "object",
        minProperties: 1,
        properties: {
          addressLine: customerAddressLine,
          municipio: customerMunicipio,
          departamento: customerDepartamento,
          reference: customerReference,
        },
      },
    },
    securitySchemes: {
      bearerAuth: {
        type: "http",
        scheme: "bearer",
        bearerFormat: "JWT",
      },
    },
  };
}

export function createOpenApiDocument() {
  return {
    openapi: "3.1.0",
    info: {
      title: "mrconfetti-core API",
      version: "0.1.0",
    },
    servers: [
      {
        url: "http://localhost:3000",
        description: "Local development server",
      },
    ],
    paths: {
      [healthRoute.path]: {
        [healthRoute.method]: createHealthOperation(),
      },
      [privateRoute.path]: {
        [privateRoute.method]: createPrivateOperation(),
      },
      [staffProfileRoute.path]: {
        [staffProfileRoute.method]: createStaffProfileOperation(),
      },
      [deactivateStaffMemberRoute.path]: {
        [deactivateStaffMemberRoute.method]: createDeactivateStaffMemberOperation(),
      },
      [createStaffInvitationRoute.path]: {
        [createStaffInvitationRoute.method]: createCreateStaffInvitationOperation(),
      },
      [acceptStaffInvitationRoute.path]: {
        [acceptStaffInvitationRoute.method]: createAcceptStaffInvitationOperation(),
      },
      [listCatalogRoute.path]: {
        [listCatalogRoute.method]: createContractOperation(listCatalogRoute, [], [
          {
            name: "query",
            schema: { type: "string", maxLength: 100 },
            description:
              "Case-insensitive match on the product name or attribute values of the same variant",
          },
          {
            name: "includeArchived",
            schema: { type: "boolean" },
            description: "Include archived products, variants and presentations",
          },
          {
            name: "limit",
            schema: { type: "integer", minimum: 1, maximum: 100 },
            description: "Maximum number of products to return",
          },
          {
            name: "after",
            schema: { type: "string", minLength: 1 },
            description: "Return products after this product id in listing order",
          },
          {
            name: "categoryId",
            schema: { type: "string", minLength: 1 },
            description: "Filter products by category, including descendant categories",
          },
          {
            name: "tagId",
            schema: { type: "string", minLength: 1 },
            description: "Filter products by tag",
          },
          {
            name: "uncategorized",
            schema: { type: "boolean" },
            description: "Filter products without a category",
          },
        ]),
        [createCatalogProductRoute.method]: createContractOperation(createCatalogProductRoute),
      },
      [getCatalogProductRoute.path]: {
        [getCatalogProductRoute.method]: createContractOperation(getCatalogProductRoute, ["productId"]),
        [updateCatalogProductRoute.method]: createContractOperation(
          updateCatalogProductRoute,
          ["productId"],
        ),
      },
      [addCatalogVariantRoute.path]: {
        [addCatalogVariantRoute.method]: createContractOperation(addCatalogVariantRoute, ["productId"]),
      },
      [addCatalogVariantAttributeRoute.path]: {
        [addCatalogVariantAttributeRoute.method]: createContractOperation(
          addCatalogVariantAttributeRoute,
          ["productId"],
        ),
      },
      [renameCatalogVariantAttributeRoute.path]: {
        [renameCatalogVariantAttributeRoute.method]: createContractOperation(
          renameCatalogVariantAttributeRoute,
          ["productId", "attributeId"],
        ),
        [deleteCatalogVariantAttributeRoute.method]: createContractOperation(
          deleteCatalogVariantAttributeRoute,
          ["productId", "attributeId"],
        ),
      },
      [addCatalogPresentationRoute.path]: {
        [addCatalogPresentationRoute.method]: createContractOperation(addCatalogPresentationRoute, [
          "variantId",
        ]),
      },
      [updateCatalogPresentationPricesRoute.path]: {
        [updateCatalogPresentationPricesRoute.method]: createContractOperation(
          updateCatalogPresentationPricesRoute,
          ["presentationId"],
        ),
      },
      [updateCatalogVariantRoute.path]: {
        [updateCatalogVariantRoute.method]: createContractOperation(updateCatalogVariantRoute, [
          "variantId",
        ]),
      },
      [updateCatalogPresentationRoute.path]: {
        [updateCatalogPresentationRoute.method]: createContractOperation(
          updateCatalogPresentationRoute,
          ["presentationId"],
        ),
      },
      [archiveCatalogProductRoute.path]: {
        [archiveCatalogProductRoute.method]: createContractOperation(
          archiveCatalogProductRoute,
          ["productId"],
        ),
      },
      [unarchiveCatalogProductRoute.path]: {
        [unarchiveCatalogProductRoute.method]: createContractOperation(
          unarchiveCatalogProductRoute,
          ["productId"],
        ),
      },
      [archiveCatalogVariantRoute.path]: {
        [archiveCatalogVariantRoute.method]: createContractOperation(
          archiveCatalogVariantRoute,
          ["variantId"],
        ),
      },
      [unarchiveCatalogVariantRoute.path]: {
        [unarchiveCatalogVariantRoute.method]: createContractOperation(
          unarchiveCatalogVariantRoute,
          ["variantId"],
        ),
      },
      [archiveCatalogPresentationRoute.path]: {
        [archiveCatalogPresentationRoute.method]: createContractOperation(
          archiveCatalogPresentationRoute,
          ["presentationId"],
        ),
      },
      [unarchiveCatalogPresentationRoute.path]: {
        [unarchiveCatalogPresentationRoute.method]: createContractOperation(
          unarchiveCatalogPresentationRoute,
          ["presentationId"],
        ),
      },
      [listCategoriesRoute.path]: {
        [listCategoriesRoute.method]: createContractOperation(listCategoriesRoute, [], [
          {
            name: "query",
            schema: { type: "string", maxLength: 100 },
            description: "Case-insensitive match on the classification name",
          },
          {
            name: "includeArchived",
            schema: { type: "boolean" },
            description: "Include archived records",
          },
        ]),
        [createCategoryRoute.method]: createContractOperation(createCategoryRoute),
      },
      [getCategoryRoute.path]: {
        [getCategoryRoute.method]: createContractOperation(getCategoryRoute, ["categoryId"]),
        [updateCategoryRoute.method]: createContractOperation(updateCategoryRoute, ["categoryId"]),
      },
      [archiveCategoryRoute.path]: {
        [archiveCategoryRoute.method]: createContractOperation(archiveCategoryRoute, [
          "categoryId",
        ]),
      },
      [unarchiveCategoryRoute.path]: {
        [unarchiveCategoryRoute.method]: createContractOperation(unarchiveCategoryRoute, [
          "categoryId",
        ]),
      },
      [listTagsRoute.path]: {
        [listTagsRoute.method]: createContractOperation(listTagsRoute, [], [
          {
            name: "query",
            schema: { type: "string", maxLength: 100 },
            description: "Case-insensitive match on the classification name",
          },
          {
            name: "includeArchived",
            schema: { type: "boolean" },
            description: "Include archived records",
          },
        ]),
        [createTagRoute.method]: createContractOperation(createTagRoute),
      },
      [updateTagRoute.path]: {
        [updateTagRoute.method]: createContractOperation(updateTagRoute, ["tagId"]),
      },
      [archiveTagRoute.path]: {
        [archiveTagRoute.method]: createContractOperation(archiveTagRoute, ["tagId"]),
      },
      [unarchiveTagRoute.path]: {
        [unarchiveTagRoute.method]: createContractOperation(unarchiveTagRoute, ["tagId"]),
      },
      [listInventoryStockRoute.path]: {
        [listInventoryStockRoute.method]: createContractOperation(listInventoryStockRoute, [], [
          {
            name: "query",
            schema: { type: "string", maxLength: 100 },
            description:
              "Case-insensitive match on the product name or attribute values of the same variant",
          },
          {
            name: "includeArchived",
            schema: { type: "boolean" },
            description: "Include archived products, variants and presentations",
          },
          {
            name: "limit",
            schema: { type: "integer", minimum: 1, maximum: 100 },
            description: "Maximum number of presentations to return, defaults to 50",
          },
          {
            name: "after",
            schema: { type: "string", minLength: 1 },
            description: "Return presentations after this presentation id in listing order",
          },
        ]),
      },
      [getInventoryStockRoute.path]: {
        [getInventoryStockRoute.method]: createContractOperation(getInventoryStockRoute, [
          "presentationId",
        ]),
      },
      [listInventoryMovementsRoute.path]: {
        [listInventoryMovementsRoute.method]: createContractOperation(
          listInventoryMovementsRoute,
          ["presentationId"],
          [
            {
              name: "limit",
              schema: { type: "integer", minimum: 1, maximum: 100 },
              description: "Maximum number of movements to return, defaults to 50",
            },
            {
              name: "after",
              schema: { type: "string", minLength: 1 },
              description: "Return movements after this movement id in newest-first order",
            },
          ],
        ),
        [recordInventoryMovementRoute.method]: createContractOperation(
          recordInventoryMovementRoute,
          ["presentationId"],
          [],
          [{ name: "Idempotency-Key", schema: { type: "string", format: "uuid" } }],
        ),
      },
      [openInventoryPackageRoute.path]: {
        [openInventoryPackageRoute.method]: createContractOperation(
          openInventoryPackageRoute,
          ["presentationId"],
          [],
          [{ name: "Idempotency-Key", schema: { type: "string", format: "uuid" } }],
        ),
      },
      [listCustomersRoute.path]: {
        [listCustomersRoute.method]: createContractOperation(listCustomersRoute, [], [
          { name: "query", schema: { type: "string", maxLength: 100 } },
          { name: "limit", schema: { type: "integer", minimum: 1, maximum: 100 } },
          { name: "includeArchived", schema: { type: "boolean" } },
        ]),
        [createCustomerRoute.method]: createContractOperation(createCustomerRoute),
      },
      [getCustomerRoute.path]: {
        [getCustomerRoute.method]: createContractOperation(getCustomerRoute, ["customerId"]),
        [updateCustomerRoute.method]: createContractOperation(updateCustomerRoute, ["customerId"]),
      },
      [archiveCustomerRoute.path]: {
        [archiveCustomerRoute.method]: createContractOperation(archiveCustomerRoute, [
          "customerId",
        ]),
      },
      [unarchiveCustomerRoute.path]: {
        [unarchiveCustomerRoute.method]: createContractOperation(unarchiveCustomerRoute, [
          "customerId",
        ]),
      },
      [addCustomerAddressRoute.path]: {
        [addCustomerAddressRoute.method]: createContractOperation(addCustomerAddressRoute, [
          "customerId",
        ]),
      },
      [updateCustomerAddressRoute.path]: {
        [updateCustomerAddressRoute.method]: createContractOperation(updateCustomerAddressRoute, [
          "customerId",
          "addressId",
        ]),
      },
      [archiveCustomerAddressRoute.path]: {
        [archiveCustomerAddressRoute.method]: createContractOperation(archiveCustomerAddressRoute, [
          "customerId",
          "addressId",
        ]),
      },
      [unarchiveCustomerAddressRoute.path]: {
        [unarchiveCustomerAddressRoute.method]: createContractOperation(
          unarchiveCustomerAddressRoute,
          ["customerId", "addressId"],
        ),
      },
      [listOrdersRoute.path]: {
        [listOrdersRoute.method]: createContractOperation(listOrdersRoute, [], [
          {
            name: "status",
            schema: {
              type: "string",
              enum: ["awaiting_payment", "payment_review", "confirmed", "cancelled", "expired"],
            },
            description: "Filter orders by status",
          },
          {
            name: "limit",
            schema: { type: "integer", minimum: 1, maximum: 100 },
            description: "Maximum number of orders to return, defaults to 50",
          },
          {
            name: "after",
            schema: { type: "string", minLength: 1 },
            description: "Return orders after this order id in newest-first order",
          },
        ]),
        [createOrderRoute.method]: createContractOperation(
          createOrderRoute,
          [],
          [],
          [{ name: "Idempotency-Key", schema: { type: "string", format: "uuid" } }],
        ),
      },
      [getOrderSettingsRoute.path]: {
        [getOrderSettingsRoute.method]: createContractOperation(getOrderSettingsRoute),
        [updateOrderSettingsRoute.method]: createContractOperation(updateOrderSettingsRoute),
      },
      [getOrderRoute.path]: {
        [getOrderRoute.method]: createContractOperation(getOrderRoute, ["orderId"]),
      },
      [submitOrderPaymentReviewRoute.path]: {
        [submitOrderPaymentReviewRoute.method]: createContractOperation(
          submitOrderPaymentReviewRoute,
          ["orderId"],
        ),
      },
      [approveOrderPaymentRoute.path]: {
        [approveOrderPaymentRoute.method]: createContractOperation(
          approveOrderPaymentRoute,
          ["orderId"],
        ),
      },
      [rejectOrderPaymentRoute.path]: {
        [rejectOrderPaymentRoute.method]: createContractOperation(rejectOrderPaymentRoute, [
          "orderId",
        ]),
      },
      [cancelOrderRoute.path]: {
        [cancelOrderRoute.method]: createContractOperation(cancelOrderRoute, ["orderId"]),
      },
    },
    components: createComponents(),
  };
}

export const openApiDocument = createOpenApiDocument();
