import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import {
  addCatalogPresentationRoute,
  addCatalogVariantAttributeRoute,
  addCatalogVariantRoute,
  archiveCatalogPresentationRoute,
  archiveCatalogProductRoute,
  archiveCatalogVariantRoute,
  createCatalogProductRoute,
  deleteCatalogVariantAttributeRoute,
  getCatalogProductRoute,
  listCatalogRoute,
  renameCatalogVariantAttributeRoute,
  unarchiveCatalogPresentationRoute,
  unarchiveCatalogProductRoute,
  unarchiveCatalogVariantRoute,
  updateCatalogPresentationPricesRoute,
  updateCatalogPresentationRoute,
  updateCatalogProductRoute,
  updateCatalogVariantRoute,
} from "@mrconfetti-core/api";
import {
  type AddPresentationInput,
  type AddVariantAttributeInput,
  type AddVariantInput,
  type AdministrationPresentationView,
  type ArchivePresentationInput,
  type ArchiveProductInput,
  type ArchiveVariantInput,
  type CatalogProjection,
  type CreateProductInput,
  type DeleteVariantAttributeInput,
  type ListCatalogInput,
  type ProductFor,
  type ProductView,
  type ProductWithVariantsView,
  type RenameVariantAttributeInput,
  type UnarchivePresentationInput,
  type UnarchiveProductInput,
  type UnarchiveVariantInput,
  type UpdatePresentationInput,
  type UpdatePresentationPricesInput,
  type UpdateProductInput,
  type UpdateVariantInput,
  type VariantAttributeView,
  type VariantView,
} from "@mrconfetti-core/db/catalog/catalog";

import {
  createStaffGuard,
  readStaffCapabilities,
  type StaffLookup,
} from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";
import {
  registerCatalogClassificationRoutes,
  type CatalogCategoryArchiver,
  type CatalogCategoryCreator,
  type CatalogCategoryLister,
  type CatalogCategoryReader,
  type CatalogCategoryUnarchiver,
  type CatalogCategoryUpdater,
  type CatalogTagArchiver,
  type CatalogTagCreator,
  type CatalogTagLister,
  type CatalogTagUnarchiver,
  type CatalogTagUpdater,
} from "./classification";
import { mapCatalogError } from "./errors";

export type {
  CatalogCategoryArchiver,
  CatalogCategoryCreator,
  CatalogCategoryLister,
  CatalogCategoryReader,
  CatalogCategoryUnarchiver,
  CatalogCategoryUpdater,
  CatalogTagArchiver,
  CatalogTagCreator,
  CatalogTagLister,
  CatalogTagUnarchiver,
  CatalogTagUpdater,
} from "./classification";

export type CatalogLister = (
  projection: CatalogProjection,
  input?: ListCatalogInput,
) => Promise<Array<ProductFor<CatalogProjection>>>;

export type CatalogProductReader = (
  productId: string,
  projection: CatalogProjection,
) => Promise<ProductFor<CatalogProjection> | null>;

export type CatalogProductCreator = (
  input: CreateProductInput,
) => Promise<ProductView | ProductWithVariantsView>;
export type CatalogVariantCreator = (input: AddVariantInput) => Promise<VariantView>;
export type CatalogVariantAttributeCreator = (
  input: AddVariantAttributeInput,
) => Promise<VariantAttributeView>;
export type CatalogVariantAttributeRenamer = (
  input: RenameVariantAttributeInput,
) => Promise<VariantAttributeView>;
export type CatalogVariantAttributeDeleter = (
  input: DeleteVariantAttributeInput,
) => Promise<VariantAttributeView>;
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
export type CatalogProductArchiver = (input: ArchiveProductInput) => Promise<ProductView>;
export type CatalogProductUnarchiver = (input: UnarchiveProductInput) => Promise<ProductView>;
export type CatalogVariantArchiver = (input: ArchiveVariantInput) => Promise<VariantView>;
export type CatalogVariantUnarchiver = (input: UnarchiveVariantInput) => Promise<VariantView>;
export type CatalogPresentationArchiver = (
  input: ArchivePresentationInput,
) => Promise<AdministrationPresentationView>;
export type CatalogPresentationUnarchiver = (
  input: UnarchivePresentationInput,
) => Promise<AdministrationPresentationView>;

export type CatalogRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
  listCatalog: CatalogLister;
  getProduct: CatalogProductReader;
  createProduct: CatalogProductCreator;
  addVariant: CatalogVariantCreator;
  addVariantAttribute: CatalogVariantAttributeCreator;
  renameVariantAttribute: CatalogVariantAttributeRenamer;
  deleteVariantAttribute: CatalogVariantAttributeDeleter;
  addPresentation: CatalogPresentationCreator;
  updatePresentationPrices: CatalogPresentationPriceUpdater;
  updateProduct: CatalogProductUpdater;
  updateVariant: CatalogVariantUpdater;
  updatePresentation: CatalogPresentationUpdater;
  archiveProduct: CatalogProductArchiver;
  unarchiveProduct: CatalogProductUnarchiver;
  archiveVariant: CatalogVariantArchiver;
  unarchiveVariant: CatalogVariantUnarchiver;
  archivePresentation: CatalogPresentationArchiver;
  unarchivePresentation: CatalogPresentationUnarchiver;
  listCategories: CatalogCategoryLister;
  getCategory: CatalogCategoryReader;
  createCategory: CatalogCategoryCreator;
  updateCategory: CatalogCategoryUpdater;
  archiveCategory: CatalogCategoryArchiver;
  unarchiveCategory: CatalogCategoryUnarchiver;
  listTags: CatalogTagLister;
  createTag: CatalogTagCreator;
  updateTag: CatalogTagUpdater;
  archiveTag: CatalogTagArchiver;
  unarchiveTag: CatalogTagUnarchiver;
};

const toSalesPresentation = (presentation: AdministrationPresentationView) => ({
  id: presentation.id,
  variantId: presentation.variantId,
  packagingType: presentation.packagingType,
  unitsPerPresentation: presentation.unitsPerPresentation,
  soldOnlyComplete: presentation.soldOnlyComplete,
  sellingPriceCentavos: presentation.sellingPriceCentavos,
  archivedAt: presentation.archivedAt,
  createdAt: presentation.createdAt,
  updatedAt: presentation.updatedAt,
});

export function registerCatalogRoutes(app: OpenAPIHono, dependencies: CatalogRouteDependencies) {
  const {
    getSession,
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
      const query = c.req.valid("query");
      try {
        const products = await listCatalog(projection, {
          query: query.query,
          includeArchived: query.includeArchived,
          limit: query.limit,
          after: query.after,
          categoryId: query.categoryId,
          tagId: query.tagId,
          uncategorized: query.uncategorized,
        });
        return c.json(products, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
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
      const { name, variantAttributes, variants, categoryId, tagIds } =
        c.req.valid("json");
      try {
        const product = await createProduct({
          name,
          ...(variantAttributes === undefined ? {} : { variantAttributes }),
          ...(variants === undefined ? {} : { variants }),
          ...(categoryId === undefined ? {} : { categoryId }),
          ...(tagIds === undefined ? {} : { tagIds }),
        });
        const createdVariants = "variants" in product ? product.variants : [];
        return c.json(
          {
            ...product,
            variants: createdVariants.map((variant) => ({ ...variant, presentations: [] })),
          },
          201,
        );
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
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
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...addCatalogVariantAttributeRoute, middleware: manageGuard }),
    async (c) => {
      const { productId } = c.req.valid("param");
      const { name } = c.req.valid("json");
      try {
        const attribute = await addVariantAttribute({ productId, name });
        return c.json(attribute, 201);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...renameCatalogVariantAttributeRoute, middleware: manageGuard }),
    async (c) => {
      const { productId, attributeId } = c.req.valid("param");
      const { name } = c.req.valid("json");
      try {
        const attribute = await renameVariantAttribute({ productId, attributeId, name });
        return c.json(attribute, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
    },
  );

  app.openapi(
    createRoute({ ...deleteCatalogVariantAttributeRoute, middleware: manageGuard }),
    async (c) => {
      const { productId, attributeId } = c.req.valid("param");
      try {
        const attribute = await deleteVariantAttribute({ productId, attributeId });
        return c.json(attribute, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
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
      const body = c.req.valid("json");
      try {
        await updateProduct({ productId, ...body });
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
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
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
    (result, c) => {
      if (!result.success) {
        return c.json({ message: "Invalid request" }, 400);
      }
      return undefined;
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
        return c.json(toSalesPresentation(presentation), 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...archiveCatalogProductRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { productId } = c.req.valid("param");
      try {
        await archiveProduct({ productId });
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
    createRoute({ ...unarchiveCatalogProductRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { productId } = c.req.valid("param");
      try {
        await unarchiveProduct({ productId });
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
    createRoute({ ...archiveCatalogVariantRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { variantId } = c.req.valid("param");
      try {
        const updated = await archiveVariant({ variantId });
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
    createRoute({ ...unarchiveCatalogVariantRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { variantId } = c.req.valid("param");
      try {
        const updated = await unarchiveVariant({ variantId });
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
    createRoute({ ...archiveCatalogPresentationRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { presentationId } = c.req.valid("param");
      try {
        const presentation = await archivePresentation({ presentationId });
        if (projection === "administration") {
          return c.json(presentation, 200);
        }
        return c.json(toSalesPresentation(presentation), 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...unarchiveCatalogPresentationRoute, middleware: manageGuard }),
    async (c) => {
      const projection = await projectionForCaller(c.req.raw.headers);
      if (projection === null) {
        return c.json({ message: "Permission denied" }, 403);
      }
      const { presentationId } = c.req.valid("param");
      try {
        const presentation = await unarchivePresentation({ presentationId });
        if (projection === "administration") {
          return c.json(presentation, 200);
        }
        return c.json(toSalesPresentation(presentation), 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  registerCatalogClassificationRoutes(app, {
    getSession,
    getStaffMembership,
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
}
