import { afterEach, describe, expect, it } from "vitest";

import {
  StaffLifecycleError,
  bootstrapFirstAdministrator,
  deactivateStaffMember,
  getActiveVerifiedStaff,
  isStaffLifecycleError,
  withStaffWriteTransaction,
  type StaffErrorCode,
} from "../../../packages/db/src/staff/lifecycle";
import { staffAuditEvent, staffMembership } from "../../../packages/db/src/staff/schema";
import {
  createTestDatabase,
  disposeDatabases,
  seedInvitedStaff,
  seedUser,
  sqlToQueryText,
  staffEq,
  type TestDatabase,
} from "./helpers/staff";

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

const expectCode = async (action: Promise<unknown>, code: StaffErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(StaffLifecycleError);
  expect(isStaffLifecycleError(caught)).toBe(true);
  expect((caught as StaffLifecycleError).code).toBe(code);
  expect((caught as StaffLifecycleError).message).not.toContain("example.test");
};

const count = async (client: RawClient, table: string, where = ""): Promise<number> => {
  const result = await client.execute(`SELECT COUNT(*) AS total FROM ${table} ${where}`);
  return Number(result.rows[0]?.total ?? 0);
};

const row = async (client: RawClient, sql: string, args: Array<string | number> = []): Promise<Record<string, unknown> | undefined> => {
  const result = await client.execute({ sql, args });
  const found = result.rows[0];
  return found ? { ...found } : undefined;
};

const expectRow = async (client: RawClient, sql: string, args: Array<string | number>, expected: Record<string, unknown>): Promise<void> => {
  await expect(row(client, sql, args)).resolves.toEqual(expected);
};

const expectCount = async (client: RawClient, table: string, expected: number, where = ""): Promise<void> => {
  await expect(count(client, table, where)).resolves.toBe(expected);
};

const bootstrap = (database: TestDatabase, userId: string, now = 1_000): Promise<unknown> =>
  bootstrapFirstAdministrator(database.db, { userId, now });

const deactivate = (database: TestDatabase, actorUserId: string, targetUserId: string, now?: number): Promise<unknown> =>
  deactivateStaffMember(database.db, { actorUserId, targetUserId, now });

const seedBootstrapAdmin = async (database: TestDatabase): Promise<void> => {
  await seedUser(database.client, "admin-1", "admin1@example.test", true);
  await bootstrap(database, "admin-1");
};

const seedTwoAdmins = async (database: TestDatabase): Promise<void> => {
  await seedBootstrapAdmin(database);
  await seedUser(database.client, "admin-2", "admin2@example.test", true);
  await seedInvitedStaff(database.client, { userId: "admin-2", invitationId: "inv-admin-2", issuer: "admin-1", roles: ["administration"] });
  await seedUser(database.client, "sales-1", "sales1@example.test", true);
  await seedInvitedStaff(database.client, { userId: "sales-1", invitationId: "inv-sales-1", issuer: "admin-1", roles: ["sales"] });
};

describe("staff first administrator bootstrap", () => {
  it("bootstraps one verified exact user id with immutable history and audit", async () => {
    const database = await openDatabase();
    await seedUser(database.client, "admin-1", "admin1@example.test", true);

    const created = await bootstrapFirstAdministrator(database.db, { userId: "admin-1", now: 1_000 });

    expect(created).toEqual({ userId: "admin-1", active: true, roles: ["administration"], provenance: "bootstrap", invitationId: null });
    await expect(getActiveVerifiedStaff(database.db, "admin-1")).resolves.toEqual(created);
    await expect(row(database.client, "SELECT singleton, user_id, bootstrapped_at FROM staff_bootstrap_history")).resolves.toEqual({
      singleton: 1,
      user_id: "admin-1",
      bootstrapped_at: 1_000,
    });
    await expectRow(
      database.client,
      "SELECT active, provenance, invitation_id, created_at, updated_at FROM staff_membership WHERE user_id = ?",
      ["admin-1"],
      { active: 1, provenance: "bootstrap", invitation_id: null, created_at: 1_000, updated_at: 1_000 },
    );
    await expectRow(database.client, "SELECT role FROM staff_membership_role WHERE user_id = ?", ["admin-1"], { role: "administration" });
    const audit = await row(database.client, "SELECT event_type, actor_user_id, target_user_id, occurred_at, details FROM staff_audit_event");
    expect(audit).toMatchObject({ event_type: "staff.bootstrap", actor_user_id: null, target_user_id: "admin-1", occurred_at: 1_000 });
    expect(JSON.parse(String(audit?.details))).toEqual({ active: true, provenance: "bootstrap", roles: ["administration"] });

    await expectCode(bootstrap(database, "admin-1", 2_000), "ALREADY_BOOTSTRAPPED");
    await expect(
      Promise.all([
        count(database.client, "staff_bootstrap_history"),
        count(database.client, "staff_membership"),
        count(database.client, "staff_membership_role"),
        count(database.client, "staff_audit_event"),
      ]),
    ).resolves.toEqual([1, 1, 1, 1]);
  });

  it("rejects missing, unverified, blank and non-exact user ids without writes", async () => {
    const database = await openDatabase();
    await seedUser(database.client, "admin-1", "admin1@example.test", true);
    await seedUser(database.client, "pending-1", "pending1@example.test");

    await expectCode(bootstrapFirstAdministrator(database.db, { userId: "" }), "INVALID_INPUT");
    await expectCode(bootstrapFirstAdministrator(database.db, { userId: "   " }), "INVALID_INPUT");
    await expectCode(bootstrapFirstAdministrator(database.db, { userId: "admin-1", now: -1 }), "INVALID_INPUT");
    await expectCode(bootstrap(database, "admin-1 "), "USER_NOT_FOUND");
    await expectCode(bootstrap(database, "ADMIN-1"), "USER_NOT_FOUND");
    await expectCode(bootstrap(database, "missing-1"), "USER_NOT_FOUND");
    await expectCode(bootstrap(database, "pending-1"), "USER_NOT_VERIFIED");
    await expect(
      Promise.all([
        count(database.client, "staff_bootstrap_history"),
        count(database.client, "staff_membership"),
        count(database.client, "staff_membership_role"),
        count(database.client, "staff_audit_event"),
      ]),
    ).resolves.toEqual([0, 0, 0, 0]);
  });
});

describe("staff active verified lookup", () => {
  it("returns roles and provenance only for active verified members", async () => {
    const database = await openDatabase();
    await seedBootstrapAdmin(database);
    await seedUser(database.client, "multi-1", "multi1@example.test", true);
    await seedInvitedStaff(database.client, { userId: "multi-1", invitationId: "inv-multi-1", issuer: "admin-1", roles: ["sales", "fulfillment"] });

    await expect(getActiveVerifiedStaff(database.db, "multi-1")).resolves.toEqual({
      userId: "multi-1",
      active: true,
      roles: ["fulfillment", "sales"],
      provenance: "invitation",
      invitationId: "inv-multi-1",
    });
    await expect(getActiveVerifiedStaff(database.db, "")).resolves.toBeNull();
    await expect(getActiveVerifiedStaff(database.db, "  ")).resolves.toBeNull();
    await expect(getActiveVerifiedStaff(database.db, "multi-1 ")).resolves.toBeNull();
    await expect(getActiveVerifiedStaff(database.db, "missing-1")).resolves.toBeNull();
    await database.client.execute({ sql: "UPDATE user SET email_verified = 0 WHERE id = ?", args: ["multi-1"] });
    await expect(getActiveVerifiedStaff(database.db, "multi-1")).resolves.toBeNull();
  });
});

describe("staff administrator-only deactivation", () => {
  it("deactivates an active membership atomically and records audit", async () => {
    const database = await openDatabase();
    await seedTwoAdmins(database);

    const deactivated = await deactivate(database, "admin-2", "admin-1", 5_000);

    expect(deactivated).toEqual({ userId: "admin-1", active: false, roles: ["administration"], provenance: "bootstrap", invitationId: null });
    await expectRow(
      database.client,
      "SELECT active, provenance, invitation_id, created_at, updated_at FROM staff_membership WHERE user_id = ?",
      ["admin-1"],
      { active: 0, provenance: "bootstrap", invitation_id: null, created_at: 1_000, updated_at: 5_000 },
    );
    await expectRow(database.client, "SELECT role FROM staff_membership_role WHERE user_id = ?", ["admin-1"], { role: "administration" });
    await expect(getActiveVerifiedStaff(database.db, "admin-1")).resolves.toBeNull();
    const audit = await row(database.client, "SELECT event_type, actor_user_id, target_user_id, occurred_at, details FROM staff_audit_event WHERE event_type = ?", ["staff.deactivated"]);
    expect(audit).toMatchObject({ event_type: "staff.deactivated", actor_user_id: "admin-2", target_user_id: "admin-1", occurred_at: 5_000 });
    expect(JSON.parse(String(audit?.details))).toEqual({ active: false, provenance: "bootstrap", roles: ["administration"] });
    await expectCount(database.client, "staff_audit_event", 2);
  });

  it("never loses the last active verified administrator and does not count unverified admins", async () => {
    const database = await openDatabase();
    await seedBootstrapAdmin(database);

    await expectCode(deactivate(database, "admin-1", "admin-1", 2_000), "LAST_VERIFIED_ADMINISTRATOR");
    await expectRow(database.client, "SELECT active, updated_at FROM staff_membership WHERE user_id = ?", ["admin-1"], { active: 1, updated_at: 1_000 });

    await seedUser(database.client, "admin-2", "admin2@example.test", true);
    await seedInvitedStaff(database.client, { userId: "admin-2", invitationId: "inv-admin-2", issuer: "admin-1", roles: ["administration"] });
    await database.client.execute({ sql: "UPDATE user SET email_verified = 0 WHERE id = ?", args: ["admin-2"] });
    await expectCode(deactivate(database, "admin-1", "admin-1", 3_000), "LAST_VERIFIED_ADMINISTRATOR");
    await deactivate(database, "admin-1", "admin-2", 5_000);
    await expect(getActiveVerifiedStaff(database.db, "admin-2")).resolves.toBeNull();
    await expectRow(database.client, "SELECT active FROM staff_membership WHERE user_id = ?", ["admin-1"], { active: 1 });
    await expectCount(database.client, "staff_audit_event", 1, "WHERE event_type = 'staff.deactivated'");
  });

  it("rejects unauthorized actors, inactive targets and direct reactivation", async () => {
    const database = await openDatabase();
    await seedTwoAdmins(database);

    await expectCode(deactivate(database, "sales-1", "admin-2"), "ACTOR_NOT_AUTHORIZED");
    await expectCode(deactivate(database, "missing-1", "admin-2"), "ACTOR_NOT_AUTHORIZED");
    await expectCode(deactivate(database, "", "admin-2"), "INVALID_INPUT");
    await expectCode(deactivate(database, "admin-1", "missing-1"), "TARGET_NOT_FOUND");
    await database.client.execute({ sql: "UPDATE user SET email_verified = 0 WHERE id = ?", args: ["admin-2"] });
    await expectCode(deactivate(database, "admin-2", "sales-1"), "ACTOR_NOT_AUTHORIZED");
    await database.client.execute({ sql: "UPDATE user SET email_verified = 1 WHERE id = ?", args: ["admin-2"] });

    await deactivate(database, "admin-1", "admin-2", 5_000);
    await expectCode(deactivate(database, "admin-2", "sales-1"), "ACTOR_NOT_AUTHORIZED");
    await expectCode(deactivate(database, "admin-1", "admin-2", 6_000), "TARGET_NOT_ACTIVE");
    await expectRow(
      database.client,
      "SELECT active, updated_at, provenance, invitation_id FROM staff_membership WHERE user_id = ?",
      ["admin-2"],
      { active: 0, updated_at: 5_000, provenance: "invitation", invitation_id: "inv-admin-2" },
    );
    await expectCount(database.client, "staff_audit_event", 1, "WHERE event_type = 'staff.deactivated'");
  });

  it("rolls back the membership change when audit persistence fails", async () => {
    const database = await openDatabase();
    await seedTwoAdmins(database);
    await database.client.execute(
      "CREATE TRIGGER synthetic_audit_failure BEFORE INSERT ON staff_audit_event BEGIN SELECT RAISE(ABORT, 'synthetic audit failure'); END",
    );

    await expectCode(deactivate(database, "admin-2", "admin-1", 5_000), "PERSISTENCE_FAILED");
    await expectRow(database.client, "SELECT active, updated_at FROM staff_membership WHERE user_id = ?", ["admin-1"], { active: 1, updated_at: 1_000 });
    await expectCount(database.client, "staff_audit_event", 0, "WHERE event_type = 'staff.deactivated'");
  });

  it("maps trigger rejections to lifecycle codes without exposing parameters", async () => {
    const database = await openDatabase();
    await seedUser(database.client, "admin-1", "admin1@example.test", true);
    const assertSanitized = (error: unknown, code: StaffErrorCode): void => {
      expect(error).toBeInstanceOf(StaffLifecycleError);
      expect((error as StaffLifecycleError).code).toBe(code);
      const record = error as { cause?: unknown; query?: unknown; params?: unknown };
      expect(record.cause).toBeUndefined();
      expect(record.query).toBeUndefined();
      expect(record.params).toBeUndefined();
      const rendered = `${String(error)} ${JSON.stringify(error)}`;
      expect(rendered).not.toContain("admin-1");
      expect(rendered).not.toContain("staff_bootstrap_history");
      expect(rendered).not.toContain("INSERT");
    };
    const captureBootstrap = async (): Promise<unknown> => {
      try {
        await bootstrap(database, "admin-1", 1_000);
        return undefined;
      } catch (error) {
        return error;
      }
    };

    await database.client.execute(
      "CREATE TRIGGER synthetic_bootstrap_exists BEFORE INSERT ON staff_bootstrap_history BEGIN SELECT RAISE(ABORT, 'staff bootstrap history already exists'); END",
    );
    assertSanitized(await captureBootstrap(), "ALREADY_BOOTSTRAPPED");
    await database.client.execute("DROP TRIGGER synthetic_bootstrap_exists");

    await database.client.execute(
      "CREATE TRIGGER synthetic_bootstrap_verified BEFORE INSERT ON staff_bootstrap_history BEGIN SELECT RAISE(ABORT, 'staff bootstrap requires a verified user'); END",
    );
    assertSanitized(await captureBootstrap(), "USER_NOT_VERIFIED");
    await database.client.execute("DROP TRIGGER synthetic_bootstrap_verified");

    await database.client.execute(
      "CREATE TRIGGER synthetic_membership_verified BEFORE INSERT ON staff_membership BEGIN SELECT RAISE(ABORT, 'staff bootstrap membership requires verified user and history'); END",
    );
    assertSanitized(await captureBootstrap(), "USER_NOT_VERIFIED");
    await expectCount(database.client, "staff_bootstrap_history", 0);
    await expectCount(database.client, "staff_membership", 0);
  });
});

describe("staff write transaction contract", () => {
  it("checks foreign keys explicitly without changing a disabled setting", async () => {
    const statements: string[] = [];
    let rolledBack = false;
    let transactionCalls = 0;
    const disabledDatabase = {
      $client: { protocol: "file" },
      transaction: async (callback: (transaction: unknown) => Promise<unknown>) => {
        transactionCalls += 1;
        try {
          return await callback({
            get: async (statement: unknown) => {
              const text = sqlToQueryText(statement);
              statements.push(text);
              if (text.toLowerCase().includes("foreign_keys")) return { foreign_keys: 0 };
              throw new Error("synthetic unexpected statement");
            },
          });
        } catch (error) {
          rolledBack = true;
          throw error;
        }
      },
    } as unknown as Parameters<typeof bootstrapFirstAdministrator>[0];

    await expectCode(bootstrapFirstAdministrator(disabledDatabase, { userId: "admin-1" }), "FOREIGN_KEYS_DISABLED");
    expect(transactionCalls).toBe(1);
    expect(statements).toEqual(["PRAGMA foreign_keys"]);
    expect(rolledBack).toBe(true);
  });

  it("fails closed on lock conflicts, same-client overlap and supports atomic helper commits", async () => {
    const database = await openDatabase();
    await seedUser(database.client, "admin-1", "admin1@example.test", true);
    const blocker = database.open(1);
    const blockerTransaction = await blocker.transaction();
    const contender = database.openDb(1);
    try {
      await expectCode(bootstrapFirstAdministrator(contender, { userId: "admin-1" }), "CONCURRENCY_CONFLICT");
    } finally {
      await blockerTransaction.rollback();
      blocker.close();
    }
    await expectCount(database.client, "staff_membership", 0);

    let overlapCode: string | undefined;
    await withStaffWriteTransaction(database.db, async (transaction) => {
      try {
        await bootstrap(database, "admin-1");
      } catch (error) {
        overlapCode = isStaffLifecycleError(error) ? error.code : undefined;
      }
      const result = await transaction.insert(staffAuditEvent).values({
        id: "audit-1",
        eventType: "staff.checked",
        actorUserId: null,
        targetUserId: "admin-1",
        targetInvitationId: null,
        occurredAt: new Date(1_000),
        details: "{}",
      });
      expect(result.rowsAffected).toBe(1);
    });
    expect(overlapCode).toBe("CONCURRENCY_CONFLICT");
    await expectCount(database.client, "staff_audit_event", 1);

    await expectCode(
      withStaffWriteTransaction(database.db, async (transaction) => {
        await transaction.insert(staffAuditEvent).values({
          id: "audit-2",
          eventType: "staff.checked",
          actorUserId: null,
          targetUserId: "admin-1",
          targetInvitationId: null,
          occurredAt: new Date(1_000),
          details: "{}",
        });
        throw new Error("synthetic rollback");
      }),
      "PERSISTENCE_FAILED",
    );
    await expectCount(database.client, "staff_audit_event", 1);
  });

  it("hides uncommitted writes from same-client lookup and rejects joined external writes", async () => {
    const database = await openDatabase();
    await seedTwoAdmins(database);
    let observed: unknown = null;
    let externalJoined = false;
    await expectCode(
      withStaffWriteTransaction(database.db, async (transaction) => {
        await transaction
          .update(staffMembership)
          .set({ active: false, updatedAt: new Date(5_000) })
          .where(staffEq(staffMembership.userId, "sales-1"));
        observed = await getActiveVerifiedStaff(database.db, "sales-1");
        try {
          await database.client.execute({
            sql: "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, NULL, ?, ?, ?)",
            args: ["external-audit", "staff.external", "sales-1", 5_000, "{}"],
          });
          externalJoined = true;
        } catch {
          externalJoined = false;
        }
        throw new Error("synthetic rollback");
      }),
      "PERSISTENCE_FAILED",
    );
    expect(observed).not.toBeNull();
    expect(externalJoined).toBe(false);
    await expect(getActiveVerifiedStaff(database.db, "sales-1")).resolves.not.toBeNull();
    await expectCount(database.client, "staff_audit_event", 0, "WHERE id = 'external-audit'");
  });

  it("denies non-file clients before any statement", async () => {
    let statements = 0;
    let protocolReads = 0;
    const remoteClient = {
      protocol: "http",
      transaction: async () => {
        statements += 1;
        throw new Error("synthetic remote");
      },
      execute: async () => {
        statements += 1;
        throw new Error("synthetic remote");
      },
    };
    const remote = {
      get $client() {
        protocolReads += 1;
        return remoteClient;
      },
      transaction: async () => {
        statements += 1;
        throw new Error("synthetic remote");
      },
    } as unknown as Parameters<typeof bootstrapFirstAdministrator>[0];
    await expectCode(bootstrapFirstAdministrator(remote, { userId: "admin-1" }), "INVALID_DATABASE_PATH");
    await expectCode(getActiveVerifiedStaff(remote, "admin-1"), "INVALID_DATABASE_PATH");
    expect(protocolReads).toBe(2);
    expect(statements).toBe(0);
  });
});
