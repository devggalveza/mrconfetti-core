import { afterEach, describe, expect, it, vi } from "vitest";

import {
  StaffLifecycleError,
  bootstrapFirstAdministrator,
  deactivateStaffMember,
  type StaffErrorCode,
  type StaffMembershipSnapshot,
} from "../../../packages/db/src/staff/lifecycle";
import { createApp } from "../../server/src/app";
import type { StaffLookup, StaffMembership, StaffRole } from "../../server/src/lib/staff-authorization";
import type { SessionLookup } from "../../server/src/modules/private";
import {
  createTestDatabase,
  disposeDatabases,
  seedInvitedStaff,
  seedUser,
  type TestDatabase,
} from "./helpers/staff";

const ADMIN_CAPABILITIES = [
  "staff:manage",
  "staff:invite",
  "permissions:manage",
  "prices:manage",
  "costs:read",
  "catalog:read",
  "catalog:manage",
  "stock:read",
  "stock:manage",
  "customers:manage",
  "orders:manage",
  "orders:administer",
  "preparation:read",
  "dispatch:read",
];

const SALES_CAPABILITIES = ["catalog:read", "stock:read", "customers:manage", "orders:manage"];

const COMBINED_CAPABILITIES = [
  ...SALES_CAPABILITIES,
  "preparation:read",
  "dispatch:read",
];

const PROFILE_PATH = "/api/staff/me";
const deactivatePath = (userId: string) => `/api/staff/members/${userId}/deactivate`;

const sessionFor = (userId: string | null, email = "person@example.test"): SessionLookup => async () =>
  userId === null ? null : { user: { id: userId, email, name: "Person" } };

const membership = (
  roles: readonly StaffRole[],
  active = true,
): StaffMembership => ({
  active,
  invitation: { source: "administration", accepted: true },
  roles,
});

type Deactivation = (input: {
  actorUserId: string;
  targetUserId: string;
}) => Promise<StaffMembershipSnapshot>;

type FakeAppOptions = {
  session?: SessionLookup;
  lookup?: StaffLookup;
  deactivate?: Deactivation;
};

function createFakeApp(options: FakeAppOptions = {}) {
  const getStaffMembership = options.lookup ?? (async () => null);
  const deactivateStaffMember =
    options.deactivate ??
    (async () => {
      throw new Error("unexpected deactivation");
    });
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership,
    deactivateStaffMember,
  });
}

type RawClient = TestDatabase["client"];
const databases: TestDatabase[] = [];
const roots: string[] = [];

afterEach(async () => {
  await disposeDatabases(databases, roots);
});

async function openDatabase(): Promise<TestDatabase> {
  const database = await createTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

async function count(client: RawClient, table: string, where = ""): Promise<number> {
  const result = await client.execute(`SELECT COUNT(*) AS total FROM ${table} ${where}`);
  return Number(result.rows[0]?.total ?? 0);
}

async function snapshotCounts(client: RawClient) {
  return {
    memberships: await count(client, "staff_membership"),
    roles: await count(client, "staff_membership_role"),
    audit: await count(client, "staff_audit_event"),
  };
}

async function createDatabaseApp(database: TestDatabase, userId: string | null) {
  const { createStaffLookup } = await import("../../server/src/lib/staff-lookup");
  return createApp({
    corsOrigin: "http://localhost:3001",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: sessionFor(userId),
    },
    getStaffMembership: createStaffLookup(database.db),
    deactivateStaffMember: (input) => deactivateStaffMember(database.db, input),
  });
}

async function seedBootstrapAdmin(database: TestDatabase) {
  await seedUser(database.client, "admin-1", "admin1@example.test", true);
  await bootstrapFirstAdministrator(database.db, { userId: "admin-1", now: 1_000 });
}

async function seedStaffDirectory(database: TestDatabase) {
  await seedBootstrapAdmin(database);
  await seedUser(database.client, "admin-2", "admin2@example.test", true);
  await seedInvitedStaff(database.client, {
    userId: "admin-2",
    invitationId: "inv-admin-2",
    issuer: "admin-1",
    roles: ["administration"],
  });
  await seedUser(database.client, "sales-1", "sales1@example.test", true);
  await seedInvitedStaff(database.client, {
    userId: "sales-1",
    invitationId: "inv-sales-1",
    issuer: "admin-1",
    roles: ["sales"],
  });
}

describe("staff API through injected fakes", () => {
  it("returns 401 without a session and never queries membership", async () => {
    const lookup = vi.fn<StaffLookup>(async () => membership(["administration"]));
    const deactivate = vi.fn<Deactivation>();
    const app = createFakeApp({ lookup, deactivate });

    const profile = await app.request(PROFILE_PATH);
    const deactivation = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(profile.status).toBe(401);
    await expect(profile.json()).resolves.toEqual({ message: "Authentication required" });
    expect(deactivation.status).toBe(401);
    await expect(deactivation.json()).resolves.toEqual({ message: "Authentication required" });
    expect(lookup).not.toHaveBeenCalled();
    expect(deactivate).not.toHaveBeenCalled();
  });

  it.each([
    ["non-staff", async () => null],
    ["inactive membership", async () => membership(["administration"], false)],
    [
      "unaccepted invitation",
      async () => ({
        active: true,
        invitation: { source: "administration", accepted: false },
        roles: ["administration"],
      }),
    ],
  ] as Array<[string, StaffLookup]>)("returns 403 for %s on profile and deactivation", async (_label, lookup) => {
    const deactivate = vi.fn<Deactivation>();
    const app = createFakeApp({ session: sessionFor("user-1"), lookup, deactivate });

    const profile = await app.request(PROFILE_PATH);
    const deactivation = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(profile.status).toBe(403);
    await expect(profile.json()).resolves.toEqual({ message: "Permission denied" });
    expect(deactivation.status).toBe(403);
    await expect(deactivation.json()).resolves.toEqual({ message: "Permission denied" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("fails closed without 200 when membership lookup throws", async () => {
    const lookup: StaffLookup = async () => {
      throw new Error("staff store unavailable");
    };
    const deactivate = vi.fn<Deactivation>();
    const app = createFakeApp({ session: sessionFor("user-1"), lookup, deactivate });

    const profile = await app.request(PROFILE_PATH);
    const deactivation = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(profile.status).not.toBe(200);
    expect(profile.status).toBe(403);
    expect(deactivation.status).not.toBe(200);
    expect(deactivation.status).toBe(403);
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("returns 403 when active staff lacks the staff manage capability", async () => {
    const deactivate = vi.fn<Deactivation>();
    const app = createFakeApp({
      session: sessionFor("sales-1"),
      lookup: async () => membership(["sales"]),
      deactivate,
    });

    const response = await app.request(deactivatePath("admin-2"), { method: "POST" });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
    expect(deactivate).not.toHaveBeenCalled();
  });

  it("returns the current profile with exact capabilities for one role", async () => {
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
    });

    const response = await app.request(PROFILE_PATH);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      userId: "admin-1",
      roles: ["administration"],
      capabilities: ADMIN_CAPABILITIES,
    });
  });

  it("returns the union of capabilities from combined profiles", async () => {
    const app = createFakeApp({
      session: sessionFor("multi-1"),
      lookup: async () => membership(["sales", "fulfillment"]),
    });

    const response = await app.request(PROFILE_PATH);

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      userId: "multi-1",
      roles: ["sales", "fulfillment"],
      capabilities: COMBINED_CAPABILITIES,
    });
  });

  it("passes the actor and target to deactivation and returns the snapshot", async () => {
    const deactivate = vi.fn<Deactivation>(async () => ({
      userId: "sales-1",
      active: false,
      roles: ["sales"],
      provenance: "invitation",
      invitationId: "inv-sales-1",
    }));
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      deactivate,
    });

    const response = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      userId: "sales-1",
      active: false,
      roles: ["sales"],
    });
    expect(deactivate).toHaveBeenCalledWith({ actorUserId: "admin-1", targetUserId: "sales-1" });
  });

  it.each([
    ["INVALID_INPUT", 400],
    ["INVALID_DATABASE_PATH", 500],
    ["USER_NOT_FOUND", 404],
    ["USER_NOT_VERIFIED", 403],
    ["ALREADY_BOOTSTRAPPED", 409],
    ["ACTOR_NOT_AUTHORIZED", 403],
    ["TARGET_NOT_FOUND", 404],
    ["TARGET_NOT_ACTIVE", 409],
    ["LAST_VERIFIED_ADMINISTRATOR", 409],
    ["FOREIGN_KEYS_DISABLED", 500],
    ["CONCURRENCY_CONFLICT", 409],
    ["PERSISTENCE_FAILED", 500],
  ] as Array<[StaffErrorCode, number]>)(
    "maps lifecycle code %s to status %s",
    async (code, expectedStatus) => {
      const app = createFakeApp({
        session: sessionFor("admin-1"),
        lookup: async () => membership(["administration"]),
        deactivate: async () => {
          throw new StaffLifecycleError(code);
        },
      });

      const response = await app.request(deactivatePath("sales-1"), { method: "POST" });
      const body = await response.json();

      expect(response.status).toBe(expectedStatus);
      expect(body).toEqual({ message: expect.any(String) });
      expect(JSON.stringify(body)).not.toContain("example.test");
    },
  );

  it("returns a stable 500 without leaking unexpected error details", async () => {
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      deactivate: async () => {
        throw new Error("database credentials leaked");
      },
    });

    const response = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ message: "Internal server error" });
  });
});

describe("staff API with a real temporary SQLite database", () => {
  it("returns 401 without a session and leaves stored counts unchanged", async () => {
    const database = await openDatabase();
    await seedStaffDirectory(database);
    const before = await snapshotCounts(database.client);
    const app = await createDatabaseApp(database, null);

    const profile = await app.request(PROFILE_PATH);
    const deactivation = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(profile.status).toBe(401);
    expect(deactivation.status).toBe(401);
    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });

  it("rejects non-staff, inactive staff, unverified staff and missing permissions without changes", async () => {
    const database = await openDatabase();
    await seedStaffDirectory(database);
    await seedUser(database.client, "outsider-1", "outsider1@example.test", true);
    await database.client.execute({
      sql: "UPDATE staff_membership SET active = 0, updated_at = updated_at + 1 WHERE user_id = ?",
      args: ["admin-2"],
    });
    await database.client.execute({
      sql: "UPDATE user SET email_verified = 0 WHERE id = ?",
      args: ["sales-1"],
    });
    const before = await snapshotCounts(database.client);

    const outsiderApp = await createDatabaseApp(database, "outsider-1");
    expect((await outsiderApp.request(PROFILE_PATH)).status).toBe(403);
    expect((await outsiderApp.request(deactivatePath("admin-1"), { method: "POST" })).status).toBe(403);

    const inactiveApp = await createDatabaseApp(database, "admin-2");
    expect((await inactiveApp.request(PROFILE_PATH)).status).toBe(403);
    expect((await inactiveApp.request(deactivatePath("admin-1"), { method: "POST" })).status).toBe(403);

    const unverifiedApp = await createDatabaseApp(database, "sales-1");
    expect((await unverifiedApp.request(PROFILE_PATH)).status).toBe(403);
    expect((await unverifiedApp.request(deactivatePath("admin-1"), { method: "POST" })).status).toBe(403);

    const adminApp = await createDatabaseApp(database, "admin-1");
    expect((await adminApp.request(PROFILE_PATH)).status).toBe(200);

    await database.client.execute({
      sql: "UPDATE user SET email_verified = 1 WHERE id = ?",
      args: ["sales-1"],
    });
    const salesApp = await createDatabaseApp(database, "sales-1");
    expect((await salesApp.request(deactivatePath("admin-1"), { method: "POST" })).status).toBe(403);

    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });

  it("returns the current profile with exact capabilities from the database", async () => {
    const database = await openDatabase();
    await seedStaffDirectory(database);
    await seedUser(database.client, "multi-1", "multi1@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "multi-1",
      invitationId: "inv-multi-1",
      issuer: "admin-1",
      roles: ["sales", "fulfillment"],
    });

    const adminResponse = await (await createDatabaseApp(database, "admin-1")).request(PROFILE_PATH);
    expect(adminResponse.status).toBe(200);
    await expect(adminResponse.json()).resolves.toEqual({
      userId: "admin-1",
      roles: ["administration"],
      capabilities: ADMIN_CAPABILITIES,
    });

    const multiResponse = await (await createDatabaseApp(database, "multi-1")).request(PROFILE_PATH);
    expect(multiResponse.status).toBe(200);
    await expect(multiResponse.json()).resolves.toEqual({
      userId: "multi-1",
      roles: ["fulfillment", "sales"],
      capabilities: [
        "preparation:read",
        "dispatch:read",
        "catalog:read",
        "stock:read",
        "customers:manage",
        "orders:manage",
      ],
    });
  });

  it("deactivates a member and records the administrative audit event", async () => {
    const database = await openDatabase();
    await seedStaffDirectory(database);
    const app = await createDatabaseApp(database, "admin-1");

    const response = await app.request(deactivatePath("sales-1"), { method: "POST" });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      userId: "sales-1",
      active: false,
      roles: ["sales"],
    });

    const membership = await database.client.execute({
      sql: "SELECT active FROM staff_membership WHERE user_id = ?",
      args: ["sales-1"],
    });
    expect(Number(membership.rows[0]?.active)).toBe(0);

    const audit = await database.client.execute({
      sql: "SELECT event_type, actor_user_id, target_user_id, details FROM staff_audit_event WHERE event_type = 'staff.deactivated'",
    });
    expect(audit.rows).toHaveLength(1);
    expect(audit.rows[0]).toMatchObject({
      event_type: "staff.deactivated",
      actor_user_id: "admin-1",
      target_user_id: "sales-1",
    });
    expect(JSON.parse(String(audit.rows[0]?.details))).toEqual({
      active: false,
      provenance: "invitation",
      roles: ["sales"],
    });
  });

  it("refuses to deactivate the last active administrator and leaves counts unchanged", async () => {
    const database = await openDatabase();
    await seedBootstrapAdmin(database);
    const before = await snapshotCounts(database.client);
    const app = await createDatabaseApp(database, "admin-1");

    const response = await app.request(deactivatePath("admin-1"), { method: "POST" });

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      message: "Cannot deactivate the last active administrator",
    });
    const membership = await database.client.execute({
      sql: "SELECT active FROM staff_membership WHERE user_id = ?",
      args: ["admin-1"],
    });
    expect(Number(membership.rows[0]?.active)).toBe(1);
    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });

  it("leaves membership and audit counts unchanged for rejected administrative requests", async () => {
    const database = await openDatabase();
    await seedStaffDirectory(database);
    const before = await snapshotCounts(database.client);

    const adminApp = await createDatabaseApp(database, "admin-1");
    expect((await adminApp.request(deactivatePath("missing-1"), { method: "POST" })).status).toBe(404);

    const salesApp = await createDatabaseApp(database, "sales-1");
    expect((await salesApp.request(deactivatePath("admin-2"), { method: "POST" })).status).toBe(403);

    const noSessionApp = await createDatabaseApp(database, null);
    expect((await noSessionApp.request(deactivatePath("admin-2"), { method: "POST" })).status).toBe(401);

    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });
});
