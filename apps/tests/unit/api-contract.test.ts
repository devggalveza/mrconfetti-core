import { describe, expect, it } from "vitest";

import {
  createOpenApiDocument,
  healthRoute,
  HealthResponseSchema,
  openApiDocument,
  privateRoute,
  PrivateDataResponseSchema,
  UnauthorizedResponseSchema,
} from "@mrconfetti-core/api";

describe("HealthResponseSchema", () => {
  it("accepts the service health payload", () => {
    expect(HealthResponseSchema.parse({ status: "ok" })).toEqual({ status: "ok" });
  });

  it("rejects an unknown status", () => {
    expect(() => HealthResponseSchema.parse({ status: "degraded" })).toThrow();
  });
});

describe("PrivateDataResponseSchema", () => {
  it("accepts a nullable user name", () => {
    const payload = {
      message: "This is private",
      user: { id: "user-1", email: "person@example.com", name: null },
    };

    expect(PrivateDataResponseSchema.parse(payload)).toEqual(payload);
  });

  it("rejects a payload without a user", () => {
    expect(() => PrivateDataResponseSchema.parse({ message: "This is private" })).toThrow();
  });
});

describe("UnauthorizedResponseSchema", () => {
  it("accepts the authentication error payload", () => {
    expect(UnauthorizedResponseSchema.parse({ message: "Authentication required" })).toEqual({
      message: "Authentication required",
    });
  });

  it("rejects a payload without a message", () => {
    expect(() => UnauthorizedResponseSchema.parse({})).toThrow();
  });
});

describe("healthRoute", () => {
  it("defines the health contract as a plain route definition", () => {
    expect(healthRoute.method).toBe("get");
    expect(healthRoute.path).toBe("/health");
    expect(healthRoute.tags).toEqual(["System"]);
    expect(healthRoute.responses[200].description).toBe("Service health");
    expect(healthRoute.responses[200].content["application/json"].schema).toBe(
      HealthResponseSchema,
    );
    expect("getRoutingPath" in healthRoute).toBe(false);
  });
});

describe("privateRoute", () => {
  it("defines the authenticated example contract as a plain route definition", () => {
    expect(privateRoute.method).toBe("get");
    expect(privateRoute.path).toBe("/private");
    expect(privateRoute.tags).toEqual(["Example"]);
    expect(privateRoute.security).toEqual([{ bearerAuth: [] }]);
    expect(privateRoute.responses[200].description).toBe("Private user data");
    expect(privateRoute.responses[200].content["application/json"].schema).toBe(
      PrivateDataResponseSchema,
    );
    expect(privateRoute.responses[401].description).toBe("Authentication required");
    expect(privateRoute.responses[401].content["application/json"].schema).toBe(
      UnauthorizedResponseSchema,
    );
    expect("getRoutingPath" in privateRoute).toBe(false);
  });
});

describe("createOpenApiDocument", () => {
  it("publishes the health and private paths with their schemas", () => {
    const document = createOpenApiDocument();

    expect(document.openapi).toBe("3.1.0");
    expect(document.paths["/health"].get.responses["200"].content["application/json"].schema).toEqual({
      $ref: "#/components/schemas/HealthResponse",
    });
    expect(document.paths["/private"].get.responses["401"].content["application/json"].schema).toEqual({
      $ref: "#/components/schemas/UnauthorizedResponse",
    });
    expect(document.components.schemas.HealthResponse.required).toEqual(["status"]);
  });

  it("derives operations from the exported route contracts", () => {
    const document = createOpenApiDocument();

    expect(document.paths["/health"].get.tags).toEqual(healthRoute.tags);
    expect(document.paths["/health"].get.responses["200"].description).toBe(
      healthRoute.responses[200].description,
    );
    expect(document.paths["/private"].get.tags).toEqual(privateRoute.tags);
    expect(document.paths["/private"].get.security).toEqual(privateRoute.security);
    expect(document.paths["/private"].get.responses["200"].description).toBe(
      privateRoute.responses[200].description,
    );
    expect(document.paths["/private"].get.responses["401"].description).toBe(
      privateRoute.responses[401].description,
    );
  });

  it("returns independent documents for every call", () => {
    const first = createOpenApiDocument();
    const second = createOpenApiDocument();

    expect(first).not.toBe(second);
    expect(first.paths).not.toBe(second.paths);
    expect(first.paths["/health"]).not.toBe(second.paths["/health"]);
    expect(first.paths["/private"].get.security).not.toBe(second.paths["/private"].get.security);
    expect(first.components.schemas).not.toBe(second.components.schemas);

    first.paths["/health"].get.tags.push("Mutated");
    first.paths["/private"].get.security[0]!.bearerAuth!.push("write");
    first.components.schemas.HealthResponse.required.push("extra");

    expect(second.paths["/health"].get.tags).toEqual(["System"]);
    expect(second.paths["/private"].get.security).toEqual([{ bearerAuth: [] }]);
    expect(second.components.schemas.HealthResponse.required).toEqual(["status"]);
    expect(healthRoute.tags).toEqual(["System"]);
    expect(privateRoute.security).toEqual([{ bearerAuth: [] }]);
  });

  it("keeps the shared document equal to a fresh document", () => {
    expect(openApiDocument).toEqual(createOpenApiDocument());
  });
});
