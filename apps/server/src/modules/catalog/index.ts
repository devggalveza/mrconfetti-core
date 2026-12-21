import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addCatalogPresentationRoute,
  addCatalogVariantRoute,
  createCatalogProductRoute,
  getCatalogProductRoute,
  listCatalogRoute,
  updateCatalogPresentationPricesRoute,
  updateCatalogPresentationRoute,
  updateCatalogProductRoute,
  updateCatalogVariantRoute,
} from "@mrconfetti-core/api";
import {
  isCatalogError,
  type AddPresentationInput,
  type AddVariantInput,
  type AdministrationPresentationView,
  type CatalogErrorCode,
  type CatalogProjection,
  type CreateProductInput,
  type ProductFor,
  type ProductView,
  type UpdatePresentationInput,
  type UpdatePresentationPricesInput,
  type UpdateProductInput,
  type UpdateVariantInput,
  type VariantView,
} from "@mrconfetti-core/db/catalog/catalog";

import {
  createStaffGuard,
  readStaffCapabilities,
  type StaffLookup,
} from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";

export type CatalogLister = (
  projection: CatalogProjection,
) => Promise<Array<ProductFor<CatalogProjection>>>;

export type CatalogProductReader = (
  productId: string,
  projection: CatalogProjection,
) => Promise<ProductFor<CatalogProjection> | null>;

export type CatalogProductCreator = (input: CreateProductInput) => Promise<ProductView>;
export type CatalogVariantCreator = (input: AddVariantInput) => Promise<VariantView>;
export type CatalogPresentationCreator = (
  input: AddPresentationInput,
) => Promise<AdministrationPresentationView>;
export type CatalogPresentationPriceUpdater = (
  input: UpdatePresentationPricesInput,
) => Promise<AdministrationPresentationView>;
export type CatalogProductUpdater = (input: UpdateProductInput) => Promise<ProductView>;
export type CatalogVariantUpdater = (input: UpdateVariantInput) => Promise<VariantView>;
export type CatalogPresentationUpdater = (
  input: UpdatePresentationInput,
) => Promise<AdministrationPresentationView>;

export type CatalogRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
  listCatalog: CatalogLister;
  getProduct: CatalogProductReader;
  createProduct: CatalogProductCreator;
  addVariant: CatalogVariantCreator;
  addPresentation: CatalogPresentationCreator;
  updatePresentationPrices: CatalogPresentationPriceUpdater;
  updateProduct: CatalogProductUpdater;
  updateVariant: CatalogVariantUpdater;
  updatePresentation: CatalogPresentationUpdater;
};

const ERROR_RESPONSES: Record<
  CatalogErrorCode,
  { status: 400 | 404 | 409 | 500; message: string }
> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  PRODUCT_NOT_FOUND: { status: 404, message: "Catalog product not found" },
  VARIANT_NOT_FOUND: { status: 404, message: "Catalog variant not found" },
  PRESENTATION_NOT_FOUND: { status: 404, message: "Catalog presentation not found" },
  DUPLICATE_VARIANT: {
    status: 409,
    message: "Catalog variant combination already exists for product",
  },
  DUPLICATE_PRESENTATION: {
    status: 409,
    message: "Catalog presentation combination already exists for variant",
  },
  PRESENTATION_HAS_STOCK_MOVEMENTS: {
    status: 409,
    message: "Catalog presentation with stock movements cannot change packaging or units",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

function mapCatalogError(error: unknown): {
  status: 400 | 404 | 409 | 500;
  message: string;
} {
  if (isCatalogError(error)) {
    const mapped = ERROR_RESPONSES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}

export function registerCatalogRoutes(app: OpenAPIHono, dependencies: CatalogRouteDependencies) {
  const {
    getSession,
    getStaffMembership,
    listCatalog,
    getProduct,
    createProduct,
    addVariant,
    addPresentation,
    updatePresentationPrices,
    updateProduct,
    updateVariant,
    updatePresentation,
  } = dependencies;

  const guard = createStaffGuard({ getSession, getStaffMembership });
  const readGuard = guard("catalog:read");
  const manageGuard = guard("catalog:manage");

  const projectionForCaller = async (headers: Headers): Promise<CatalogProjection | null> => {
    const capabilities = await readStaffCapabilities(
      { getSession, getStaffMembership },
      headers,
    );
    if (capabilities === null) {
      return null;
    }
    return capabilities.has("costs:read") ? "administration" : "sales";
  };

  app.openapi(
    createRoute({ ...listCatalogRoute, middleware: readGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      try {
        const products = await listCatalog(projection);
        return c.json(products, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...getCatalogProductRoute, middleware: readGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { productId } = c.req.valid("param");
      try {
        const product = await getProduct(productId, projection);
        if (product === null) {
          return c.json({ message: "Catalog product not found" }, 404);
        }
        return c.json(product, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...createCatalogProductRoute, middleware: manageGuard }),
    async (c) => {
      const { name } = c.req.valid("json");
      try {
        const product = await createProduct({ name });
        return c.json({ ...product, variants: [] }, 201);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...addCatalogVariantRoute, middleware: manageGuard }),
    async (c) => {
      const { productId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const variant = await addVariant({ productId, ...body });
        return c.json({ ...variant, presentations: [] }, 201);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...addCatalogPresentationRoute, middleware: manageGuard }),
    async (c) => {
      const { variantId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const presentation = await addPresentation({ variantId, ...body });
        return c.json(presentation, 201);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...updateCatalogPresentationPricesRoute, middleware: manageGuard }),
    async (c) => {
      const { presentationId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const presentation = await updatePresentationPrices({ presentationId, ...body });
        return c.json(presentation, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...updateCatalogProductRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { productId } = c.req.valid("param");
      const { name } = c.req.valid("json");
      try {
        await updateProduct({ productId, name });
        const product = await getProduct(productId, projection);
        if (product === null) {
          return c.json({ message: "Catalog product not found" }, 404);
        }
        return c.json(product, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...updateCatalogVariantRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { variantId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const updated = await updateVariant({ variantId, ...body });
        const product = await getProduct(updated.productId, projection);
        const variant = product?.variants.find((entry) => entry.id === variantId);
        if (variant === undefined) {
          return c.json({ message: "Catalog variant not found" }, 404);
        }
        return c.json(variant, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...updateCatalogPresentationRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { presentationId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const presentation = await updatePresentation({ presentationId, ...body });
        if (projection === "administration") {
          return c.json(presentation, 200);
        }
        return c.json(
          {
            id: presentation.id,
            variantId: presentation.variantId,
            packagingType: presentation.packagingType,
            unitsPerPresentation: presentation.unitsPerPresentation,
            soldOnlyComplete: presentation.soldOnlyComplete,
            sellingPriceCentavos: presentation.sellingPriceCentavos,
            createdAt: presentation.createdAt,
            updatedAt: presentation.updatedAt,
          },
          200,
        );
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );
}
