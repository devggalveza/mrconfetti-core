import {
  CatalogCategoryListResponseSchema,
  CatalogCategorySchema,
  CatalogErrorResponseSchema,
  CatalogTagBodySchema,
  CatalogTagListResponseSchema,
  CatalogTagSchema,
  CreateCatalogCategoryBodySchema,
  ListClassificationQuerySchema,
  UpdateCatalogCategoryBodySchema,
  type CatalogCategory,
  type CatalogCategoryListResponse,
  type CatalogCategoryRef,
  type CatalogTag,
  type CatalogTagBody,
  type CatalogTagListResponse,
  type CatalogTagRef,
  type CreateCatalogCategoryBody,
  type UpdateCatalogCategoryBody,
} from "@mrconfetti-core/api";
import {
  queryOptions,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from "@tanstack/react-query";
import { useCallback } from "react";
import { openTimedRequest, API_BASE } from "./server-api";

export {
  CatalogCategorySchema,
  CatalogTagBodySchema,
  CatalogTagSchema,
  CreateCatalogCategoryBodySchema,
  ListClassificationQuerySchema,
  UpdateCatalogCategoryBodySchema,
};
export type {
  CatalogCategory,
  CatalogCategoryRef,
  CatalogTag,
  CatalogTagBody,
  CatalogTagRef,
  CreateCatalogCategoryBody,
  UpdateCatalogCategoryBody,
};

export type ClassificationFailure =
  | { kind: "forbidden" }
  | { kind: "unauthenticated" }
  | { kind: "invalid"; message: string | null }
  | { kind: "conflict"; message: string | null }
  | { kind: "not-found"; message: string | null }
  | { kind: "unavailable" };

export type ClassificationResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: ClassificationFailure };

export type ClassificationFilters = {
  query?: string;
  includeArchived?: boolean;
};

export type ClassificationTarget = "category" | "tag";

type Parseable<T> = {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function readErrorMessage(text: string): string | null {
  try {
    const payload: unknown = JSON.parse(text);
    const parsed = CatalogErrorResponseSchema.safeParse(payload);
    return parsed.success ? parsed.data.message : null;
  } catch {
    return null;
  }
}

async function classificationRequest<T>(
  base: string,
  path: string,
  options: {
    method: "GET" | "POST" | "PATCH";
    body?: unknown;
    schema: Parseable<T>;
    expectedStatus: number;
  },
): Promise<ClassificationResult<T>> {
  try {
    const response = await openTimedRequest(`${base}${path}`, {
      method: options.method,
      credentials: "include",
      cache: options.method === "GET" ? "no-store" : undefined,
      redirect: "error",
      headers: options.body === undefined ? undefined : JSON_HEADERS,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
    if (response.status === 401) {
      response.close();
      return { ok: false, failure: { kind: "unauthenticated" } };
    }
    if (response.status === 403) {
      response.close();
      return { ok: false, failure: { kind: "forbidden" } };
    }
    if (response.status === 404) {
      return {
        ok: false,
        failure: { kind: "not-found", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status === 409) {
      return {
        ok: false,
        failure: { kind: "conflict", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status === 400) {
      return {
        ok: false,
        failure: { kind: "invalid", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status !== options.expectedStatus) {
      response.close();
      return { ok: false, failure: { kind: "unavailable" } };
    }
    const payload: unknown = JSON.parse(await response.text());
    const parsed = options.schema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, failure: { kind: "unavailable" } };
    }
    return { ok: true, data: parsed.data };
  } catch {
    return { ok: false, failure: { kind: "unavailable" } };
  }
}

function listPath(resource: "categories" | "tags", filters: ClassificationFilters): string {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query !== undefined && query.length > 0) {
    params.set("query", query);
  }
  if (filters.includeArchived === true) {
    params.set("includeArchived", "true");
  }
  const search = params.toString();
  return search.length > 0
    ? `/api/catalog/${resource}?${search}`
    : `/api/catalog/${resource}`;
}

export function listClassificationCategories(
  base: string,
  filters: ClassificationFilters = {},
) {
  return classificationRequest<CatalogCategoryListResponse>(
    base,
    listPath("categories", filters),
    {
      method: "GET",
      schema: CatalogCategoryListResponseSchema,
      expectedStatus: 200,
    },
  );
}

export function listClassificationTags(base: string, filters: ClassificationFilters = {}) {
  return classificationRequest<CatalogTagListResponse>(base, listPath("tags", filters), {
    method: "GET",
    schema: CatalogTagListResponseSchema,
    expectedStatus: 200,
  });
}

export function getClassificationCategory(base: string, categoryId: string) {
  return classificationRequest<CatalogCategory>(
    base,
    `/api/catalog/categories/${encodeURIComponent(categoryId)}`,
    { method: "GET", schema: CatalogCategorySchema, expectedStatus: 200 },
  );
}

export function createClassificationCategory(
  base: string,
  body: CreateCatalogCategoryBody,
) {
  return classificationRequest<CatalogCategory>(base, "/api/catalog/categories", {
    method: "POST",
    body,
    schema: CatalogCategorySchema,
    expectedStatus: 201,
  });
}

export function updateClassificationCategory(
  base: string,
  categoryId: string,
  body: UpdateCatalogCategoryBody,
) {
  return classificationRequest<CatalogCategory>(
    base,
    `/api/catalog/categories/${encodeURIComponent(categoryId)}`,
    { method: "PATCH", body, schema: CatalogCategorySchema, expectedStatus: 200 },
  );
}

export function archiveClassificationCategory(base: string, categoryId: string) {
  return classificationRequest<CatalogCategory>(
    base,
    `/api/catalog/categories/${encodeURIComponent(categoryId)}/archive`,
    { method: "POST", schema: CatalogCategorySchema, expectedStatus: 200 },
  );
}

export function unarchiveClassificationCategory(base: string, categoryId: string) {
  return classificationRequest<CatalogCategory>(
    base,
    `/api/catalog/categories/${encodeURIComponent(categoryId)}/unarchive`,
    { method: "POST", schema: CatalogCategorySchema, expectedStatus: 200 },
  );
}

export function createClassificationTag(base: string, body: CatalogTagBody) {
  return classificationRequest<CatalogTag>(base, "/api/catalog/tags", {
    method: "POST",
    body,
    schema: CatalogTagSchema,
    expectedStatus: 201,
  });
}

export function updateClassificationTag(base: string, tagId: string, body: CatalogTagBody) {
  return classificationRequest<CatalogTag>(
    base,
    `/api/catalog/tags/${encodeURIComponent(tagId)}`,
    { method: "PATCH", body, schema: CatalogTagSchema, expectedStatus: 200 },
  );
}

export function archiveClassificationTag(base: string, tagId: string) {
  return classificationRequest<CatalogTag>(
    base,
    `/api/catalog/tags/${encodeURIComponent(tagId)}/archive`,
    { method: "POST", schema: CatalogTagSchema, expectedStatus: 200 },
  );
}

export function unarchiveClassificationTag(base: string, tagId: string) {
  return classificationRequest<CatalogTag>(
    base,
    `/api/catalog/tags/${encodeURIComponent(tagId)}/unarchive`,
    { method: "POST", schema: CatalogTagSchema, expectedStatus: 200 },
  );
}

export function setClassificationArchived(
  base: string,
  variables: { target: ClassificationTarget; archived: boolean; id: string },
): Promise<ClassificationResult<CatalogCategory | CatalogTag>> {
  if (variables.target === "category") {
    return variables.archived
      ? unarchiveClassificationCategory(base, variables.id)
      : archiveClassificationCategory(base, variables.id);
  }
  return variables.archived
    ? unarchiveClassificationTag(base, variables.id)
    : archiveClassificationTag(base, variables.id);
}

function normalizeClassificationFilters(
  filters: ClassificationFilters = {},
): { query: string | null; includeArchived: boolean } {
  const query = filters.query?.trim() ?? "";
  return {
    query: query.length > 0 ? query : null,
    includeArchived: filters.includeArchived === true,
  };
}

export const classificationQueryKeys = {
  all: () => ["catalog", "classification"] as const,
  categories: (filters: ClassificationFilters = {}) =>
    [
      "catalog",
      "classification",
      "categories",
      normalizeClassificationFilters(filters),
    ] as const,
  tags: (filters: ClassificationFilters = {}) =>
    ["catalog", "classification", "tags", normalizeClassificationFilters(filters)] as const,
};

export class ClassificationQueryError extends Error {
  readonly failure: ClassificationFailure;

  constructor(failure: ClassificationFailure) {
    super(failure.kind);
    this.name = "ClassificationQueryError";
    this.failure = failure;
  }
}

export class ClassificationMutationError extends Error {
  readonly failure: ClassificationFailure;

  constructor(failure: ClassificationFailure) {
    super(failure.kind);
    this.name = "ClassificationMutationError";
    this.failure = failure;
  }
}

export function classificationQueryFailure(error: unknown): ClassificationFailure {
  if (error instanceof ClassificationQueryError) {
    return error.failure;
  }
  return { kind: "unavailable" };
}

const inFlightQueries = new WeakMap<QueryClient, Map<string, Promise<unknown>>>();

function inFlightFor(client: QueryClient): Map<string, Promise<unknown>> {
  const existing = inFlightQueries.get(client);
  if (existing) {
    return existing;
  }
  const created = new Map<string, Promise<unknown>>();
  inFlightQueries.set(client, created);
  return created;
}

function shareInFlight<T>(
  client: QueryClient | undefined,
  queryKey: readonly unknown[],
  start: () => Promise<T>,
): Promise<T> {
  if (!client || client.getQueryData(queryKey) !== undefined) {
    return start();
  }
  const key = JSON.stringify(queryKey);
  const inFlight = inFlightFor(client);
  const existing = inFlight.get(key);
  if (existing) {
    return existing as Promise<T>;
  }
  let promise: Promise<T>;
  promise = start().finally(() => {
    if (inFlight.get(key) === promise) {
      inFlight.delete(key);
    }
  });
  inFlight.set(key, promise);
  return promise;
}

export function classificationMutationFailure(error: unknown): ClassificationFailure {
  if (error instanceof ClassificationMutationError) {
    return error.failure;
  }
  return { kind: "unavailable" };
}

export function classificationCategoriesQueryOptions(
  filters: ClassificationFilters = {},
  client?: QueryClient,
) {
  const queryKey = classificationQueryKeys.categories(filters);
  return queryOptions({
    queryKey,
    queryFn: () =>
      shareInFlight(client, queryKey, async (): Promise<CatalogCategoryListResponse> => {
        if (!API_BASE) {
          throw new ClassificationQueryError({ kind: "unavailable" });
        }
        const result = await listClassificationCategories(API_BASE, filters);
        if (!result.ok) {
          throw new ClassificationQueryError(result.failure);
        }
        return result.data;
      }),
  });
}

export function classificationCategoryQueryOptions(categoryId: string, client?: QueryClient) {
  const queryKey = ["catalog", "classification", "category", categoryId] as const;
  return queryOptions({
    queryKey,
    queryFn: () =>
      shareInFlight(client, queryKey, async (): Promise<CatalogCategory> => {
        if (!API_BASE) {
          throw new ClassificationQueryError({ kind: "unavailable" });
        }
        const result = await getClassificationCategory(API_BASE, categoryId);
        if (!result.ok) {
          throw new ClassificationQueryError(result.failure);
        }
        return result.data;
      }),
  });
}

export function classificationTagsQueryOptions(
  filters: ClassificationFilters = {},
  client?: QueryClient,
) {
  const queryKey = classificationQueryKeys.tags(filters);
  return queryOptions({
    queryKey,
    queryFn: () =>
      shareInFlight(client, queryKey, async (): Promise<CatalogTagListResponse> => {
        if (!API_BASE) {
          throw new ClassificationQueryError({ kind: "unavailable" });
        }
        const result = await listClassificationTags(API_BASE, filters);
        if (!result.ok) {
          throw new ClassificationQueryError(result.failure);
        }
        return result.data;
      }),
  });
}

export async function invalidateClassificationQueries(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: ["catalog"] });
}

export function useClassificationMutation<TData, TVariables>(
  request: (base: string, variables: TVariables) => Promise<ClassificationResult<TData>>,
) {
  const queryClient = useQueryClient();
  return useMutation<TData, ClassificationMutationError, TVariables>({
    mutationFn: async (variables) => {
      if (!API_BASE) {
        throw new ClassificationMutationError({ kind: "unavailable" });
      }
      const result = await request(API_BASE, variables);
      if (!result.ok) {
        throw new ClassificationMutationError(result.failure);
      }
      return result.data;
    },
    onSuccess: async () => {
      await invalidateClassificationQueries(queryClient);
    },
    retry: false,
    networkMode: "always",
    gcTime: 0,
  });
}

const createTagByName = (base: string, name: string) =>
  createClassificationTag(base, { name: name.trim() });

export function useClassification(includeArchived = false) {
  const queryClient = useQueryClient();
  const filters = { includeArchived };
  const categoriesQuery = useQuery(classificationCategoriesQueryOptions(filters, queryClient));
  const tagsQuery = useQuery(classificationTagsQueryOptions(filters, queryClient));
  const createTagMutation = useClassificationMutation(createTagByName);
  const createTagAsync = createTagMutation.mutateAsync;
  const createTag = useCallback(
    (name: string): Promise<CatalogTag> => createTagAsync(name),
    [createTagAsync],
  );
  return {
    categories: categoriesQuery.data ?? [],
    tags: tagsQuery.data ?? [],
    isLoading: categoriesQuery.isLoading || tagsQuery.isLoading,
    isError: categoriesQuery.isError || tagsQuery.isError,
    createTag,
  };
}
