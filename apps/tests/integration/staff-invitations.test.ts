import { createHash } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  StaffLifecycleError,
  bootstrapFirstAdministrator,
  deactivateStaffMember,
  getActiveVerifiedStaff,
  isStaffLifecycleError,
  type StaffRole,
} from "../../../packages/db/src/staff/lifecycle";
import {
  acceptStaffInvitation,
  createStaffInvitation,
  isStaffInvitationError,
  type StaffInvitationErrorCode,
} from "../../../packages/db/src/staff/invitations";
import {
  createTestDatabase,
  disposeDatabases,
  seedInvitedStaff,
  seedUser,
  type TestDatabase,
} from "./helpers/staff";

const DAY_MS = 86_400_000;
type RawClient = TestDatabase["client"];
const databases: TestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<TestDatabase> => {
  const database = await createTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

afterEach(async () => {
  await disposeDatabases(databases, roots);
});

const expectCode = async (action: Promise<unknown>, code: StaffInvitationErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(StaffLifecycleError);
  expect(isStaffLifecycleError(caught)).toBe(true);
  expect(String((caught as { code?: unknown }).code)).toBe(code);
  expect((caught as Error).message).not.toContain("example.test");
  expect((caught as Error).message).not.toContain("digest");
};

const count = async (client: RawClient, table: string, where = ""): Promise<number> => {
  const result = await client.execute(`SELECT COUNT(*) AS total FROM ${table} ${where}`);
  return Number(result.rows[0]?.total ?? 0);
};

const row = async (
  client: RawClient,
  sql: string,
  args: Array<string | number> = [],
): Promise<Record<string, unknown> | undefined> => {
  const result = await client.execute({ sql, args });
  const found = result.rows[0];
  return found ? { ...found } : undefined;
};

const expectRow = async (
  client: RawClient,
  sql: string,
  args: Array<string | number>,
  expected: Record<string, unknown>,
): Promise<void> => {
  await expect(row(client, sql, args)).resolves.toEqual(expected);
};

const expectCount = async (
  client: RawClient,
  table: string,
  expected: number,
  where = "",
): Promise<void> => {
  await expect(count(client, table, where)).resolves.toBe(expected);
};

const tableCounts = (client: RawClient): Promise<number[]> =>
  Promise.all([
    count(client, "staff_invitation"),
    count(client, "staff_invitation_role"),
    count(client, "staff_membership"),
    count(client, "staff_membership_role"),
    count(client, "staff_audit_event"),
  ]);

const digestOf = (token: string): string => createHash("sha256").update(token).digest("hex");

const seedAdmin = async (database: TestDatabase): Promise<void> => {
  await seedUser(database.client, "admin-1", "admin1@example.test", true);
  await bootstrapFirstAdministrator(database.db, { userId: "admin-1", now: 1_000 });
};

const create = (
  database: TestDatabase,
  input: {
    actorUserId?: string;
    email?: string;
    roles?: readonly string[];
    now?: number;
  },
) =>
  createStaffInvitation(database.db, {
    actorUserId: input.actorUserId ?? "admin-1",
    email: input.email ?? "staff1@example.test",
    roles: (input.roles ?? ["sales"]) as readonly StaffRole[],
    now: input.now ?? 10_000,
  });

const accept = (
  database: TestDatabase,
  input: { token: string; userId: string; now?: number },
) =>
  acceptStaffInvitation(database.db, {
    token: input.token,
    userId: input.userId,
    now: input.now ?? 20_000,
  });

const listRoles = async (client: RawClient, userId: string): Promise<string[]> => {
  const result = await client.execute({
    sql: "SELECT role FROM staff_membership_role WHERE user_id = ? ORDER BY role",
    args: [userId],
  });
  return result.rows.map((entry) => String(entry.role));
};

describe("staff invitation creation", () => {
  it("creates a pending 24h invitation with a one-time token, digest only and audit", async () => {
    const database = await openDatabase();
    await seedAdmin(database);

    const created = await create(database, {
      email: "  New.Staff@Example.Test ",
      roles: ["sales", "fulfillment"],
      now: 10_000,
    });

    expect(Object.keys(created).sort()).toEqual(["expiresAt", "invitationId", "token"]);
    expect(created.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.expiresAt).toBe(10_000 + DAY_MS);
    expect(created.invitationId.trim().length).toBeGreaterThan(0);

    const digest = digestOf(created.token);
    const invitationRow = await row(
      database.client,
      "SELECT id, destination_email, token_digest, invited_by_user_id, created_at, expires_at, accepted_by_user_id, accepted_at, revoked_at FROM staff_invitation WHERE id = ?",
      [created.invitationId],
    );
    expect(invitationRow).toEqual({
      id: created.invitationId,
      destination_email: "new.staff@example.test",
      token_digest: digest,
      invited_by_user_id: "admin-1",
      created_at: 10_000,
      expires_at: 10_000 + DAY_MS,
      accepted_by_user_id: null,
      accepted_at: null,
      revoked_at: null,
    });
    expect(JSON.stringify(invitationRow)).not.toContain(created.token);
    expect(JSON.stringify(created)).not.toContain(digest);

    const roles = await database.client.execute({
      sql: "SELECT role FROM staff_invitation_role WHERE invitation_id = ? ORDER BY role",
      args: [created.invitationId],
    });
    expect(roles.rows.map((entry) => entry.role)).toEqual(["fulfillment", "sales"]);

    const audit = await row(
      database.client,
      "SELECT event_type, actor_user_id, target_user_id, target_invitation_id, occurred_at, details FROM staff_audit_event WHERE event_type = ?",
      ["staff.invitation.created"],
    );
    expect(audit).toMatchObject({
      event_type: "staff.invitation.created",
      actor_user_id: "admin-1",
      target_user_id: null,
      target_invitation_id: created.invitationId,
      occurred_at: 10_000,
    });
    expect(JSON.parse(String(audit?.details))).toEqual({ roles: ["fulfillment", "sales"] });
    expect(String(audit?.details)).not.toContain(created.token);
    expect(String(audit?.details)).not.toContain(digest);
  });

  it("stores only a digest column and no raw token value", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    const created = await create(database, { now: 10_000 });

    const columns = await database.client.execute("PRAGMA table_info(staff_invitation)");
    const names = columns.rows.map((entry) => String(entry.name));
    expect(names).toContain("token_digest");
    expect(names).not.toContain("token");
    expect(names).not.toContain("raw_token");

    const allInvitations = await database.client.execute("SELECT * FROM staff_invitation");
    expect(allInvitations.rows).toHaveLength(1);
    expect(JSON.stringify([...allInvitations.rows])).not.toContain(created.token);
    expect(String(allInvitations.rows[0]?.token_digest)).toBe(digestOf(created.token));
    expect(String(allInvitations.rows[0]?.token_digest)).toMatch(/^[0-9a-f]{64}$/);

    const audits = await database.client.execute("SELECT * FROM staff_audit_event");
    expect(JSON.stringify([...audits.rows])).not.toContain(created.token);
    expect(JSON.stringify([...audits.rows])).not.toContain(digestOf(created.token));
  });

  it("rejects non-administration, unverified and invalid creation inputs without writes", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "sales-1", "sales1@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "sales-1",
      invitationId: "inv-sales-1",
      issuer: "admin-1",
      roles: ["sales"],
    });
    await seedUser(database.client, "pending-admin", "pending-admin@example.test");
    const baseline = await tableCounts(database.client);

    await expectCode(create(database, { actorUserId: "sales-1" }), "ACTOR_NOT_AUTHORIZED");
    await expectCode(create(database, { actorUserId: "missing-1" }), "ACTOR_NOT_AUTHORIZED");
    await database.client.execute({ sql: "UPDATE user SET email_verified = 0 WHERE id = ?", args: ["admin-1"] });
    await expectCode(create(database, { actorUserId: "admin-1" }), "ACTOR_NOT_AUTHORIZED");
    await database.client.execute({ sql: "UPDATE user SET email_verified = 1 WHERE id = ?", args: ["admin-1"] });

    await expectCode(create(database, { actorUserId: "" }), "INVALID_INPUT");
    await expectCode(create(database, { email: "no-at.example.test" }), "INVALID_INPUT");
    await expectCode(create(database, { email: "a@b" }), "INVALID_INPUT");
    await expectCode(create(database, { email: "with space@example.test" }), "INVALID_INPUT");
    await expectCode(create(database, { roles: [] }), "INVALID_INPUT");
    await expectCode(create(database, { roles: ["sales", "sales"] }), "INVALID_INPUT");
    await expectCode(create(database, { roles: ["owner"] }), "INVALID_INPUT");
    await expectCode(create(database, { now: -1 }), "INVALID_INPUT");
    await expectCode(create(database, { now: 1.5 }), "INVALID_INPUT");

    await expect(tableCounts(database.client)).resolves.toEqual(baseline);
    expect(isStaffInvitationError(new StaffLifecycleError("INVALID_INPUT"))).toBe(false);
  });
});

describe("staff invitation acceptance", () => {
  it("accepts once with the exact invited roles and writes audit", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "staff-1", "NEW.staff@example.test", true);
    const created = await create(database, {
      email: "  New.Staff@Example.Test ",
      roles: ["fulfillment", "sales"],
      now: 10_000,
    });

    const accepted = await accept(database, { token: created.token, userId: "staff-1", now: 20_000 });

    expect(accepted).toEqual({
      accepted: true,
      userId: "staff-1",
      roles: ["fulfillment", "sales"],
    });
    await expectRow(
      database.client,
      "SELECT active, provenance, invitation_id, created_at, updated_at FROM staff_membership WHERE user_id = ?",
      ["staff-1"],
      {
        active: 1,
        provenance: "invitation",
        invitation_id: created.invitationId,
        created_at: 20_000,
        updated_at: 20_000,
      },
    );
    await expect(listRoles(database.client, "staff-1")).resolves.toEqual(["fulfillment", "sales"]);
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at, revoked_at FROM staff_invitation WHERE id = ?",
      [created.invitationId],
      { accepted_by_user_id: "staff-1", accepted_at: 20_000, revoked_at: null },
    );
    await expect(getActiveVerifiedStaff(database.db, "staff-1")).resolves.toEqual({
      userId: "staff-1",
      active: true,
      roles: ["fulfillment", "sales"],
      provenance: "invitation",
      invitationId: created.invitationId,
    });

    const audit = await row(
      database.client,
      "SELECT event_type, actor_user_id, target_user_id, target_invitation_id, occurred_at, details FROM staff_audit_event WHERE event_type = ?",
      ["staff.invitation.accepted"],
    );
    expect(audit).toMatchObject({
      event_type: "staff.invitation.accepted",
      actor_user_id: "staff-1",
      target_user_id: "staff-1",
      target_invitation_id: created.invitationId,
      occurred_at: 20_000,
    });
    expect(JSON.parse(String(audit?.details))).toEqual({
      roles: ["fulfillment", "sales"],
      reactivated: false,
    });
  });

  it("enforces the 24h boundary and single use", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "staff-1", "staff1@example.test", true);
    const createdAt = 1_000_000;
    const created = await create(database, {
      email: "staff1@example.test",
      roles: ["sales"],
      now: createdAt,
    });
    const expiresAt = createdAt + DAY_MS;

    await expectCode(
      accept(database, { token: created.token, userId: "staff-1", now: expiresAt }),
      "INVITATION_EXPIRED",
    );
    await expectCount(database.client, "staff_membership", 0, "WHERE user_id = 'staff-1'");
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [created.invitationId],
      { accepted_by_user_id: null, accepted_at: null },
    );

    await expect(
      accept(database, { token: created.token, userId: "staff-1", now: expiresAt - 1 }),
    ).resolves.toEqual({ accepted: true, userId: "staff-1", roles: ["sales"] });
    await expectCount(database.client, "staff_membership", 1, "WHERE user_id = 'staff-1'");
    await expectCode(
      accept(database, { token: created.token, userId: "staff-1", now: expiresAt - 1 }),
      "INVITATION_ALREADY_USED",
    );
    await expectCount(database.client, "staff_membership", 1, "WHERE user_id = 'staff-1'");
    await expectCount(database.client, "staff_membership_role", 1, "WHERE user_id = 'staff-1'");
    await expectCount(database.client, "staff_audit_event", 3);
  });

  it("rejects unknown tokens, unverified users, email mismatches and invalid inputs without writes", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "pending-target", "target@example.test");
    await seedUser(database.client, "other-verified", "other@example.test", true);
    const created = await create(database, {
      email: "target@example.test",
      roles: ["sales"],
      now: 10_000,
    });
    const baseline = await tableCounts(database.client);

    await expectCode(accept(database, { token: "", userId: "other-verified" }), "INVALID_INPUT");
    await expectCode(accept(database, { token: created.token, userId: "   " }), "INVALID_INPUT");
    await expectCode(
      accept(database, { token: "A".repeat(43), userId: "other-verified" }),
      "INVITATION_NOT_FOUND",
    );
    await expectCode(
      accept(database, { token: created.token, userId: "missing-1" }),
      "USER_NOT_FOUND",
    );
    await expectCode(
      accept(database, { token: created.token, userId: "pending-target", now: 20_000 }),
      "USER_NOT_VERIFIED",
    );
    await expectCode(
      accept(database, { token: created.token, userId: "other-verified", now: 20_000 }),
      "EMAIL_MISMATCH",
    );
    await database.client.execute({ sql: "UPDATE user SET email_verified = 1 WHERE id = ?", args: ["pending-target"] });
    await database.client.execute({ sql: "UPDATE user SET email = ? WHERE id = ?", args: ["changed@example.test", "pending-target"] });
    await expectCode(
      accept(database, { token: created.token, userId: "pending-target", now: 20_000 }),
      "EMAIL_MISMATCH",
    );

    await expect(tableCounts(database.client)).resolves.toEqual(baseline);
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [created.invitationId],
      { accepted_by_user_id: null, accepted_at: null },
    );
  });

  it("enforces single use under concurrent double acceptance", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "staff-1", "staff1@example.test", true);
    const created = await create(database, {
      email: "staff1@example.test",
      roles: ["sales"],
      now: 10_000,
    });
    const dbA = database.openDb();
    const dbB = database.openDb();

    const outcomes = await Promise.allSettled([
      acceptStaffInvitation(dbA, { token: created.token, userId: "staff-1", now: 20_000 }),
      acceptStaffInvitation(dbB, { token: created.token, userId: "staff-1", now: 20_001 }),
    ]);

    const fulfilled = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejected = outcomes.filter((outcome) => outcome.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    const failure = (rejected[0] as PromiseRejectedResult).reason;
    expect(failure).toBeInstanceOf(StaffLifecycleError);
    const failureCode = String((failure as { code?: unknown }).code);
    expect(["INVITATION_ALREADY_USED", "CONCURRENCY_CONFLICT"]).toContain(failureCode);

    await expectCount(database.client, "staff_membership", 1, "WHERE user_id = 'staff-1'");
    await expectCount(database.client, "staff_membership_role", 1, "WHERE user_id = 'staff-1'");
    await expect(listRoles(database.client, "staff-1")).resolves.toEqual(["sales"]);
  });

  it("reactivates an inactive membership only with a fresh invitation and replaces roles", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "sales-1", "sales1@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "sales-1",
      invitationId: "inv-prior",
      issuer: "admin-1",
      roles: ["sales", "fulfillment"],
      createdAt: 2_000,
    });
    const oldInvitation = await create(database, {
      email: "sales1@example.test",
      roles: ["administration"],
      now: 4_000,
    });
    await deactivateStaffMember(database.db, {
      actorUserId: "admin-1",
      targetUserId: "sales-1",
      now: 5_000,
    });

    await expectCode(
      accept(database, { token: oldInvitation.token, userId: "sales-1", now: 6_000 }),
      "INVITATION_NOT_APPLICABLE",
    );
    await expectRow(
      database.client,
      "SELECT active, provenance, invitation_id, updated_at FROM staff_membership WHERE user_id = ?",
      ["sales-1"],
      {
        active: 0,
        provenance: "invitation",
        invitation_id: "inv-prior",
        updated_at: 5_000,
      },
    );
    await expect(listRoles(database.client, "sales-1")).resolves.toEqual(["fulfillment", "sales"]);
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [oldInvitation.invitationId],
      { accepted_by_user_id: null, accepted_at: null },
    );

    const freshInvitation = await create(database, {
      email: "sales1@example.test",
      roles: ["administration", "sales"],
      now: 7_000,
    });
    const accepted = await accept(database, {
      token: freshInvitation.token,
      userId: "sales-1",
      now: 8_000,
    });

    expect(accepted).toEqual({
      accepted: true,
      userId: "sales-1",
      roles: ["administration", "sales"],
    });
    await expectRow(
      database.client,
      "SELECT active, provenance, invitation_id, created_at, updated_at FROM staff_membership WHERE user_id = ?",
      ["sales-1"],
      {
        active: 1,
        provenance: "invitation",
        invitation_id: freshInvitation.invitationId,
        created_at: 2_600,
        updated_at: 8_000,
      },
    );
    await expect(listRoles(database.client, "sales-1")).resolves.toEqual(["administration", "sales"]);
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [freshInvitation.invitationId],
      { accepted_by_user_id: "sales-1", accepted_at: 8_000 },
    );
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [oldInvitation.invitationId],
      { accepted_by_user_id: null, accepted_at: null },
    );
    const acceptedAudit = await row(
      database.client,
      "SELECT details FROM staff_audit_event WHERE event_type = ? AND target_invitation_id = ?",
      ["staff.invitation.accepted", freshInvitation.invitationId],
    );
    expect(JSON.parse(String(acceptedAudit?.details))).toEqual({
      roles: ["administration", "sales"],
      reactivated: true,
    });
    await expectCount(database.client, "staff_audit_event", 1, "WHERE event_type = 'staff.invitation.accepted'");
  });

  it("rejects accepting an invitation when the user is already active without consuming it", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "sales-1", "sales1@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "sales-1",
      invitationId: "inv-active",
      issuer: "admin-1",
      roles: ["sales"],
    });
    const created = await create(database, {
      email: "sales1@example.test",
      roles: ["administration"],
      now: 10_000,
    });
    const baseline = await tableCounts(database.client);

    await expectCode(
      accept(database, { token: created.token, userId: "sales-1", now: 20_000 }),
      "INVITATION_NOT_APPLICABLE",
    );
    await expect(tableCounts(database.client)).resolves.toEqual(baseline);
    await expect(listRoles(database.client, "sales-1")).resolves.toEqual(["sales"]);
  });

  it("reactivates a former administrator with only the invited sales role", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "admin-2", "admin2@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "admin-2",
      invitationId: "inv-admin-2",
      issuer: "admin-1",
      roles: ["administration"],
      createdAt: 2_000,
    });
    await deactivateStaffMember(database.db, { actorUserId: "admin-1", targetUserId: "admin-2", now: 5_000 });
    const created = await create(database, { email: "admin2@example.test", roles: ["sales"], now: 7_000 });
    const accepted = await accept(database, { token: created.token, userId: "admin-2", now: 8_000 });

    expect(accepted).toEqual({ accepted: true, userId: "admin-2", roles: ["sales"] });
    await expect(listRoles(database.client, "admin-2")).resolves.toEqual(["sales"]);
    const audit = await row(
      database.client,
      "SELECT details FROM staff_audit_event WHERE event_type = ? AND target_invitation_id = ?",
      ["staff.invitation.accepted", created.invitationId],
    );
    expect(JSON.parse(String(audit?.details))).toEqual({ roles: ["sales"], reactivated: true });
  });

  it("fails closed when reactivation does not replace the stored roles", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "admin-2", "admin2@example.test", true);
    await seedInvitedStaff(database.client, {
      userId: "admin-2",
      invitationId: "inv-admin-2",
      issuer: "admin-1",
      roles: ["administration"],
      createdAt: 2_000,
    });
    await deactivateStaffMember(database.db, { actorUserId: "admin-1", targetUserId: "admin-2", now: 5_000 });
    const created = await create(database, { email: "admin2@example.test", roles: ["sales"], now: 7_000 });
    await database.client.execute("DROP TRIGGER staff_membership_reactivation_roles");
    const baseline = await tableCounts(database.client);

    await expectCode(
      accept(database, { token: created.token, userId: "admin-2", now: 8_000 }),
      "PERSISTENCE_FAILED",
    );
    await expect(tableCounts(database.client)).resolves.toEqual(baseline);
    await expect(listRoles(database.client, "admin-2")).resolves.toEqual(["administration"]);
    await expectRow(database.client, "SELECT active FROM staff_membership WHERE user_id = ?", ["admin-2"], { active: 0 });
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [created.invitationId],
      { accepted_by_user_id: null, accepted_at: null },
    );
  });

  it("maps trigger failures without exposing invitation parameters", async () => {
    const database = await openDatabase();
    await seedAdmin(database);
    await seedUser(database.client, "staff-1", "secret.staff@example.test", true);
    await database.client.execute(
      "CREATE TRIGGER synthetic_invitation_failure BEFORE INSERT ON staff_invitation BEGIN SELECT RAISE(ABORT, 'synthetic invitation failure'); END",
    );
    let createError: unknown;
    try {
      await create(database, { email: "secret.staff@example.test", roles: ["sales"], now: 10_000 });
    } catch (error) {
      createError = error;
    }
    expect(createError).toBeInstanceOf(StaffLifecycleError);
    expect(String((createError as { code?: unknown }).code)).toBe("PERSISTENCE_FAILED");
    expect((createError as { cause?: unknown }).cause).toBeUndefined();
    const createdRendered = `${String(createError)} ${JSON.stringify(createError)}`;
    expect(createdRendered).not.toContain("secret.staff@example.test");
    expect(createdRendered).not.toContain("token_digest");
    expect(createdRendered).not.toContain("INSERT");
    await database.client.execute("DROP TRIGGER synthetic_invitation_failure");

    const created = await create(database, {
      email: "secret.staff@example.test",
      roles: ["sales"],
      now: 10_000,
    });
    await database.client.execute(
      "CREATE TRIGGER synthetic_accept_failure BEFORE UPDATE ON staff_invitation BEGIN SELECT RAISE(ABORT, 'synthetic acceptance failure'); END",
    );
    let acceptError: unknown;
    try {
      await accept(database, { token: created.token, userId: "staff-1", now: 20_000 });
    } catch (error) {
      acceptError = error;
    }
    expect(acceptError).toBeInstanceOf(StaffLifecycleError);
    expect(String((acceptError as { code?: unknown }).code)).toBe("PERSISTENCE_FAILED");
    expect((acceptError as { cause?: unknown }).cause).toBeUndefined();
    const acceptedRendered = `${String(acceptError)} ${JSON.stringify(acceptError)}`;
    expect(acceptedRendered).not.toContain(created.token);
    expect(acceptedRendered).not.toContain(digestOf(created.token));
    expect(acceptedRendered).not.toContain("secret.staff@example.test");
    expect(acceptedRendered).not.toContain("staff-1");
    expect(acceptedRendered).not.toContain("UPDATE");
    await expectCount(database.client, "staff_membership", 0, "WHERE user_id = 'staff-1'");
    await expectRow(
      database.client,
      "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = ?",
      [created.invitationId],
      { accepted_by_user_id: null, accepted_at: null },
    );
  });
});
