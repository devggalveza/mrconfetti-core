import {
  AddCustomerAddressBodySchema,
  CreateCustomerBodySchema,
  CustomerAddressResponseSchema,
  CustomerDetailResponseSchema,
  CustomerErrorResponseSchema,
  CustomerListResponseSchema,
  UpdateCustomerAddressBodySchema,
  UpdateCustomerBodySchema,
  type AddCustomerAddressBody,
  type CreateCustomerBody,
  type CustomerAddressResponse,
  type CustomerDetailResponse,
  type CustomerListResponse,
  type CustomerResponse,
  type CustomerTaxIdType,
  type CustomerType,
  type UpdateCustomerAddressBody,
  type UpdateCustomerBody,
} from "./customers-contracts";
import { openTimedRequest } from "./server-api";

export {
  AddCustomerAddressBodySchema,
  CreateCustomerBodySchema,
  CustomerAddressResponseSchema,
  CustomerDetailResponseSchema,
  CustomerErrorResponseSchema,
  CustomerListResponseSchema,
  UpdateCustomerAddressBodySchema,
  UpdateCustomerBodySchema,
};
export type {
  AddCustomerAddressBody,
  CreateCustomerBody,
  CustomerAddressResponse,
  CustomerDetailResponse,
  CustomerListResponse,
  CustomerResponse,
  CustomerTaxIdType,
  CustomerType,
  UpdateCustomerAddressBody,
  UpdateCustomerBody,
};

export type CustomerFailure =
  | { kind: "forbidden" }
  | { kind: "unauthenticated" }
  | { kind: "invalid"; message: string | null }
  | { kind: "conflict"; message: string | null }
  | { kind: "not-found" }
  | { kind: "unavailable" };

export type CustomerResult<T> =
  | { ok: true; data: T }
  | { ok: false; failure: CustomerFailure };

type Parseable<T> = {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
};

const JSON_HEADERS = { "Content-Type": "application/json" };

function readErrorMessage(text: string): string | null {
  try {
    const payload: unknown = JSON.parse(text);
    const parsed = CustomerErrorResponseSchema.safeParse(payload);
    return parsed.success ? parsed.data.message : null;
  } catch {
    return null;
  }
}

async function customerRequest<T>(
  base: string,
  path: string,
  options: {
    method: "GET" | "POST" | "PATCH";
    body?: unknown;
    schema: Parseable<T>;
    expectedStatus: number;
  },
): Promise<CustomerResult<T>> {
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
      response.close();
      return { ok: false, failure: { kind: "not-found" } };
    }
    if (response.status === 400) {
      return {
        ok: false,
        failure: { kind: "invalid", message: readErrorMessage(await response.text()) },
      };
    }
    if (response.status === 409) {
      return {
        ok: false,
        failure: { kind: "conflict", message: readErrorMessage(await response.text()) },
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

export function listCustomers(
  base: string,
  filters: { query?: string; includeArchived?: boolean; limit?: number } = {},
) {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query !== undefined && query.length > 0) {
    params.set("query", query);
  }
  if (filters.includeArchived === true) {
    params.set("includeArchived", "true");
  }
  if (filters.limit !== undefined) {
    params.set("limit", String(filters.limit));
  }
  const search = params.toString();
  const path = search.length > 0 ? `/api/customers?${search}` : "/api/customers";
  return customerRequest<CustomerListResponse>(base, path, {
    method: "GET",
    schema: CustomerListResponseSchema,
    expectedStatus: 200,
  });
}

export function getCustomer(base: string, customerId: string) {
  return customerRequest<CustomerDetailResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}`,
    { method: "GET", schema: CustomerDetailResponseSchema, expectedStatus: 200 },
  );
}

export function createCustomer(base: string, body: CreateCustomerBody) {
  return customerRequest<CustomerDetailResponse>(base, "/api/customers", {
    method: "POST",
    body,
    schema: CustomerDetailResponseSchema,
    expectedStatus: 201,
  });
}

export function updateCustomer(base: string, customerId: string, body: UpdateCustomerBody) {
  return customerRequest<CustomerDetailResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}`,
    { method: "PATCH", body, schema: CustomerDetailResponseSchema, expectedStatus: 200 },
  );
}

export function archiveCustomer(base: string, customerId: string) {
  return customerRequest<CustomerDetailResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}/archive`,
    { method: "POST", schema: CustomerDetailResponseSchema, expectedStatus: 200 },
  );
}

export function unarchiveCustomer(base: string, customerId: string) {
  return customerRequest<CustomerDetailResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}/unarchive`,
    { method: "POST", schema: CustomerDetailResponseSchema, expectedStatus: 200 },
  );
}

export function addCustomerAddress(base: string, customerId: string, body: AddCustomerAddressBody) {
  return customerRequest<CustomerAddressResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}/addresses`,
    { method: "POST", body, schema: CustomerAddressResponseSchema, expectedStatus: 201 },
  );
}

export function updateCustomerAddress(
  base: string,
  customerId: string,
  addressId: string,
  body: UpdateCustomerAddressBody,
) {
  return customerRequest<CustomerAddressResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}/addresses/${encodeURIComponent(addressId)}`,
    { method: "PATCH", body, schema: CustomerAddressResponseSchema, expectedStatus: 200 },
  );
}

export function archiveCustomerAddress(base: string, customerId: string, addressId: string) {
  return customerRequest<CustomerAddressResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}/addresses/${encodeURIComponent(addressId)}/archive`,
    { method: "POST", schema: CustomerAddressResponseSchema, expectedStatus: 200 },
  );
}

export function unarchiveCustomerAddress(
  base: string,
  customerId: string,
  addressId: string,
) {
  return customerRequest<CustomerAddressResponse>(
    base,
    `/api/customers/${encodeURIComponent(customerId)}/addresses/${encodeURIComponent(addressId)}/unarchive`,
    { method: "POST", schema: CustomerAddressResponseSchema, expectedStatus: 200 },
  );
}

export function customerTypeLabel(type: "individual" | "business"): string {
  return type === "business" ? "Empresa" : "Persona";
}

export function customerTaxIdLabel(customer: {
  taxIdType: "nit" | "consumidor_final";
  taxId: string | null;
}): string {
  if (customer.taxIdType === "nit") {
    return `NIT: ${customer.taxId ?? ""}`;
  }
  return "Consumidor final";
}

export function customerConflictMessage(message: string | null): string {
  if (message === "Customer is archived") {
    return "El cliente está archivado y no admite cambios.";
  }
  return "Otro cambio se guardó al mismo tiempo; intentá de nuevo.";
}
