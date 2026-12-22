import { describe, expect, it } from "vitest";

import {
  AddCustomerAddressBodySchema,
  CreateCustomerBodySchema,
  CustomerAddressResponseSchema,
  CustomerDetailResponseSchema,
  CustomerErrorResponseSchema,
  CustomerListResponseSchema,
  CustomerResponseSchema,
  CustomerTaxIdTypeSchema,
  CustomerTypeSchema,
  ListCustomersQuerySchema,
  UpdateCustomerAddressBodySchema,
  UpdateCustomerBodySchema,
  addCustomerAddressRoute,
  archiveCustomerAddressRoute,
  archiveCustomerRoute,
  createCustomerRoute,
  createOpenApiDocument,
  getCustomerRoute,
  listCustomersRoute,
  openApiDocument,
  unarchiveCustomerAddressRoute,
  unarchiveCustomerRoute,
  updateCustomerAddressRoute,
  updateCustomerRoute,
} from "@mrconfetti-core/api";

const CUSTOMER_ID = "11111111-1111-4111-8111-111111111111";
const ADDRESS_ID = "22222222-2222-4222-8222-222222222222";
const MAX_EPOCH_MS = 8_640_000_000_000_000;

const CUSTOMER = {
  id: CUSTOMER_ID,
  type: "individual",
  name: "Ana Pérez",
  phone: "5555-1234",
  taxIdType: "consumidor_final",
  taxId: null,
  archivedAt: null,
  createdAt: 1000,
  updatedAt: 1000,
} as const;

const ADDRESS = {
  id: ADDRESS_ID,
  customerId: CUSTOMER_ID,
  addressLine: "5a avenida 10-20 zona 1",
  municipio: "Guatemala",
  departamento: "Guatemala",
  reference: "Casa verde",
  archivedAt: null,
  createdAt: 1100,
  updatedAt: 1100,
} as const;

describe("customer response schemas", () => {
  it("accepts individual consumidor final and business NIT customers", () => {
    expect(CustomerResponseSchema.parse(CUSTOMER)).toEqual(CUSTOMER);
    const business = {
      ...CUSTOMER,
      type: "business",
      name: "Eventos del Valle, S.A.",
      phone: null,
      taxIdType: "nit",
      taxId: "12345678-9",
      archivedAt: 1200,
      updatedAt: 1200,
    };
    expect(CustomerResponseSchema.parse(business)).toEqual(business);
    expect(CustomerResponseSchema.safeParse({ ...CUSTOMER, type: "guest" }).success).toBe(false);
    expect(CustomerResponseSchema.safeParse({ ...CUSTOMER, taxIdType: "cf" }).success).toBe(false);
    expect(CustomerResponseSchema.safeParse({ ...CUSTOMER, name: "" }).success).toBe(false);
    expect(CustomerResponseSchema.safeParse({ ...CUSTOMER, name: "n".repeat(201) }).success).toBe(
      false,
    );
    expect(CustomerResponseSchema.safeParse({ ...CUSTOMER, phone: "1".repeat(41) }).success).toBe(
      false,
    );
    expect(CustomerResponseSchema.safeParse({ ...CUSTOMER, taxId: "1".repeat(31) }).success).toBe(
      false,
    );
    expect(
      CustomerResponseSchema.safeParse({ ...CUSTOMER, createdAt: MAX_EPOCH_MS + 1 }).success,
    ).toBe(false);
    expect(
      CustomerResponseSchema.safeParse({ ...CUSTOMER, archivedAt: undefined }).success,
    ).toBe(false);
  });

  it("accepts addresses and customer details with several addresses", () => {
    expect(CustomerAddressResponseSchema.parse(ADDRESS)).toEqual(ADDRESS);
    expect(
      CustomerAddressResponseSchema.safeParse({ ...ADDRESS, addressLine: "a".repeat(301) }).success,
    ).toBe(false);
    expect(
      CustomerAddressResponseSchema.safeParse({ ...ADDRESS, municipio: "m".repeat(101) }).success,
    ).toBe(false);
    expect(
      CustomerAddressResponseSchema.safeParse({ ...ADDRESS, departamento: "d".repeat(101) })
        .success,
    ).toBe(false);
    expect(
      CustomerAddressResponseSchema.safeParse({ ...ADDRESS, reference: "r".repeat(301) }).success,
    ).toBe(false);

    const detail = { ...CUSTOMER, addresses: [ADDRESS, { ...ADDRESS, id: "33333333-3333-4333-8333-333333333333", archivedAt: 1300 }] };
    expect(CustomerDetailResponseSchema.parse(detail)).toEqual(detail);
    expect(
      CustomerDetailResponseSchema.safeParse({ ...CUSTOMER, addresses: [{ ...ADDRESS, customerId: "" }] }).success,
    ).toBe(false);
    expect(CustomerListResponseSchema.parse([CUSTOMER])).toEqual([CUSTOMER]);
  });

  it("publishes enums and an error body contract", () => {
    expect(CustomerTypeSchema.options).toEqual(["individual", "business"]);
    expect(CustomerTaxIdTypeSchema.options).toEqual(["nit", "consumidor_final"]);
    expect(CustomerErrorResponseSchema.parse({ message: "Invalid request" })).toEqual({
      message: "Invalid request",
    });
    expect(CustomerErrorResponseSchema.safeParse({}).success).toBe(false);
  });
});

describe("customer request schemas", () => {
  it("accepts consumidor final without a NIT and business customers with a NIT", () => {
    expect(
      CreateCustomerBodySchema.parse({
        type: "individual",
        name: "  Ana Pérez  ",
        taxIdType: "consumidor_final",
      }),
    ).toEqual({ type: "individual", name: "Ana Pérez", taxIdType: "consumidor_final" });
    expect(
      CreateCustomerBodySchema.parse({
        type: "individual",
        name: "Ana Pérez",
        taxIdType: "consumidor_final",
        taxId: null,
        phone: null,
      }),
    ).toMatchObject({ taxIdType: "consumidor_final", taxId: null, phone: null });
    expect(
      CreateCustomerBodySchema.parse({
        type: "business",
        name: "Eventos del Valle, S.A.",
        phone: " 2222-3333 ",
        taxIdType: "nit",
        taxId: " 12345678-9 ",
      }),
    ).toEqual({
      type: "business",
      name: "Eventos del Valle, S.A.",
      phone: "2222-3333",
      taxIdType: "nit",
      taxId: "12345678-9",
    });
  });

  it("rejects invalid customer creation bodies", () => {
    const valid = { type: "individual", name: "Ana Pérez", taxIdType: "consumidor_final" } as const;
    expect(CreateCustomerBodySchema.safeParse({ ...valid, name: "   " }).success).toBe(false);
    expect(CreateCustomerBodySchema.safeParse({ ...valid, name: "n".repeat(201) }).success).toBe(false);
    expect(CreateCustomerBodySchema.safeParse({ ...valid, type: "company" }).success).toBe(false);
    expect(CreateCustomerBodySchema.safeParse({ ...valid, taxId: "12345678-9" }).success).toBe(false);
    expect(
      CreateCustomerBodySchema.safeParse({ type: "business", name: "Empresa", taxIdType: "nit" })
        .success,
    ).toBe(false);
    expect(
      CreateCustomerBodySchema.safeParse({
        type: "business",
        name: "Empresa",
        taxIdType: "nit",
        taxId: "1".repeat(31),
      }).success,
    ).toBe(false);
    expect(CreateCustomerBodySchema.safeParse({ ...valid, phone: "1".repeat(41) }).success).toBe(
      false,
    );
    expect(CreateCustomerBodySchema.safeParse({ ...valid, taxIdType: "cf" }).success).toBe(false);
  });

  it("accepts partial customer updates with at least one field", () => {
    expect(UpdateCustomerBodySchema.parse({ name: "  Ana María  " })).toEqual({
      name: "Ana María",
    });
    expect(UpdateCustomerBodySchema.parse({ phone: null })).toEqual({ phone: null });
    expect(
      UpdateCustomerBodySchema.parse({
        type: "business",
        taxIdType: "nit",
        taxId: "12345678-9",
      }),
    ).toEqual({ type: "business", taxIdType: "nit", taxId: "12345678-9" });
    expect(UpdateCustomerBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateCustomerBodySchema.safeParse({ name: "" }).success).toBe(false);
    expect(UpdateCustomerBodySchema.safeParse({ phone: "1".repeat(41) }).success).toBe(false);
    expect(UpdateCustomerBodySchema.safeParse({ taxId: "1".repeat(31) }).success).toBe(false);
    expect(UpdateCustomerBodySchema.safeParse({ taxIdType: "other" }).success).toBe(false);
  });

  it("accepts address creation and partial address updates with at least one field", () => {
    expect(
      AddCustomerAddressBodySchema.parse({
        addressLine: "  5a avenida 10-20 zona 1  ",
        municipio: "Guatemala",
        departamento: "Guatemala",
        reference: "Casa verde",
      }),
    ).toEqual({
      addressLine: "5a avenida 10-20 zona 1",
      municipio: "Guatemala",
      departamento: "Guatemala",
      reference: "Casa verde",
    });
    expect(AddCustomerAddressBodySchema.safeParse({ addressLine: "   " }).success).toBe(false);
    expect(
      AddCustomerAddressBodySchema.safeParse({ addressLine: "a".repeat(301) }).success,
    ).toBe(false);
    expect(
      AddCustomerAddressBodySchema.safeParse({
        addressLine: "5a avenida",
        municipio: "m".repeat(101),
      }).success,
    ).toBe(false);
    expect(UpdateCustomerAddressBodySchema.parse({ reference: null })).toEqual({
      reference: null,
    });
    expect(UpdateCustomerAddressBodySchema.parse({ addressLine: "Nueva" })).toEqual({
      addressLine: "Nueva",
    });
    expect(UpdateCustomerAddressBodySchema.safeParse({}).success).toBe(false);
    expect(UpdateCustomerAddressBodySchema.safeParse({ reference: "r".repeat(301) }).success).toBe(
      false,
    );
  });

  it("validates and coerces bounded list query parameters", () => {
    expect(ListCustomersQuerySchema.parse({})).toEqual({});
    expect(ListCustomersQuerySchema.parse({ query: "  ana  ", limit: "25", includeArchived: "true" })).toEqual({
      query: "ana",
      limit: 25,
      includeArchived: true,
    });
    expect(ListCustomersQuerySchema.parse({ includeArchived: "false" })).toEqual({
      includeArchived: false,
    });
    expect(ListCustomersQuerySchema.safeParse({ limit: "0" }).success).toBe(false);
    expect(ListCustomersQuerySchema.safeParse({ limit: "101" }).success).toBe(false);
    expect(ListCustomersQuerySchema.safeParse({ limit: "1.5" }).success).toBe(false);
    expect(ListCustomersQuerySchema.safeParse({ limit: "many" }).success).toBe(false);
    expect(ListCustomersQuerySchema.safeParse({ query: "q".repeat(101) }).success).toBe(false);
    expect(ListCustomersQuerySchema.safeParse({ includeArchived: "maybe" }).success).toBe(false);
  });
});

describe("customer route contracts", () => {
  const routes = [
    [listCustomersRoute, "get", "/api/customers", 200],
    [createCustomerRoute, "post", "/api/customers", 201],
    [getCustomerRoute, "get", "/api/customers/{customerId}", 200],
    [updateCustomerRoute, "patch", "/api/customers/{customerId}", 200],
    [archiveCustomerRoute, "post", "/api/customers/{customerId}/archive", 200],
    [unarchiveCustomerRoute, "post", "/api/customers/{customerId}/unarchive", 200],
    [addCustomerAddressRoute, "post", "/api/customers/{customerId}/addresses", 201],
    [
      updateCustomerAddressRoute,
      "patch",
      "/api/customers/{customerId}/addresses/{addressId}",
      200,
    ],
    [
      archiveCustomerAddressRoute,
      "post",
      "/api/customers/{customerId}/addresses/{addressId}/archive",
      200,
    ],
    [
      unarchiveCustomerAddressRoute,
      "post",
      "/api/customers/{customerId}/addresses/{addressId}/unarchive",
      200,
    ],
  ] as const;

  it.each(routes)("defines a plain authenticated customer route %s", (route, method, path, status) => {
    const contract = route as {
      method: string;
      path: string;
      tags: string[];
      security: unknown;
      responses: Record<number, { description: string }>;
    };
    expect(contract.method).toBe(method);
    expect(contract.path).toBe(path);
    expect(contract.tags).toEqual(["Customers"]);
    expect(contract.security).toEqual([{ bearerAuth: [] }]);
    expect(contract.responses[status]?.description).toEqual(expect.any(String));
    expect(contract.responses[400]).toBeDefined();
    expect(contract.responses[401]).toBeDefined();
    expect(contract.responses[403]).toBeDefined();
    expect(contract.responses[404]).toBeDefined();
    expect(contract.responses[409]).toBeDefined();
    expect(contract.responses[500]).toBeDefined();
    expect("getRoutingPath" in route).toBe(false);
  });

  it("publishes customer operations and components in the shared OpenAPI document", () => {
    const document = createOpenApiDocument();
    const paths = document.paths as unknown as Record<
      string,
      Record<string, { tags: string[]; security: unknown }>
    >;
    for (const [route, method, path] of routes) {
      const operation = paths[path]?.[method];
      expect(operation?.tags).toEqual(route.tags);
      expect(operation?.security).toEqual(route.security);
    }
    const schemas = document.components.schemas as unknown as Record<
      string,
      {
        properties?: Record<string, Record<string, unknown>>;
        required?: string[];
        minProperties?: number;
      }
    >;
    expect(schemas.CustomerResponse).toBeDefined();
    expect(schemas.CustomerAddressResponse).toBeDefined();
    expect(schemas.CustomerDetailResponse).toBeDefined();
    expect(schemas.CustomerListResponse).toBeDefined();
    expect(schemas.CustomerErrorResponse).toBeDefined();
    expect(schemas.CreateCustomerRequest).toBeDefined();
    expect(schemas.UpdateCustomerRequest).toBeDefined();
    expect(schemas.AddCustomerAddressRequest).toBeDefined();
    expect(schemas.UpdateCustomerAddressRequest).toBeDefined();
    expect(openApiDocument).toEqual(document);
  });

  it("publishes full customer contract constraints and bounded query parameters", () => {
    const document = createOpenApiDocument();
    const schemas = document.components.schemas as unknown as Record<
      string,
      {
        properties?: Record<string, Record<string, unknown>>;
        required?: string[];
        minProperties?: number;
        oneOf?: Array<{ properties?: Record<string, Record<string, unknown>>; required?: string[] }>;
      }
    >;
    expect(schemas.CustomerResponse?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      type: { type: "string", enum: ["individual", "business"] },
      name: { type: "string", minLength: 1, maxLength: 200 },
      phone: { type: ["string", "null"], minLength: 1, maxLength: 40 },
      taxIdType: { type: "string", enum: ["nit", "consumidor_final"] },
      taxId: { type: ["string", "null"], minLength: 1, maxLength: 30 },
      archivedAt: { type: ["integer", "null"], minimum: 0, maximum: MAX_EPOCH_MS },
      createdAt: { type: "integer", minimum: 0, maximum: MAX_EPOCH_MS },
      updatedAt: { type: "integer", minimum: 0, maximum: MAX_EPOCH_MS },
    });
    expect(schemas.CustomerAddressResponse?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      customerId: { type: "string", minLength: 1 },
      addressLine: { type: "string", minLength: 1, maxLength: 300 },
      municipio: { type: ["string", "null"], minLength: 1, maxLength: 100 },
      departamento: { type: ["string", "null"], minLength: 1, maxLength: 100 },
      reference: { type: ["string", "null"], minLength: 1, maxLength: 300 },
    });
    expect(schemas.CustomerDetailResponse?.properties).toMatchObject({
      id: { type: "string", minLength: 1 },
      addresses: { type: "array" },
    });
    expect(schemas.CreateCustomerRequest?.properties).toMatchObject({
      type: { type: "string", enum: ["individual", "business"] },
      name: { type: "string", minLength: 1, maxLength: 200 },
      phone: { type: ["string", "null"], minLength: 1, maxLength: 40 },
      taxIdType: { type: "string", enum: ["nit", "consumidor_final"] },
      taxId: { type: ["string", "null"], minLength: 1, maxLength: 30 },
    });
    expect(schemas.UpdateCustomerRequest).toMatchObject({
      minProperties: 1,
      properties: {
        type: { type: "string", enum: ["individual", "business"] },
        name: { type: "string", minLength: 1, maxLength: 200 },
        phone: { type: ["string", "null"], minLength: 1, maxLength: 40 },
        taxIdType: { type: "string", enum: ["nit", "consumidor_final"] },
        taxId: { type: ["string", "null"], minLength: 1, maxLength: 30 },
      },
    });
    expect(schemas.AddCustomerAddressRequest).toMatchObject({
      required: ["addressLine"],
      properties: {
        addressLine: { type: "string", minLength: 1, maxLength: 300 },
        municipio: { type: ["string", "null"], minLength: 1, maxLength: 100 },
        departamento: { type: ["string", "null"], minLength: 1, maxLength: 100 },
        reference: { type: ["string", "null"], minLength: 1, maxLength: 300 },
      },
    });
    expect(schemas.UpdateCustomerAddressRequest).toMatchObject({
      minProperties: 1,
      properties: {
        addressLine: { type: "string", minLength: 1, maxLength: 300 },
        municipio: { type: ["string", "null"], minLength: 1, maxLength: 100 },
        departamento: { type: ["string", "null"], minLength: 1, maxLength: 100 },
        reference: { type: ["string", "null"], minLength: 1, maxLength: 300 },
      },
    });

    const paths = document.paths as unknown as Record<
      string,
      Record<
        string,
        {
          parameters?: Array<{
            name: string;
            in: string;
            required: boolean;
            schema: Record<string, unknown>;
          }>;
        }
      >
    >;
    const listParameters = paths["/api/customers"]?.get?.parameters ?? [];
    expect(listParameters).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "query",
          in: "query",
          required: false,
          schema: expect.objectContaining({ type: "string", maxLength: 100 }),
        }),
        expect.objectContaining({
          name: "limit",
          in: "query",
          required: false,
          schema: { type: "integer", minimum: 1, maximum: 100 },
        }),
        expect.objectContaining({
          name: "includeArchived",
          in: "query",
          required: false,
          schema: { type: "boolean" },
        }),
      ]),
    );
    const paramSchema = (path: string, method: string, name: string) =>
      paths[path]?.[method]?.parameters?.find((parameter) => parameter.name === name)?.schema;
    expect(paramSchema("/api/customers/{customerId}", "get", "customerId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(paramSchema("/api/customers/{customerId}", "patch", "customerId")).toEqual({
      type: "string",
      minLength: 1,
    });
    expect(
      paramSchema("/api/customers/{customerId}/addresses/{addressId}", "patch", "customerId"),
    ).toEqual({ type: "string", minLength: 1 });
    expect(
      paramSchema("/api/customers/{customerId}/addresses/{addressId}", "patch", "addressId"),
    ).toEqual({ type: "string", minLength: 1 });
  });
});
