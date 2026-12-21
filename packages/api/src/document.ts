import type { ResponseConfig } from "@asteasolutions/zod-to-openapi";

import {
  AddCatalogPresentationBodySchema,
  AddCatalogVariantBodySchema,
  addCatalogPresentationRoute,
  addCatalogVariantRoute,
  CatalogAdministrationPresentationSchema,
  CatalogAdministrationProductSchema,
  CatalogAdministrationVariantSchema,
  CatalogErrorResponseSchema,
  CatalogPresentationResponseSchema,
  CatalogProductListResponseSchema,
  CatalogProductResponseSchema,
  CatalogSalesPresentationSchema,
  CatalogSalesProductSchema,
  CatalogSalesVariantSchema,
  CatalogVariantResponseSchema,
  CreateCatalogProductBodySchema,
  createCatalogProductRoute,
  getCatalogProductRoute,
  listCatalogRoute,
  UpdateCatalogPresentationPricesBodySchema,
  updateCatalogPresentationPricesRoute,
} from "./contracts/catalog";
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
  CatalogSalesVariant: CatalogSalesVariantSchema,
  CatalogAdministrationVariant: CatalogAdministrationVariantSchema,
  CatalogVariantResponse: CatalogVariantResponseSchema,
  CatalogSalesProduct: CatalogSalesProductSchema,
  CatalogAdministrationProduct: CatalogAdministrationProductSchema,
  CatalogProductResponse: CatalogProductResponseSchema,
  CatalogProductListResponse: CatalogProductListResponseSchema,
  CatalogErrorResponse: CatalogErrorResponseSchema,
  CreateCatalogProductRequest: CreateCatalogProductBodySchema,
  AddCatalogVariantRequest: AddCatalogVariantBodySchema,
  AddCatalogPresentationRequest: AddCatalogPresentationBodySchema,
  UpdateCatalogPresentationPricesRequest: UpdateCatalogPresentationPricesBodySchema,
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

type CatalogOperation = {
  tags: string[];
  security: Array<Record<string, string[]>>;
  parameters?: Array<{
    name: string;
    in: "path";
    required: true;
    schema: { type: "string" };
  }>;
  requestBody?: OpenApiRequestBody;
  responses: Record<string, OpenApiResponse>;
};

type CatalogRouteDefinition = {
  tags: readonly string[];
  security: ReadonlyArray<Record<string, readonly string[]>>;
  request?: {
    params?: unknown;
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

function createCatalogOperation(
  route: CatalogRouteDefinition,
  parameters: readonly string[] = [],
): CatalogOperation {
  const responses = Object.fromEntries(
    Object.entries(route.responses).map(([status, response]) => [
      status,
      toOpenApiResponse(response as ResponseConfig),
    ]),
  );
  const operation: CatalogOperation = {
    tags: [...route.tags],
    security: cloneSecurity(route.security),
    responses,
  };
  if (parameters.length > 0) {
    operation.parameters = parameters.map((name) => ({
      name,
      in: "path",
      required: true,
      schema: { type: "string" },
    }));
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
  const catalogId = { type: "string" };
  const catalogTimestamp = { type: "integer" };
  const catalogNullableString = { type: ["string", "null"] };
  const catalogNullableInteger = { type: ["integer", "null"] };
  const catalogPackagingType = {
    type: "string",
    enum: ["closed_packaging", "loose_units"],
  };
  const salesPresentationProperties = {
    id: catalogId,
    variantId: catalogId,
    packagingType: catalogPackagingType,
    unitsPerPresentation: { type: "integer" },
    soldOnlyComplete: { type: "boolean" },
    sellingPriceCentavos: catalogNullableInteger,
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
    "createdAt",
    "updatedAt",
  ];
  const administrationPresentationProperties = {
    ...salesPresentationProperties,
    costCentavos: catalogNullableInteger,
  };
  const variantProperties = {
    id: catalogId,
    productId: catalogId,
    size: catalogNullableString,
    color: catalogNullableString,
    design: catalogNullableString,
    material: catalogNullableString,
    createdAt: catalogTimestamp,
    updatedAt: catalogTimestamp,
  };
  const variantRequired = [
    "id",
    "productId",
    "size",
    "color",
    "design",
    "material",
    "createdAt",
    "updatedAt",
    "presentations",
  ];
  const productProperties = {
    id: catalogId,
    name: { type: "string" },
    createdAt: catalogTimestamp,
    updatedAt: catalogTimestamp,
  };
  const productRequired = ["id", "name", "createdAt", "updatedAt", "variants"];
  const salesPresentationRef = { $ref: "#/components/schemas/CatalogSalesPresentation" };
  const administrationPresentationRef = {
    $ref: "#/components/schemas/CatalogAdministrationPresentation",
  };
  const salesVariantRef = { $ref: "#/components/schemas/CatalogSalesVariant" };
  const administrationVariantRef = { $ref: "#/components/schemas/CatalogAdministrationVariant" };
  return {
    schemas: {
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
      CreateCatalogProductRequest: {
        type: "object",
        required: ["name"],
        properties: {
          name: { type: "string", minLength: 1 },
        },
      },
      AddCatalogVariantRequest: {
        type: "object",
        properties: {
          size: { type: "string", minLength: 1 },
          color: { type: "string", minLength: 1 },
          design: { type: "string", minLength: 1 },
          material: { type: "string", minLength: 1 },
        },
      },
      AddCatalogPresentationRequest: {
        type: "object",
        required: ["packagingType", "unitsPerPresentation", "soldOnlyComplete"],
        properties: {
          packagingType: catalogPackagingType,
          unitsPerPresentation: { type: "integer", minimum: 1 },
          soldOnlyComplete: { type: "boolean" },
        },
      },
      UpdateCatalogPresentationPricesRequest: {
        type: "object",
        properties: {
          sellingPriceCentavos: { type: "integer", minimum: 0 },
          costCentavos: { type: "integer", minimum: 0 },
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
        [listCatalogRoute.method]: createCatalogOperation(listCatalogRoute),
        [createCatalogProductRoute.method]: createCatalogOperation(createCatalogProductRoute),
      },
      [getCatalogProductRoute.path]: {
        [getCatalogProductRoute.method]: createCatalogOperation(getCatalogProductRoute, ["productId"]),
      },
      [addCatalogVariantRoute.path]: {
        [addCatalogVariantRoute.method]: createCatalogOperation(addCatalogVariantRoute, ["productId"]),
      },
      [addCatalogPresentationRoute.path]: {
        [addCatalogPresentationRoute.method]: createCatalogOperation(addCatalogPresentationRoute, [
          "variantId",
        ]),
      },
      [updateCatalogPresentationPricesRoute.path]: {
        [updateCatalogPresentationPricesRoute.method]: createCatalogOperation(
          updateCatalogPresentationPricesRoute,
          ["presentationId"],
        ),
      },
    },
    components: createComponents(),
  };
}

export const openApiDocument = createOpenApiDocument();
