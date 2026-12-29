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

type MockVariantAttribute = {
  id: string;
  name: string;
};

type MockVariantAttributeEntry = {
  attributeId: string;
  value: string;
};

type MockVariant = {
  id: string;
  productId: string;
  attributes: MockVariantAttributeEntry[];
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  presentations: MockPresentation[];
};

type MockProduct = {
  id: string;
  name: string;
  variantAttributes: MockVariantAttribute[];
  archivedAt?: number | null;
  createdAt: number;
  updatedAt: number;
  variants: MockVariant[];
};

type MockStockState = {
  onHand: number;
  reserved: number;
};

export type MockMovement = {
  id: string;
  presentationId: string;
  kind: "receipt" | "adjustment" | "reservation" | "reservation_release";
  direction: "increase" | "decrease" | null;
  quantity: number;
  reason: string | null;
  actorId?: string | null;
  openingId?: string | null;
  createdAt: number;
};

export type MockInventoryFailure =
  | number
  | null
  | {
      status: number;
      message?: string;
      apply?: boolean;
      stock?: Record<string, MockStockState>;
    };

export type MockOpening = {
  id: string;
  sourcePresentationId: string;
  targetPresentationId: string;
  packagesOpened: number;
  unitsAdded: number;
  createdAt: number;
};

export type MockInventoryOptions = {
  profile: MockProfile;
  products?: MockProduct[];
  stock?: Record<string, MockStockState>;
  initialMovements?: MockMovement[];
  failures?: {
    inventoryListFailures?: MockInventoryFailure[];
    stockFailures?: MockInventoryFailure[];
    movementFailures?: MockInventoryFailure[];
    openingFailures?: MockInventoryFailure[];
    movementHistoryFailures?: MockInventoryFailure[];
    catalogFailures?: MockInventoryFailure[];
  };
  stockFailuresByPresentation?: Record<string, MockInventoryFailure[]>;
  staffFailures?: number[];
  sessionGate?: Promise<void>;
  catalogGates?: (Promise<void> | undefined)[];
  inventoryListGates?: (Promise<void> | undefined)[];
  stockGates?: (Promise<void> | undefined)[];
  stockGatesByPresentation?: Record<string, (Promise<void> | undefined)[]>;
  movementHistoryGates?: (Promise<void> | undefined)[];
  stallMovement?: boolean;
};

export type InventoryFetchLogEntry = {
  url: string;
  method: string;
  credentials?: RequestCredentials;
  body?: string;
  headers: Record<string, string>;
};

declare global {
  interface Window {
    __inventoryFetchLog?: InventoryFetchLogEntry[];
  }
}

export function createSeedInventory(): MockProduct[] {
  return [
    {
      id: "product-1",
      name: "Globo metálico",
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
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "content-type, idempotency-key",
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

function variantAttributeValues(
  product: MockProduct,
  variant: MockVariant,
): Array<{ attributeId: string; name: string; value: string }> {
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

function projectVariant(product: MockProduct, variant: MockVariant, includeCost: boolean) {
  return {
    id: variant.id,
    productId: variant.productId,
    attributes: variantAttributeValues(product, variant),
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
    variantAttributes: product.variantAttributes.map(({ id, name }) => ({ id, name })),
    archivedAt: product.archivedAt ?? null,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
    variants: product.variants.map((item) => projectVariant(product, item, includeCost)),
  };
}

function foldSearchText(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

function hasMatchingWords(name: string, values: string[], query: string): boolean {
  const words = foldSearchText(query).split(/\s+/).filter(Boolean);
  const text = foldSearchText([name, ...values].filter(Boolean).join(" "));
  return words.every((word) => text.includes(word));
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

function nextFailure(sequence: MockInventoryFailure[] | undefined): MockInventoryFailure {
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
    return "Catalog presentation not found";
  }
  if (status === 409) {
    return "Conflict";
  }
  return "Temporary failure";
}

function statusOf(failure: Exclude<MockInventoryFailure, null>): number {
  return typeof failure === "number" ? failure : failure.status;
}

function messageOf(failure: Exclude<MockInventoryFailure, null>): string {
  return typeof failure === "number"
    ? defaultErrorMessage(failure)
    : (failure.message ?? defaultErrorMessage(failure.status));
}

function appliesOnFailure(failure: Exclude<MockInventoryFailure, null>): boolean {
  return typeof failure === "object" && failure.apply === true;
}

type ParsedMovementInput =
  | {
      kind: "receipt" | "reservation" | "reservation_release";
      quantity: number;
      reason: string | null;
      direction: null;
    }
  | {
      kind: "adjustment";
      quantity: number;
      reason: string;
      direction: "increase" | "decrease";
    };

function parseMovementInput(body: Record<string, unknown>): ParsedMovementInput | null {
  const kind = body.kind;
  const quantity = body.quantity;
  const rawReason = body.reason;
  if (
    kind !== "receipt" &&
    kind !== "adjustment" &&
    kind !== "reservation" &&
    kind !== "reservation_release"
  ) {
    return null;
  }
  if (
    typeof quantity !== "number" ||
    !Number.isSafeInteger(quantity) ||
    quantity < 1
  ) {
    return null;
  }
  if (rawReason !== undefined) {
    if (typeof rawReason !== "string" || rawReason.trim().length === 0) {
      return null;
    }
  }
  const reason = typeof rawReason === "string" ? rawReason.trim() : null;
  if (kind === "adjustment") {
    const direction = body.direction;
    if (direction !== "increase" && direction !== "decrease") {
      return null;
    }
    if (reason === null) {
      return null;
    }
    return { kind, quantity, reason, direction };
  }
  return { kind, quantity, reason, direction: null };
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function movementSignature(
  presentationId: string,
  input: ParsedMovementInput,
): string {
  return JSON.stringify({
    presentationId,
    kind: input.kind,
    direction: input.direction,
    quantity: input.quantity,
    reason: input.reason,
  });
}

export async function openInventoryApi(page: Page, options: MockInventoryOptions) {
  const products = options.products ?? createSeedInventory();
  const failures = {
    inventoryListFailures: [...(options.failures?.inventoryListFailures ?? [])],
    stockFailures: [...(options.failures?.stockFailures ?? [])],
    movementFailures: [...(options.failures?.movementFailures ?? [])],
    openingFailures: [...(options.failures?.openingFailures ?? [])],
    movementHistoryFailures: [...(options.failures?.movementHistoryFailures ?? [])],
    catalogFailures: [...(options.failures?.catalogFailures ?? [])],
  };
  const stockFailuresByPresentation = new Map<string, MockInventoryFailure[]>();
  for (const [presentationId, sequence] of Object.entries(
    options.stockFailuresByPresentation ?? {},
  )) {
    stockFailuresByPresentation.set(presentationId, [...sequence]);
  }
  const profile = {
    userId: options.profile.userId ?? "user-1",
    roles: options.profile.roles,
    capabilities: options.profile.capabilities,
  };
  const includeCost = profile.capabilities.includes("costs:read");
  const staffFailures = [...(options.staffFailures ?? [])];
  const catalogGates = [...(options.catalogGates ?? [])];
  const inventoryListGates = [...(options.inventoryListGates ?? [])];
  const stockGates = [...(options.stockGates ?? [])];
  const stockGatesByPresentation = new Map<string, (Promise<void> | undefined)[]>();
  for (const [presentationId, gates] of Object.entries(
    options.stockGatesByPresentation ?? {},
  )) {
    stockGatesByPresentation.set(presentationId, [...gates]);
  }
  const movementHistoryGates = [...(options.movementHistoryGates ?? [])];
  let inFlightStock = 0;
  let maxInFlightStock = 0;
  const stocks = new Map<string, MockStockState>();
  const defaultStock = options.stock ?? { "presentation-1": { onHand: 8, reserved: 2 } };
  for (const [presentationId, state] of Object.entries(defaultStock)) {
    stocks.set(presentationId, { ...state });
  }
  const movements: MockMovement[] = (options.initialMovements ?? []).map((movement) => ({
    ...movement,
    actorId: movement.actorId ?? null,
  }));
  const idempotency = new Map<
    string,
    | { kind: "movement"; signature: string; movement: MockMovement }
    | { kind: "opening"; signature: string; opening: MockOpening }
  >();
  let movementSequence = movements.length;
  let openingSequence = 0;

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

  function stockRow(record: {
    product: MockProduct;
    variant: MockVariant;
    presentation: MockPresentation;
  }) {
    const { product, variant, presentation } = record;
    const state = stocks.get(presentation.id) ?? { onHand: 0, reserved: 0 };
    return {
      presentationId: presentation.id,
      onHand: state.onHand,
      reserved: state.reserved,
      available: state.onHand - state.reserved,
      productId: product.id,
      productName: product.name,
      variantId: variant.id,
      variantAttributes: variantAttributeValues(product, variant).map(({ name, value }) => ({
        name,
        value,
      })),
      packagingType: presentation.packagingType,
      unitsPerPresentation: presentation.unitsPerPresentation,
      soldOnlyComplete: presentation.soldOnlyComplete,
      archivedAt: presentation.archivedAt ?? null,
      variantArchivedAt: variant.archivedAt ?? null,
      productArchivedAt: product.archivedAt ?? null,
    };
  }

  function processMovement(
    presentationId: string,
    input: ParsedMovementInput,
    key: string,
  ):
    | { ok: true; movement: MockMovement }
    | { ok: false; status: number; message: string } {
    const signature = movementSignature(presentationId, input);
    const existing = idempotency.get(key);
    if (existing) {
      if (existing.kind !== "movement" || existing.signature !== signature) {
        return {
          ok: false,
          status: 409,
          message: "Idempotency key already used with a different request",
        };
      }
      return { ok: true, movement: existing.movement };
    }
    const record = findPresentationRecord(presentationId);
    if (record === null) {
      return { ok: false, status: 404, message: "Catalog presentation not found" };
    }
    if (
      (record.presentation.archivedAt ?? null) !== null ||
      (record.variant.archivedAt ?? null) !== null ||
      (record.product.archivedAt ?? null) !== null
    ) {
      return { ok: false, status: 409, message: "Catalog presentation is archived" };
    }
    const state = stocks.get(presentationId) ?? { onHand: 0, reserved: 0 };
    const available = state.onHand - state.reserved;
    if (input.kind === "reservation" && input.quantity > available) {
      return {
        ok: false,
        status: 409,
        message: "Available stock cannot cover the reservation",
      };
    }
    if (input.kind === "reservation_release" && input.quantity > state.reserved) {
      return {
        ok: false,
        status: 409,
        message: "Release exceeds currently reserved stock",
      };
    }
    if (
      input.kind === "adjustment" &&
      input.direction === "decrease" &&
      state.onHand - input.quantity < state.reserved
    ) {
      return {
        ok: false,
        status: 409,
        message: "Adjustment would move on-hand stock below reserved stock",
      };
    }
    if (input.kind === "receipt") {
      state.onHand += input.quantity;
    } else if (input.kind === "reservation") {
      state.reserved += input.quantity;
    } else if (input.kind === "reservation_release") {
      state.reserved -= input.quantity;
    } else if (input.direction === "increase") {
      state.onHand += input.quantity;
    } else {
      state.onHand -= input.quantity;
    }
    stocks.set(presentationId, state);
    movementSequence += 1;
    const movement: MockMovement = {
      id: `movement-${movementSequence}`,
      presentationId,
      kind: input.kind,
      direction: input.direction,
      quantity: input.quantity,
      reason: input.reason,
      actorId: profile.userId,
      createdAt: 3000 + movementSequence,
    };
    movements.push(movement);
    idempotency.set(key, { kind: "movement", signature, movement });
    return { ok: true, movement };
  }

  function openingSignature(
    sourcePresentationId: string,
    targetPresentationId: string,
    quantity: number,
  ): string {
    return JSON.stringify({ sourcePresentationId, targetPresentationId, quantity });
  }

  function processOpening(
    sourcePresentationId: string,
    targetPresentationId: string,
    quantity: number,
    key: string,
  ):
    | { ok: true; opening: MockOpening }
    | { ok: false; status: number; message: string } {
    const signature = openingSignature(sourcePresentationId, targetPresentationId, quantity);
    const existing = idempotency.get(key);
    if (existing) {
      if (existing.kind !== "opening" || existing.signature !== signature) {
        return {
          ok: false,
          status: 409,
          message: "Idempotency key already used with a different request",
        };
      }
      return { ok: true, opening: existing.opening };
    }
    if (sourcePresentationId === targetPresentationId) {
      return {
        ok: false,
        status: 400,
        message: "Opening target must differ from the source presentation",
      };
    }
    const sourceRecord = findPresentationRecord(sourcePresentationId);
    const targetRecord = findPresentationRecord(targetPresentationId);
    if (sourceRecord === null || targetRecord === null) {
      return { ok: false, status: 404, message: "Catalog presentation not found" };
    }
    const archived = (record: NonNullable<typeof sourceRecord>) =>
      (record.presentation.archivedAt ?? null) !== null ||
      (record.variant.archivedAt ?? null) !== null ||
      (record.product.archivedAt ?? null) !== null;
    if (archived(sourceRecord) || archived(targetRecord)) {
      return { ok: false, status: 409, message: "Catalog presentation is archived" };
    }
    if (
      sourceRecord.presentation.packagingType !== "closed_packaging" ||
      sourceRecord.presentation.soldOnlyComplete
    ) {
      return { ok: false, status: 409, message: "Source presentation cannot be opened" };
    }
    if (targetRecord.presentation.variantId !== sourceRecord.presentation.variantId) {
      return {
        ok: false,
        status: 400,
        message: "Opening target must belong to the same variant as the source presentation",
      };
    }
    if (
      targetRecord.presentation.packagingType !== "loose_units" ||
      targetRecord.presentation.unitsPerPresentation !== 1
    ) {
      return {
        ok: false,
        status: 400,
        message:
          "Opening target must be a loose units presentation with one unit per presentation",
      };
    }
    const sourceState = stocks.get(sourcePresentationId) ?? { onHand: 0, reserved: 0 };
    if (quantity > sourceState.onHand - sourceState.reserved) {
      return {
        ok: false,
        status: 409,
        message: "Available stock cannot cover the package opening",
      };
    }
    const unitsAdded = quantity * sourceRecord.presentation.unitsPerPresentation;
    const targetState = stocks.get(targetPresentationId) ?? { onHand: 0, reserved: 0 };
    if (
      !Number.isSafeInteger(unitsAdded) ||
      !Number.isSafeInteger(targetState.onHand + unitsAdded)
    ) {
      return {
        ok: false,
        status: 400,
        message: "Package opening units exceed the safe integer range",
      };
    }
    sourceState.onHand -= quantity;
    targetState.onHand += unitsAdded;
    stocks.set(sourcePresentationId, sourceState);
    stocks.set(targetPresentationId, targetState);
    openingSequence += 1;
    const opening: MockOpening = {
      id: `opening-${openingSequence}`,
      sourcePresentationId,
      targetPresentationId,
      packagesOpened: quantity,
      unitsAdded,
      createdAt: 4000 + openingSequence,
    };
    movementSequence += 1;
    const sourceMovement: MockMovement = {
      id: `movement-${movementSequence}`,
      presentationId: sourcePresentationId,
      kind: "adjustment",
      direction: "decrease",
      quantity,
      reason: "Apertura de empaque",
      actorId: profile.userId,
      openingId: opening.id,
      createdAt: opening.createdAt,
    };
    movementSequence += 1;
    const targetMovement: MockMovement = {
      id: `movement-${movementSequence}`,
      presentationId: targetPresentationId,
      kind: "adjustment",
      direction: "increase",
      quantity: unitsAdded,
      reason: "Apertura de empaque",
      actorId: profile.userId,
      openingId: opening.id,
      createdAt: opening.createdAt,
    };
    movements.push(sourceMovement, targetMovement);
    idempotency.set(key, { kind: "opening", signature, opening });
    return { ok: true, opening };
  }

  await page.addInitScript((stallMovement: boolean) => {
    const originalFetch = window.fetch.bind(window);
    window.__inventoryFetchLog = [];
    let stalled = false;
    const normalizeHeaders = (headers: HeadersInit | undefined): Record<string, string> => {
      const result: Record<string, string> = {};
      if (!headers) {
        return result;
      }
      if (headers instanceof Headers) {
        headers.forEach((value, key) => {
          result[key.toLowerCase()] = value;
        });
        return result;
      }
      if (Array.isArray(headers)) {
        for (const [key, value] of headers) {
          result[key.toLowerCase()] = value;
        }
        return result;
      }
      for (const [key, value] of Object.entries(headers)) {
        result[key.toLowerCase()] = String(value);
      }
      return result;
    };
    const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
      const url =
        typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      window.__inventoryFetchLog?.push({
        url,
        method,
        credentials: init?.credentials,
        body: typeof init?.body === "string" ? init.body : undefined,
        headers: normalizeHeaders(init?.headers),
      });
      if (
        stallMovement &&
        !stalled &&
        url.endsWith("/movements") &&
        method === "POST"
      ) {
        stalled = true;
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('{"id":"movement-stalled"'));
            init?.signal?.addEventListener("abort", () => {
              controller.error(new DOMException("Aborted", "AbortError"));
            });
          },
        });
        return Promise.resolve(
          new Response(stream, {
            status: 201,
            headers: { "content-type": "application/json" },
          }),
        );
      }
      return originalFetch(input, init);
    };
    window.fetch = Object.assign(wrappedFetch, { preconnect: window.fetch.preconnect });
  }, options.stallMovement ?? false);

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
      const failureStatus = staffFailures.shift() ?? null;
      if (failureStatus !== null) {
        await fulfillJson(route, failureStatus, {
          message: failureStatus === 403 ? "Permission denied" : "Temporary failure",
        });
        return;
      }
      await fulfillJson(route, 200, profile);
      return;
    }

    if (path.startsWith("/api/catalog/")) {
      if (method !== "GET") {
        await fulfillJson(route, 404, { message: "Not found" });
        return;
      }
      if (!profile.capabilities.includes("catalog:read")) {
        await fulfillJson(route, 403, { message: "Permission denied" });
        return;
      }
      if (path === "/api/catalog/products") {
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
        await fulfillJson(
          route,
          200,
          page.map((item) => projectProductForListing(item, includeCost, includeArchived)),
        );
        return;
      }
      const productMatch = /^\/api\/catalog\/products\/([^/]+)$/.exec(path);
      if (productMatch) {
        const failure = nextFailure(failures.catalogFailures);
        if (failure !== null) {
          await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
          return;
        }
        const product = products.find(
          (item) => item.id === decodeURIComponent(productMatch[1] ?? ""),
        );
        if (!product) {
          await fulfillJson(route, 404, { message: "Catalog product not found" });
          return;
        }
        const payload = projectProduct(product, includeCost);
        const gate = catalogGates.shift();
        if (gate) {
          await gate;
        }
        await fulfillJson(route, 200, payload);
        return;
      }
      await fulfillJson(route, 404, { message: "Not found" });
      return;
    }

    if (path.startsWith("/api/inventory/")) {
      if (path === "/api/inventory/presentations" && method === "GET") {
        if (!profile.capabilities.includes("stock:read")) {
          await fulfillJson(route, 403, { message: "Permission denied" });
          return;
        }
        const failure = nextFailure(failures.inventoryListFailures);
        if (failure !== null) {
          await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
          return;
        }
        const queryRaw = url.searchParams.get("query");
        let foldedQuery: string | undefined;
        if (queryRaw !== null) {
          const trimmed = queryRaw.trim();
          if (trimmed.length > 100) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          if (trimmed.length > 0) {
            foldedQuery = trimmed;
          }
        }
        const includeArchivedRaw = url.searchParams.get("includeArchived");
        if (
          includeArchivedRaw !== null &&
          includeArchivedRaw !== "true" &&
          includeArchivedRaw !== "false"
        ) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const includeArchived = includeArchivedRaw === "true";
        const limitRaw = url.searchParams.get("limit");
        let limit = 50;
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
        const after = url.searchParams.get("after");
        if (after !== null && after.length === 0) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const allRows = products.flatMap((product) =>
          product.variants.flatMap((variant) =>
            variant.presentations.map((presentation) => ({
              product,
              variant,
              presentation,
            })),
          ),
        );
        const sorted = [...allRows].sort((first, second) => {
          if (first.presentation.createdAt !== second.presentation.createdAt) {
            return first.presentation.createdAt - second.presentation.createdAt;
          }
          return first.presentation.id.localeCompare(second.presentation.id);
        });
        let candidates = sorted;
        if (after !== null) {
          const anchorIndex = sorted.findIndex(
            (item) => item.presentation.id === after,
          );
          if (anchorIndex === -1) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          candidates = sorted.slice(anchorIndex + 1);
        }
        const filtered = candidates.filter(({ product, variant, presentation }) => {
          if (
            !includeArchived &&
            ((presentation.archivedAt ?? null) !== null ||
              (variant.archivedAt ?? null) !== null ||
              (product.archivedAt ?? null) !== null)
          ) {
            return false;
          }
          return (
            foldedQuery === undefined ||
            hasMatchingWords(
              product.name,
              variant.attributes.map((entry) => entry.value),
              foldedQuery,
            )
          );
        });
        const payload = filtered.slice(0, limit).map(stockRow);
        const gate = inventoryListGates.shift();
        if (gate) {
          await gate;
        }
        await fulfillJson(route, 200, payload);
        return;
      }

      const stockMatch = /^\/api\/inventory\/presentations\/([^/]+)\/stock$/.exec(path);
      if (stockMatch && method === "GET") {
        inFlightStock += 1;
        if (inFlightStock > maxInFlightStock) {
          maxInFlightStock = inFlightStock;
        }
        try {
          if (!profile.capabilities.includes("stock:read")) {
            await fulfillJson(route, 403, { message: "Permission denied" });
            return;
          }
          const presentationId = decodeURIComponent(stockMatch[1] ?? "");
          const scopedFailure = nextFailure(stockFailuresByPresentation.get(presentationId));
          const failure = scopedFailure ?? nextFailure(failures.stockFailures);
          if (failure !== null) {
            await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
            return;
          }
          const record = findPresentationRecord(presentationId);
          if (record === null) {
            await fulfillJson(route, 404, { message: "Catalog presentation not found" });
            return;
          }
          const payload = stockRow(record);
          const scopedGate = stockGatesByPresentation.get(presentationId)?.shift();
          const gate = scopedGate ?? stockGates.shift();
          if (gate) {
            await gate;
          }
          await fulfillJson(route, 200, payload);
          return;
        } finally {
          inFlightStock -= 1;
        }
      }

      const movementsMatch = /^\/api\/inventory\/presentations\/([^/]+)\/movements$/.exec(path);
      if (movementsMatch && method === "GET") {
        if (!profile.capabilities.includes("stock:read")) {
          await fulfillJson(route, 403, { message: "Permission denied" });
          return;
        }
        const failure = nextFailure(failures.movementHistoryFailures);
        if (failure !== null) {
          await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
          return;
        }
        const limitRaw = url.searchParams.get("limit");
        let limit = 50;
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
        const after = url.searchParams.get("after");
        if (after !== null && after.length === 0) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const presentationId = decodeURIComponent(movementsMatch[1] ?? "");
        if (findPresentationRecord(presentationId) === null) {
          await fulfillJson(route, 404, { message: "Catalog presentation not found" });
          return;
        }
        let rows = movements.filter((movement) => movement.presentationId === presentationId);
        if (after !== null) {
          const anchor = rows.find((movement) => movement.id === after);
          if (!anchor) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          rows = rows.filter(
            (movement) =>
              movement.createdAt < anchor.createdAt ||
              (movement.createdAt === anchor.createdAt && movement.id < anchor.id),
          );
        }
        const page = rows
          .sort((first, second) => {
            if (first.createdAt !== second.createdAt) {
              return second.createdAt - first.createdAt;
            }
            return second.id.localeCompare(first.id);
          })
          .slice(0, limit)
          .map((movement) => ({
            id: movement.id,
            presentationId: movement.presentationId,
            kind: movement.kind,
            direction: movement.direction,
            quantity: movement.quantity,
            reason: movement.reason,
            openingId: movement.openingId ?? null,
            createdAt: movement.createdAt,
          }));
        const gate = movementHistoryGates.shift();
        if (gate) {
          await gate;
        }
        await fulfillJson(route, 200, page);
        return;
      }

      if (movementsMatch && method === "POST") {
        if (!profile.capabilities.includes("stock:manage")) {
          await fulfillJson(route, 403, { message: "Permission denied" });
          return;
        }
        const rawKey = route.request().headers()["idempotency-key"];
        if (typeof rawKey !== "string" || !isUuid(rawKey)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const input = parseMovementInput(readBody(route));
        if (input === null) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const presentationId = decodeURIComponent(movementsMatch[1] ?? "");
        const key = rawKey.toLowerCase();
        const failure = nextFailure(failures.movementFailures);
        if (failure !== null) {
          if (appliesOnFailure(failure)) {
            const applied = processMovement(presentationId, input, key);
            if (applied.ok) {
              await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
              return;
            }
            await fulfillJson(route, applied.status, { message: applied.message });
            return;
          }
          await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
          return;
        }
        const processed = processMovement(presentationId, input, key);
        if (!processed.ok) {
          await fulfillJson(route, processed.status, { message: processed.message });
          return;
        }
        await fulfillJson(route, 201, processed.movement);
        return;
      }

      const openingsMatch = /^\/api\/inventory\/presentations\/([^/]+)\/openings$/.exec(path);
      if (openingsMatch && method === "POST") {
        if (!profile.capabilities.includes("stock:manage")) {
          await fulfillJson(route, 403, { message: "Permission denied" });
          return;
        }
        const rawKey = route.request().headers()["idempotency-key"];
        if (typeof rawKey !== "string" || !isUuid(rawKey)) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const body = readBody(route);
        const targetPresentationId = body.targetPresentationId;
        const quantity = body.quantity;
        if (
          typeof targetPresentationId !== "string" ||
          targetPresentationId.length === 0 ||
          typeof quantity !== "number" ||
          !Number.isSafeInteger(quantity) ||
          quantity < 1
        ) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        const sourcePresentationId = decodeURIComponent(openingsMatch[1] ?? "");
        const key = rawKey.toLowerCase();
        const failure = nextFailure(failures.openingFailures);
        if (failure !== null && !appliesOnFailure(failure)) {
          if (typeof failure === "object" && failure.stock !== undefined) {
            for (const [presentationId, state] of Object.entries(failure.stock)) {
              stocks.set(presentationId, { ...state });
            }
          }
          await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
          return;
        }
        const processed = processOpening(
          sourcePresentationId,
          targetPresentationId,
          quantity,
          key,
        );
        if (!processed.ok) {
          await fulfillJson(route, processed.status, { message: processed.message });
          return;
        }
        if (failure !== null) {
          await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
          return;
        }
        await fulfillJson(route, 201, processed.opening);
        return;
      }
    }

    await fulfillJson(route, 404, { message: "Not found" });
  });

  return {
    products,
    movements,
    inFlightStock: () => inFlightStock,
    maxInFlightStock: () => maxInFlightStock,
    fetchLog: () => page.evaluate(() => window.__inventoryFetchLog ?? []),
  };
}
