import type { Page, Route } from "@playwright/test";

export type MockProfile = {
  userId?: string;
  roles: string[];
  capabilities: string[];
};

export type MockTag = {
  id: string;
  name: string;
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
};

export type MockCategory = {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
};

type MockPresentation = {
  id: string;
  variantId: string;
  packagingType: "closed_packaging" | "loose_units";
  unitsPerPresentation: number;
  soldOnlyComplete: boolean;
  sellingPriceCentavos: number | null;
  costCentavos: number | null;
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
};

export type MockVariantAttribute = {
  id: string;
  name: string;
};

export type MockVariantAttributeEntry = {
  attributeId: string;
  value: string;
};

export type MockVariant = {
  id: string;
  productId: string;
  attributes: MockVariantAttributeEntry[];
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  presentations: MockPresentation[];
};

export type MockProduct = {
  id: string;
  name: string;
  variantAttributes: MockVariantAttribute[];
  categoryId?: string | null;
  tagIds?: string[];
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  variants: MockVariant[];
};

export type MockCatalogFailure =
  | number
  | null
  | { status: number; message?: string; apply?: boolean };

export type MockCatalogSequence = {
  listFailures?: MockCatalogFailure[];
  getFailures?: MockCatalogFailure[];
  createFailures?: MockCatalogFailure[];
  variantFailures?: MockCatalogFailure[];
  attributeFailures?: MockCatalogFailure[];
  attributeRenameFailures?: MockCatalogFailure[];
  attributeDeleteFailures?: MockCatalogFailure[];
  presentationFailures?: MockCatalogFailure[];
  pricesFailures?: MockCatalogFailure[];
  productUpdateFailures?: MockCatalogFailure[];
  variantUpdateFailures?: MockCatalogFailure[];
  presentationUpdateFailures?: MockCatalogFailure[];
  archiveFailures?: MockCatalogFailure[];
  unarchiveFailures?: MockCatalogFailure[];
};

export type MockCatalogOptions = {
  profile: MockProfile;
  products?: MockProduct[];
  categories?: MockCategory[];
  tags?: MockTag[];
  failures?: MockCatalogSequence;
  classificationFailures?: {
    categories?: MockCatalogFailure[];
    tags?: MockCatalogFailure[];
  };
  rejectProductName?: string;
  staffFailures?: number[];
  sessionGate?: Promise<void>;
  stallCreate?: boolean;
  listGates?: (Promise<void> | undefined)[];
  productGetGates?: (Promise<void> | undefined)[];
  presentationsWithStockMovements?: string[];
};

export type CatalogFetchLogEntry = {
  url: string;
  method: string;
  credentials?: RequestCredentials;
  body?: string;
};

declare global {
  interface Window {
    __catalogFetchLog?: CatalogFetchLogEntry[];
  }
}

export function createSeedCatalog(): MockProduct[] {
  return [
    {
      id: "product-1",
      name: "Globo metálico",
      categoryId: null,
      tagIds: [],
      variantAttributes: [
        { id: "attribute-1", name: "Talla" },
        { id: "attribute-2", name: "Color" },
        { id: "attribute-3", name: "Diseño" },
        { id: "attribute-4", name: "Material" },
      ],
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
      variants: [
        {
          id: "variant-1",
          productId: "product-1",
          attributes: [
            { attributeId: "attribute-1", value: "#5" },
            { attributeId: "attribute-2", value: "Rojo" },
            { attributeId: "attribute-3", value: "Liso" },
            { attributeId: "attribute-4", value: "Látex" },
          ],
          archivedAt: null,
          createdAt: 1100,
          updatedAt: 1100,
          presentations: [
            {
              id: "presentation-1",
              variantId: "variant-1",
              packagingType: "closed_packaging",
              unitsPerPresentation: 100,
              soldOnlyComplete: false,
              sellingPriceCentavos: 500,
              costCentavos: 300,
              archivedAt: null,
              createdAt: 1200,
              updatedAt: 1300,
            },
          ],
        },
      ],
    },
  ];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function corsHeaders(route: Route) {
  return {
    "Access-Control-Allow-Origin": route.request().headers().origin ?? "http://localhost:3002",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
  };
}

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    headers: { ...corsHeaders(route), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function readBody(route: Route): Record<string, unknown> {
  const raw = route.request().postData();
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function trimmedText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
}

function idText(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function normalizeAttributeName(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function foldSearchText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function searchWords(query: string): string[] {
  return foldSearchText(query).split(/\s+/).filter(Boolean);
}

function matchesWords(name: string, values: string[], words: string[]): boolean {
  const text = foldSearchText([name, ...values].filter(Boolean).join(" "));
  return words.every((word) => text.includes(word));
}

function attributesForVariant(product: MockProduct, variant: MockVariant) {
  const valuesByAttribute = new Map(
    variant.attributes.map((entry) => [entry.attributeId, entry.value] as const),
  );
  return product.variantAttributes.flatMap((attribute) => {
    const value = valuesByAttribute.get(attribute.id);
    return value === undefined
      ? []
      : [{ attributeId: attribute.id, name: attribute.name, value }];
  });
}

function combinationKey(entries: ReadonlyArray<{ attributeId: string; value: string }>): string {
  return JSON.stringify(
    [...entries]
      .sort((first, second) =>
        first.attributeId < second.attributeId
          ? -1
          : first.attributeId > second.attributeId
            ? 1
            : 0,
      )
      .map((entry) => [entry.attributeId, entry.value]),
  );
}

function projectPresentation(presentation: MockPresentation, includeCost: boolean) {
  const base = {
    id: presentation.id,
    variantId: presentation.variantId,
    packagingType: presentation.packagingType,
    unitsPerPresentation: presentation.unitsPerPresentation,
    soldOnlyComplete: presentation.soldOnlyComplete,
    sellingPriceCentavos: presentation.sellingPriceCentavos,
    archivedAt: presentation.archivedAt ?? null,
    createdAt: presentation.createdAt,
    updatedAt: presentation.updatedAt,
  };
  return includeCost ? { ...base, costCentavos: presentation.costCentavos } : base;
}

function projectVariant(product: MockProduct, variant: MockVariant, includeCost: boolean) {
  return {
    id: variant.id,
    productId: variant.productId,
    attributes: attributesForVariant(product, variant),
    archivedAt: variant.archivedAt ?? null,
    createdAt: variant.createdAt,
    updatedAt: variant.updatedAt,
    presentations: variant.presentations.map((item) => projectPresentation(item, includeCost)),
  };
}

function projectTagRef(tag: MockTag) {
  return {
    id: tag.id,
    name: tag.name,
    archivedAt: tag.archivedAt ?? null,
  };
}

function projectCategoryRef(category: MockCategory, categories: MockCategory[]) {
  const parent = category.parentId === null
    ? null
    : categories.find((item) => item.id === category.parentId) ?? null;
  return {
    ...projectTagRef(category),
    parent: parent === null ? null : projectTagRef(parent),
  };
}

function activeProductCountForCategory(
  categoryId: string,
  categories: MockCategory[],
  products: MockProduct[],
): number {
  const descendantIds = new Set<string>([categoryId]);
  for (const category of categories) {
    if (category.parentId === categoryId) {
      descendantIds.add(category.id);
    }
  }
  return products.filter(
    (product) =>
      (product.archivedAt ?? null) === null &&
      product.categoryId !== null &&
      product.categoryId !== undefined &&
      descendantIds.has(product.categoryId),
  ).length;
}

function activeProductCountForTag(tagId: string, products: MockProduct[]): number {
  return products.filter(
    (product) =>
      (product.archivedAt ?? null) === null && (product.tagIds ?? []).includes(tagId),
  ).length;
}

function projectCategory(
  category: MockCategory,
  categories: MockCategory[],
  products: MockProduct[],
) {
  return {
    id: category.id,
    name: category.name,
    archivedAt: category.archivedAt ?? null,
    parentId: category.parentId,
    sortOrder: category.sortOrder,
    productCount: activeProductCountForCategory(category.id, categories, products),
  };
}

function projectTag(tag: MockTag, products: MockProduct[]) {
  return {
    ...projectTagRef(tag),
    productCount: activeProductCountForTag(tag.id, products),
  };
}

function projectProduct(
  product: MockProduct,
  includeCost: boolean,
  categories: MockCategory[] = [],
  tags: MockTag[] = [],
) {
  const category = product.categoryId === null || product.categoryId === undefined
    ? null
    : categories.find((item) => item.id === product.categoryId);
  const projectedCategory = category === undefined || category === null
    ? null
    : projectCategoryRef(category, categories);
  const projectedTags = (product.tagIds ?? []).flatMap((tagId) => {
    const tag = tags.find((item) => item.id === tagId);
    return tag === undefined ? [] : [projectTagRef(tag)];
  });
  return {
    id: product.id,
    name: product.name,
    variantAttributes: product.variantAttributes.map(({ id, name }) => ({ id, name })),
    category: projectedCategory,
    tags: projectedTags,
    archivedAt: product.archivedAt ?? null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    variants: product.variants.map((item) => projectVariant(product, item, includeCost)),
  };
}

function projectProductForListing(
  product: MockProduct,
  includeCost: boolean,
  includeArchived: boolean,
  categories: MockCategory[],
  tags: MockTag[],
) {
  const projected = projectProduct(product, includeCost, categories, tags);
  if (includeArchived) {
    return projected;
  }
  return {
    ...projected,
    variants: projected.variants
      .filter((variant) => variant.archivedAt === null)
      .map((variant) => ({
        ...variant,
        presentations: variant.presentations.filter(
          (presentation) => presentation.archivedAt === null,
        ),
      })),
  };
}

function nextFailure(sequence: MockCatalogFailure[] | undefined): MockCatalogFailure {
  if (!sequence || sequence.length === 0) {
    return null;
  }
  return sequence.shift() ?? null;
}

function defaultErrorMessage(status: number): string {
  if (status === 400) {
    return "Invalid request";
  }
  if (status === 401) {
    return "Authentication required";
  }
  if (status === 403) {
    return "Permission denied";
  }
  if (status === 404) {
    return "Catalog record not found";
  }
  if (status === 409) {
    return "Conflict";
  }
  return "Temporary failure";
}

function statusOf(failure: Exclude<MockCatalogFailure, null>): number {
  return typeof failure === "number" ? failure : failure.status;
}

function failureMessage(failure: Exclude<MockCatalogFailure, null>): string {
  return typeof failure === "number"
    ? defaultErrorMessage(failure)
    : (failure.message ?? defaultErrorMessage(failure.status));
}

function appliesOnFailure(failure: Exclude<MockCatalogFailure, null>): boolean {
  return typeof failure === "object" && failure.apply === true;
}

async function fulfillFailure(route: Route, failure: Exclude<MockCatalogFailure, null>) {
  await fulfillJson(route, statusOf(failure), { message: failureMessage(failure) });
}

export async function openCatalogApi(page: Page, options: MockCatalogOptions) {
  const products = options.products ?? createSeedCatalog();
  const categories = options.categories ?? [];
  const tags = options.tags ?? [];
  const classificationFailures = {
    categories: [...(options.classificationFailures?.categories ?? [])],
    tags: [...(options.classificationFailures?.tags ?? [])],
  };
  const failures: Required<MockCatalogSequence> = {
    listFailures: [...(options.failures?.listFailures ?? [])],
    getFailures: [...(options.failures?.getFailures ?? [])],
    createFailures: [...(options.failures?.createFailures ?? [])],
    variantFailures: [...(options.failures?.variantFailures ?? [])],
    attributeFailures: [...(options.failures?.attributeFailures ?? [])],
    attributeRenameFailures: [...(options.failures?.attributeRenameFailures ?? [])],
    attributeDeleteFailures: [...(options.failures?.attributeDeleteFailures ?? [])],
    presentationFailures: [...(options.failures?.presentationFailures ?? [])],
    pricesFailures: [...(options.failures?.pricesFailures ?? [])],
    productUpdateFailures: [...(options.failures?.productUpdateFailures ?? [])],
    variantUpdateFailures: [...(options.failures?.variantUpdateFailures ?? [])],
    presentationUpdateFailures: [...(options.failures?.presentationUpdateFailures ?? [])],
    archiveFailures: [...(options.failures?.archiveFailures ?? [])],
    unarchiveFailures: [...(options.failures?.unarchiveFailures ?? [])],
  };
  const presentationsWithStockMovements = new Set(
    options.presentationsWithStockMovements ?? [],
  );
  const profile = {
    userId: options.profile.userId ?? "user-1",
    roles: options.profile.roles,
    capabilities: options.profile.capabilities,
  };
  const includeCost = profile.capabilities.includes("costs:read");
  const staffFailures = [...(options.staffFailures ?? [])];
  const listGates = [...(options.listGates ?? [])];
  const productGetGates = [...(options.productGetGates ?? [])];
  let sequence = products.length + 10;

  function findCategory(categoryId: string) {
    return categories.find((item) => item.id === categoryId);
  }

  function findTag(tagId: string) {
    return tags.find((item) => item.id === tagId);
  }

  function normalizeName(value: string): string {
    return value
      .trim()
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase();
  }

  function hasCategoryChildren(categoryId: string): boolean {
    return categories.some((item) => item.parentId === categoryId);
  }

  function matchesClassificationName(name: string, query: string): boolean {
    const words = searchWords(query);
    if (words.length === 0) {
      return true;
    }
    const text = foldSearchText(name);
    return words.every((word) => text.includes(word));
  }

  type ClassificationFields =
    | { ok: true; categoryId?: string | null; tagIds?: string[] }
    | { ok: false; status: number; message: string };

  function parseClassificationFields(body: Record<string, unknown>): ClassificationFields {
    let categoryId: string | null | undefined;
    let tagIds: string[] | undefined;
    if ("categoryId" in body) {
      const raw = body.categoryId;
      if (raw === null) {
        categoryId = null;
      } else if (typeof raw === "string" && raw.length > 0) {
        const category = findCategory(raw);
        if (category === undefined) {
          return { ok: false, status: 404, message: "Catalog category not found" };
        }
        if ((category.archivedAt ?? null) !== null) {
          return { ok: false, status: 409, message: "Catalog category is archived" };
        }
        categoryId = raw;
      } else {
        return { ok: false, status: 400, message: "Invalid request" };
      }
    }
    if ("tagIds" in body) {
      const raw = body.tagIds;
      if (!Array.isArray(raw)) {
        return { ok: false, status: 400, message: "Invalid request" };
      }
      const seen = new Set<string>();
      const next: string[] = [];
      for (const item of raw) {
        if (typeof item !== "string" || item.length === 0 || seen.has(item)) {
          return { ok: false, status: 400, message: "Invalid request" };
        }
        seen.add(item);
        const tag = findTag(item);
        if (tag === undefined) {
          return { ok: false, status: 404, message: "Catalog tag not found" };
        }
        if ((tag.archivedAt ?? null) !== null) {
          return { ok: false, status: 409, message: "Catalog tag is archived" };
        }
        next.push(item);
      }
      tagIds = next;
    }
    return { ok: true, categoryId, tagIds };
  }

  function findPresentationRecord(presentationId: string) {
    for (const product of products) {
      for (const variant of product.variants) {
        for (const presentation of variant.presentations) {
          if (presentation.id === presentationId) {
            return { product, variant, presentation };
          }
        }
      }
    }
    return null;
  }

  await page.addInitScript((stallCreate: boolean) => {
    const originalFetch = window.fetch.bind(window);
    window.__catalogFetchLog = [];
    const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      window.__catalogFetchLog?.push({
        url,
        method,
        credentials: init?.credentials,
        body: typeof init?.body === "string" ? init.body : undefined,
      });
      if (stallCreate && url.endsWith("/api/catalog/products") && method === "POST") {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('{"id":"product-stalled"'));
            init?.signal?.addEventListener("abort", () => {
              controller.error(new DOMException("Aborted", "AbortError"));
            });
          },
        });
        return Promise.resolve(
          new Response(stream, { status: 201, headers: { "content-type": "application/json" } }),
        );
      }
      return originalFetch(input, init);
    };
    window.fetch = Object.assign(wrappedFetch, { preconnect: window.fetch.preconnect });
  }, options.stallCreate ?? false);

  await page.route("*://*/api/**", async (route) => {
    if (route.request().method() === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders(route) });
      return;
    }
    const url = new URL(route.request().url());
    const path = url.pathname;
    const method = route.request().method();

    if (path === "/api/auth/get-session") {
      if (options.sessionGate) {
        await options.sessionGate;
      }
      await fulfillJson(route, 200, {
        user: { id: "user-1", email: "member@example.test", emailVerified: true, name: "Persona" },
        session: { id: "session-1" },
      });
      return;
    }

    if (path === "/api/staff/me") {
      const failure = nextFailure(staffFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, profile);
      return;
    }

    if (!path.startsWith("/api/catalog/")) {
      await fulfillJson(route, 404, { message: "Not found" });
      return;
    }

    if (method === "GET") {
      if (!profile.capabilities.includes("catalog:read")) {
        await fulfillJson(route, 403, { message: "Permission denied" });
        return;
      }
    } else if (!profile.capabilities.includes("catalog:manage")) {
      await fulfillJson(route, 403, { message: "Permission denied" });
      return;
    }

    if (path === "/api/catalog/categories" && method === "GET") {
      const failure = nextFailure(classificationFailures.categories);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const rawQuery = url.searchParams.get("query") ?? "";
      const query = rawQuery.trim();
      const includeArchivedRaw = url.searchParams.get("includeArchived");
      if (
        query.length > 100 ||
        (includeArchivedRaw !== null &&
          includeArchivedRaw !== "true" &&
          includeArchivedRaw !== "false")
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const includeArchived = includeArchivedRaw === "true";
      const visible = categories.filter(
        (item) =>
          (includeArchived || (item.archivedAt ?? null) === null) &&
          matchesClassificationName(item.name, query),
      );
      const visibleIds = new Set(visible.map((item) => item.id));
      const compare = (first: MockCategory, second: MockCategory) =>
        first.sortOrder - second.sortOrder ||
        normalizeName(first.name).localeCompare(normalizeName(second.name)) ||
        first.createdAt - second.createdAt ||
        first.id.localeCompare(second.id);
      const roots = visible
        .filter((item) => item.parentId === null || !visibleIds.has(item.parentId))
        .sort(compare);
      const ordered: MockCategory[] = [];
      for (const root of roots) {
        ordered.push(root);
        ordered.push(
          ...visible
            .filter((item) => item.parentId === root.id)
            .sort(compare),
        );
      }
      await fulfillJson(
        route,
        200,
        ordered.map((item) => projectCategory(item, categories, products)),
      );
      return;
    }

    if (path === "/api/catalog/categories" && method === "POST") {
      const body = readBody(route);
      const name = trimmedText(body.name);
      if (name === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      let parentId: string | null = null;
      if (body.parentId !== undefined && body.parentId !== null) {
        const rawParentId = idText(body.parentId);
        if (rawParentId === null) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const parent = findCategory(rawParentId);
        if (parent === undefined) {
          await fulfillJson(route, 404, { message: "Catalog category not found" });
          return;
        }
        if ((parent.archivedAt ?? null) !== null) {
          await fulfillJson(route, 409, { message: "Catalog category is archived" });
          return;
        }
        if (parent.parentId !== null) {
          await fulfillJson(route, 400, {
            message: "Catalog category parent would exceed two levels or create a cycle",
          });
          return;
        }
        parentId = rawParentId;
      }
      let sortOrder = 0;
      if (body.sortOrder !== undefined) {
        if (
          typeof body.sortOrder !== "number" ||
          !Number.isInteger(body.sortOrder) ||
          body.sortOrder < 0
        ) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        sortOrder = body.sortOrder;
      }
      const normalized = normalizeName(name);
      const duplicate = categories.some(
        (item) =>
          item.parentId === parentId && normalizeName(item.name) === normalized,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog category name already exists among its siblings",
        });
        return;
      }
      sequence += 1;
      const category: MockCategory = {
        id: `category-${sequence}`,
        name,
        parentId,
        sortOrder,
        archivedAt: null,
        createdAt: 2800 + sequence,
        updatedAt: 2800 + sequence,
      };
      categories.push(category);
      await fulfillJson(
        route,
        201,
        projectCategory(category, categories, products),
      );
      return;
    }

    const categoryArchiveMatch =
      /^\/api\/catalog\/categories\/([^/]+)\/(archive|unarchive)$/.exec(path);
    if (categoryArchiveMatch && method === "POST") {
      const category = findCategory(decodeURIComponent(categoryArchiveMatch[1] ?? ""));
      if (category === undefined) {
        await fulfillJson(route, 404, { message: "Catalog category not found" });
        return;
      }
      const action = categoryArchiveMatch[2];
      if (action === "archive") {
        if ((category.archivedAt ?? null) === null) {
          if (hasCategoryChildren(category.id)) {
            await fulfillJson(route, 409, {
              message: "Catalog category with children cannot be archived",
            });
            return;
          }
          const activeProduct = products.some(
            (product) =>
              (product.archivedAt ?? null) === null &&
              (product.categoryId ?? null) === category.id,
          );
          if (activeProduct) {
            await fulfillJson(route, 409, {
              message: "Catalog category with active products cannot be archived",
            });
            return;
          }
          sequence += 1;
          category.archivedAt = 2900 + sequence;
          category.updatedAt = 2900 + sequence;
        }
      } else if ((category.archivedAt ?? null) !== null) {
        sequence += 1;
        category.archivedAt = null;
        category.updatedAt = 2910 + sequence;
      }
      await fulfillJson(
        route,
        200,
        projectCategory(category, categories, products),
      );
      return;
    }

    const categoryMatch = /^\/api\/catalog\/categories\/([^/]+)$/.exec(path);
    if (categoryMatch && method === "GET") {
      const category = findCategory(decodeURIComponent(categoryMatch[1] ?? ""));
      if (category === undefined) {
        await fulfillJson(route, 404, { message: "Catalog category not found" });
        return;
      }
      await fulfillJson(route, 200, projectCategory(category, categories, products));
      return;
    }

    if (categoryMatch && method === "PATCH") {
      const body = readBody(route);
      if (
        body.name === undefined &&
        body.parentId === undefined &&
        body.sortOrder === undefined
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const category = findCategory(decodeURIComponent(categoryMatch[1] ?? ""));
      if (category === undefined) {
        await fulfillJson(route, 404, { message: "Catalog category not found" });
        return;
      }
      if ((category.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog category is archived" });
        return;
      }
      let nextName = category.name;
      if (body.name !== undefined) {
        const name = trimmedText(body.name);
        if (name === null) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        nextName = name;
      }
      let nextParentId = category.parentId;
      if (body.parentId !== undefined) {
        if (body.parentId === null) {
          nextParentId = null;
        } else {
          const rawParentId = idText(body.parentId);
          if (rawParentId === null) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          if (rawParentId === category.id) {
            await fulfillJson(route, 400, {
              message: "Catalog category parent would exceed two levels or create a cycle",
            });
            return;
          }
          const parent = findCategory(rawParentId);
          if (parent === undefined) {
            await fulfillJson(route, 404, { message: "Catalog category not found" });
            return;
          }
          if ((parent.archivedAt ?? null) !== null) {
            await fulfillJson(route, 409, { message: "Catalog category is archived" });
            return;
          }
          if (parent.parentId !== null || hasCategoryChildren(category.id)) {
            await fulfillJson(route, 400, {
              message: "Catalog category parent would exceed two levels or create a cycle",
            });
            return;
          }
          nextParentId = rawParentId;
        }
      }
      let nextSortOrder = category.sortOrder;
      if (body.sortOrder !== undefined) {
        if (
          typeof body.sortOrder !== "number" ||
          !Number.isInteger(body.sortOrder) ||
          body.sortOrder < 0
        ) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        nextSortOrder = body.sortOrder;
      }
      const normalized = normalizeName(nextName);
      const duplicate = categories.some(
        (item) =>
          item.id !== category.id &&
          item.parentId === nextParentId &&
          normalizeName(item.name) === normalized,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog category name already exists among its siblings",
        });
        return;
      }
      category.name = nextName;
      category.parentId = nextParentId;
      category.sortOrder = nextSortOrder;
      category.updatedAt = 2950;
      await fulfillJson(route, 200, projectCategory(category, categories, products));
      return;
    }

    if (path === "/api/catalog/tags" && method === "GET") {
      const failure = nextFailure(classificationFailures.tags);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const rawQuery = url.searchParams.get("query") ?? "";
      const query = rawQuery.trim();
      const includeArchivedRaw = url.searchParams.get("includeArchived");
      if (
        query.length > 100 ||
        (includeArchivedRaw !== null &&
          includeArchivedRaw !== "true" &&
          includeArchivedRaw !== "false")
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const includeArchived = includeArchivedRaw === "true";
      const visible = tags
        .filter(
          (item) =>
            (includeArchived || (item.archivedAt ?? null) === null) &&
            matchesClassificationName(item.name, query),
        )
        .sort(
          (first, second) =>
            normalizeName(first.name).localeCompare(normalizeName(second.name)) ||
            first.createdAt - second.createdAt ||
            first.id.localeCompare(second.id),
        );
      await fulfillJson(
        route,
        200,
        visible.map((item) => projectTag(item, products)),
      );
      return;
    }

    if (path === "/api/catalog/tags" && method === "POST") {
      const body = readBody(route);
      const name = trimmedText(body.name);
      if (name === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const normalized = normalizeName(name);
      if (tags.some((item) => normalizeName(item.name) === normalized)) {
        await fulfillJson(route, 409, {
          message: "Catalog tag name already exists",
        });
        return;
      }
      sequence += 1;
      const tag: MockTag = {
        id: `tag-${sequence}`,
        name,
        archivedAt: null,
        createdAt: 2800 + sequence,
        updatedAt: 2800 + sequence,
      };
      tags.push(tag);
      await fulfillJson(route, 201, projectTag(tag, products));
      return;
    }

    const tagArchiveMatch =
      /^\/api\/catalog\/tags\/([^/]+)\/(archive|unarchive)$/.exec(path);
    if (tagArchiveMatch && method === "POST") {
      const tag = findTag(decodeURIComponent(tagArchiveMatch[1] ?? ""));
      if (tag === undefined) {
        await fulfillJson(route, 404, { message: "Catalog tag not found" });
        return;
      }
      if (tagArchiveMatch[2] === "archive") {
        if ((tag.archivedAt ?? null) === null) {
          sequence += 1;
          tag.archivedAt = 2920 + sequence;
          tag.updatedAt = 2920 + sequence;
        }
      } else if ((tag.archivedAt ?? null) !== null) {
        sequence += 1;
        tag.archivedAt = null;
        tag.updatedAt = 2930 + sequence;
      }
      await fulfillJson(route, 200, projectTag(tag, products));
      return;
    }

    const tagMatch = /^\/api\/catalog\/tags\/([^/]+)$/.exec(path);
    if (tagMatch && method === "PATCH") {
      const body = readBody(route);
      const name = trimmedText(body.name);
      if (name === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const tag = findTag(decodeURIComponent(tagMatch[1] ?? ""));
      if (tag === undefined) {
        await fulfillJson(route, 404, { message: "Catalog tag not found" });
        return;
      }
      if ((tag.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog tag is archived" });
        return;
      }
      const normalized = normalizeName(name);
      if (
        tags.some(
          (item) => item.id !== tag.id && normalizeName(item.name) === normalized,
        )
      ) {
        await fulfillJson(route, 409, {
          message: "Catalog tag name already exists",
        });
        return;
      }
      tag.name = name;
      tag.updatedAt = 2960;
      await fulfillJson(route, 200, projectTag(tag, products));
      return;
    }

    if (path === "/api/catalog/products" && method === "GET") {
      const failure = nextFailure(failures.listFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const rawQuery = url.searchParams.get("query") ?? "";
      const query = rawQuery.trim();
      const includeArchivedRaw = url.searchParams.get("includeArchived");
      const limitRaw = url.searchParams.get("limit");
      const after = url.searchParams.get("after");
      const categoryIdRaw = url.searchParams.get("categoryId");
      const tagIdRaw = url.searchParams.get("tagId");
      const uncategorizedRaw = url.searchParams.get("uncategorized");
      if (
        query.length > 100 ||
        (includeArchivedRaw !== null &&
          includeArchivedRaw !== "true" &&
          includeArchivedRaw !== "false") ||
        (after !== null && after.length === 0) ||
        (categoryIdRaw !== null && categoryIdRaw.length === 0) ||
        (tagIdRaw !== null && tagIdRaw.length === 0) ||
        (uncategorizedRaw !== null &&
          uncategorizedRaw !== "true" &&
          uncategorizedRaw !== "false")
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      let limit: number | null = null;
      if (limitRaw !== null) {
        if (!/^\d+$/.test(limitRaw)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        limit = Number(limitRaw);
        if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
      }
      const includeArchived = includeArchivedRaw === "true";
      const uncategorized = uncategorizedRaw === "true";
      const allowedCategoryIds =
        categoryIdRaw === null
          ? null
          : new Set<string>([
              categoryIdRaw,
              ...categories
                .filter((item) => item.parentId === categoryIdRaw)
                .map((item) => item.id),
            ]);
      const sorted = [...products].sort((first, second) => {
        if (first.createdAt !== second.createdAt) {
          return first.createdAt - second.createdAt;
        }
        return first.id.localeCompare(second.id);
      });
      let candidates = sorted;
      if (after !== null) {
        const anchorIndex = sorted.findIndex((item) => item.id === after);
        if (anchorIndex === -1) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        candidates = sorted.slice(anchorIndex + 1);
      }
      const words = searchWords(query);
      const filtered = candidates.filter((item) => {
        if (!includeArchived && (item.archivedAt ?? null) !== null) {
          return false;
        }
        if (uncategorized && (item.categoryId ?? null) !== null) {
          return false;
        }
        if (
          allowedCategoryIds !== null &&
          ((item.categoryId ?? null) === null ||
            !allowedCategoryIds.has(item.categoryId as string))
        ) {
          return false;
        }
        if (tagIdRaw !== null && !(item.tagIds ?? []).includes(tagIdRaw)) {
          return false;
        }
        if (words.length === 0) {
          return true;
        }
        if (matchesWords(item.name, [], words)) {
          return true;
        }
        return item.variants.some((variant) => {
          if (!includeArchived && (variant.archivedAt ?? null) !== null) {
            return false;
          }
          return matchesWords(
            item.name,
            variant.attributes.map((entry) => entry.value),
            words,
          );
        });
      });
      const page = limit === null ? filtered : filtered.slice(0, limit);
      const payload = page.map((item) =>
        projectProductForListing(item, includeCost, includeArchived, categories, tags),
      );
      const gate = listGates.shift();
      if (gate) {
        await gate;
      }
      await fulfillJson(route, 200, payload);
      return;
    }

    if (path === "/api/catalog/products" && method === "POST") {
      const failure = nextFailure(failures.createFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const body = readBody(route);
      const name = trimmedText(body.name);
      if (name === null || name === options.rejectProductName) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const classification = parseClassificationFields(body);
      if (!classification.ok) {
        await fulfillJson(route, classification.status, {
          message: classification.message,
        });
        return;
      }
      const definitions: MockVariantAttribute[] = [];
      const normalizedDefinitions = new Set<string>();
      if (body.variantAttributes !== undefined) {
        if (!Array.isArray(body.variantAttributes)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        for (const item of body.variantAttributes) {
          if (!isRecord(item)) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          const attributeName = trimmedText(item.name);
          if (attributeName === null) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          const normalized = normalizeAttributeName(attributeName);
          if (normalizedDefinitions.has(normalized)) {
            await fulfillJson(route, 409, {
              message: "Catalog variant attribute name already exists for product",
            });
            return;
          }
          normalizedDefinitions.add(normalized);
          sequence += 1;
          definitions.push({ id: `attribute-${sequence}`, name: attributeName });
        }
      }
      const parsedVariants: MockVariantAttributeEntry[][] = [];
      const seenCombinations = new Set<string>();
      if (body.variants !== undefined) {
        if (!Array.isArray(body.variants)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        for (const item of body.variants) {
          if (!isRecord(item)) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          const entries: MockVariantAttributeEntry[] = [];
          const usedAttributeIds = new Set<string>();
          if (item.attributes !== undefined) {
            if (!Array.isArray(item.attributes)) {
              await fulfillJson(route, 400, { message: "Invalid request" });
              return;
            }
            for (const entry of item.attributes) {
              if (!isRecord(entry)) {
                await fulfillJson(route, 400, { message: "Invalid request" });
                return;
              }
              const attributeName = trimmedText(entry.attributeName);
              const value = trimmedText(entry.value);
              if (attributeName === null || value === null) {
                await fulfillJson(route, 400, { message: "Invalid request" });
                return;
              }
              const normalized = normalizeAttributeName(attributeName);
              const definition = definitions.find(
                (candidate) => normalizeAttributeName(candidate.name) === normalized,
              );
              if (definition === undefined) {
                await fulfillJson(route, 404, {
                  message: "Catalog variant attribute not found",
                });
                return;
              }
              if (usedAttributeIds.has(definition.id)) {
                await fulfillJson(route, 400, { message: "Invalid request" });
                return;
              }
              usedAttributeIds.add(definition.id);
              entries.push({ attributeId: definition.id, value });
            }
          }
          const key = combinationKey(entries);
          if (seenCombinations.has(key)) {
            await fulfillJson(route, 409, {
              message: "Catalog variant combination already exists for product",
            });
            return;
          }
          seenCombinations.add(key);
          parsedVariants.push(entries);
        }
      }
      sequence += 1;
      const productId = `product-${sequence}`;
      const createdVariants: MockVariant[] = parsedVariants.map((entries) => {
        sequence += 1;
        return {
          id: `variant-${sequence}`,
          productId,
          attributes: entries,
          archivedAt: null,
          createdAt: 2000,
          updatedAt: 2000,
          presentations: [],
        };
      });
      const product: MockProduct = {
        id: productId,
        name,
        variantAttributes: definitions,
        categoryId: classification.categoryId ?? null,
        tagIds: classification.tagIds ?? [],
        archivedAt: null,
        createdAt: 2000,
        updatedAt: 2000,
        variants: createdVariants,
      };
      products.push(product);
      await fulfillJson(
        route,
        201,
        projectProduct(product, includeCost, categories, tags),
      );
      return;
    }

    const productMatch = /^\/api\/catalog\/products\/([^/]+)$/.exec(path);
    if (productMatch && method === "GET") {
      const failure = nextFailure(failures.getFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const product = products.find((item) => item.id === decodeURIComponent(productMatch[1] ?? ""));
      if (!product) {
        await fulfillJson(route, 404, { message: "Catalog product not found" });
        return;
      }
      const payload = projectProduct(product, includeCost, categories, tags);
      const gate = productGetGates.shift();
      if (gate) {
        await gate;
      }
      await fulfillJson(route, 200, payload);
      return;
    }

    if (productMatch && method === "PATCH") {
      const failure = nextFailure(failures.productUpdateFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillFailure(route, failure);
        return;
      }
      const product = products.find((item) => item.id === decodeURIComponent(productMatch[1] ?? ""));
      if (!product) {
        await fulfillJson(route, 404, { message: "Catalog product not found" });
        return;
      }
      if ((product.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog product is archived" });
        return;
      }
      const body = readBody(route);
      const hasName = body.name !== undefined;
      const hasCategory = "categoryId" in body;
      const hasTags = "tagIds" in body;
      if (!hasName && !hasCategory && !hasTags) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      let name: string | null = null;
      if (hasName) {
        name = trimmedText(body.name);
        if (name === null) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
      }
      const classification = parseClassificationFields(body);
      if (!classification.ok) {
        await fulfillJson(route, classification.status, {
          message: classification.message,
        });
        return;
      }
      if (name !== null) {
        product.name = name;
      }
      if (classification.categoryId !== undefined) {
        product.categoryId = classification.categoryId;
      }
      if (classification.tagIds !== undefined) {
        product.tagIds = classification.tagIds;
      }
      product.updatedAt = 2400;
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(
        route,
        200,
        projectProduct(product, includeCost, categories, tags),
      );
      return;
    }

    const variantMatch = /^\/api\/catalog\/products\/([^/]+)\/variants$/.exec(path);
    if (variantMatch && method === "POST") {
      const failure = nextFailure(failures.variantFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const product = products.find((item) => item.id === decodeURIComponent(variantMatch[1] ?? ""));
      if (!product) {
        await fulfillJson(route, 404, { message: "Catalog product not found" });
        return;
      }
      if ((product.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog product is archived" });
        return;
      }
      const body = readBody(route);
      const entries: MockVariantAttributeEntry[] = [];
      const usedAttributeIds = new Set<string>();
      if (body.attributes !== undefined) {
        if (!Array.isArray(body.attributes)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        for (const item of body.attributes) {
          if (!isRecord(item)) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          const attributeId = idText(item.attributeId);
          const value = trimmedText(item.value);
          if (attributeId === null || value === null) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          if (usedAttributeIds.has(attributeId)) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          if (!product.variantAttributes.some((attribute) => attribute.id === attributeId)) {
            await fulfillJson(route, 404, { message: "Catalog variant attribute not found" });
            return;
          }
          usedAttributeIds.add(attributeId);
          entries.push({ attributeId, value });
        }
      }
      const key = combinationKey(entries);
      const duplicate = product.variants.some(
        (item) => combinationKey(item.attributes) === key,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog variant combination already exists for product",
        });
        return;
      }
      sequence += 1;
      const variant: MockVariant = {
        id: `variant-${sequence}`,
        productId: product.id,
        attributes: entries,
        archivedAt: null,
        createdAt: 2100,
        updatedAt: 2100,
        presentations: [],
      };
      product.variants.push(variant);
      await fulfillJson(route, 201, projectVariant(product, variant, includeCost));
      return;
    }

    const attributeMatch = /^\/api\/catalog\/products\/([^/]+)\/variant-attributes$/.exec(path);
    if (attributeMatch && method === "POST") {
      const failure = nextFailure(failures.attributeFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const product = products.find((item) => item.id === decodeURIComponent(attributeMatch[1] ?? ""));
      if (!product) {
        await fulfillJson(route, 404, { message: "Catalog product not found" });
        return;
      }
      if ((product.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog product is archived" });
        return;
      }
      const body = readBody(route);
      const name = trimmedText(body.name);
      if (name === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const normalized = normalizeAttributeName(name);
      if (
        product.variantAttributes.some(
          (attribute) => normalizeAttributeName(attribute.name) === normalized,
        )
      ) {
        await fulfillJson(route, 409, {
          message: "Catalog variant attribute name already exists for product",
        });
        return;
      }
      sequence += 1;
      const attribute: MockVariantAttribute = {
        id: `attribute-${sequence}`,
        name,
      };
      product.variantAttributes.push(attribute);
      await fulfillJson(route, 201, attribute);
      return;
    }

    const attributeUpdateMatch =
      /^\/api\/catalog\/products\/([^/]+)\/variant-attributes\/([^/]+)$/.exec(path);
    if (attributeUpdateMatch && method === "PATCH") {
      const failure = nextFailure(failures.attributeRenameFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillFailure(route, failure);
        return;
      }
      const product = products.find(
        (item) => item.id === decodeURIComponent(attributeUpdateMatch[1] ?? ""),
      );
      if (!product) {
        await fulfillJson(route, 404, { message: "Catalog product not found" });
        return;
      }
      if ((product.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog product is archived" });
        return;
      }
      const attributeId = decodeURIComponent(attributeUpdateMatch[2] ?? "");
      const attribute = product.variantAttributes.find((item) => item.id === attributeId);
      if (!attribute) {
        await fulfillJson(route, 404, { message: "Catalog variant attribute not found" });
        return;
      }
      const body = readBody(route);
      const name = trimmedText(body.name);
      if (name === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const normalized = normalizeAttributeName(name);
      const duplicate = product.variantAttributes.some(
        (item) =>
          item.id !== attribute.id && normalizeAttributeName(item.name) === normalized,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog variant attribute name already exists for product",
        });
        return;
      }
      attribute.name = name;
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, { id: attribute.id, name: attribute.name });
      return;
    }

    if (attributeUpdateMatch && method === "DELETE") {
      const failure = nextFailure(failures.attributeDeleteFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillFailure(route, failure);
        return;
      }
      const product = products.find(
        (item) => item.id === decodeURIComponent(attributeUpdateMatch[1] ?? ""),
      );
      if (!product) {
        await fulfillJson(route, 404, { message: "Catalog product not found" });
        return;
      }
      if ((product.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog product is archived" });
        return;
      }
      const attributeId = decodeURIComponent(attributeUpdateMatch[2] ?? "");
      const attribute = product.variantAttributes.find((item) => item.id === attributeId);
      if (!attribute) {
        await fulfillJson(route, 404, { message: "Catalog variant attribute not found" });
        return;
      }
      const hasValues = product.variants.some((variant) =>
        variant.attributes.some((entry) => entry.attributeId === attribute.id),
      );
      if (hasValues) {
        await fulfillJson(route, 409, {
          message: "Catalog variant attribute with values cannot be deleted",
        });
        return;
      }
      product.variantAttributes = product.variantAttributes.filter(
        (item) => item.id !== attribute.id,
      );
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, { id: attribute.id, name: attribute.name });
      return;
    }

    const presentationMatch = /^\/api\/catalog\/variants\/([^/]+)\/presentations$/.exec(path);
    if (presentationMatch && method === "POST") {
      const failure = nextFailure(failures.presentationFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const variantId = decodeURIComponent(presentationMatch[1] ?? "");
      const parentProduct = products.find((item) =>
        item.variants.some((variant) => variant.id === variantId),
      );
      const variant = parentProduct?.variants.find((item) => item.id === variantId);
      if (!parentProduct || !variant) {
        await fulfillJson(route, 404, { message: "Catalog variant not found" });
        return;
      }
      if (
        (variant.archivedAt ?? null) !== null ||
        (parentProduct.archivedAt ?? null) !== null
      ) {
        await fulfillJson(route, 409, { message: "Catalog variant is archived" });
        return;
      }
      const body = readBody(route);
      const packagingType = body.packagingType;
      const unitsPerPresentation = body.unitsPerPresentation;
      const soldOnlyComplete = body.soldOnlyComplete;
      if (
        (packagingType !== "closed_packaging" && packagingType !== "loose_units") ||
        typeof unitsPerPresentation !== "number" ||
        !Number.isInteger(unitsPerPresentation) ||
        unitsPerPresentation < 1 ||
        typeof soldOnlyComplete !== "boolean"
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const duplicate = variant.presentations.some(
        (item) =>
          item.packagingType === packagingType &&
          item.unitsPerPresentation === unitsPerPresentation &&
          item.soldOnlyComplete === soldOnlyComplete,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog presentation combination already exists for variant",
        });
        return;
      }
      const presentation: MockPresentation = {
        id: `presentation-${(sequence += 1)}`,
        variantId,
        packagingType,
        unitsPerPresentation,
        soldOnlyComplete,
        sellingPriceCentavos: null,
        costCentavos: null,
        archivedAt: null,
        createdAt: 2200,
        updatedAt: 2200,
      };
      variant.presentations.push(presentation);
      await fulfillJson(route, 201, projectPresentation(presentation, includeCost));
      return;
    }

    const variantUpdateMatch = /^\/api\/catalog\/variants\/([^/]+)$/.exec(path);
    if (variantUpdateMatch && method === "PATCH") {
      const failure = nextFailure(failures.variantUpdateFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillFailure(route, failure);
        return;
      }
      const variantId = decodeURIComponent(variantUpdateMatch[1] ?? "");
      const product = products.find((item) =>
        item.variants.some((variant) => variant.id === variantId),
      );
      const variant = product?.variants.find((item) => item.id === variantId);
      if (!product || !variant) {
        await fulfillJson(route, 404, { message: "Catalog variant not found" });
        return;
      }
      if ((variant.archivedAt ?? null) !== null || (product.archivedAt ?? null) !== null) {
        await fulfillJson(route, 409, { message: "Catalog variant is archived" });
        return;
      }
      const body = readBody(route);
      const rawAttributes = body.attributes;
      if (!Array.isArray(rawAttributes) || rawAttributes.length === 0) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const updates: Array<{ attributeId: string; value: string | null }> = [];
      const usedAttributeIds = new Set<string>();
      for (const item of rawAttributes) {
        if (!isRecord(item)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const attributeId = idText(item.attributeId);
        if (attributeId === null) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        let value: string | null;
        if (item.value === null) {
          value = null;
        } else {
          value = trimmedText(item.value);
          if (value === null) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
        }
        if (usedAttributeIds.has(attributeId)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        if (!product.variantAttributes.some((attribute) => attribute.id === attributeId)) {
          await fulfillJson(route, 404, { message: "Catalog variant attribute not found" });
          return;
        }
        usedAttributeIds.add(attributeId);
        updates.push({ attributeId, value });
      }
      const nextValues = new Map(
        variant.attributes.map((entry) => [entry.attributeId, entry.value] as const),
      );
      for (const update of updates) {
        if (update.value === null) {
          nextValues.delete(update.attributeId);
        } else {
          nextValues.set(update.attributeId, update.value);
        }
      }
      const nextAttributes: MockVariantAttributeEntry[] = [...nextValues.entries()].map(
        ([attributeId, value]) => ({ attributeId, value }),
      );
      const key = combinationKey(nextAttributes);
      const duplicate = product.variants.some(
        (item) => item.id !== variant.id && combinationKey(item.attributes) === key,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog variant combination already exists for product",
        });
        return;
      }
      variant.attributes = product.variantAttributes.flatMap((attribute) => {
        const value = nextValues.get(attribute.id);
        return value === undefined ? [] : [{ attributeId: attribute.id, value }];
      });
      variant.updatedAt = 2500;
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, projectVariant(product, variant, includeCost));
      return;
    }

    const presentationUpdateMatch = /^\/api\/catalog\/presentations\/([^/]+)$/.exec(path);
    if (presentationUpdateMatch && method === "PATCH") {
      const failure = nextFailure(failures.presentationUpdateFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillFailure(route, failure);
        return;
      }
      const presentationId = decodeURIComponent(presentationUpdateMatch[1] ?? "");
      const product = products.find((item) =>
        item.variants.some((variant) =>
          variant.presentations.some((presentation) => presentation.id === presentationId),
        ),
      );
      const variant = product?.variants.find((item) =>
        item.presentations.some((presentation) => presentation.id === presentationId),
      );
      const presentation = variant?.presentations.find(
        (item) => item.id === presentationId,
      );
      if (!product || !variant || !presentation) {
        await fulfillJson(route, 404, { message: "Catalog presentation not found" });
        return;
      }
      if (
        (presentation.archivedAt ?? null) !== null ||
        (variant.archivedAt ?? null) !== null ||
        (product.archivedAt ?? null) !== null
      ) {
        await fulfillJson(route, 409, { message: "Catalog presentation is archived" });
        return;
      }
      const body = readBody(route);
      const hasPackaging = body.packagingType !== undefined;
      const hasUnits = body.unitsPerPresentation !== undefined;
      const hasSoldOnly = body.soldOnlyComplete !== undefined;
      if (!hasPackaging && !hasUnits && !hasSoldOnly) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      if (
        (hasPackaging && body.packagingType !== "closed_packaging" && body.packagingType !== "loose_units") ||
        (hasUnits &&
          (typeof body.unitsPerPresentation !== "number" ||
            !Number.isInteger(body.unitsPerPresentation) ||
            body.unitsPerPresentation < 1)) ||
        (hasSoldOnly && typeof body.soldOnlyComplete !== "boolean")
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const next = {
        packagingType: hasPackaging
          ? (body.packagingType as MockPresentation["packagingType"])
          : presentation.packagingType,
        unitsPerPresentation: hasUnits
          ? (body.unitsPerPresentation as number)
          : presentation.unitsPerPresentation,
        soldOnlyComplete: hasSoldOnly
          ? (body.soldOnlyComplete as boolean)
          : presentation.soldOnlyComplete,
      };
      const changesPackaging =
        next.packagingType !== presentation.packagingType ||
        next.unitsPerPresentation !== presentation.unitsPerPresentation;
      if (changesPackaging && presentationsWithStockMovements.has(presentation.id)) {
        await fulfillJson(route, 409, {
          message: "Catalog presentation with stock movements cannot change packaging or units",
        });
        return;
      }
      const duplicate = variant.presentations.some(
        (item) =>
          item.id !== presentation.id &&
          item.packagingType === next.packagingType &&
          item.unitsPerPresentation === next.unitsPerPresentation &&
          item.soldOnlyComplete === next.soldOnlyComplete,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog presentation combination already exists for variant",
        });
        return;
      }
      presentation.packagingType = next.packagingType;
      presentation.unitsPerPresentation = next.unitsPerPresentation;
      presentation.soldOnlyComplete = next.soldOnlyComplete;
      presentation.updatedAt = 2600;
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, projectPresentation(presentation, includeCost));
      return;
    }

    const pricesMatch = /^\/api\/catalog\/presentations\/([^/]+)\/prices$/.exec(path);
    if (pricesMatch && method === "PATCH") {
      const failure = nextFailure(failures.pricesFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const presentationId = decodeURIComponent(pricesMatch[1] ?? "");
      const record = findPresentationRecord(presentationId);
      if (!record) {
        await fulfillJson(route, 404, { message: "Catalog presentation not found" });
        return;
      }
      const { product, variant, presentation } = record;
      if (
        (presentation.archivedAt ?? null) !== null ||
        (variant.archivedAt ?? null) !== null ||
        (product.archivedAt ?? null) !== null
      ) {
        await fulfillJson(route, 409, { message: "Catalog presentation is archived" });
        return;
      }
      const body = readBody(route);
      const hasSelling = typeof body.sellingPriceCentavos === "number";
      const hasCost = typeof body.costCentavos === "number";
      if (!hasSelling && !hasCost) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      if (
        (body.sellingPriceCentavos !== undefined && typeof body.sellingPriceCentavos !== "number") ||
        (body.costCentavos !== undefined && typeof body.costCentavos !== "number")
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      if (hasSelling) {
        presentation.sellingPriceCentavos = body.sellingPriceCentavos as number;
      }
      if (hasCost) {
        presentation.costCentavos = body.costCentavos as number;
      }
      presentation.updatedAt = 2300;
      await fulfillJson(route, 200, projectPresentation(presentation, includeCost));
      return;
    }

    const archiveMatch = /^\/api\/catalog\/(products|variants|presentations)\/([^/]+)\/(archive|unarchive)$/.exec(
      path,
    );
    if (archiveMatch && method === "POST") {
      const entityKind = archiveMatch[1];
      const entityId = decodeURIComponent(archiveMatch[2] ?? "");
      const action = archiveMatch[3];
      const failure = nextFailure(
        action === "archive" ? failures.archiveFailures : failures.unarchiveFailures,
      );
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillFailure(route, failure);
        return;
      }
      let payload: unknown;
      if (entityKind === "products") {
        const product = products.find((item) => item.id === entityId);
        if (!product) {
          await fulfillJson(route, 404, { message: "Catalog product not found" });
          return;
        }
        if (action === "archive") {
          if ((product.archivedAt ?? null) === null) {
            product.archivedAt = 2700;
            product.updatedAt = 2700;
          }
        } else if ((product.archivedAt ?? null) !== null) {
          product.archivedAt = null;
          product.updatedAt = 2710;
        }
        payload = projectProduct(product, includeCost, categories, tags);
      } else if (entityKind === "variants") {
        const parentProduct = products.find((item) =>
          item.variants.some((variant) => variant.id === entityId),
        );
        const variant = parentProduct?.variants.find((item) => item.id === entityId);
        if (!parentProduct || !variant) {
          await fulfillJson(route, 404, { message: "Catalog variant not found" });
          return;
        }
        if (action === "archive") {
          if ((variant.archivedAt ?? null) === null) {
            variant.archivedAt = 2720;
            variant.updatedAt = 2720;
          }
        } else if ((variant.archivedAt ?? null) !== null) {
          variant.archivedAt = null;
          variant.updatedAt = 2730;
        }
        payload = projectVariant(parentProduct, variant, includeCost);
      } else {
        const record = findPresentationRecord(entityId);
        if (!record) {
          await fulfillJson(route, 404, { message: "Catalog presentation not found" });
          return;
        }
        const { presentation } = record;
        if (action === "archive") {
          if ((presentation.archivedAt ?? null) === null) {
            presentation.archivedAt = 2740;
            presentation.updatedAt = 2740;
          }
        } else if ((presentation.archivedAt ?? null) !== null) {
          presentation.archivedAt = null;
          presentation.updatedAt = 2750;
        }
        payload = projectPresentation(presentation, includeCost);
      }
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, payload);
      return;
    }

    await fulfillJson(route, 404, { message: "Not found" });
  });

  return {
    products,
    categories,
    tags,
    fetchLog: () => page.evaluate(() => window.__catalogFetchLog ?? []),
  };
}
