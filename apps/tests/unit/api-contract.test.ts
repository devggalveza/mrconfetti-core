import { describe, expect, it } from "vitest";

import {
  createOpenApiDocument,
  HealthResponseSchema,
  PrivateDataResponseSchema,
} from "@mrconfetti-ecommerce/api";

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
});
