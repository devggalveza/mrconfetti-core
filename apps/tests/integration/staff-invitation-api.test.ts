import { createHash } from "node:crypto";

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  bootstrapFirstAdministrator,
  type StaffClient,
  type StaffMembershipSnapshot,
} from "../../../packages/db/src/staff/lifecycle";
import {
  StaffInvitationError,
  acceptStaffInvitation,
  createStaffInvitation,
} from "../../../packages/db/src/staff/invitations";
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

const CREATE_PATH = "/api/staff/invitations";
const ACCEPT_PATH = "/api/staff/invitations/accept";
const TOKEN = "c".repeat(43);
const OTHER_TOKEN = "u".repeat(43);

type InvitationCreator = (input: {
  actorUserId: string;
  email: string;
  roles: readonly StaffRole[];
}) => Promise<{ invitationId: string; token: string; expiresAt: number }>;

type InvitationAcceptor = (input: {
  token: string;
  userId: string;
}) => Promise<{ accepted: true; userId: string; roles: readonly StaffRole[] }>;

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

const count = async (client: StaffClient, table: string, where = ""): Promise<number> => {
  const result = await client.execute(`SELECT COUNT(*) AS total FROM ${table} ${where}`);
  return Number(result.rows[0]?.total ?? 0);
};

const snapshotCounts = async (client: StaffClient) => ({
  invitations: await count(client, "staff_invitation"),
  invitationRoles: await count(client, "staff_invitation_role"),
  memberships: await count(client, "staff_membership"),
  membershipRoles: await count(client, "staff_membership_role"),
  audit: await count(client, "staff_audit_event"),
});

const digestOf = (token: string): string => createHash("sha256").update(token).digest("hex");

async function seedAdmin(database: TestDatabase): Promise<void> {
  await seedUser(database.client, "admin-1", "admin1@example.test", true);
  await bootstrapFirstAdministrator(database.client, { userId: "admin-1", now: 1_000 });
}

function createFakeApp(options: {
  session?: SessionLookup;
  lookup?: StaffLookup;
  create?: InvitationCreator;
  accept?: InvitationAcceptor;
  managerOrigin?: string;
  corsOrigin?: string;
} = {}) {
  const create =
    options.create ??
    (async () => {
      throw new Error("unexpected invitation creation");
    });
  const accept =
    options.accept ??
    (async () => {
      throw new Error("unexpected invitation acceptance");
    });
  return createApp({
    corsOrigin: options.corsOrigin ?? "http://localhost:3002",
    ...(options.managerOrigin === undefined ? {} : { managerOrigin: options.managerOrigin }),
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: options.session ?? sessionFor(null),
    },
    getStaffMembership: options.lookup ?? (async () => null),
    createStaffInvitation: create,
    acceptStaffInvitation: accept,
  });
}

async function createDatabaseApp(database: TestDatabase, userId: string | null, email?: string) {
  const { createStaffLookup } = await import("../../server/src/lib/staff-lookup");
  return createApp({
    corsOrigin: "http://localhost:3002",
    managerOrigin: "http://manager.example.test",
    auth: {
      handler: async () => new Response("unexpected"),
      getSession: sessionFor(userId, email),
    },
    getStaffMembership: createStaffLookup(database.client),
    deactivateStaffMember: async (input: {
      actorUserId: string;
      targetUserId: string;
    }): Promise<StaffMembershipSnapshot> => {
      const { deactivateStaffMember } = await import("../../../packages/db/src/staff/lifecycle");
      return deactivateStaffMember(database.client, input);
    },
    createStaffInvitation: (input) => createStaffInvitation(database.client, input),
    acceptStaffInvitation: (input) => acceptStaffInvitation(database.client, input),
  });
}

async function postJson(
  app: ReturnType<typeof createApp>,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<Response> {
  return app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function tokenFromLink(link: string): string {
  const url = new URL(link);
  expect(url.search).toBe("");
  expect(url.pathname).toBe("/invitations/accept");
  expect(url.hash.startsWith("#token=")).toBe(true);
  return url.hash.slice("#token=".length);
}

describe("staff invitation API through injected fakes", () => {
  it("returns 401 without a session and never calls invitation services", async () => {
    const lookup = vi.fn<StaffLookup>(async () => membership(["administration"]));
    const create = vi.fn<InvitationCreator>();
    const accept = vi.fn<InvitationAcceptor>();
    const app = createFakeApp({ lookup, create, accept });

    const invitationResponse = await postJson(app, CREATE_PATH, {
      email: "new.staff@example.test",
      roles: ["sales"],
    });
    const acceptResponse = await postJson(app, ACCEPT_PATH, { token: TOKEN });

    expect(invitationResponse.status).toBe(401);
    await expect(invitationResponse.json()).resolves.toEqual({
      message: "Authentication required",
    });
    expect(acceptResponse.status).toBe(401);
    await expect(acceptResponse.json()).resolves.toEqual({
      message: "Authentication required",
    });
    expect(lookup).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(accept).not.toHaveBeenCalled();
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
    ["staff without staff:manage", async () => membership(["sales"])],
  ] as Array<[string, StaffLookup]>)(
    "returns 403 for %s on invitation creation",
    async (_label, lookup) => {
      const create = vi.fn<InvitationCreator>();
      const app = createFakeApp({
        session: sessionFor("user-1"),
        lookup,
        create,
      });

      const response = await postJson(app, CREATE_PATH, {
        email: "new.staff@example.test",
        roles: ["sales"],
      });

      expect(response.status).toBe(403);
      await expect(response.json()).resolves.toEqual({ message: "Permission denied" });
      expect(create).not.toHaveBeenCalled();
    },
  );

  it("creates an invitation with the session actor, ignores a body actor and returns the token only in the fragment link", async () => {
    const create = vi.fn<InvitationCreator>(async () => ({
      invitationId: "invitation-1",
      token: TOKEN,
      expiresAt: 1_000_000,
    }));
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      create,
      managerOrigin: "https://manager.example.test",
    });

    const response = await postJson(app, CREATE_PATH, {
      email: "new.staff@example.test",
      roles: ["sales", "fulfillment"],
      actorUserId: "attacker-1",
      invited_by_user_id: "attacker-1",
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["acceptanceLink", "expiresAt", "invitationId"]);
    expect(body).toEqual({
      invitationId: "invitation-1",
      expiresAt: 1_000_000,
      acceptanceLink: `https://manager.example.test/invitations/accept#token=${TOKEN}`,
    });
    expect(tokenFromLink(String(body.acceptanceLink))).toBe(TOKEN);
    expect(JSON.stringify(body).split(TOKEN)).toHaveLength(2);
    expect(JSON.stringify(body)).not.toContain(digestOf(TOKEN));
    expect(create).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledWith({
      actorUserId: "admin-1",
      email: "new.staff@example.test",
      roles: ["sales", "fulfillment"],
    });
  });

  it("uses the configured CORS origin as manager origin when no explicit manager origin is injected", async () => {
    const create = vi.fn<InvitationCreator>(async () => ({
      invitationId: "invitation-1",
      token: TOKEN,
      expiresAt: 1_000_000,
    }));
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      create,
      corsOrigin: "http://localhost:3001",
    });

    const response = await postJson(app, CREATE_PATH, {
      email: "new.staff@example.test",
      roles: ["sales"],
    });

    expect(response.status).toBe(201);
    await expect(response.json()).resolves.toMatchObject({
      acceptanceLink: `http://localhost:3001/invitations/accept#token=${TOKEN}`,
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
  ])("rejects an invalid manager origin setting: %s", (managerOrigin) => {
    expect(() =>
      createFakeApp({
        session: sessionFor("admin-1"),
        managerOrigin,
      }),
    ).toThrow();
  });

  it("rejects invalid creation bodies before calling the service", async () => {
    const create = vi.fn<InvitationCreator>();
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      create,
    });

    const cases = [
      { email: "new.staff@example.test" },
      { roles: ["sales"] },
      { email: "new.staff@example.test", roles: [] },
      { email: "new.staff@example.test", roles: ["owner"] },
      { email: 123, roles: ["sales"] },
      { email: "new.staff@example.test", roles: "sales" },
    ];
    for (const body of cases) {
      const response = await postJson(app, CREATE_PATH, body);
      expect(response.status).toBe(400);
    }
    expect(create).not.toHaveBeenCalled();
  });

  it.each([
    ["INVALID_INPUT", 400],
    ["ACTOR_NOT_AUTHORIZED", 403],
    ["PERSISTENCE_FAILED", 500],
  ] as const)("maps creation error %s to status %s without leaking details", async (code, status) => {
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      create: async () => {
        throw new StaffInvitationError(code);
      },
    });

    const response = await postJson(app, CREATE_PATH, {
      email: "new.staff@example.test",
      roles: ["sales"],
    });
    const body = (await response.json()) as Record<string, unknown>;

    expect(response.status).toBe(status);
    expect(Object.keys(body)).toEqual(["message"]);
    expect(JSON.stringify(body)).not.toContain("example.test");
  });

  it("returns a stable 500 for unexpected creation errors without leaking internals", async () => {
    const app = createFakeApp({
      session: sessionFor("admin-1"),
      lookup: async () => membership(["administration"]),
      create: async () => {
        throw new Error("database credentials leaked");
      },
    });

    const response = await postJson(app, CREATE_PATH, {
      email: "new.staff@example.test",
      roles: ["sales"],
    });

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ message: "Internal server error" });
  });

  it("accepts with the session user, ignores body identity, returns exactly accepted true and does not require staff membership", async () => {
    const lookup = vi.fn<StaffLookup>(async () => null);
    const accept = vi.fn<InvitationAcceptor>(async () => ({
      accepted: true as const,
      userId: "user-1",
      roles: ["sales"],
    }));
    const app = createFakeApp({
      session: sessionFor("user-1"),
      lookup,
      accept,
    });

    const response = await postJson(app, ACCEPT_PATH, {
      token: TOKEN,
      userId: "attacker-1",
    });

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ accepted: true });
    expect(accept).toHaveBeenCalledTimes(1);
    expect(accept).toHaveBeenCalledWith({ token: TOKEN, userId: "user-1" });
    expect(lookup).not.toHaveBeenCalled();
  });

  it("rejects malformed acceptance tokens with 400 before calling the service", async () => {
    const accept = vi.fn<InvitationAcceptor>();
    const app = createFakeApp({
      session: sessionFor("user-1"),
      accept,
    });

    const malformed = [
      {},
      { token: "" },
      { token: "short-token" },
      { token: "a".repeat(42) },
      { token: "a".repeat(44) },
      { token: `${"a".repeat(42)}+` },
      { token: `${"a".repeat(42)} ` },
      { token: `${"a".repeat(42)}=` },
      { token: 123 },
    ];
    for (const body of malformed) {
      const response = await postJson(app, ACCEPT_PATH, body);
      expect(response.status).toBe(400);
    }
    expect(accept).not.toHaveBeenCalled();
  });

  it("shares one response for unknown, expired and used tokens and maps other invitation errors to stable statuses", async () => {
    const sharedCodes = [
      "INVITATION_NOT_FOUND",
      "INVITATION_EXPIRED",
      "INVITATION_ALREADY_USED",
    ] as const;
    const observed: Array<{ status: number; body: unknown }> = [];
    for (const code of sharedCodes) {
      const app = createFakeApp({
        session: sessionFor("user-1"),
        accept: async () => {
          throw new StaffInvitationError(code);
        },
      });
      const response = await postJson(app, ACCEPT_PATH, { token: TOKEN });
      observed.push({ status: response.status, body: await response.json() });
      expect(JSON.stringify(observed.at(-1))).not.toContain(TOKEN);
      expect(JSON.stringify(observed.at(-1))).not.toContain("example.test");
    }
    expect(observed[0]).toEqual(observed[1]);
    expect(observed[0]).toEqual(observed[2]);
    expect(observed[0]?.status).toBe(410);

    const cases = [
      ["INVALID_INPUT", 400],
      ["EMAIL_MISMATCH", 403],
      ["USER_NOT_VERIFIED", 403],
      ["INVITATION_NOT_APPLICABLE", 409],
      ["CONCURRENCY_CONFLICT", 409],
      ["PERSISTENCE_FAILED", 500],
    ] as const;
    for (const [code, status] of cases) {
      const app = createFakeApp({
        session: sessionFor("user-1"),
        accept: async () => {
          throw new StaffInvitationError(code);
        },
      });
      const response = await postJson(app, ACCEPT_PATH, { token: TOKEN });
      const body = (await response.json()) as Record<string, unknown>;
      expect(response.status).toBe(status);
      expect(Object.keys(body)).toEqual(["message"]);
      expect(JSON.stringify(body)).not.toContain(TOKEN);
    }

    const unknownApp = createFakeApp({
      session: sessionFor("user-1"),
      accept: async () => {
        throw new Error("invitation storage leaked");
      },
    });
    const unknownResponse = await postJson(unknownApp, ACCEPT_PATH, { token: TOKEN });
    expect(unknownResponse.status).toBe(500);
    await expect(unknownResponse.json()).resolves.toEqual({ message: "Internal server error" });
  });
});

describe("staff invitation API with a real temporary SQLite database", () => {
  it("creates an invitation over HTTP, stores only the digest and never returns the token outside the link fragment", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    const before = await snapshotCounts(database.client);
    const app = await createDatabaseApp(database, "admin-1");

    const response = await postJson(app, CREATE_PATH, {
      email: "  New.Staff@Example.Test ",
      roles: ["fulfillment", "sales"],
      actorUserId: "attacker-1",
    });

    expect(response.status).toBe(201);
    const body = (await response.json()) as {
      invitationId: string;
      expiresAt: number;
      acceptanceLink: string;
    };
    expect(Object.keys(body).sort()).toEqual(["acceptanceLink", "expiresAt", "invitationId"]);
    expect(body.acceptanceLink.startsWith("http://manager.example.test/invitations/accept#token=")).toBe(
      true,
    );
    const token = tokenFromLink(body.acceptanceLink);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Date.now()).toBeLessThanOrEqual(body.expiresAt);
    expect(JSON.stringify(body).split(token)).toHaveLength(2);
    expect(JSON.stringify(body)).not.toContain(digestOf(token));

    const invitation = await database.client.execute({
      sql: "SELECT id, destination_email, token_digest, invited_by_user_id, accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      args: [body.invitationId],
    });
    expect(invitation.rows[0]).toMatchObject({
      id: body.invitationId,
      destination_email: "new.staff@example.test",
      token_digest: digestOf(token),
      invited_by_user_id: "admin-1",
      accepted_by_user_id: null,
      accepted_at: null,
    });
    expect(String(invitation.rows[0]?.token_digest)).not.toBe(token);
    expect(JSON.stringify([...invitation.rows])).not.toContain(token);

    const roles = await database.client.execute({
      sql: "SELECT role FROM staff_invitation_role WHERE invitation_id = ? ORDER BY role",
      args: [body.invitationId],
    });
    expect(roles.rows.map((entry) => entry.role)).toEqual(["fulfillment", "sales"]);

    const audits = await database.client.execute({
      sql: "SELECT actor_user_id, details FROM staff_audit_event WHERE event_type = 'staff.invitation.created' AND target_invitation_id = ?",
      args: [body.invitationId],
    });
    expect(audits.rows).toHaveLength(1);
    expect(audits.rows[0]?.actor_user_id).toBe("admin-1");
    expect(JSON.stringify([...audits.rows])).not.toContain(token);
    expect(JSON.stringify([...audits.rows])).not.toContain(digestOf(token));

    const after = await snapshotCounts(database.client);
    expect(after.invitations).toBe(before.invitations + 1);
    expect(after.invitationRoles).toBe(before.invitationRoles + 2);
    expect(after.audit).toBe(before.audit + 1);
    expect(after.memberships).toBe(before.memberships);
    expect(after.membershipRoles).toBe(before.membershipRoles);
  });

  it("accepts once for a matching verified non-staff user, returns exactly accepted true and rejects the second accept with the shared response", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "staff-1", "new.staff@example.test", true);
    const adminApp = await createDatabaseApp(database, "admin-1");
    const createdResponse = await postJson(adminApp, CREATE_PATH, {
      email: "new.staff@example.test",
      roles: ["sales", "fulfillment"],
    });
    expect(createdResponse.status).toBe(201);
    const created = (await createdResponse.json()) as {
      invitationId: string;
      acceptanceLink: string;
    };
    const token = tokenFromLink(created.acceptanceLink);
    const beforeAccept = await snapshotCounts(database.client);
    const inviteeApp = await createDatabaseApp(database, "staff-1", "new.staff@example.test");

    const accepted = await postJson(inviteeApp, ACCEPT_PATH, {
      token,
      userId: "someone-else",
    });

    expect(accepted.status).toBe(200);
    await expect(accepted.json()).resolves.toEqual({ accepted: true });
    const membershipRow = await database.client.execute({
      sql: "SELECT active, provenance, invitation_id FROM staff_membership WHERE user_id = ?",
      args: ["staff-1"],
    });
    expect(membershipRow.rows[0]).toMatchObject({
      active: 1,
      provenance: "invitation",
      invitation_id: created.invitationId,
    });
    const membershipRoles = await database.client.execute({
      sql: "SELECT role FROM staff_membership_role WHERE user_id = ? ORDER BY role",
      args: ["staff-1"],
    });
    expect(membershipRoles.rows.map((entry) => entry.role)).toEqual(["fulfillment", "sales"]);
    const afterAccept = await snapshotCounts(database.client);
    expect(afterAccept.memberships).toBe(beforeAccept.memberships + 1);
    expect(afterAccept.membershipRoles).toBe(beforeAccept.membershipRoles + 2);
    expect(afterAccept.audit).toBe(beforeAccept.audit + 1);

    const second = await postJson(inviteeApp, ACCEPT_PATH, { token });
    const unknown = await postJson(inviteeApp, ACCEPT_PATH, { token: OTHER_TOKEN });
    expect(second.status).toBe(410);
    expect(unknown.status).toBe(410);
    const secondBody = await second.json();
    const unknownBody = await unknown.json();
    expect(secondBody).toEqual(unknownBody);
    expect(JSON.stringify(secondBody)).not.toContain(token);
    expect(JSON.stringify(secondBody)).not.toContain("new.staff@example.test");
    await expect(snapshotCounts(database.client)).resolves.toEqual(afterAccept);
  });

  it("rejects malformed tokens with 400 and leaves every stored count unchanged", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "user-1", "person@example.test", true);
    const before = await snapshotCounts(database.client);
    const app = await createDatabaseApp(database, "user-1");

    const malformed = [
      "short-token",
      "a".repeat(42),
      "a".repeat(44),
      `${"a".repeat(42)}+`,
      `${"a".repeat(42)}=`,
      "a".repeat(20) + "!" + "a".repeat(22),
    ];
    for (const token of malformed) {
      const response = await postJson(app, ACCEPT_PATH, { token });
      expect(response.status).toBe(400);
    }

    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });

  it("rejects email mismatch, unverified user, unknown and expired tokens without writes and shares the unknown/expired response", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "mismatch-1", "other@example.test", true);
    await seedUser(database.client, "target-1", "target@example.test", false);
    const createdAt = Date.parse("2030-01-01T00:00:00.000Z");
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(createdAt);
    try {
      const adminApp = await createDatabaseApp(database, "admin-1");
      const createdResponse = await postJson(adminApp, CREATE_PATH, {
        email: "target@example.test",
        roles: ["sales"],
      });
      const created = (await createdResponse.json()) as {
        invitationId: string;
        acceptanceLink: string;
      };
      const token = tokenFromLink(created.acceptanceLink);
      const before = await snapshotCounts(database.client);

      const mismatchApp = await createDatabaseApp(database, "mismatch-1", "other@example.test");
      const mismatch = await postJson(mismatchApp, ACCEPT_PATH, { token });
      expect(mismatch.status).toBe(403);
      expect(JSON.stringify(await mismatch.json())).not.toContain(token);
      await expect(snapshotCounts(database.client)).resolves.toEqual(before);

      const targetApp = await createDatabaseApp(database, "target-1", "target@example.test");
      const unverified = await postJson(targetApp, ACCEPT_PATH, { token });
      expect(unverified.status).toBe(403);
      await expect(snapshotCounts(database.client)).resolves.toEqual(before);

      await database.client.execute({
        sql: "UPDATE user SET email_verified = 1 WHERE id = ?",
        args: ["target-1"],
      });
      const unknown = await postJson(targetApp, ACCEPT_PATH, { token: OTHER_TOKEN });
      expect(unknown.status).toBe(410);
      const unknownBody = await unknown.json();
      await expect(snapshotCounts(database.client)).resolves.toEqual(before);

      vi.setSystemTime(createdAt + 86_400_000);
      const expired = await postJson(targetApp, ACCEPT_PATH, { token });
      expect(expired.status).toBe(410);
      expect(await expired.json()).toEqual(unknownBody);
      await expect(snapshotCounts(database.client)).resolves.toEqual(before);

      const pendingInvitation = await database.client.execute({
        sql: "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
        args: [created.invitationId],
      });
      expect(pendingInvitation.rows[0]).toMatchObject({
        accepted_by_user_id: null,
        accepted_at: null,
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects unauthenticated and forbidden creation requests with no stored changes", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "sales-1", "sales1@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "sales-1",
      invitationId: "inv-sales-1",
      issuer: "admin-1",
      roles: ["sales"],
    });
    await seedUser(database.client, "outsider-1", "outsider1@example.test", true);
    const before = await snapshotCounts(database.client);

    const noSessionApp = await createDatabaseApp(database, null);
    expect(
      (await postJson(noSessionApp, CREATE_PATH, { email: "x@example.test", roles: ["sales"] }))
        .status,
    ).toBe(401);

    const salesApp = await createDatabaseApp(database, "sales-1", "sales1@example.test");
    expect(
      (await postJson(salesApp, CREATE_PATH, { email: "x@example.test", roles: ["sales"] })).status,
    ).toBe(403);

    const outsiderApp = await createDatabaseApp(database, "outsider-1", "outsider1@example.test");
    expect(
      (
        await postJson(outsiderApp, CREATE_PATH, {
          email: "x@example.test",
          roles: ["sales"],
        })
      ).status,
    ).toBe(403);

    const adminApp = await createDatabaseApp(database, "admin-1");
    expect(
      (await postJson(adminApp, CREATE_PATH, { email: "x@example.test", roles: ["owner"] })).status,
    ).toBe(400);

    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });

  it("rejects unauthenticated acceptance requests with no stored changes", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "target-1", "target@example.test", true);
    const adminApp = await createDatabaseApp(database, "admin-1");
    const created = (await (
      await postJson(adminApp, CREATE_PATH, {
        email: "target@example.test",
        roles: ["sales"],
      })
    ).json()) as { acceptanceLink: string };
    const token = tokenFromLink(created.acceptanceLink);
    const before = await snapshotCounts(database.client);

    const noSessionApp = await createDatabaseApp(database, null);
    const response = await postJson(noSessionApp, ACCEPT_PATH, { token });

    expect(response.status).toBe(401);
    await expect(snapshotCounts(database.client)).resolves.toEqual(before);
  });
});
