import { extendZodWithOpenApi, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { CentavosSchema } from "@mrconfetti-core/db/conventions";
import { UnauthorizedResponseSchema } from "./private";

extendZodWithOpenApi(z);

const CatalogIdSchema = z.string().min(1);
const CatalogNonNegativeCentavosSchema = CentavosSchema.min(0);
const CatalogTimestampSchema = z.number().int().min(0);
const CatalogAttributeNameSchema = z.string().trim().min(1);
const CatalogAttributeValueSchema = z.string().trim().min(1);
const CatalogNullableAttributeValueSchema = CatalogAttributeValueSchema.nullable();
const uniqueAttributeIds = (items: ReadonlyArray<{ attributeId: string }>): boolean =>
  new Set(items.map((item) => item.attributeId)).size === items.length;

export const CatalogPackagingTypeSchema = z.enum(["closed_packaging", "loose_units"]);
export type CatalogPackagingType = z.infer<typeof CatalogPackagingTypeSchema>;

export const CatalogSalesPresentationSchema = z
  .object({
    id: CatalogIdSchema,
    variantId: CatalogIdSchema,
    packagingType: CatalogPackagingTypeSchema,
    unitsPerPresentation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
    soldOnlyComplete: z.boolean(),
    sellingPriceCentavos: CatalogNonNegativeCentavosSchema.nullable(),
    archivedAt: CatalogTimestampSchema.nullable(),
    createdAt: CatalogTimestampSchema,
    updatedAt: CatalogTimestampSchema,
  })
  .strict()
  .openapi("CatalogSalesPresentation");

export type CatalogSalesPresentation = z.infer<typeof CatalogSalesPresentationSchema>;

export const CatalogAdministrationPresentationSchema = CatalogSalesPresentationSchema.extend({
  costCentavos: CatalogNonNegativeCentavosSchema.nullable(),
})
  .strict()
  .openapi("CatalogAdministrationPresentation");

export type CatalogAdministrationPresentation = z.infer<
  typeof CatalogAdministrationPresentationSchema
>;

export const CatalogPresentationResponseSchema = z.union([
  CatalogAdministrationPresentationSchema,
  CatalogSalesPresentationSchema,
]);

export type CatalogPresentationResponse = z.infer<typeof CatalogPresentationResponseSchema>;

export const CatalogVariantAttributeSchema = z
  .object({
    id: CatalogIdSchema,
    name: z.string().min(1),
  })
  .strict()
  .openapi("CatalogVariantAttribute");

export type CatalogVariantAttribute = z.infer<typeof CatalogVariantAttributeSchema>;

export const CatalogVariantAttributeValueSchema = z
  .object({
    attributeId: CatalogIdSchema,
    name: z.string().min(1),
    value: z.string().min(1),
  })
  .strict()
  .openapi("CatalogVariantAttributeValue");

export type CatalogVariantAttributeValue = z.infer<typeof CatalogVariantAttributeValueSchema>;

export const CatalogTagRefSchema = z
  .object({
    id: CatalogIdSchema,
    name: z.string().min(1),
    archivedAt: CatalogTimestampSchema.nullable(),
  })
  .strict()
  .openapi("CatalogTagRef");

export type CatalogTagRef = z.infer<typeof CatalogTagRefSchema>;

export const CatalogCategoryRefSchema = CatalogTagRefSchema.extend({
  parent: CatalogTagRefSchema.nullable(),
})
  .strict()
  .openapi("CatalogCategoryRef");

export type CatalogCategoryRef = z.infer<typeof CatalogCategoryRefSchema>;

export const CatalogTagSchema = CatalogTagRefSchema.extend({
  productCount: z.number().int().min(0),
})
  .strict()
  .openapi("CatalogTag");

export type CatalogTag = z.infer<typeof CatalogTagSchema>;

export const CatalogCategorySchema = CatalogTagRefSchema.extend({
  parentId: CatalogIdSchema.nullable(),
  sortOrder: z.number().int().min(0),
  productCount: z.number().int().min(0),
})
  .strict()
  .openapi("CatalogCategory");

export type CatalogCategory = z.infer<typeof CatalogCategorySchema>;

export const CatalogTagListResponseSchema = z.array(CatalogTagSchema);

export type CatalogTagListResponse = z.infer<typeof CatalogTagListResponseSchema>;

export const CatalogCategoryListResponseSchema = z.array(CatalogCategorySchema);

export type CatalogCategoryListResponse = z.infer<typeof CatalogCategoryListResponseSchema>;

const variantBase = {
  id: CatalogIdSchema,
  productId: CatalogIdSchema,
  attributes: z.array(CatalogVariantAttributeValueSchema),
  archivedAt: CatalogTimestampSchema.nullable(),
  createdAt: CatalogTimestampSchema,
  updatedAt: CatalogTimestampSchema,
};

export const CatalogSalesVariantSchema = z
  .object({
    ...variantBase,
    presentations: z.array(CatalogSalesPresentationSchema),
  })
  .strict()
  .openapi("CatalogSalesVariant");

export type CatalogSalesVariant = z.infer<typeof CatalogSalesVariantSchema>;

export const CatalogAdministrationVariantSchema = z
  .object({
    ...variantBase,
    presentations: z.array(CatalogAdministrationPresentationSchema),
  })
  .strict()
  .openapi("CatalogAdministrationVariant");

export type CatalogAdministrationVariant = z.infer<typeof CatalogAdministrationVariantSchema>;

export const CatalogVariantResponseSchema = z.union([
  CatalogAdministrationVariantSchema,
  CatalogSalesVariantSchema,
]);

export type CatalogVariantResponse = z.infer<typeof CatalogVariantResponseSchema>;

const productBase = {
  id: CatalogIdSchema,
  name: z.string().min(1),
  variantAttributes: z.array(CatalogVariantAttributeSchema),
  category: CatalogCategoryRefSchema.nullable().optional(),
  tags: z.array(CatalogTagRefSchema).optional(),
  archivedAt: CatalogTimestampSchema.nullable(),
  createdAt: CatalogTimestampSchema,
  updatedAt: CatalogTimestampSchema,
};

export const CatalogSalesProductSchema = z
  .object({
    ...productBase,
    variants: z.array(CatalogSalesVariantSchema),
  })
  .strict()
  .openapi("CatalogSalesProduct");

export type CatalogSalesProduct = z.infer<typeof CatalogSalesProductSchema>;

export const CatalogAdministrationProductSchema = z
  .object({
    ...productBase,
    variants: z.array(CatalogAdministrationVariantSchema),
  })
  .strict()
  .openapi("CatalogAdministrationProduct");

export type CatalogAdministrationProduct = z.infer<typeof CatalogAdministrationProductSchema>;

export const CatalogProductResponseSchema = z.union([
  CatalogAdministrationProductSchema,
  CatalogSalesProductSchema,
]);

export type CatalogProductResponse = z.infer<typeof CatalogProductResponseSchema>;

export const CatalogProductListResponseSchema = z.array(CatalogProductResponseSchema);

export type CatalogProductListResponse = z.infer<typeof CatalogProductListResponseSchema>;

export const ListCatalogQuerySchema = z.object({
  query: z
    .string()
    .trim()
    .max(100)
    .describe("Case-insensitive match on the product name or attribute values of the same variant")
    .optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .describe("Include archived products, variants and presentations")
    .optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .describe("Maximum number of products to return")
    .optional(),
  after: CatalogIdSchema.describe(
    "Return products after this product id in listing order",
  ).optional(),
  categoryId: CatalogIdSchema.describe(
    "Filter products by category, including descendant categories",
  ).optional(),
  tagId: CatalogIdSchema.describe("Filter products by tag").optional(),
  uncategorized: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .describe("Filter products without a category")
    .optional(),
});

export type ListCatalogQuery = z.infer<typeof ListCatalogQuerySchema>;

export const ListClassificationQuerySchema = z.object({
  query: z
    .string()
    .trim()
    .max(100)
    .describe("Case-insensitive match on the classification name")
    .optional(),
  includeArchived: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .describe("Include archived records")
    .optional(),
});

export type ListClassificationQuery = z.infer<typeof ListClassificationQuerySchema>;

export const CatalogErrorResponseSchema = z
  .object({
    message: z.string(),
  })
  .openapi("CatalogErrorResponse");

export type CatalogErrorResponse = z.infer<typeof CatalogErrorResponseSchema>;

export const CatalogProductParamsSchema = z.object({ productId: CatalogIdSchema });
export const CatalogVariantParamsSchema = z.object({ variantId: CatalogIdSchema });
export const CatalogPresentationParamsSchema = z.object({ presentationId: CatalogIdSchema });
export const CatalogVariantAttributeParamsSchema = z.object({
  productId: CatalogIdSchema,
  attributeId: CatalogIdSchema,
});
export const CatalogCategoryParamsSchema = z.object({ categoryId: CatalogIdSchema });
export const CatalogTagParamsSchema = z.object({ tagId: CatalogIdSchema });

export const CreateCatalogProductAttributeBodySchema = z.object({
  name: CatalogAttributeNameSchema,
});

export type CreateCatalogProductAttributeBody = z.infer<
  typeof CreateCatalogProductAttributeBodySchema
>;

export const CreateCatalogProductVariantAttributeBodySchema = z.object({
  attributeName: CatalogAttributeNameSchema,
  value: CatalogAttributeValueSchema,
});

export type CreateCatalogProductVariantAttributeBody = z.infer<
  typeof CreateCatalogProductVariantAttributeBodySchema
>;

export const CreateCatalogProductVariantBodySchema = z.object({
  attributes: z.array(CreateCatalogProductVariantAttributeBodySchema).optional(),
});

export type CreateCatalogProductVariantBody = z.infer<
  typeof CreateCatalogProductVariantBodySchema
>;

export const AddCatalogVariantBodySchema = z.object({
  attributes: z
    .array(
      z.object({
        attributeId: CatalogIdSchema,
        value: CatalogAttributeValueSchema,
      }),
    )
    .refine(uniqueAttributeIds)
    .optional(),
});

export type AddCatalogVariantBody = z.infer<typeof AddCatalogVariantBodySchema>;

export const CreateCatalogProductBodySchema = z.object({
  name: z.string().trim().min(1),
  variantAttributes: z.array(CreateCatalogProductAttributeBodySchema).optional(),
  variants: z.array(CreateCatalogProductVariantBodySchema).optional(),
  categoryId: CatalogIdSchema.nullable().optional(),
  tagIds: z.array(CatalogIdSchema).optional(),
});

export type CreateCatalogProductBody = z.infer<typeof CreateCatalogProductBodySchema>;

export const CreateCatalogCategoryBodySchema = z.object({
  name: z.string().trim().min(1),
  parentId: CatalogIdSchema.nullable().optional(),
  sortOrder: z.number().int().min(0).optional(),
});

export type CreateCatalogCategoryBody = z.infer<typeof CreateCatalogCategoryBodySchema>;

export const UpdateCatalogCategoryBodySchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    parentId: CatalogIdSchema.nullable().optional(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.parentId !== undefined || value.sortOrder !== undefined,
  );

export type UpdateCatalogCategoryBody = z.infer<typeof UpdateCatalogCategoryBodySchema>;

export const CatalogTagBodySchema = z
  .object({
    name: z.string().trim().min(1),
  })
  .strict();

export type CatalogTagBody = z.infer<typeof CatalogTagBodySchema>;

export const AddCatalogVariantAttributeBodySchema = z.object({
  name: CatalogAttributeNameSchema,
});

export type AddCatalogVariantAttributeBody = z.infer<
  typeof AddCatalogVariantAttributeBodySchema
>;

export const RenameCatalogVariantAttributeBodySchema = z.object({
  name: CatalogAttributeNameSchema,
});

export type RenameCatalogVariantAttributeBody = z.infer<
  typeof RenameCatalogVariantAttributeBodySchema
>;

export const AddCatalogPresentationBodySchema = z.object({
  packagingType: CatalogPackagingTypeSchema,
  unitsPerPresentation: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
  soldOnlyComplete: z.boolean(),
});

export type AddCatalogPresentationBody = z.infer<typeof AddCatalogPresentationBodySchema>;

export const UpdateCatalogProductBodySchema = z
  .object({
    name: z.string().trim().min(1).optional(),
    categoryId: CatalogIdSchema.nullable().optional(),
    tagIds: z.array(CatalogIdSchema).optional(),
  })
  .refine(
    (value) =>
      value.name !== undefined || value.categoryId !== undefined || value.tagIds !== undefined,
  );

export type UpdateCatalogProductBody = z.infer<typeof UpdateCatalogProductBodySchema>;

export const UpdateCatalogVariantBodySchema = z.object({
  attributes: z
    .array(
      z.object({
        attributeId: CatalogIdSchema,
        value: CatalogNullableAttributeValueSchema,
      }),
    )
    .min(1)
    .refine(uniqueAttributeIds),
});

export type UpdateCatalogVariantBody = z.infer<typeof UpdateCatalogVariantBodySchema>;

export const UpdateCatalogPresentationBodySchema = z
  .object({
    packagingType: CatalogPackagingTypeSchema.optional(),
    unitsPerPresentation: z
      .number()
      .int()
      .min(1)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
    soldOnlyComplete: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.packagingType !== undefined ||
      value.unitsPerPresentation !== undefined ||
      value.soldOnlyComplete !== undefined,
  );

export type UpdateCatalogPresentationBody = z.infer<
  typeof UpdateCatalogPresentationBodySchema
>;

export const UpdateCatalogPresentationPricesBodySchema = z
  .object({
    sellingPriceCentavos: CatalogNonNegativeCentavosSchema.optional(),
    costCentavos: CatalogNonNegativeCentavosSchema.optional(),
  })
  .refine((value) => value.sellingPriceCentavos !== undefined || value.costCentavos !== undefined);

export type UpdateCatalogPresentationPricesBody = z.infer<
  typeof UpdateCatalogPresentationPricesBodySchema
>;

const jsonContent = <S extends z.ZodType>(schema: S) => ({
  content: {
    "application/json": {
      schema,
    },
  },
});

const errorResponse = (description: string) => ({
  description,
  ...jsonContent(CatalogErrorResponseSchema),
});

const unauthorizedResponse = () => ({
  description: "Authentication required",
  ...jsonContent(UnauthorizedResponseSchema),
});

const catalogResponses = {
  400: errorResponse("Invalid request"),
  401: unauthorizedResponse(),
  403: errorResponse("Permission denied"),
  404: errorResponse("Catalog record not found"),
  409: errorResponse("Catalog state conflict"),
  500: errorResponse("Internal server error"),
};

export const listCatalogRoute = {
  method: "get" as const,
  path: "/api/catalog/products" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    query: ListCatalogQuerySchema,
  },
  responses: {
    200: {
      description: "Catalog products for the caller projection",
      ...jsonContent(CatalogProductListResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ListCatalogRoute = typeof listCatalogRoute;

export const createCatalogProductRoute = {
  method: "post" as const,
  path: "/api/catalog/products" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(CreateCatalogProductBodySchema),
    },
  },
  responses: {
    201: {
      description: "Catalog product created",
      ...jsonContent(CatalogProductResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type CreateCatalogProductRoute = typeof createCatalogProductRoute;

export const getCatalogProductRoute = {
  method: "get" as const,
  path: "/api/catalog/products/{productId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogProductParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog product for the caller projection",
      ...jsonContent(CatalogProductResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type GetCatalogProductRoute = typeof getCatalogProductRoute;

export const addCatalogVariantRoute = {
  method: "post" as const,
  path: "/api/catalog/products/{productId}/variants" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogProductParamsSchema,
    body: {
      required: true,
      ...jsonContent(AddCatalogVariantBodySchema),
    },
  },
  responses: {
    201: {
      description: "Catalog variant created",
      ...jsonContent(CatalogVariantResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type AddCatalogVariantRoute = typeof addCatalogVariantRoute;

export const addCatalogVariantAttributeRoute = {
  method: "post" as const,
  path: "/api/catalog/products/{productId}/variant-attributes" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogProductParamsSchema,
    body: {
      required: true,
      ...jsonContent(AddCatalogVariantAttributeBodySchema),
    },
  },
  responses: {
    201: {
      description: "Catalog variant attribute created",
      ...jsonContent(CatalogVariantAttributeSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type AddCatalogVariantAttributeRoute = typeof addCatalogVariantAttributeRoute;

export const renameCatalogVariantAttributeRoute = {
  method: "patch" as const,
  path: "/api/catalog/products/{productId}/variant-attributes/{attributeId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogVariantAttributeParamsSchema,
    body: {
      required: true,
      ...jsonContent(RenameCatalogVariantAttributeBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog variant attribute renamed",
      ...jsonContent(CatalogVariantAttributeSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type RenameCatalogVariantAttributeRoute = typeof renameCatalogVariantAttributeRoute;

export const deleteCatalogVariantAttributeRoute = {
  method: "delete" as const,
  path: "/api/catalog/products/{productId}/variant-attributes/{attributeId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogVariantAttributeParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog variant attribute deleted",
      ...jsonContent(CatalogVariantAttributeSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type DeleteCatalogVariantAttributeRoute = typeof deleteCatalogVariantAttributeRoute;

export const addCatalogPresentationRoute = {
  method: "post" as const,
  path: "/api/catalog/variants/{variantId}/presentations" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogVariantParamsSchema,
    body: {
      required: true,
      ...jsonContent(AddCatalogPresentationBodySchema),
    },
  },
  responses: {
    201: {
      description: "Catalog presentation created",
      ...jsonContent(CatalogPresentationResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type AddCatalogPresentationRoute = typeof addCatalogPresentationRoute;

export const updateCatalogPresentationPricesRoute = {
  method: "patch" as const,
  path: "/api/catalog/presentations/{presentationId}/prices" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogPresentationParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCatalogPresentationPricesBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog presentation prices updated",
      ...jsonContent(CatalogPresentationResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UpdateCatalogPresentationPricesRoute = typeof updateCatalogPresentationPricesRoute;

export const updateCatalogProductRoute = {
  method: "patch" as const,
  path: "/api/catalog/products/{productId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogProductParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCatalogProductBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog product updated",
      ...jsonContent(CatalogProductResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UpdateCatalogProductRoute = typeof updateCatalogProductRoute;

export const updateCatalogVariantRoute = {
  method: "patch" as const,
  path: "/api/catalog/variants/{variantId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogVariantParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCatalogVariantBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog variant updated",
      ...jsonContent(CatalogVariantResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UpdateCatalogVariantRoute = typeof updateCatalogVariantRoute;

export const updateCatalogPresentationRoute = {
  method: "patch" as const,
  path: "/api/catalog/presentations/{presentationId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogPresentationParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCatalogPresentationBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog presentation updated",
      ...jsonContent(CatalogPresentationResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UpdateCatalogPresentationRoute = typeof updateCatalogPresentationRoute;

export const archiveCatalogProductRoute = {
  method: "post" as const,
  path: "/api/catalog/products/{productId}/archive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogProductParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog product archived",
      ...jsonContent(CatalogProductResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ArchiveCatalogProductRoute = typeof archiveCatalogProductRoute;

export const unarchiveCatalogProductRoute = {
  method: "post" as const,
  path: "/api/catalog/products/{productId}/unarchive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogProductParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog product unarchived",
      ...jsonContent(CatalogProductResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UnarchiveCatalogProductRoute = typeof unarchiveCatalogProductRoute;

export const archiveCatalogVariantRoute = {
  method: "post" as const,
  path: "/api/catalog/variants/{variantId}/archive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogVariantParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog variant archived",
      ...jsonContent(CatalogVariantResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ArchiveCatalogVariantRoute = typeof archiveCatalogVariantRoute;

export const unarchiveCatalogVariantRoute = {
  method: "post" as const,
  path: "/api/catalog/variants/{variantId}/unarchive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogVariantParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog variant unarchived",
      ...jsonContent(CatalogVariantResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UnarchiveCatalogVariantRoute = typeof unarchiveCatalogVariantRoute;

export const archiveCatalogPresentationRoute = {
  method: "post" as const,
  path: "/api/catalog/presentations/{presentationId}/archive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogPresentationParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog presentation archived",
      ...jsonContent(CatalogPresentationResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ArchiveCatalogPresentationRoute = typeof archiveCatalogPresentationRoute;

export const unarchiveCatalogPresentationRoute = {
  method: "post" as const,
  path: "/api/catalog/presentations/{presentationId}/unarchive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogPresentationParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog presentation unarchived",
      ...jsonContent(CatalogPresentationResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UnarchiveCatalogPresentationRoute = typeof unarchiveCatalogPresentationRoute;

export const listCategoriesRoute = {
  method: "get" as const,
  path: "/api/catalog/categories" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    query: ListClassificationQuerySchema,
  },
  responses: {
    200: {
      description: "Catalog categories",
      ...jsonContent(CatalogCategoryListResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ListCategoriesRoute = typeof listCategoriesRoute;

export const createCategoryRoute = {
  method: "post" as const,
  path: "/api/catalog/categories" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(CreateCatalogCategoryBodySchema),
    },
  },
  responses: {
    201: {
      description: "Catalog category created",
      ...jsonContent(CatalogCategorySchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type CreateCategoryRoute = typeof createCategoryRoute;

export const getCategoryRoute = {
  method: "get" as const,
  path: "/api/catalog/categories/{categoryId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogCategoryParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog category",
      ...jsonContent(CatalogCategorySchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type GetCategoryRoute = typeof getCategoryRoute;

export const updateCategoryRoute = {
  method: "patch" as const,
  path: "/api/catalog/categories/{categoryId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogCategoryParamsSchema,
    body: {
      required: true,
      ...jsonContent(UpdateCatalogCategoryBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog category updated",
      ...jsonContent(CatalogCategorySchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UpdateCategoryRoute = typeof updateCategoryRoute;

export const archiveCategoryRoute = {
  method: "post" as const,
  path: "/api/catalog/categories/{categoryId}/archive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogCategoryParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog category archived",
      ...jsonContent(CatalogCategorySchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ArchiveCategoryRoute = typeof archiveCategoryRoute;

export const unarchiveCategoryRoute = {
  method: "post" as const,
  path: "/api/catalog/categories/{categoryId}/unarchive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogCategoryParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog category unarchived",
      ...jsonContent(CatalogCategorySchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UnarchiveCategoryRoute = typeof unarchiveCategoryRoute;

export const listTagsRoute = {
  method: "get" as const,
  path: "/api/catalog/tags" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    query: ListClassificationQuerySchema,
  },
  responses: {
    200: {
      description: "Catalog tags",
      ...jsonContent(CatalogTagListResponseSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ListTagsRoute = typeof listTagsRoute;

export const createTagRoute = {
  method: "post" as const,
  path: "/api/catalog/tags" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      ...jsonContent(CatalogTagBodySchema),
    },
  },
  responses: {
    201: {
      description: "Catalog tag created",
      ...jsonContent(CatalogTagSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type CreateTagRoute = typeof createTagRoute;

export const updateTagRoute = {
  method: "patch" as const,
  path: "/api/catalog/tags/{tagId}" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogTagParamsSchema,
    body: {
      required: true,
      ...jsonContent(CatalogTagBodySchema),
    },
  },
  responses: {
    200: {
      description: "Catalog tag updated",
      ...jsonContent(CatalogTagSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UpdateTagRoute = typeof updateTagRoute;

export const archiveTagRoute = {
  method: "post" as const,
  path: "/api/catalog/tags/{tagId}/archive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogTagParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog tag archived",
      ...jsonContent(CatalogTagSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type ArchiveTagRoute = typeof archiveTagRoute;

export const unarchiveTagRoute = {
  method: "post" as const,
  path: "/api/catalog/tags/{tagId}/unarchive" as const,
  tags: ["Catalog"],
  security: [{ bearerAuth: [] }],
  request: {
    params: CatalogTagParamsSchema,
  },
  responses: {
    200: {
      description: "Catalog tag unarchived",
      ...jsonContent(CatalogTagSchema),
    },
    ...catalogResponses,
  },
} satisfies RouteConfig;

export type UnarchiveTagRoute = typeof unarchiveTagRoute;

export const classificationRoutes = {
  listCategories: listCategoriesRoute,
  createCategory: createCategoryRoute,
  getCategory: getCategoryRoute,
  updateCategory: updateCategoryRoute,
  archiveCategory: archiveCategoryRoute,
  unarchiveCategory: unarchiveCategoryRoute,
  listTags: listTagsRoute,
  createTag: createTagRoute,
  updateTag: updateTagRoute,
  archiveTag: archiveTagRoute,
  unarchiveTag: unarchiveTagRoute,
} as const;

export type ClassificationRoutes = typeof classificationRoutes;
