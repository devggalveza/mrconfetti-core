import { describe, expect, it, vi } from "vitest";

import { createApp } from "../../server/src/app";

const STORE_ORIGIN = "http://localhost:3001";
const MANAGER_ORIGIN = "http://localhost:3002";
const TOKEN = "c".repeat(43);

const auth = {
  handler: async () => new Response("unexpected"),
  getSession: async () => null,
};

const createOriginApp = () =>
  createApp({
    corsOrigin: STORE_ORIGIN,
    managerOrigin: MANAGER_ORIGIN,
    auth,
  });

const ERROR_ORIGINS = [
  "https://evil.example.test",
  "http://localhost:3002.evil.test",
  "http://localhost:3001.evil.test",
  "http://evil.localhost:3002",
  "null",
  "",
];

describe("server origin policy", () => {
  it("allows credentialed requests from the manager origin", async () => {
    const response = await createOriginApp().request("/health", {
      headers: { Origin: MANAGER_ORIGIN },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("access-control-allow-origin")).toBe(MANAGER_ORIGIN);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it("allows manager origin preflight requests with credentials", async () => {
    const response = await createOriginApp().request("/api/staff/invitations", {
      method: "OPTIONS",
      headers: {
        Origin: MANAGER_ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type, authorization",
      },
    });

    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe(MANAGER_ORIGIN);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
    expect(response.headers.get("access-control-allow-methods")).toContain("POST");
    expect(response.headers.get("access-control-allow-headers")).toContain("Content-Type");
    expect(response.headers.get("access-control-allow-headers")).toContain("Authorization");
  });

  it("keeps allowing the store origin", async () => {
    const response = await createOriginApp().request("/health", {
      headers: { Origin: STORE_ORIGIN },
    });

    expect(response.headers.get("access-control-allow-origin")).toBe(STORE_ORIGIN);
    expect(response.headers.get("access-control-allow-credentials")).toBe("true");
  });

  it.each(ERROR_ORIGINS)("does not allow the origin %s on requests", async (origin) => {
    const response = await createOriginApp().request("/health", {
      headers: { Origin: origin },
    });

    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it.each(ERROR_ORIGINS)("does not allow the origin %s on preflight requests", async (origin) => {
    const response = await createOriginApp().request("/api/staff/invitations", {
      method: "OPTIONS",
      headers: {
        Origin: origin,
        "Access-Control-Request-Method": "POST",
      },
    });

    expect(response.headers.get("access-control-allow-origin")).toBeNull();
  });

  it("never answers with a wildcard origin", async () => {
    const response = await createOriginApp().request("/health", {
      headers: { Origin: STORE_ORIGIN },
    });

    expect(response.headers.get("access-control-allow-origin")).not.toBe("*");
  });

  it("builds invitation links with the manager origin", async () => {
    const app = createApp({
      corsOrigin: STORE_ORIGIN,
      managerOrigin: MANAGER_ORIGIN,
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: async () => ({
          user: { id: "admin-1", email: "admin@example.test", name: "Admin" },
        }),
      },
      getStaffMembership: async () => ({
        active: true,
        invitation: { source: "administration", accepted: true },
        roles: ["administration"] as const,
      }),
      createStaffInvitation: async () => ({
        invitationId: "invitation-1",
        token: TOKEN,
        expiresAt: 1_000_000,
      }),
    });

    const response = await app.request("/api/staff/invitations", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "new.staff@example.test", roles: ["sales"] }),
    });

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toEqual({
      invitationId: "invitation-1",
      expiresAt: 1_000_000,
      acceptanceLink: `${MANAGER_ORIGIN}/invitations/accept#token=${TOKEN}`,
    });
  });

  it.each([
    "https://manager.example.test/path",
    "https://manager.example.test/?query=1",
    "https://manager.example.test/#fragment",
    "https://user:secret@manager.example.test",
    "javascript:alert(1)",
    "manager.example.test",
    "",
  ])("rejects an invalid manager origin in createApp: %s", (managerOrigin) => {
    expect(() =>
      createApp({
        corsOrigin: STORE_ORIGIN,
        managerOrigin,
        auth,
      }),
    ).toThrow();
  });
});

describe("manager origin environment validation", () => {
  const invalidOrigins = [
    "https://manager.example.test/path",
    "https://manager.example.test/?query=1",
    "https://manager.example.test/#fragment",
    "https://user:secret@manager.example.test",
    "javascript:alert(1)",
    "manager.example.test",
    "",
  ];

  it.each(invalidOrigins)("rejects the invalid env value %s", async (value) => {
    const { managerOriginSchema } = await import("../../../packages/env/src/server");

    expect(managerOriginSchema.safeParse(value).success).toBe(false);
  });

  it("normalizes exact manager origins in the env schema", async () => {
    const { managerOriginSchema } = await import("../../../packages/env/src/server");

    expect(managerOriginSchema.parse("http://localhost:3002")).toBe(MANAGER_ORIGIN);
    expect(managerOriginSchema.parse("https://manager.example.test/")).toBe(
      "https://manager.example.test",
    );
  });

  it("requires a manager origin at server startup", async () => {
    const { parseManagerOrigin } = await import("../../../packages/env/src/server");

    expect(parseManagerOrigin(MANAGER_ORIGIN)).toBe(MANAGER_ORIGIN);
    expect(() => parseManagerOrigin(undefined)).toThrow();
    for (const value of invalidOrigins) {
      expect(() => parseManagerOrigin(value)).toThrow();
    }
  });

  it("configures the store and manager origins as Better Auth trusted origins", async () => {
    const previous = process.env.MANAGER_ORIGIN;
    process.env.MANAGER_ORIGIN = MANAGER_ORIGIN;
    vi.resetModules();
    try {
      const { auth: configuredAuth } = await import("../../../packages/auth/src/index");

      expect(configuredAuth.options.trustedOrigins).toEqual([
        STORE_ORIGIN,
        MANAGER_ORIGIN,
      ]);
    } finally {
      if (previous === undefined) delete process.env.MANAGER_ORIGIN;
      else process.env.MANAGER_ORIGIN = previous;
      vi.resetModules();
    }
  });
});
