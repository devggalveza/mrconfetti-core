import { describe, expect, it } from "vitest";

import { createApp } from "../../server/src/app";
import {
  STAFF_CAPABILITIES,
  STAFF_PERMISSION_MATRIX,
  STAFF_ROLES,
  createStaffGuard,
  type StaffCapability,
  type StaffMembership,
  type StaffRole,
} from "../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../server/src/modules/private";

const EXPECTED_MATRIX = {
  administration: ["staff:manage", "staff:invite", "permissions:manage", "prices:manage", "costs:read", "catalog:read", "catalog:manage", "stock:read", "stock:manage", "customers:manage", "orders:manage", "orders:administer", "preparation:read", "dispatch:read"],
  sales: ["catalog:read", "stock:read", "customers:manage", "orders:manage"],
  fulfillment: ["preparation:read", "dispatch:read"],
} as const satisfies Record<StaffRole, readonly StaffCapability[]>;

type Lookup = (userId: string) => Promise<StaffMembership | null>;

const membership = (roles: readonly StaffRole[]): StaffMembership => ({
  active: true,
  invitation: { source: "administration", accepted: true },
  roles,
});

const defaultSession: SessionLookup = async () => ({
  user: { id: "user-1", email: "person@example.test", name: "Person" },
});

function createTestApp(
  capability: string,
  getSession: SessionLookup = defaultSession,
  getStaffMembership: Lookup = async () => null,
) {
  const app = createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: async () => null,
    },
  });
  const guard = createStaffGuard({ getSession, getStaffMembership });
  app.get("/resource", guard(capability as StaffCapability), (c) => c.json({ ok: true }));
  return app;
}

const MATRIX_CASES = STAFF_ROLES.flatMap((role) =>
  STAFF_CAPABILITIES.map((capability) => [
    role,
    capability,
    (EXPECTED_MATRIX[role] as readonly string[]).includes(capability),
  ] as const),
);

describe("staff authorization matrix", () => {
  it("exposes only the explicit closed capabilities", () => {
    expect([...STAFF_CAPABILITIES].sort()).toEqual(
      [...new Set(Object.values(EXPECTED_MATRIX).flat())].sort(),
    );
    expect(STAFF_CAPABILITIES.some((capability) => capability.includes("payment"))).toBe(false);
    expect(Object.isFrozen(STAFF_PERMISSION_MATRIX)).toBe(true);
    for (const role of STAFF_ROLES) {
      expect([...STAFF_PERMISSION_MATRIX[role]].sort()).toEqual([...EXPECTED_MATRIX[role]].sort());
    }
  });

  it.each(MATRIX_CASES)("role %s capability %s allowed=%s", async (role, capability, allowed) => {
    const seen: string[] = [];
    const app = createTestApp(capability, undefined, async (userId) => {
      seen.push(userId);
      return membership([role]);
    });

    const response = await app.request("/resource");

    expect(seen).toEqual(["user-1"]);
    expect(response.status).toBe(allowed ? 200 : 403);
    await expect(response.json()).resolves.toEqual(
      allowed ? { ok: true } : { message: "Permission denied" },
    );
  });

  it("denies payment validation even for administration", async () => {
    const app = createTestApp("payment:validate", undefined, async () =>
      membership(["administration"]),
    );
    expect((await app.request("/resource")).status).toBe(403);
  });

  it("unions combined profiles without granting unassigned capabilities", async () => {
    const app = (capability: string) =>
      createTestApp(capability, undefined, async () => membership(["sales", "fulfillment", "sales"]));
    for (const capability of ["catalog:read", "stock:read", "customers:manage", "orders:manage", "preparation:read", "dispatch:read"]) {
      expect((await app(capability).request("/resource")).status).toBe(200);
    }
    for (const capability of ["staff:manage", "staff:invite", "permissions:manage", "prices:manage", "costs:read", "catalog:manage", "stock:manage", "orders:administer"]) {
      expect((await app(capability).request("/resource")).status).toBe(403);
    }
  });
});

describe("staff authorization fail-closed behavior", () => {
  const capability = "catalog:read";

  const NO_SESSION_CASES: Array<[string, SessionLookup]> = [
    ["null session", async () => null],
    ["empty session user id", async () => ({ user: { id: "", email: "person@example.test", name: null } })],
    ["session lookup error", async () => { throw new Error("session store unavailable"); }],
  ];

  it.each(NO_SESSION_CASES)("returns 401 without a valid session: %s", async (_label, getSession) => {
    let lookups = 0;
    const app = createTestApp(capability, getSession, async () => {
      lookups += 1;
      return membership(["administration"]);
    });

    const response = await app.request("/resource");

    expect(response.status).toBe(401);
    expect(lookups).toBe(0);
    await expect(response.json()).resolves.toEqual({ message: "Authentication required" });
  });

  const DENIED_MEMBERSHIPS: Array<[string, unknown]> = [
    ["missing membership", null],
    ["inactive membership", { ...membership(["administration"]), active: false }],
    ["unaccepted invitation", { active: true, invitation: { source: "administration", accepted: false }, roles: ["administration"] }],
    ["non-administration invitation", { active: true, invitation: { source: "storefront", accepted: true }, roles: ["administration"] }],
    ["missing invitation", { active: true, roles: ["administration"] }],
    ["unknown role", membership(["administration", "owner"] as unknown as StaffRole[])],
    ["empty roles", membership([])],
    ["malformed roles", { active: true, invitation: { source: "administration", accepted: true }, roles: "sales" }],
    ["malformed membership", "administration"],
  ];

  it.each(DENIED_MEMBERSHIPS)("returns 403 for denied membership: %s", async (_label, value) => {
    const app = createTestApp(capability, undefined, async () =>
      value as StaffMembership | null,
    );

    const response = await app.request("/resource");

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
  });

  it("returns 403 when membership lookup throws", async () => {
    const app = createTestApp(capability, undefined, async () => {
      throw new Error("membership store unavailable");
    });
    expect((await app.request("/resource")).status).toBe(403);
  });

  it("does not cache revocation or role changes between requests", async () => {
    const sequence: Array<StaffMembership | null> = [
      membership(["administration"]),
      null,
      membership(["fulfillment"]),
      membership(["administration"]),
    ];
    let calls = 0;
    const app = createTestApp("prices:manage", undefined, async () => {
      const value = sequence[calls] ?? null;
      calls += 1;
      return value;
    });

    expect((await app.request("/resource")).status).toBe(200);
    expect((await app.request("/resource")).status).toBe(403);
    expect((await app.request("/resource")).status).toBe(403);
    expect((await app.request("/resource")).status).toBe(200);
    expect(calls).toBe(4);
  });

  it("rejects sparse roles with 403 and never invokes the protected handler", async () => {
    const sparseRoles = new Array<StaffRole>(2);
    sparseRoles[1] = "administration";
    let protectedCalls = 0;
    const app = createApp({
      corsOrigin: "http://localhost:3001",
      auth: {
        handler: async () => new Response("unexpected"),
        getSession: async () => null,
      },
    });
    const guard = createStaffGuard({
      getSession: defaultSession,
      getStaffMembership: async () => membership(sparseRoles),
    });
    app.get("/resource", guard(capability as StaffCapability), (c) => {
      protectedCalls += 1;
      return c.json({ ok: true });
    });

    const response = await app.request("/resource");

    expect(response.status).toBe(403);
    expect(protectedCalls).toBe(0);
  });

  it("ignores request claims and session extras", async () => {
    const received: string[] = [];
    const getSession = (async () => ({
      user: {
        id: "user-1",
        email: "person@example.test",
        name: "Person",
        roles: ["administration"],
        permissions: ["prices:manage"],
      },
    })) as unknown as SessionLookup;
    const app = createTestApp("prices:manage", getSession, async (userId) => {
      received.push(userId);
      return membership(["sales"]);
    });

    const response = await app.request("/resource", {
      headers: {
        "x-role": "administration",
        "x-staff-roles": "administration",
        "x-permissions": "prices:manage",
        Authorization: "Bearer role=administration",
      },
    });

    expect(received).toEqual(["user-1"]);
    expect(response.status).toBe(403);
  });
});
