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

type MockFailure = number | null;

export type MockCatalogSequence = {
  listFailures?: MockFailure[];
  getFailures?: MockFailure[];
  createFailures?: MockFailure[];
  variantFailures?: MockFailure[];
  presentationFailures?: MockFailure[];
  pricesFailures?: MockFailure[];
};

export type MockCatalogOptions = {
  profile: MockProfile;
  products?: MockProduct[];
  failures?: MockCatalogSequence;
  rejectProductName?: string;
  staffFailures?: number[];
  sessionGate?: Promise<void>;
  stallCreate?: boolean;
  productGetGates?: (Promise<void> | undefined)[];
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

function nextFailure(sequence: MockFailure[] | undefined): number | null {
  if (!sequence || sequence.length === 0) {
    return null;
  }
  return sequence.shift() ?? null;
}

async function fulfillFailure(route: Route, status: number) {
  await fulfillJson(
    route,
    status,
    status === 403 ? { message: "Permission denied" } : { message: "Temporary failure" },
  );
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
  };
  const profile = {
    userId: options.profile.userId ?? "user-1",
    roles: options.profile.roles,
    capabilities: options.profile.capabilities,
  };
  const includeCost = profile.capabilities.includes("costs:read");
  const staffFailures = [...(options.staffFailures ?? [])];
  const productGetGates = [...(options.productGetGates ?? [])];
  let sequence = products.length + 10;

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

  await page.route("**/api/**", async (route) => {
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
      await fulfillJson(route, 200, products.map((item) => projectProduct(item, includeCost)));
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
      sequence += 1;
      const product: MockProduct = {
        id: `product-${sequence}`,
        name,
        archivedAt: null,
        createdAt: 2000,
        updatedAt: 2000,
        variants: [],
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
      const variant = products.flatMap((item) => item.variants).find((item) => item.id === variantId);
      if (!variant) {
        await fulfillJson(route, 404, { message: "Catalog variant not found" });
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

    const pricesMatch = /^\/api\/catalog\/presentations\/([^/]+)\/prices$/.exec(path);
    if (pricesMatch && method === "PATCH") {
      const failure = nextFailure(failures.pricesFailures);
      if (failure !== null) {
        await fulfillFailure(route, failure);
        return;
      }
      const presentationId = decodeURIComponent(pricesMatch[1] ?? "");
      const presentation = products
        .flatMap((item) => item.variants)
        .flatMap((item) => item.presentations)
        .find((item) => item.id === presentationId);
      if (!presentation) {
        await fulfillJson(route, 404, { message: "Catalog presentation not found" });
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

    await fulfillJson(route, 404, { message: "Not found" });
  });

  return {
    products,
    fetchLog: () => page.evaluate(() => window.__catalogFetchLog ?? []),
  };
}
