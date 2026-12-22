import { extendZodWithOpenApi, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { UnauthorizedResponseSchema } from "./private";

extendZodWithOpenApi(z);

const MAX_EPOCH_MS = 8_640_000_000_000_000;

const CustomerIdSchema = z.string().min(1);
const CustomerTimestampSchema = z.number().int().min(0).max(MAX_EPOCH_MS);
const CustomerNameSchema = z.string().trim().min(1).max(200);
const CustomerPhoneSchema = z.string().trim().min(1).max(40);
const CustomerNitSchema = z.string().trim().min(1).max(30);
const AddressLineSchema = z.string().trim().min(1).max(300);
const MunicipioSchema = z.string().trim().min(1).max(100);
const DepartamentoSchema = z.string().trim().min(1).max(100);
const ReferenceSchema = z.string().trim().min(1).max(300);

export const CustomerTypeSchema = z.enum(["individual", "business"]);
export type CustomerType = z.infer<typeof CustomerTypeSchema>;

export const CustomerTaxIdTypeSchema = z.enum(["nit", "consumidor_final"]);
export type CustomerTaxIdType = z.infer<typeof CustomerTaxIdTypeSchema>;

export const CustomerResponseSchema = z
  .object({
    id: CustomerIdSchema,
    type: CustomerTypeSchema,
    name: z.string().min(1).max(200),
    phone: z.string().min(1).max(40).nullable(),
    taxIdType: CustomerTaxIdTypeSchema,
    taxId: z.string().min(1).max(30).nullable(),
    archivedAt: CustomerTimestampSchema.nullable(),
    createdAt: CustomerTimestampSchema,
    updatedAt: CustomerTimestampSchema,
  })
  .strict()
  .openapi("CustomerResponse");

export type CustomerResponse = z.infer<typeof CustomerResponseSchema>;

export const CustomerAddressResponseSchema = z
  .object({
    id: CustomerIdSchema,
    customerId: CustomerIdSchema,
    addressLine: z.string().min(1).max(300),
    municipio: z.string().min(1).max(100).nullable(),
    departamento: z.string().min(1).max(100).nullable(),
    reference: z.string().min(1).max(300).nullable(),
    archivedAt: CustomerTimestampSchema.nullable(),
    createdAt: CustomerTimestampSchema,
    updatedAt: CustomerTimestampSchema,
  })
  .strict()
  .openapi("CustomerAddressResponse");

export type CustomerAddressResponse = z.infer<typeof CustomerAddressResponseSchema>;

export const CustomerDetailResponseSchema = CustomerResponseSchema.extend({
  addresses: z.array(CustomerAddressResponseSchema),
})
  .strict()
  .openapi("CustomerDetailResponse");

export type CustomerDetailResponse = z.infer<typeof CustomerDetailResponseSchema>;

export const CustomerListResponseSchema = z.array(CustomerResponseSchema);

export type CustomerListResponse = z.infer<typeof CustomerListResponseSchema>;

export const CustomerErrorResponseSchema = z
  .object({
    message: z.string(),
  })
  .openapi("CustomerErrorResponse");

export type CustomerErrorResponse = z.infer<typeof CustomerErrorResponseSchema>;

export const CustomerParamsSchema = z.object({
  customerId: CustomerIdSchema,
});

export const CustomerAddressParamsSchema = z.object({
  customerId: CustomerIdSchema,
  addressId: CustomerIdSchema,
});

export const CreateCustomerBodySchema = z.discriminatedUnion("taxIdType", [
  z.object({
    type: CustomerTypeSchema,
    name: CustomerNameSchema,
    phone: CustomerPhoneSchema.nullable().optional(),
    taxIdType: z.literal("nit"),
    taxId: CustomerNitSchema,
  }),
  z.object({
    type: CustomerTypeSchema,
    name: CustomerNameSchema,
    phone: CustomerPhoneSchema.nullable().optional(),
    taxIdType: z.literal("consumidor_final"),
    taxId: z.null().optional(),
  }),
]);

export type CreateCustomerBody = z.infer<typeof CreateCustomerBodySchema>;

export const UpdateCustomerBodySchema = z
  .object({
    type: CustomerTypeSchema.optional(),
    name: CustomerNameSchema.optional(),
    phone: CustomerPhoneSchema.nullable().optional(),
    taxIdType: CustomerTaxIdTypeSchema.optional(),
    taxId: CustomerNitSchema.nullable().optional(),
  })
  .refine(
    (value) =>
      value.type !== undefined ||
      value.name !== undefined ||
      value.phone !== undefined ||
      value.taxIdType !== undefined ||
      value.taxId !== undefined,
  );

export type UpdateCustomerBody = z.infer<typeof UpdateCustomerBodySchema>;

export const AddCustomerAddressBodySchema = z.object({
  addressLine: AddressLineSchema,
  municipio: MunicipioSchema.nullable().optional(),
  departamento: DepartamentoSchema.nullable().optional(),
  reference: ReferenceSchema.nullable().optional(),
});

export type AddCustomerAddressBody = z.infer<typeof AddCustomerAddressBodySchema>;

export const UpdateCustomerAddressBodySchema = z
  .object({
    addressLine: AddressLineSchema.optional(),
    municipio: MunicipioSchema.nullable().optional(),
    departamento: DepartamentoSchema.nullable().optional(),
    reference: ReferenceSchema.nullable().optional(),
  })
  .refine(
    (value) =>
      value.addressLine !== undefined ||
      value.municipio !== undefined ||
      value.departamento !== undefined ||
      value.reference !== undefined,
  );

export type UpdateCustomerAddressBody = z.infer<typeof UpdateCustomerAddressBodySchema>;

export const ListCustomersQuerySchema = z.object({
  query: z.string().trim().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .optional(),
});

export type ListCustomersQuery = z.infer<typeof ListCustomersQuerySchema>;

const jsonContent = <S extends z.ZodType>(schema: S) => ({
  content: {
    "application/json": {
      schema,
    },
  },
});

const errorResponse = (description: string) => ({
  description,
  ...jsonContent(CustomerErrorResponseSchema),
});

const unauthorizedResponse = () => ({
  description: "Authentication required",
  ...jsonContent(UnauthorizedResponseSchema),
});

const customerResponses = {
  400: errorResponse("Invalid request"),
  401: unauthorizedResponse(),
  403: errorResponse("Permission denied"),
  404: errorResponse("Customer record not found"),
  409: errorResponse("Customer state conflict"),
  500: errorResponse("Internal server error"),
};

export const listCustomersRoute = {
  method: "get" as const,
  path: "/api/customers" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    query: ListCustomersQuerySchema,
  },
  responses: {
    200: {
      description: "Customers matching the bounded query",
      ...jsonContent(CustomerListResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type ListCustomersRoute = typeof listCustomersRoute;

export const createCustomerRoute = {
  method: "post" as const,
  path: "/api/customers" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(CreateCustomerBodySchema),
    },
  },
  responses: {
    201: {
      description: "Customer created",
      ...jsonContent(CustomerDetailResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type CreateCustomerRoute = typeof createCustomerRoute;

export const getCustomerRoute = {
  method: "get" as const,
  path: "/api/customers/{customerId}" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerParamsSchema,
  },
  responses: {
    200: {
      description: "Customer with delivery addresses",
      ...jsonContent(CustomerDetailResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type GetCustomerRoute = typeof getCustomerRoute;

export const updateCustomerRoute = {
  method: "patch" as const,
  path: "/api/customers/{customerId}" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCustomerBodySchema),
    },
  },
  responses: {
    200: {
      description: "Customer updated",
      ...jsonContent(CustomerDetailResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type UpdateCustomerRoute = typeof updateCustomerRoute;

export const archiveCustomerRoute = {
  method: "post" as const,
  path: "/api/customers/{customerId}/archive" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerParamsSchema,
  },
  responses: {
    200: {
      description: "Customer archived",
      ...jsonContent(CustomerDetailResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type ArchiveCustomerRoute = typeof archiveCustomerRoute;

export const unarchiveCustomerRoute = {
  method: "post" as const,
  path: "/api/customers/{customerId}/unarchive" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerParamsSchema,
  },
  responses: {
    200: {
      description: "Customer unarchived",
      ...jsonContent(CustomerDetailResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type UnarchiveCustomerRoute = typeof unarchiveCustomerRoute;

export const addCustomerAddressRoute = {
  method: "post" as const,
  path: "/api/customers/{customerId}/addresses" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerParamsSchema,
    body: {
      required: true,
      ...jsonContent(AddCustomerAddressBodySchema),
    },
  },
  responses: {
    201: {
      description: "Customer delivery address created",
      ...jsonContent(CustomerAddressResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type AddCustomerAddressRoute = typeof addCustomerAddressRoute;

export const updateCustomerAddressRoute = {
  method: "patch" as const,
  path: "/api/customers/{customerId}/addresses/{addressId}" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerAddressParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCustomerAddressBodySchema),
    },
  },
  responses: {
    200: {
      description: "Customer delivery address updated",
      ...jsonContent(CustomerAddressResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type UpdateCustomerAddressRoute = typeof updateCustomerAddressRoute;

export const archiveCustomerAddressRoute = {
  method: "post" as const,
  path: "/api/customers/{customerId}/addresses/{addressId}/archive" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerAddressParamsSchema,
  },
  responses: {
    200: {
      description: "Customer delivery address archived",
      ...jsonContent(CustomerAddressResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type ArchiveCustomerAddressRoute = typeof archiveCustomerAddressRoute;

export const unarchiveCustomerAddressRoute = {
  method: "post" as const,
  path: "/api/customers/{customerId}/addresses/{addressId}/unarchive" as const,
  tags: ["Customers"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CustomerAddressParamsSchema,
  },
  responses: {
    200: {
      description: "Customer delivery address unarchived",
      ...jsonContent(CustomerAddressResponseSchema),
    },
    ...customerResponses,
  },
} satisfies RouteConfig;

export type UnarchiveCustomerAddressRoute = typeof unarchiveCustomerAddressRoute;
