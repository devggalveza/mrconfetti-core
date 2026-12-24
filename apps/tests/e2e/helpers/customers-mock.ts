import type { Page, Route } from "@playwright/test";

export type MockProfile = {
  userId?: string;
  roles: string[];
  capabilities: string[];
};

export type MockCustomer = {
  id: string;
  type: "individual" | "business";
  name: string;
  phone: string | null;
  taxIdType: "nit" | "consumidor_final";
  taxId: string | null;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type MockCustomerAddress = {
  id: string;
  customerId: string;
  addressLine: string;
  municipio: string | null;
  departamento: string | null;
  reference: string | null;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type MockCustomerFailure =
  | number
  | null
  | { status: number; message?: string; apply?: boolean };

export type MockCustomerOptions = {
  profile: MockProfile;
  customers?: MockCustomer[];
  addresses?: MockCustomerAddress[];
  failures?: {
    listFailures?: MockCustomerFailure[];
    getFailures?: MockCustomerFailure[];
    createFailures?: MockCustomerFailure[];
    updateFailures?: MockCustomerFailure[];
    archiveFailures?: MockCustomerFailure[];
    unarchiveFailures?: MockCustomerFailure[];
    addressCreateFailures?: MockCustomerFailure[];
    addressUpdateFailures?: MockCustomerFailure[];
    addressArchiveFailures?: MockCustomerFailure[];
    addressUnarchiveFailures?: MockCustomerFailure[];
  };
  rejectCustomerName?: string;
  rejectAddressLine?: string;
  staffFailures?: number[];
  sessionGate?: Promise<void>;
  customerGetGates?: (Promise<void> | undefined)[];
  stallCreate?: boolean;
  stallAddressCreate?: boolean;
};

export type CustomerFetchLogEntry = {
  url: string;
  method: string;
  credentials?: RequestCredentials;
  body?: string;
};

declare global {
  interface Window {
    __customersFetchLog?: CustomerFetchLogEntry[];
  }
}

export function createSeedCustomers(): MockCustomer[] {
  return [
    {
      id: "customer-1",
      type: "individual",
      name: "María López",
      phone: "5555-1234",
      taxIdType: "consumidor_final",
      taxId: null,
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: "customer-2",
      type: "business",
      name: "Fiesta S.A.",
      phone: "5555-9000",
      taxIdType: "nit",
      taxId: "1234567-8",
      archivedAt: null,
      createdAt: 1100,
      updatedAt: 1100,
    },
    {
      id: "customer-3",
      type: "individual",
      name: "Cliente archivado",
      phone: null,
      taxIdType: "consumidor_final",
      taxId: null,
      archivedAt: 1500,
      createdAt: 1200,
      updatedAt: 1500,
    },
  ];
}

export function createSeedAddresses(): MockCustomerAddress[] {
  return [
    {
      id: "address-1",
      customerId: "customer-1",
      addressLine: "5a avenida 10-20",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Portón azul",
      archivedAt: null,
      createdAt: 1300,
      updatedAt: 1300,
    },
    {
      id: "address-2",
      customerId: "customer-1",
      addressLine: "Zona 2, casa 4",
      municipio: "Mixco",
      departamento: "Guatemala",
      reference: null,
      archivedAt: 1400,
      createdAt: 1250,
      updatedAt: 1400,
    },
    {
      id: "address-3",
      customerId: "customer-2",
      addressLine: "Calzada Roosevelt 12-34",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: null,
      archivedAt: null,
      createdAt: 1350,
      updatedAt: 1350,
    },
    {
      id: "address-4",
      customerId: "customer-3",
      addressLine: "Diagonal 6, zona 10",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: null,
      archivedAt: 1600,
      createdAt: 1360,
      updatedAt: 1600,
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

function projectCustomer(customer: MockCustomer) {
  return {
    id: customer.id,
    type: customer.type,
    name: customer.name,
    phone: customer.phone,
    taxIdType: customer.taxIdType,
    taxId: customer.taxId,
    archivedAt: customer.archivedAt,
    createdAt: customer.createdAt,
    updatedAt: customer.updatedAt,
  };
}

function projectAddress(address: MockCustomerAddress) {
  return {
    id: address.id,
    customerId: address.customerId,
    addressLine: address.addressLine,
    municipio: address.municipio,
    departamento: address.departamento,
    reference: address.reference,
    archivedAt: address.archivedAt,
    createdAt: address.createdAt,
    updatedAt: address.updatedAt,
  };
}

function nextFailure(sequence: MockCustomerFailure[] | undefined): MockCustomerFailure {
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
    return "Customer not found";
  }
  if (status === 409) {
    return "Conflict";
  }
  return "Temporary failure";
}

function statusOf(failure: Exclude<MockCustomerFailure, null>): number {
  return typeof failure === "number" ? failure : failure.status;
}

function messageOf(failure: Exclude<MockCustomerFailure, null>): string {
  return typeof failure === "number"
    ? defaultErrorMessage(failure)
    : (failure.message ?? defaultErrorMessage(failure.status));
}

function appliesOnFailure(failure: Exclude<MockCustomerFailure, null>): boolean {
  return typeof failure === "object" && failure.apply === true;
}

function validText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && value.trim().length <= max;
}

function nullableText(value: unknown, max: number): { ok: true; value: string | null } | { ok: false } {
  if (value === undefined || value === null) {
    return { ok: true, value: null };
  }
  if (typeof value !== "string") {
    return { ok: false };
  }
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max) {
    return { ok: false };
  }
  return { ok: true, value: trimmed };
}

function optionalNullableText(
  value: unknown,
  max: number,
): { ok: true; value: string | null | undefined } | { ok: false } {
  if (value === undefined) {
    return { ok: true, value: undefined };
  }
  if (value === null) {
    return { ok: true, value: null };
  }
  if (!validText(value, max)) {
    return { ok: false };
  }
  return { ok: true, value: value.trim() };
}

type ParsedCreateCustomer = {
  type: "individual" | "business";
  name: string;
  phone: string | null;
  taxIdType: "nit" | "consumidor_final";
  taxId: string | null;
};

function parseCreateCustomer(body: Record<string, unknown>): ParsedCreateCustomer | null {
  if (body.type !== "individual" && body.type !== "business") {
    return null;
  }
  if (!validText(body.name, 200)) {
    return null;
  }
  const phone = nullableText(body.phone, 40);
  if (!phone.ok) {
    return null;
  }
  if (body.taxIdType === "nit") {
    if (!validText(body.taxId, 30)) {
      return null;
    }
    return {
      type: body.type,
      name: body.name.trim(),
      phone: phone.value,
      taxIdType: "nit",
      taxId: body.taxId.trim(),
    };
  }
  if (body.taxIdType === "consumidor_final") {
    if (body.taxId !== undefined && body.taxId !== null) {
      return null;
    }
    return {
      type: body.type,
      name: body.name.trim(),
      phone: phone.value,
      taxIdType: "consumidor_final",
      taxId: null,
    };
  }
  return null;
}

function parseUpdateCustomer(
  body: Record<string, unknown>,
  existing: MockCustomer,
): MockCustomer | null {
  let changed = false;
  let type = existing.type;
  let name = existing.name;
  let phone = existing.phone;
  let taxIdType = existing.taxIdType;
  let taxId = existing.taxId;
  if (body.type !== undefined) {
    if (body.type !== "individual" && body.type !== "business") {
      return null;
    }
    type = body.type;
    changed = true;
  }
  if (body.name !== undefined) {
    if (!validText(body.name, 200)) {
      return null;
    }
    name = body.name.trim();
    changed = true;
  }
  if (body.phone !== undefined) {
    const phoneValue = nullableText(body.phone, 40);
    if (!phoneValue.ok) {
      return null;
    }
    phone = phoneValue.value;
    changed = true;
  }
  if (body.taxIdType !== undefined) {
    if (body.taxIdType !== "nit" && body.taxIdType !== "consumidor_final") {
      return null;
    }
    taxIdType = body.taxIdType;
    changed = true;
  }
  if (body.taxId !== undefined) {
    if (body.taxId === null) {
      taxId = null;
    } else if (validText(body.taxId, 30)) {
      taxId = body.taxId.trim();
    } else {
      return null;
    }
    changed = true;
  }
  if (!changed) {
    return null;
  }
  if (taxIdType === "nit") {
    if (taxId === null || taxId.length === 0) {
      return null;
    }
  } else if (taxId !== null) {
    return null;
  }
  const updatedAt = Math.max(3000, existing.updatedAt + 1);
  return { ...existing, type, name, phone, taxIdType, taxId, updatedAt };
}

type ParsedAddress = {
  addressLine: string;
  municipio: string | null;
  departamento: string | null;
  reference: string | null;
};

function parseCreateAddress(body: Record<string, unknown>): ParsedAddress | null {
  if (!validText(body.addressLine, 300)) {
    return null;
  }
  const municipio = nullableText(body.municipio, 100);
  const departamento = nullableText(body.departamento, 100);
  const reference = nullableText(body.reference, 300);
  if (!municipio.ok || !departamento.ok || !reference.ok) {
    return null;
  }
  return {
    addressLine: body.addressLine.trim(),
    municipio: municipio.value,
    departamento: departamento.value,
    reference: reference.value,
  };
}

function parseUpdateAddress(
  body: Record<string, unknown>,
  existing: MockCustomerAddress,
): MockCustomerAddress | null {
  let changed = false;
  let addressLine = existing.addressLine;
  let municipio = existing.municipio;
  let departamento = existing.departamento;
  let reference = existing.reference;
  if (body.addressLine !== undefined) {
    if (!validText(body.addressLine, 300)) {
      return null;
    }
    addressLine = body.addressLine.trim();
    changed = true;
  }
  if (body.municipio !== undefined) {
    const value = optionalNullableText(body.municipio, 100);
    if (!value.ok) {
      return null;
    }
    municipio = value.value ?? null;
    changed = true;
  }
  if (body.departamento !== undefined) {
    const value = optionalNullableText(body.departamento, 100);
    if (!value.ok) {
      return null;
    }
    departamento = value.value ?? null;
    changed = true;
  }
  if (body.reference !== undefined) {
    const value = optionalNullableText(body.reference, 300);
    if (!value.ok) {
      return null;
    }
    reference = value.value ?? null;
    changed = true;
  }
  if (!changed) {
    return null;
  }
  return {
    ...existing,
    addressLine,
    municipio,
    departamento,
    reference,
    updatedAt: Math.max(4000, existing.updatedAt + 1),
  };
}

export async function openCustomersApi(page: Page, options: MockCustomerOptions) {
  const customers = options.customers ?? createSeedCustomers();
  const addresses = options.addresses ?? createSeedAddresses();
  const failures = {
    listFailures: [...(options.failures?.listFailures ?? [])],
    getFailures: [...(options.failures?.getFailures ?? [])],
    createFailures: [...(options.failures?.createFailures ?? [])],
    updateFailures: [...(options.failures?.updateFailures ?? [])],
    archiveFailures: [...(options.failures?.archiveFailures ?? [])],
    unarchiveFailures: [...(options.failures?.unarchiveFailures ?? [])],
    addressCreateFailures: [...(options.failures?.addressCreateFailures ?? [])],
    addressUpdateFailures: [...(options.failures?.addressUpdateFailures ?? [])],
    addressArchiveFailures: [...(options.failures?.addressArchiveFailures ?? [])],
    addressUnarchiveFailures: [...(options.failures?.addressUnarchiveFailures ?? [])],
  };
  const profile = {
    userId: options.profile.userId ?? "user-1",
    roles: options.profile.roles,
    capabilities: options.profile.capabilities,
  };
  const staffFailures = [...(options.staffFailures ?? [])];
  const customerGetGates = [...(options.customerGetGates ?? [])];
  let sequence = 100;

  function findCustomer(customerId: string): MockCustomer | undefined {
    return customers.find((item) => item.id === customerId);
  }

  function customerDetail(customer: MockCustomer) {
    return {
      ...projectCustomer(customer),
      addresses: addresses
        .filter((item) => item.customerId === customer.id)
        .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
        .map(projectAddress),
    };
  }

  function findAddress(customerId: string, addressId: string): MockCustomerAddress | undefined {
    return addresses.find((item) => item.id === addressId && item.customerId === customerId);
  }

  await page.addInitScript(
    (stall: { create: boolean; addressCreate: boolean }) => {
      const originalFetch = window.fetch.bind(window);
      window.__customersFetchLog = [];
      let stalledCreate = false;
      let stalledAddress = false;
      const stalledResponse = (init: RequestInit | undefined) => {
        const encoder = new TextEncoder();
        const stream = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(encoder.encode('{"id":"customer-stalled"'));
            init?.signal?.addEventListener("abort", () => {
              controller.error(new DOMException("Aborted", "AbortError"));
            });
          },
        });
        return Promise.resolve(
          new Response(stream, { status: 201, headers: { "content-type": "application/json" } }),
        );
      };
      const wrappedFetch = (input: RequestInfo | URL, init?: RequestInit) => {
        const url =
          typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
        const method = init?.method ?? (input instanceof Request ? input.method : "GET");
        window.__customersFetchLog?.push({
          url,
          method,
          credentials: init?.credentials,
          body: typeof init?.body === "string" ? init.body : undefined,
        });
        if (stall.create && !stalledCreate && url.endsWith("/api/customers") && method === "POST") {
          stalledCreate = true;
          return stalledResponse(init);
        }
        if (
          stall.addressCreate &&
          !stalledAddress &&
          /\/api\/customers\/[^/]+\/addresses$/.test(new URL(url).pathname) &&
          method === "POST"
        ) {
          stalledAddress = true;
          return stalledResponse(init);
        }
        return originalFetch(input, init);
      };
      window.fetch = Object.assign(wrappedFetch, { preconnect: window.fetch.preconnect });
    },
    { create: options.stallCreate ?? false, addressCreate: options.stallAddressCreate ?? false },
  );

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
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, profile);
      return;
    }

    if (path !== "/api/customers" && !path.startsWith("/api/customers/")) {
      await fulfillJson(route, 404, { message: "Not found" });
      return;
    }

    if (!profile.capabilities.includes("customers:manage")) {
      await fulfillJson(route, 403, { message: "Permission denied" });
      return;
    }

    if (path === "/api/customers" && method === "GET") {
      const failure = nextFailure(failures.listFailures);
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      const query = url.searchParams.get("query")?.trim() ?? "";
      const includeArchived = url.searchParams.get("includeArchived") === "true";
      const rawLimit = Number(url.searchParams.get("limit") ?? "50");
      const limit = Number.isInteger(rawLimit) && rawLimit >= 1 && rawLimit <= 100 ? rawLimit : 50;
      const needle = query.toLowerCase();
      const result = customers
        .filter((customer) => includeArchived || customer.archivedAt === null)
        .filter((customer) => {
          if (needle.length === 0) {
            return true;
          }
          return (
            customer.name.toLowerCase().includes(needle) ||
            (customer.phone ?? "").toLowerCase().includes(needle) ||
            (customer.taxId ?? "").toLowerCase().includes(needle)
          );
        })
        .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
        .slice(0, limit)
        .map(projectCustomer);
      await fulfillJson(route, 200, result);
      return;
    }

    if (path === "/api/customers" && method === "POST") {
      const failure = nextFailure(failures.createFailures);
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      const parsed = parseCreateCustomer(readBody(route));
      if (parsed === null || parsed.name === options.rejectCustomerName) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      sequence += 1;
      const customer: MockCustomer = {
        id: `customer-${sequence}`,
        ...parsed,
        archivedAt: null,
        createdAt: 2000,
        updatedAt: 2000,
      };
      customers.push(customer);
      await fulfillJson(route, 201, { ...projectCustomer(customer), addresses: [] });
      return;
    }

    const archiveCustomerMatch = /^\/api\/customers\/([^/]+)\/archive$/.exec(path);
    if (archiveCustomerMatch && method === "POST") {
      const customerId = decodeURIComponent(archiveCustomerMatch[1] ?? "");
      const customer = findCustomer(customerId);
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      const failure = nextFailure(failures.archiveFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      if (customer.archivedAt === null) {
        const updatedAt = Math.max(2500, customer.updatedAt + 1);
        customer.archivedAt = updatedAt;
        customer.updatedAt = updatedAt;
      }
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, customerDetail(customer));
      return;
    }

    const unarchiveCustomerMatch = /^\/api\/customers\/([^/]+)\/unarchive$/.exec(path);
    if (unarchiveCustomerMatch && method === "POST") {
      const customerId = decodeURIComponent(unarchiveCustomerMatch[1] ?? "");
      const customer = findCustomer(customerId);
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      const failure = nextFailure(failures.unarchiveFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      if (customer.archivedAt !== null) {
        const updatedAt = Math.max(2500, customer.updatedAt + 1);
        customer.archivedAt = null;
        customer.updatedAt = updatedAt;
      }
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, customerDetail(customer));
      return;
    }

    const addAddressMatch = /^\/api\/customers\/([^/]+)\/addresses$/.exec(path);
    if (addAddressMatch && method === "POST") {
      const customerId = decodeURIComponent(addAddressMatch[1] ?? "");
      const customer = findCustomer(customerId);
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      const failure = nextFailure(failures.addressCreateFailures);
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      if (customer.archivedAt !== null) {
        await fulfillJson(route, 409, { message: "Customer is archived" });
        return;
      }
      const parsed = parseCreateAddress(readBody(route));
      if (parsed === null || parsed.addressLine === options.rejectAddressLine) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      sequence += 1;
      const address: MockCustomerAddress = {
        id: `address-${sequence}`,
        customerId,
        ...parsed,
        archivedAt: null,
        createdAt: 3000,
        updatedAt: 3000,
      };
      addresses.push(address);
      await fulfillJson(route, 201, projectAddress(address));
      return;
    }

    const archiveAddressMatch = /^\/api\/customers\/([^/]+)\/addresses\/([^/]+)\/archive$/.exec(path);
    if (archiveAddressMatch && method === "POST") {
      const customerId = decodeURIComponent(archiveAddressMatch[1] ?? "");
      const addressId = decodeURIComponent(archiveAddressMatch[2] ?? "");
      const address = findAddress(customerId, addressId);
      if (!address) {
        await fulfillJson(route, 404, { message: "Customer delivery address not found" });
        return;
      }
      const failure = nextFailure(failures.addressArchiveFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      if (address.archivedAt === null) {
        const updatedAt = Math.max(3500, address.updatedAt + 1);
        address.archivedAt = updatedAt;
        address.updatedAt = updatedAt;
      }
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, projectAddress(address));
      return;
    }

    const unarchiveAddressMatch = /^\/api\/customers\/([^/]+)\/addresses\/([^/]+)\/unarchive$/.exec(
      path,
    );
    if (unarchiveAddressMatch && method === "POST") {
      const customerId = decodeURIComponent(unarchiveAddressMatch[1] ?? "");
      const addressId = decodeURIComponent(unarchiveAddressMatch[2] ?? "");
      const address = findAddress(customerId, addressId);
      if (!address) {
        await fulfillJson(route, 404, { message: "Customer delivery address not found" });
        return;
      }
      const customer = findCustomer(customerId);
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      if (customer.archivedAt !== null) {
        await fulfillJson(route, 409, { message: "Customer is archived" });
        return;
      }
      const failure = nextFailure(failures.addressUnarchiveFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      if (address.archivedAt !== null) {
        const updatedAt = Math.max(3500, address.updatedAt + 1);
        address.archivedAt = null;
        address.updatedAt = updatedAt;
      }
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, projectAddress(address));
      return;
    }

    const addressMatch = /^\/api\/customers\/([^/]+)\/addresses\/([^/]+)$/.exec(path);
    if (addressMatch && method === "PATCH") {
      const customerId = decodeURIComponent(addressMatch[1] ?? "");
      const addressId = decodeURIComponent(addressMatch[2] ?? "");
      const address = findAddress(customerId, addressId);
      if (!address) {
        await fulfillJson(route, 404, { message: "Customer delivery address not found" });
        return;
      }
      const customer = findCustomer(customerId);
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      const failure = nextFailure(failures.addressUpdateFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      if (customer.archivedAt !== null) {
        await fulfillJson(route, 409, { message: "Customer is archived" });
        return;
      }
      const parsed = parseUpdateAddress(readBody(route), address);
      if (parsed === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      Object.assign(address, parsed);
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, projectAddress(address));
      return;
    }

    const customerMatch = /^\/api\/customers\/([^/]+)$/.exec(path);
    if (customerMatch && method === "GET") {
      const failure = nextFailure(failures.getFailures);
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      const customer = findCustomer(decodeURIComponent(customerMatch[1] ?? ""));
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      const payload = customerDetail(customer);
      const gate = customerGetGates.shift();
      if (gate) {
        await gate;
      }
      await fulfillJson(route, 200, payload);
      return;
    }

    if (customerMatch && method === "PATCH") {
      const customerId = decodeURIComponent(customerMatch[1] ?? "");
      const customer = findCustomer(customerId);
      if (!customer) {
        await fulfillJson(route, 404, { message: "Customer not found" });
        return;
      }
      if (customer.archivedAt !== null) {
        await fulfillJson(route, 409, { message: "Customer is archived" });
        return;
      }
      const failure = nextFailure(failures.updateFailures);
      if (failure !== null && !appliesOnFailure(failure)) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      const parsed = parseUpdateCustomer(readBody(route), customer);
      if (parsed === null) {
        await fulfillJson(route, 400, { message: "Invalid request" });
        return;
      }
      Object.assign(customer, parsed);
      if (failure !== null) {
        await fulfillJson(route, statusOf(failure), { message: messageOf(failure) });
        return;
      }
      await fulfillJson(route, 200, customerDetail(customer));
      return;
    }

    await fulfillJson(route, 404, { message: "Not found" });
  });

  return {
    customers,
    addresses,
    fetchLog: () => page.evaluate(() => window.__customersFetchLog ?? []),
  };
}
