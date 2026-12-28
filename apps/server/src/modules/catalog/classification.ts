import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { classificationRoutes } from "@mrconfetti-core/api";
import type {
  CatalogCategoryView,
  CatalogTagView,
  CreateCategoryInput,
  CreateTagInput,
  ListClassificationInput,
  UpdateCategoryInput,
  UpdateTagInput,
} from "@mrconfetti-core/db/catalog/classification";

import { createStaffGuard, type StaffLookup } from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";
import { mapCatalogError } from "./errors";

export type CatalogCategoryLister = (
  input?: ListClassificationInput,
) => Promise<CatalogCategoryView[]>;
export type CatalogCategoryReader = (categoryId: string) => Promise<CatalogCategoryView | null>;
export type CatalogCategoryCreator = (input: CreateCategoryInput) => Promise<CatalogCategoryView>;
export type CatalogCategoryUpdater = (
  categoryId: string,
  input: UpdateCategoryInput,
) => Promise<CatalogCategoryView>;
export type CatalogCategoryArchiver = (categoryId: string) => Promise<CatalogCategoryView>;
export type CatalogCategoryUnarchiver = (categoryId: string) => Promise<CatalogCategoryView>;
export type CatalogTagLister = (input?: ListClassificationInput) => Promise<CatalogTagView[]>;
export type CatalogTagCreator = (input: CreateTagInput) => Promise<CatalogTagView>;
export type CatalogTagUpdater = (tagId: string, input: UpdateTagInput) => Promise<CatalogTagView>;
export type CatalogTagArchiver = (tagId: string) => Promise<CatalogTagView>;
export type CatalogTagUnarchiver = (tagId: string) => Promise<CatalogTagView>;

export type CatalogClassificationRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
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

export function registerCatalogClassificationRoutes(
  app: OpenAPIHono,
  dependencies: CatalogClassificationRouteDependencies,
) {
  const {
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
  } = dependencies;

  const guard = createStaffGuard({ getSession, getStaffMembership });
  const readGuard = guard("catalog:read");
  const manageGuard = guard("catalog:manage");


  app.openapi(
    createRoute({ ...classificationRoutes.listCategories, middleware: readGuard }),
    async (c) => {
      const query = c.req.valid("query");
      try {
        const categories = await listCategories({
          query: query.query,
          includeArchived: query.includeArchived,
        });
        return c.json(categories, 200);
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
    createRoute({ ...classificationRoutes.createCategory, middleware: manageGuard }),
    async (c) => {
      const body = c.req.valid("json");
      try {
        const category = await createCategory(body);
        return c.json(category, 201);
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
    createRoute({ ...classificationRoutes.getCategory, middleware: readGuard }),
    async (c) => {
      const { categoryId } = c.req.valid("param");
      try {
        const category = await getCategory(categoryId);
        if (category === null) {
          return c.json({ message: "Catalog category not found" }, 404);
        }
        return c.json(category, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...classificationRoutes.updateCategory, middleware: manageGuard }),
    async (c) => {
      const { categoryId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const category = await updateCategory(categoryId, body);
        return c.json(category, 200);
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
    createRoute({ ...classificationRoutes.archiveCategory, middleware: manageGuard }),
    async (c) => {
      const { categoryId } = c.req.valid("param");
      try {
        const category = await archiveCategory(categoryId);
        return c.json(category, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...classificationRoutes.unarchiveCategory, middleware: manageGuard }),
    async (c) => {
      const { categoryId } = c.req.valid("param");
      try {
        const category = await unarchiveCategory(categoryId);
        return c.json(category, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...classificationRoutes.listTags, middleware: readGuard }),
    async (c) => {
      const query = c.req.valid("query");
      try {
        const tags = await listTags({
          query: query.query,
          includeArchived: query.includeArchived,
        });
        return c.json(tags, 200);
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
    createRoute({ ...classificationRoutes.createTag, middleware: manageGuard }),
    async (c) => {
      const body = c.req.valid("json");
      try {
        const tag = await createTag(body);
        return c.json(tag, 201);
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
    createRoute({ ...classificationRoutes.updateTag, middleware: manageGuard }),
    async (c) => {
      const { tagId } = c.req.valid("param");
      const body = c.req.valid("json");
      try {
        const tag = await updateTag(tagId, body);
        return c.json(tag, 200);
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
    createRoute({ ...classificationRoutes.archiveTag, middleware: manageGuard }),
    async (c) => {
      const { tagId } = c.req.valid("param");
      try {
        const tag = await archiveTag(tagId);
        return c.json(tag, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  app.openapi(
    createRoute({ ...classificationRoutes.unarchiveTag, middleware: manageGuard }),
    async (c) => {
      const { tagId } = c.req.valid("param");
      try {
        const tag = await unarchiveTag(tagId);
        return c.json(tag, 200);
      } catch (error) {
        const mapped = mapCatalogError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );
}
