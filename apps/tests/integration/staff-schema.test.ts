import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { getTableConfig } from "../../../packages/db/node_modules/drizzle-orm/sqlite-core/index.js";
import {
  staffAuditEvent,
  staffBootstrapHistory,
  staffInvitation,
  staffInvitationRole,
  staffMembership,
  staffMembershipRole,
} from "../../../packages/db/src/staff/schema";

const MIGRATION_SQL = readFileSync(
  new URL("../../../packages/db/src/staff/001-staff.sql", import.meta.url),
  "utf8",
);
const DAY_MS = 86_400_000;

type SqlValue = string | number | null;

function createDatabase(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec(`
    CREATE TABLE user (
      id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
      email_verified INTEGER NOT NULL DEFAULT 0, image TEXT,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    CREATE TABLE task (
      id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, completed INTEGER NOT NULL DEFAULT 0,
      user_id TEXT NOT NULL REFERENCES user(id) ON DELETE CASCADE,
      created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
    );
    INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at) VALUES
      ('admin-1', 'Admin', 'admin@example.test', 1, NULL, 1000, 1000),
      ('admin-2', 'Admin Two', 'admin2@example.test', 1, NULL, 1000, 1000),
      ('invitee-1', 'Invitee', 'invitee@example.test', 1, NULL, 1000, 1000),
      ('unverified-1', 'Pending', 'pending@example.test', 0, NULL, 1000, 1000),
      ('other-1', 'Other', 'other@example.test', 1, NULL, 1000, 1000);
    INSERT INTO task (id, title, completed, user_id, created_at, updated_at)
      VALUES (1, 'Existing task', 0, 'admin-1', 1000, 1000);
  `);
  return db;
}

function run(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  db.prepare(sql).run(...values);
}

function reject(db: DatabaseSync, sql: string, ...values: SqlValue[]): void {
  expect(() => run(db, sql, ...values)).toThrow();
}

function rows(db: DatabaseSync, sql: string): Record<string, unknown>[] {
  return db.prepare(sql).all();
}

function insertBootstrapHistory(db: DatabaseSync): void {
  run(
    db,
    "INSERT INTO staff_bootstrap_history (singleton, user_id, bootstrapped_at) VALUES (1, ?, ?)",
    "admin-1",
    1000,
  );
}

function seedBootstrapMembership(db: DatabaseSync): void {
  run(
    db,
    "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 1, 'bootstrap', NULL, ?, ?)",
    "admin-1",
    1000,
    1000,
  );
  run(
    db,
    "INSERT INTO staff_membership_role (user_id, role) VALUES (?, 'administration')",
    "admin-1",
  );
}

function seedBootstrapAdmin(db: DatabaseSync): void {
  insertBootstrapHistory(db);
  seedBootstrapMembership(db);
}

function seedSecondAdministrator(db: DatabaseSync): void {
  insertInvitation(db, {
    id: "inv-admin-2",
    destination: "admin2@example.test",
    digest: "3".repeat(64),
    createdAt: 100_000,
  });
  addInvitationRole(db, "inv-admin-2", "administration");
  acceptInvitation(db, "inv-admin-2", "admin-2", 100_500);
  run(
    db,
    "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 1, 'invitation', ?, ?, ?)",
    "admin-2",
    "inv-admin-2",
    100_600,
    100_600,
  );
  run(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, 'administration')", "admin-2");
}

function insertInvitation(
  db: DatabaseSync,
  values: { id?: string; destination?: string; digest?: string; issuer?: string; createdAt?: number; expiresAt?: number } = {},
): void {
  const createdAt = values.createdAt ?? 100_000;
  run(
    db,
    "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
    values.id ?? "invitation-1",
    values.destination ?? "invitee@example.test",
    values.digest ?? "a".repeat(64),
    values.issuer ?? "admin-1",
    createdAt,
    values.expiresAt ?? createdAt + DAY_MS,
  );
}

function addInvitationRole(db: DatabaseSync, invitationId: string, role: string): void {
  run(db, "INSERT INTO staff_invitation_role (invitation_id, role) VALUES (?, ?)", invitationId, role);
}

function acceptInvitation(db: DatabaseSync, id: string, userId: string, at: number): void {
  run(
    db,
    "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?",
    userId,
    at,
    id,
  );
}

function insertInvitationMembership(db: DatabaseSync, userId: string, invitationId: string): void {
  run(
    db,
    "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 0, 'invitation', ?, ?, ?)",
    userId,
    invitationId,
    1000,
    1000,
  );
}

function tableColumns(db: DatabaseSync, table: string): string[] {
  return rows(db, `PRAGMA table_info(${table})`).map((row) => String(row.name));
}

describe("staff development schema migration", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = createDatabase();
    db.exec(MIGRATION_SQL);
  });

  afterEach(() => {
    db.close();
  });

  it("reapplies safely and preserves existing auth and task rows", () => {
    const users = rows(db, "SELECT * FROM user ORDER BY id");
    const tasks = rows(db, "SELECT * FROM task ORDER BY id");
    const existingSchema = rows(
      db,
      "SELECT name, sql FROM sqlite_master WHERE name IN ('user', 'task') ORDER BY name",
    );

    db.exec(MIGRATION_SQL);

    expect(rows(db, "SELECT * FROM user ORDER BY id")).toEqual(users);
    expect(rows(db, "SELECT * FROM task ORDER BY id")).toEqual(tasks);
    expect(
      rows(db, "SELECT name, sql FROM sqlite_master WHERE name IN ('user', 'task') ORDER BY name"),
    ).toEqual(existingSchema);
    expect(
      rows(
        db,
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name LIKE 'staff_%' ORDER BY name",
      ).map((row) => String(row.name)),
    ).toEqual([
      "staff_audit_event",
      "staff_bootstrap_history",
      "staff_invitation",
      "staff_invitation_role",
      "staff_membership",
      "staff_membership_role",
    ]);
  });

  it("keeps Drizzle tables aligned with SQL columns, primary keys, references and indexes", () => {
    const definitions = [
      staffBootstrapHistory,
      staffInvitation,
      staffInvitationRole,
      staffMembership,
      staffMembershipRole,
      staffAuditEvent,
    ].map((table) => getTableConfig(table));

    for (const definition of definitions) {
      const columns = rows(db, `PRAGMA table_info(${definition.name})`);
      const compositePrimary = definition.primaryKeys.flatMap((primary) =>
        primary.columns.map((column) => column.name),
      );
      expect(
        columns.map((row) => [
          String(row.name),
          String(row.type),
          Number(row.notnull) === 1,
          Number(row.pk) > 0,
        ]),
      ).toEqual(
        definition.columns.map((column) => [
          column.name,
          column.dataType === "string" ? "TEXT" : "INTEGER",
          column.notNull,
          column.primary || compositePrimary.includes(column.name),
        ]),
      );
      expect(
        columns
          .filter((row) => Number(row.pk) > 0)
          .map((row) => String(row.name))
          .sort(),
      ).toEqual(
        [
          ...definition.columns.filter((column) => column.primary).map((column) => column.name),
          ...compositePrimary,
        ].sort(),
      );

      const actualForeignKeys = rows(db, `PRAGMA foreign_key_list(${definition.name})`)
        .map((row) => [
          String(row.from),
          String(row.table),
          String(row.to),
          String(row.on_delete),
          String(row.on_update),
        ])
        .sort();
      const expectedForeignKeys = definition.foreignKeys
        .map((foreignKey) => {
          const reference = foreignKey.reference();
          return [
            reference.columns[0]?.name ?? "",
            getTableConfig(reference.foreignTable).name,
            reference.foreignColumns[0]?.name ?? "",
            (foreignKey.onDelete ?? "no action").toUpperCase(),
            (foreignKey.onUpdate ?? "no action").toUpperCase(),
          ];
        })
        .sort();
      expect(actualForeignKeys).toEqual(expectedForeignKeys);

      expect(
        rows(db, `PRAGMA index_list(${definition.name})`)
          .filter((row) => String(row.name).endsWith("_idx"))
          .map((row) => [String(row.name), Number(row.unique) === 1])
          .sort(),
      ).toEqual(
        definition.indexes
          .map((index) => [index.config.name, index.config.unique] as const)
          .sort(),
      );
      for (const index of definition.indexes) {
        expect(
          rows(db, `PRAGMA index_info(${index.config.name})`).map((row) => String(row.name)),
        ).toEqual(index.config.columns.map((column) => ("name" in column ? column.name : "")));
      }
      expect(definition.checks.length).toBeGreaterThan(0);
    }
  });

  it("requires verified bootstrap and fresh accepted invitations to reactivate", () => {
    reject(
      db,
      "INSERT INTO staff_bootstrap_history (singleton, user_id, bootstrapped_at) VALUES (1, ?, ?)",
      "unverified-1",
      1000,
    );
    insertBootstrapHistory(db);
    reject(
      db,
      "INSERT INTO staff_bootstrap_history (singleton, user_id, bootstrapped_at) VALUES (1, ?, ?)",
      "invitee-1",
      1000,
    );
    reject(
      db,
      "INSERT INTO staff_bootstrap_history (singleton, user_id, bootstrapped_at) VALUES (2, ?, ?)",
      "invitee-1",
      1000,
    );
    reject(db, "UPDATE staff_bootstrap_history SET user_id = ? WHERE singleton = 1", "invitee-1");
    reject(db, "DELETE FROM staff_bootstrap_history WHERE singleton = 1");
    reject(
      db,
      "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 1, 'bootstrap', NULL, ?, ?)",
      "invitee-1",
      1000,
      1000,
    );

    seedBootstrapMembership(db);
    seedSecondAdministrator(db);
    reject(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)", "admin-1", "sales");
    run(
      db,
      "UPDATE staff_membership SET active = 0, updated_at = 2000 WHERE user_id = ?",
      "admin-1",
    );
    insertInvitation(db, {
      id: "inv-admin-fresh",
      destination: "admin@example.test",
      digest: "d".repeat(64),
      issuer: "admin-2",
      createdAt: 210_000,
    });
    addInvitationRole(db, "inv-admin-fresh", "sales");
    acceptInvitation(db, "inv-admin-fresh", "admin-1", 210_500);
    run(
      db,
      "UPDATE staff_membership SET active = 1, provenance = 'invitation', invitation_id = ?, updated_at = 210_600 WHERE user_id = ?",
      "inv-admin-fresh",
      "admin-1",
    );
    expect(
      rows(db, "SELECT active, provenance, invitation_id FROM staff_membership WHERE user_id = 'admin-1'"),
    ).toEqual([{ active: 1, provenance: "invitation", invitation_id: "inv-admin-fresh" }]);
    expect(
      rows(db, "SELECT role FROM staff_membership_role WHERE user_id = 'admin-1'").map((row) => String(row.role)),
    ).toEqual(["sales"]);
    reject(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)", "admin-1", "administration");
    reject(db, "UPDATE staff_membership_role SET role = 'administration' WHERE user_id = ? AND role = ?", "admin-1", "sales");

    insertInvitation(db, {
      id: "inv-pre-accepted",
      destination: "admin@example.test",
      digest: "e".repeat(64),
      issuer: "admin-2",
      createdAt: 215_000,
    });
    acceptInvitation(db, "inv-pre-accepted", "admin-1", 215_500);
    run(
      db,
      "UPDATE staff_membership SET active = 0, updated_at = 216_000 WHERE user_id = ?",
      "admin-1",
    );
    reject(
      db,
      "UPDATE staff_membership SET active = 1, updated_at = 217_000 WHERE user_id = ?",
      "admin-1",
    );
    reject(
      db,
      "UPDATE staff_membership SET active = 1, provenance = 'invitation', invitation_id = ?, updated_at = 217_000 WHERE user_id = ?",
      "inv-pre-accepted",
      "admin-1",
    );
    insertInvitation(db, {
      id: "inv-after-deactivation",
      destination: "admin@example.test",
      digest: "f".repeat(64),
      issuer: "admin-2",
      createdAt: 217_500,
    });
    addInvitationRole(db, "inv-after-deactivation", "administration");
    addInvitationRole(db, "inv-after-deactivation", "sales");
    addInvitationRole(db, "inv-after-deactivation", "fulfillment");
    acceptInvitation(db, "inv-after-deactivation", "admin-1", 218_000);
    reject(
      db,
      "UPDATE staff_membership SET provenance = 'invitation', invitation_id = ?, updated_at = 219_000 WHERE user_id = ?",
      "inv-after-deactivation",
      "admin-1",
    );
    run(
      db,
      "UPDATE staff_membership SET active = 1, provenance = 'invitation', invitation_id = ?, updated_at = 219_500 WHERE user_id = ?",
      "inv-after-deactivation",
      "admin-1",
    );
    expect(
      rows(db, "SELECT active, provenance, invitation_id FROM staff_membership WHERE user_id = 'admin-1'"),
    ).toEqual([{ active: 1, provenance: "invitation", invitation_id: "inv-after-deactivation" }]);
    reject(
      db,
      "UPDATE staff_membership SET active = 0, updated_at = 219_500 WHERE user_id = ?",
      "admin-1",
    );
    expect(
      rows(db, "SELECT user_id FROM staff_bootstrap_history WHERE singleton = 1"),
    ).toEqual([{ user_id: "admin-1" }]);
    reject(
      db,
      "UPDATE staff_membership SET provenance = 'bootstrap', invitation_id = NULL WHERE user_id = ?",
      "admin-1",
    );
    reject(db, "DELETE FROM staff_membership WHERE user_id = ?", "admin-1");
    reject(db, "UPDATE staff_membership SET user_id = ? WHERE user_id = ?", "other-1", "admin-1");
    reject(db, "UPDATE staff_membership SET active = 2 WHERE user_id = ?", "admin-1");
    reject(db, "INSERT OR REPLACE INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 0, 'bootstrap', NULL, ?, ?)", "admin-1", 1000, 1000);
    reject(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)", "admin-1", "owner");
    reject(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)", "admin-1", "administration");
    expect(
      rows(db, "SELECT role FROM staff_membership_role WHERE user_id = 'admin-1' ORDER BY role").map(
        (row) => String(row.role),
      ),
    ).toEqual(["administration", "fulfillment", "sales"]);
  });

  it("guards invitation inserts and immutable collision replacements", () => {
    seedBootstrapAdmin(db);
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at, accepted_by_user_id, accepted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", "inv-preaccepted", "invitee@example.test", "7".repeat(64), "admin-1", 200000, 200000 + DAY_MS, "invitee-1", 200500);
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)", "inv-prerevoked", "invitee@example.test", "8".repeat(64), "admin-1", 200000, 200000 + DAY_MS, 200500);
    insertInvitation(db, { id: "inv-base", digest: "4".repeat(64), createdAt: 200_000 });
    reject(db, "INSERT OR REPLACE INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", "inv-base", "invitee@example.test", "5".repeat(64), "admin-1", 200000, 200000 + DAY_MS);
    reject(db, "INSERT OR REPLACE INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)", "inv-other", "invitee@example.test", "4".repeat(64), "admin-1", 200000, 200000 + DAY_MS);
    expect(rows(db, "SELECT id, token_digest FROM staff_invitation ORDER BY id")).toEqual([{ id: "inv-base", token_digest: "4".repeat(64) }]);
    acceptInvitation(db, "inv-base", "invitee-1", 200_500);
    insertInvitation(db, { id: "inv-pending", digest: "6".repeat(64), createdAt: 200_000 });
    addInvitationRole(db, "inv-pending", "fulfillment");
    reject(db, "UPDATE staff_invitation_role SET invitation_id = ? WHERE invitation_id = ?", "inv-base", "inv-pending");
    db.exec("PRAGMA recursive_triggers = OFF");
    reject(db, "INSERT OR REPLACE INTO staff_bootstrap_history (singleton, user_id, bootstrapped_at) VALUES (?, ?, ?)", 1, "invitee-1", 2000);
    expect(rows(db, "SELECT user_id FROM staff_bootstrap_history WHERE singleton = 1")).toEqual([{ user_id: "admin-1" }]);
    run(db, "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, ?, ?, ?, ?)", "audit-base", "staff.bootstrap", "admin-1", "invitee-1", 1000, "{}");
    reject(db, "INSERT OR REPLACE INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, ?, ?, ?, ?)", "audit-base", "staff.replaced", "admin-1", "other-1", 2000, "{}");
    expect(rows(db, "SELECT event_type FROM staff_audit_event WHERE id = 'audit-base'")).toEqual([{ event_type: "staff.bootstrap" }]);
  });

  it("enforces 24-hour single-use admin invitations with verified normalized destinations", () => {
    seedBootstrapAdmin(db);
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES ('inv-non-admin', 'invitee@example.test', ?, 'invitee-1', 100000, 86500000)", "a".repeat(64));
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES ('inv-upper', 'Invitee@Example.test', ?, 'admin-1', 100000, 86500000)", "a".repeat(64));
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES ('inv-space', ' invitee@example.test ', ?, 'admin-1', 100000, 86500000)", "a".repeat(64));
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES ('inv-long', 'invitee@example.test', ?, 'admin-1', 100000, ?)", "a".repeat(64), 100_000 + DAY_MS * 2);
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES ('inv-short', 'invitee@example.test', ?, 'admin-1', 100000, ?)", "a".repeat(64), 100_000 + DAY_MS - 1);
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES ('inv-empty', 'invitee@example.test', '', 'admin-1', 100000, 86500000)");

    insertInvitation(db, { id: "inv-1", digest: "b".repeat(64), createdAt: 200_000 });
    reject(db, "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES (?, 'invitee@example.test', ?, 'admin-1', 200000, ?)", "inv-duplicate-digest", "b".repeat(64), 200_000 + DAY_MS);
    expect(tableColumns(db, "staff_invitation")).toContain("token_digest");
    expect(tableColumns(db, "staff_invitation")).not.toContain("token");

    addInvitationRole(db, "inv-1", "administration");
    addInvitationRole(db, "inv-1", "sales");
    reject(db, "INSERT INTO staff_invitation_role (invitation_id, role) VALUES (?, ?)", "inv-1", "owner");
    reject(db, "INSERT INTO staff_invitation_role (invitation_id, role) VALUES (?, ?)", "inv-1", "sales");

    insertInvitation(db, { id: "inv-unverified", destination: "pending@example.test", digest: "c".repeat(64), createdAt: 200_000 });
    reject(db, "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?", "unverified-1", 200_500, "inv-unverified");
    reject(db, "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?", "other-1", 200_500, "inv-1");
    acceptInvitation(db, "inv-1", "invitee-1", 200_500);
    expect(
      rows(db, "SELECT accepted_by_user_id, accepted_at FROM staff_invitation WHERE id = 'inv-1'"),
    ).toEqual([{ accepted_by_user_id: "invitee-1", accepted_at: 200_500 }]);
    reject(db, "UPDATE staff_invitation SET accepted_by_user_id = ? WHERE id = ?", "other-1", "inv-1");
    reject(db, "UPDATE staff_invitation SET revoked_at = ? WHERE id = ?", 200_600, "inv-1");
    reject(db, "UPDATE staff_invitation SET accepted_at = ? WHERE id = ?", 200_700, "inv-1");
    reject(db, "INSERT INTO staff_invitation_role (invitation_id, role) VALUES (?, ?)", "inv-1", "fulfillment");
    reject(db, "DELETE FROM staff_invitation_role WHERE invitation_id = ?", "inv-1");

    insertInvitation(db, { id: "inv-expired", destination: "other@example.test", digest: "f".repeat(64), createdAt: 300_000 });
    reject(db, "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?", "other-1", 300_000 + DAY_MS + 1, "inv-expired");
    reject(db, "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?", "other-1", 299_999, "inv-expired");

    insertInvitation(db, { id: "inv-revoked", destination: "other@example.test", digest: "9".repeat(64), createdAt: 400_000 });
    run(db, "UPDATE staff_invitation SET revoked_at = ? WHERE id = ?", 400_100, "inv-revoked");
    reject(db, "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?", "other-1", 400_200, "inv-revoked");
    reject(db, "UPDATE staff_invitation SET revoked_at = ? WHERE id = ?", 400_300, "inv-revoked");
  });

  it("supports accepted invitation membership and restrictive references", () => {
    seedBootstrapAdmin(db);
    insertInvitation(db, { id: "inv-new", digest: "1".repeat(64) });
    addInvitationRole(db, "inv-new", "sales");
    addInvitationRole(db, "inv-new", "fulfillment");
    acceptInvitation(db, "inv-new", "invitee-1", 100_500);
    insertInvitationMembership(db, "invitee-1", "inv-new");

    reject(db, "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 0, 'invitation', ?, ?, ?)", "other-1", "inv-new", 1000, 1000);
    run(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, 'sales'), (?, 'fulfillment')", "invitee-1", "invitee-1");
    reject(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)", "invitee-1", "owner");
    reject(db, "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)", "other-1", "sales");
    reject(db, "DELETE FROM user WHERE id = ?", "invitee-1");
    reject(db, "DELETE FROM staff_invitation WHERE id = ?", "inv-new");
    reject(db, "DELETE FROM staff_membership WHERE user_id = ?", "invitee-1");
  });

  it("records append-only audit events without tokens and rolls back atomic changes", () => {
    seedBootstrapAdmin(db);
    run(db, "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, ?, ?, ?, ?)", "audit-1", "staff.roles.changed", "admin-1", "invitee-1", 1000, '{"roles":["sales"]}');
    run(db, "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, NULL, ?, ?, ?)", "audit-2", "staff.bootstrap", "admin-1", 1000, "{}");
    expect(rows(db, "SELECT details, actor_user_id FROM staff_audit_event WHERE id = 'audit-1'")).toEqual([
      { details: '{"roles":["sales"]}', actor_user_id: "admin-1" },
    ]);
    reject(db, "INSERT INTO staff_audit_event (id, event_type, actor_user_id, occurred_at, details) VALUES (?, ?, ?, ?, ?)", "audit-no-target", "staff.invited", "admin-1", 1000, "{}");
    reject(db, "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, ?, ?, ?, ?)", "audit-bad-json", "staff.invited", "admin-1", "invitee-1", 1000, "not-json");
    for (const details of ["[]", '{"token":"raw"}', '{"digest":"abc"}', '{"secret":"x"}', '{"password":"x"}']) {
      reject(db, "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, occurred_at, details) VALUES (?, ?, ?, ?, ?, ?)", "audit-bad", "staff.invited", "admin-1", "invitee-1", 1000, details);
    }
    reject(db, "UPDATE staff_audit_event SET details = ? WHERE id = ?", "{}", "audit-1");
    reject(db, "DELETE FROM staff_audit_event WHERE id = ?", "audit-1");
    reject(db, "DELETE FROM user WHERE id = ?", "invitee-1");

    expect(() => {
      db.exec("BEGIN");
      try {
        insertInvitation(db, { id: "inv-tx", digest: "2".repeat(64) });
        addInvitationRole(db, "inv-tx", "owner");
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    }).toThrow();
    expect(rows(db, "SELECT COUNT(*) AS total FROM staff_invitation WHERE id = 'inv-tx'")).toEqual([{ total: 0 }]);
    expect(rows(db, "SELECT COUNT(*) AS total FROM staff_invitation_role WHERE invitation_id = 'inv-tx'")).toEqual([{ total: 0 }]);
  });
});
