import { beforeAll, describe, expect, it, vi } from "vitest";

import { createOpenApiDocument, healthRoute, privateRoute } from "@mrconfetti-core/api";

type ServerApp = (typeof import("../../server/src/index"))["default"];
type Auth = (typeof import("../../../packages/auth/src/index"))["auth"];

describe("default server application", () => {
  let app: ServerApp;
  let auth: Auth;

  beforeAll(async () => {
    process.env.MANAGER_ORIGIN = "http://localhost:3002";
    const authModule = await import("../../../packages/auth/src/index");
    auth = authModule.auth;
    const module = await import("../../server/src/index");
    app = module.default;
  });

  it("serves the health response", async () => {
    const response = await app.request("/health");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    await expect(response.json()).resolves.toEqual({ status: "ok" });
  });

  it("rejects private access without a session", async () => {
    const response = await app.request("/private");

    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toContain("application/json");
    await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
  });

  it("serves the root OK response", async () => {
    const response = await app.request("/");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/plain");
    await expect(response.text()).resolves.toBe("OK");
  });

  it("publishes the OpenAPI document", async () => {
    const response = await app.request("/openapi.json");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    const document = await response.json();
    expect(document.openapi).toBe("3.1.0");
    expect(Object.keys(document.paths)).toEqual([
      "/health",
      "/private",
      "/api/staff/me",
      "/api/staff/members/{userId}/deactivate",
      "/api/staff/invitations",
      "/api/staff/invitations/accept",
      "/api/catalog/products",
      "/api/catalog/products/{productId}",
      "/api/catalog/products/{productId}/variants",
      "/api/catalog/products/{productId}/variant-attributes",
      "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
      "/api/catalog/variants/{variantId}/presentations",
      "/api/catalog/presentations/{presentationId}/prices",
      "/api/catalog/variants/{variantId}",
      "/api/catalog/presentations/{presentationId}",
      "/api/catalog/products/{productId}/archive",
      "/api/catalog/products/{productId}/unarchive",
      "/api/catalog/variants/{variantId}/archive",
      "/api/catalog/variants/{variantId}/unarchive",
      "/api/catalog/presentations/{presentationId}/archive",
      "/api/catalog/presentations/{presentationId}/unarchive",
      "/api/catalog/categories",
      "/api/catalog/categories/{categoryId}",
      "/api/catalog/categories/{categoryId}/archive",
      "/api/catalog/categories/{categoryId}/unarchive",
      "/api/catalog/tags",
      "/api/catalog/tags/{tagId}",
      "/api/catalog/tags/{tagId}/archive",
      "/api/catalog/tags/{tagId}/unarchive",
      "/api/inventory/presentations",
      "/api/inventory/presentations/{presentationId}/stock",
      "/api/inventory/presentations/{presentationId}/movements",
      "/api/inventory/presentations/{presentationId}/openings",
      "/api/customers",
      "/api/customers/{customerId}",
      "/api/customers/{customerId}/archive",
      "/api/customers/{customerId}/unarchive",
      "/api/customers/{customerId}/addresses",
      "/api/customers/{customerId}/addresses/{addressId}",
      "/api/customers/{customerId}/addresses/{addressId}/archive",
      "/api/customers/{customerId}/addresses/{addressId}/unarchive",
      "/api/orders",
      "/api/orders/settings",
      "/api/orders/{orderId}",
      "/api/orders/{orderId}/payment-review",
      "/api/orders/{orderId}/payment-approval",
      "/api/orders/{orderId}/payment-rejection",
      "/api/orders/{orderId}/cancellation",
    ]);
    expect(document).toEqual(createOpenApiDocument());
    expect(document.paths[healthRoute.path][healthRoute.method].tags).toEqual(healthRoute.tags);
    expect(document.paths[privateRoute.path][privateRoute.method].security).toEqual(
      privateRoute.security,
    );
    expect(
      document.paths[privateRoute.path][privateRoute.method].responses["401"].description,
    ).toBe(privateRoute.responses[401].description);
  });

  it("serves the API reference documentation", async () => {
    const response = await app.request("/docs");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/html");
    await expect(response.text()).resolves.toContain("Scalar API Reference");
  });

  it("applies the CORS policy to requests", async () => {
    const response = await app.request("/health", {
      headers: { Origin: "http://localhost:3001" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:3001");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("applies the CORS policy to the manager origin", async () => {
    const response = await app.request("/health", {
      headers: { Origin: "http://localhost:3002" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe("http://localhost:3002");
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("mounts the Better Auth handler under /api/auth", async () => {
    const response = await app.request("/api/auth/get-session");

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    await expect(response.json()).resolves.toBeNull();
  });

  it("forwards the complete session user from Better Auth", async () => {
    const session = {
      session: {
        id: "session-1",
        userId: "user-1",
        expiresAt: new Date("2030-01-01T00:00:00.000Z"),
      },
      user: {
        id: "user-1",
        email: "person@example.com",
        name: "Person",
        emailVerified: true,
        image: "https://example.test/avatar.png",
      },
    };
    const getSession = vi
      .spyOn(auth.api, "getSession")
      .mockResolvedValue(
        session as unknown as Awaited<ReturnType<typeof auth.api.getSession>>,
      );

    try {
      const response = await app.request("/private", {
        headers: { Authorization: "Bearer fake-token" },
      });

      expect(response.status).toBe(200);
      await expect(response.json()).resolves.toEqual({
        message: "This is private",
        user: session.user,
      });
      expect(getSession).toHaveBeenCalledWith({ headers: expect.any(Headers) });
      const options = getSession.mock.calls[0]?.[0];
      expect(options?.headers).toBeInstanceOf(Headers);
      expect((options?.headers as Headers | undefined)?.get("authorization")).toBe(
        "Bearer fake-token",
      );
    } finally {
      getSession.mockRestore();
    }
  });
});

type CreateAppModule = typeof import("../../server/src/app");

describe("createApp", () => {
  let createApp: CreateAppModule["createApp"];

  beforeAll(async () => {
    const module = await import("../../server/src/app");
    createApp = module.createApp;
  });

  it("returns private data when the injected session lookup finds a user", async () => {
    const seenHeaders: Headers[] = [];
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: async (headers) => {
          seenHeaders.push(headers);
          return { user: { id: "user-1", email: "person@example.com", name: null } };
        },
      },
    });

    const response = await app.request("/private", {
      headers: { Authorization: "Bearer fake-token" },
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      message: "This is private",
      user: { id: "user-1", email: "person@example.com", name: null },
    });
    expect(seenHeaders).toHaveLength(1);
    expect(seenHeaders[0]?.get("authorization")).toBe("Bearer fake-token");
  });

  it("rejects private access when the injected session lookup returns null", async () => {
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: async () => null,
      },
    });

    const response = await app.request("/private");

    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
  });

  it("forwards auth requests to the mounted auth handler", async () => {
    const captured: Request[] = [];
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async (request) => {
          captured.push(request);
          return new Response("forwarded", {
            status: 201,
            headers: { "x-auth": "handled" },
          });
        },
        getSession: async () => null,
      },
    });

    const response = await app.request("/api/auth/callback/example?state=one", {
      method: "POST",
      headers: {
        Authorization: "Bearer token",
        "x-test": "yes",
      },
      body: "payload",
    });

    expect(response.status).toBe(201);
    expect(response.headers.get("x-auth")).toBe("handled");
    await expect(response.text()).resolves.toBe("forwarded");
    expect(captured).toHaveLength(1);
    const forwarded = captured[0];
    expect(forwarded?.method).toBe("POST");
    expect(forwarded?.url).toContain("/api/auth/callback/example?state=one");
    expect(forwarded?.headers.get("authorization")).toBe("Bearer token");
    expect(forwarded?.headers.get("x-test")).toBe("yes");
    await expect(forwarded?.text()).resolves.toBe("payload");
  });

  it("keeps system routes, docs and the injected CORS origin", async () => {
    const auth = {
      handler: async () => new Response("unexpected"),
      getSession: async () => null,
    };
    const app = createApp({
      corsOrigin: "https://app.example.test",
      auth,
    });

    const health = await app.request("/health");
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({ status: "ok" });

    const root = await app.request("/");
    expect(root.status).toBe(200);
    await expect(root.text()).resolves.toBe("OK");

    const docs = await app.request("/docs");
    expect(docs.status).toBe(200);
    await expect(docs.text()).resolves.toContain("Scalar API Reference");

    const document = await app.request("/openapi.json");
    const openApi = await document.json();
    expect(Object.keys(openApi.paths)).toEqual([
      "/health",
      "/private",
      "/api/staff/me",
      "/api/staff/members/{userId}/deactivate",
      "/api/staff/invitations",
      "/api/staff/invitations/accept",
      "/api/catalog/products",
      "/api/catalog/products/{productId}",
      "/api/catalog/products/{productId}/variants",
      "/api/catalog/products/{productId}/variant-attributes",
      "/api/catalog/products/{productId}/variant-attributes/{attributeId}",
      "/api/catalog/variants/{variantId}/presentations",
      "/api/catalog/presentations/{presentationId}/prices",
      "/api/catalog/variants/{variantId}",
      "/api/catalog/presentations/{presentationId}",
      "/api/catalog/products/{productId}/archive",
      "/api/catalog/products/{productId}/unarchive",
      "/api/catalog/variants/{variantId}/archive",
      "/api/catalog/variants/{variantId}/unarchive",
      "/api/catalog/presentations/{presentationId}/archive",
      "/api/catalog/presentations/{presentationId}/unarchive",
      "/api/catalog/categories",
      "/api/catalog/categories/{categoryId}",
      "/api/catalog/categories/{categoryId}/archive",
      "/api/catalog/categories/{categoryId}/unarchive",
      "/api/catalog/tags",
      "/api/catalog/tags/{tagId}",
      "/api/catalog/tags/{tagId}/archive",
      "/api/catalog/tags/{tagId}/unarchive",
      "/api/inventory/presentations",
      "/api/inventory/presentations/{presentationId}/stock",
      "/api/inventory/presentations/{presentationId}/movements",
      "/api/inventory/presentations/{presentationId}/openings",
      "/api/customers",
      "/api/customers/{customerId}",
      "/api/customers/{customerId}/archive",
      "/api/customers/{customerId}/unarchive",
      "/api/customers/{customerId}/addresses",
      "/api/customers/{customerId}/addresses/{addressId}",
      "/api/customers/{customerId}/addresses/{addressId}/archive",
      "/api/customers/{customerId}/addresses/{addressId}/unarchive",
      "/api/orders",
      "/api/orders/settings",
      "/api/orders/{orderId}",
      "/api/orders/{orderId}/payment-review",
      "/api/orders/{orderId}/payment-approval",
      "/api/orders/{orderId}/payment-rejection",
      "/api/orders/{orderId}/cancellation",
    ]);

    const cors = await app.request("/health", {
      headers: { Origin: "https://app.example.test" },
    });
    expect(cors.headers.get("access-control-allow-origin")).toBe("https://app.example.test");
  });
});
