import type { Page, Route } from "@playwright/test";

export type MockProfile = {
  userId?: string;
  roles: string[];
  capabilities: string[];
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

type MockVariant = {
  id: string;
  productId: string;
  size: string | null;
  color: string | null;
  design: string | null;
  material: string | null;
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  presentations: MockPresentation[];
};

type MockProduct = {
  id: string;
  name: string;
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
  failures?: MockCatalogSequence;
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
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
      variants: [
        {
          id: "variant-1",
          productId: "product-1",
          size: "#5",
          color: "Rojo",
          design: "Liso",
          material: "Látex",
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
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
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

function optionalText(value: unknown): string | null {
  return typeof value === "string" && value.trim().length > 0 ? value.trim() : null;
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

function projectVariant(variant: MockVariant, includeCost: boolean) {
  return {
    id: variant.id,
    productId: variant.productId,
    size: variant.size,
    color: variant.color,
    design: variant.design,
    material: variant.material,
    archivedAt: variant.archivedAt ?? null,
    createdAt: variant.createdAt,
    updatedAt: variant.updatedAt,
    presentations: variant.presentations.map((item) => projectPresentation(item, includeCost)),
  };
}

function projectProduct(product: MockProduct, includeCost: boolean) {
  return {
    id: product.id,
    name: product.name,
    archivedAt: product.archivedAt ?? null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    variants: product.variants.map((item) => projectVariant(item, includeCost)),
  };
}

function projectProductForListing(
  product: MockProduct,
  includeCost: boolean,
  includeArchived: boolean,
) {
  const projected = projectProduct(product, includeCost);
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
  const failures: Required<MockCatalogSequence> = {
    listFailures: [...(options.failures?.listFailures ?? [])],
    getFailures: [...(options.failures?.getFailures ?? [])],
    createFailures: [...(options.failures?.createFailures ?? [])],
    variantFailures: [...(options.failures?.variantFailures ?? [])],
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
      if (
        query.length > 100 ||
        (includeArchivedRaw !== null &&
          includeArchivedRaw !== "true" &&
          includeArchivedRaw !== "false") ||
        (after !== null && after.length === 0)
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
      const needle = query.toLowerCase();
      const filtered = candidates.filter((item) => {
        if (!includeArchived && (item.archivedAt ?? null) !== null) {
          return false;
        }
        return needle.length === 0 || item.name.toLowerCase().includes(needle);
      });
      const page = limit === null ? filtered : filtered.slice(0, limit);
      const payload = page.map((item) =>
        projectProductForListing(item, includeCost, includeArchived),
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
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length === 0 || name === options.rejectProductName) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      const rawVariants = body.variants;
      const variantInputs: Array<{
        size: string | null;
        color: string | null;
        design: string | null;
        material: string | null;
      }> = [];
      if (rawVariants !== undefined) {
        if (!Array.isArray(rawVariants)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const attributeKeys = ["size", "color", "design", "material"] as const;
        for (const item of rawVariants) {
          if (!isRecord(item)) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          for (const key of attributeKeys) {
            const value = item[key];
            if (
              value !== undefined &&
              (typeof value !== "string" || value.trim().length === 0)
            ) {
              await fulfillJson(route, 400, { message: "Invalid request" });
              return;
            }
          }
          const normalized = {
            size: optionalText(item.size),
            color: optionalText(item.color),
            design: optionalText(item.design),
            material: optionalText(item.material),
          };
          const duplicate = variantInputs.some(
            (existing) =>
              existing.size === normalized.size &&
              existing.color === normalized.color &&
              existing.design === normalized.design &&
              existing.material === normalized.material,
          );
          if (duplicate) {
            await fulfillJson(route, 409, {
              message: "Catalog variant combination already exists for product",
            });
            return;
          }
          variantInputs.push(normalized);
        }
      }
      sequence += 1;
      const productId = `product-${sequence}`;
      const createdVariants: MockVariant[] = variantInputs.map((attributes) => {
        sequence += 1;
        return {
          id: `variant-${sequence}`,
          productId,
          ...attributes,
          archivedAt: null,
          createdAt: 2000,
          updatedAt: 2000,
          presentations: [],
        };
      });
      const product: MockProduct = {
        id: productId,
        name,
        archivedAt: null,
        createdAt: 2000,
        updatedAt: 2000,
        variants: createdVariants,
      };
      products.push(product);
      await fulfillJson(route, 201, projectProduct(product, includeCost));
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
      const payload = projectProduct(product, includeCost);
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
      const name = typeof body.name === "string" ? body.name.trim() : "";
      if (name.length === 0) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      product.name = name;
      product.updatedAt = 2400;
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, projectProduct(product, includeCost));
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
      const variant: MockVariant = {
        id: `variant-${(sequence += 1)}`,
        productId: product.id,
        size: optionalText(body.size),
        color: optionalText(body.color),
        design: optionalText(body.design),
        material: optionalText(body.material),
        archivedAt: null,
        createdAt: 2100,
        updatedAt: 2100,
        presentations: [],
      };
      const duplicate = product.variants.some(
        (item) =>
          item.size === variant.size &&
          item.color === variant.color &&
          item.design === variant.design &&
          item.material === variant.material,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog variant combination already exists for product",
        });
        return;
      }
      if (
        (body.color !== undefined && typeof body.color !== "string") ||
        (body.size !== undefined && typeof body.size !== "string") ||
        (body.design !== undefined && typeof body.design !== "string") ||
        (body.material !== undefined && typeof body.material !== "string")
      ) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      product.variants.push(variant);
      await fulfillJson(route, 201, projectVariant(variant, includeCost));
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
      const keys = ["size", "color", "design", "material"] as const;
      if (!keys.some((key) => body[key] !== undefined)) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      for (const key of keys) {
        const value = body[key];
        if (
          value !== undefined &&
          value !== null &&
          (typeof value !== "string" || value.trim().length === 0)
        ) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
      }
      const next = {
        size: body.size !== undefined ? (body.size as string | null) : variant.size,
        color: body.color !== undefined ? (body.color as string | null) : variant.color,
        design: body.design !== undefined ? (body.design as string | null) : variant.design,
        material:
          body.material !== undefined ? (body.material as string | null) : variant.material,
      };
      const duplicate = product.variants.some(
        (item) =>
          item.id !== variant.id &&
          item.size === next.size &&
          item.color === next.color &&
          item.design === next.design &&
          item.material === next.material,
      );
      if (duplicate) {
        await fulfillJson(route, 409, {
          message: "Catalog variant combination already exists for product",
        });
        return;
      }
      variant.size = next.size;
      variant.color = next.color;
      variant.design = next.design;
      variant.material = next.material;
      variant.updatedAt = 2500;
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      await fulfillJson(route, 200, projectVariant(variant, includeCost));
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
        payload = projectProduct(product, includeCost);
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
        payload = projectVariant(variant, includeCost);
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
    fetchLog: () => page.evaluate(() => window.__catalogFetchLog ?? []),
  };
}
