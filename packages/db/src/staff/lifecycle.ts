import { randomUUID } from "node:crypto";

import type { Client, Row, Transaction } from "@libsql/client";

export const STAFF_ROLES = ["administration", "sales", "fulfillment"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export type StaffProvenance = "bootstrap" | "invitation";
export type StaffClient = Client;
export type StaffTransaction = Transaction;

export const STAFF_ERROR_CODES = [
  "INVALID_INPUT",
  "INVALID_DATABASE_PATH",
  "USER_NOT_FOUND",
  "USER_NOT_VERIFIED",
  "ALREADY_BOOTSTRAPPED",
  "ACTOR_NOT_AUTHORIZED",
  "TARGET_NOT_FOUND",
  "TARGET_NOT_ACTIVE",
  "LAST_VERIFIED_ADMINISTRATOR",
  "FOREIGN_KEYS_DISABLED",
  "CONCURRENCY_CONFLICT",
  "PERSISTENCE_FAILED",
] as const;
export type StaffErrorCode = (typeof STAFF_ERROR_CODES)[number];

const ERROR_MESSAGES: Record<StaffErrorCode, string> = {
  INVALID_INPUT: "Invalid staff operation input", INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  USER_NOT_FOUND: "Staff user not found", USER_NOT_VERIFIED: "Staff user email is not verified",
  ALREADY_BOOTSTRAPPED: "First administrator was already bootstrapped", ACTOR_NOT_AUTHORIZED: "Active verified administrator required",
  TARGET_NOT_FOUND: "Staff target not found", TARGET_NOT_ACTIVE: "Staff target is not active",
  LAST_VERIFIED_ADMINISTRATOR: "Cannot deactivate the last active verified administrator",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Staff operation conflicted with a concurrent write", PERSISTENCE_FAILED: "Staff persistence failed",
};

export class StaffLifecycleError extends Error {
  readonly code: StaffErrorCode;
  constructor(code: StaffErrorCode) {
    super(ERROR_MESSAGES[code]);
    this.name = "StaffLifecycleError";
    this.code = code;
  }
}

export const isStaffLifecycleError = (error: unknown): error is StaffLifecycleError =>
  error instanceof StaffLifecycleError;

export interface StaffMembershipSnapshot {
  userId: string;
  active: boolean;
  roles: readonly StaffRole[];
  provenance: StaffProvenance;
  invitationId: string | null;
}
export interface ActiveVerifiedStaff extends StaffMembershipSnapshot {
  active: true;
}
export interface BootstrapFirstAdministratorInput {
  userId: string;
  now?: number;
}
export interface DeactivateStaffMemberInput {
  actorUserId: string;
  targetUserId: string;
  now?: number;
}
const activeWriteClients = new WeakSet<Client>();

const isStaffRole = (value: unknown): value is StaffRole =>
  typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);

const collectRoles = (rows: Row[]): StaffRole[] => {
  const roles: StaffRole[] = [];
  for (const row of rows) {
    if (!isStaffRole(row.role)) throw new StaffLifecycleError("PERSISTENCE_FAILED");
    roles.push(row.role);
  }
  return roles;
};

const readExactUserId = (value: unknown): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new StaffLifecycleError("INVALID_INPUT");
  }
  return value;
};

const readNow = (value: unknown): number => {
  if (value === undefined) return Date.now();
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new StaffLifecycleError("INVALID_INPUT");
  }
  return value;
};

const readIdentity = (
  provenance: unknown,
  invitationId: unknown,
): { provenance: StaffProvenance; invitationId: string | null } => {
  if (provenance === "bootstrap" && invitationId === null) {
    return { provenance: "bootstrap", invitationId: null };
  }
  if (provenance === "invitation" && typeof invitationId === "string" && invitationId.length > 0) {
    return { provenance: "invitation", invitationId };
  }
  throw new StaffLifecycleError("PERSISTENCE_FAILED");
};

const mapError = (error: unknown): StaffLifecycleError => {
  if (isStaffLifecycleError(error)) return error;
  const text =
    error instanceof Error
      ? `${error.name} ${String((error as { code?: unknown }).code ?? "")} ${error.message}`.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";
  const concurrency = ["sqlite_busy", "sqlite_locked", "database is locked", "database table is locked", "transaction_closed"];
  if (concurrency.some((marker) => text.includes(marker))) {
    return new StaffLifecycleError("CONCURRENCY_CONFLICT");
  }
  if (text.includes("staff bootstrap history already exists")) {
    return new StaffLifecycleError("ALREADY_BOOTSTRAPPED");
  }
  if (
    text.includes("staff bootstrap requires a verified user") ||
    text.includes("staff bootstrap membership requires verified user and history")
  ) {
    return new StaffLifecycleError("USER_NOT_VERIFIED");
  }
  return new StaffLifecycleError("PERSISTENCE_FAILED");
};

const ensureForeignKeys = async (transaction: Transaction): Promise<void> => {
  const result = await transaction.execute("PRAGMA foreign_keys");
  const row = result.rows[0];
  if (Number(row?.foreign_keys ?? row?.[0] ?? 0) !== 1) {
    throw new StaffLifecycleError("FOREIGN_KEYS_DISABLED");
  }
};

const rollbackQuietly = async (transaction: Transaction): Promise<void> => {
  try {
    if (!transaction.closed) await transaction.rollback();
  } catch {
    return;
  }
};

const closeQuietly = (transaction: Transaction): void => {
  try {
    transaction.close();
  } catch {
    return;
  }
};

export const withStaffWriteTransaction = async <T>(
  client: Client,
  work: (transaction: Transaction) => Promise<T>,
): Promise<T> => {
  if (client.protocol !== "file") throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  if (activeWriteClients.has(client)) throw new StaffLifecycleError("CONCURRENCY_CONFLICT");
  activeWriteClients.add(client);
  try {
    let transaction: Transaction;
    try {
      transaction = await client.transaction("write");
    } catch (error) {
      throw mapError(error);
    }
    try {
      await ensureForeignKeys(transaction);
      const result = await work(transaction);
      await transaction.commit();
      return result;
    } catch (error) {
      await rollbackQuietly(transaction);
      throw mapError(error);
    } finally {
      closeQuietly(transaction);
    }
  } finally {
    activeWriteClients.delete(client);
  }
};

export const bootstrapFirstAdministrator = async (
  client: Client,
  input: BootstrapFirstAdministratorInput,
): Promise<ActiveVerifiedStaff> => {
  if (typeof input !== "object" || input === null) throw new StaffLifecycleError("INVALID_INPUT");
  const userId = readExactUserId(input.userId);
  const now = readNow(input.now);
  return withStaffWriteTransaction(client, async (transaction) => {
    const history = await transaction.execute("SELECT singleton FROM staff_bootstrap_history WHERE singleton = 1");
    if (history.rows.length > 0) throw new StaffLifecycleError("ALREADY_BOOTSTRAPPED");
    const users = await transaction.execute({
      sql: "SELECT id, email_verified FROM user WHERE id = ?",
      args: [userId],
    });
    const userRow = users.rows[0];
    if (!userRow) throw new StaffLifecycleError("USER_NOT_FOUND");
    if (Number(userRow.email_verified) !== 1) throw new StaffLifecycleError("USER_NOT_VERIFIED");
    await transaction.execute({
      sql: "INSERT INTO staff_bootstrap_history (singleton, user_id, bootstrapped_at) VALUES (1, ?, ?)",
      args: [userId, now],
    });
    await transaction.execute({
      sql: "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 1, 'bootstrap', NULL, ?, ?)",
      args: [userId, now, now],
    });
    await transaction.execute({
      sql: "INSERT INTO staff_membership_role (user_id, role) VALUES (?, 'administration')",
      args: [userId],
    });
    await transaction.execute({
      sql: "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, target_invitation_id, occurred_at, details) VALUES (?, 'staff.bootstrap', NULL, ?, NULL, ?, ?)",
      args: [randomUUID(), userId, now, JSON.stringify({ active: true, provenance: "bootstrap", roles: ["administration"] })],
    });
    const snapshot: ActiveVerifiedStaff = {
      userId,
      active: true,
      roles: ["administration"],
      provenance: "bootstrap",
      invitationId: null,
    };
    return snapshot;
  });
};

export const getActiveVerifiedStaff = async (
  client: Client,
  userId: string,
): Promise<ActiveVerifiedStaff | null> => {
  if (typeof userId !== "string" || userId.trim().length === 0) return null;
  if (client.protocol !== "file") throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  try {
    const membership = await client.execute({
      sql: "SELECT m.user_id, m.provenance, m.invitation_id, r.role FROM user AS u JOIN staff_membership AS m ON m.user_id = u.id JOIN staff_membership_role AS r ON r.user_id = m.user_id WHERE u.id = ? AND u.email_verified = 1 AND m.active = 1 ORDER BY r.role",
      args: [userId],
    });
    const first = membership.rows[0];
    if (!first) return null;
    if (typeof first.user_id !== "string" || first.user_id !== userId) return null;
    const identity = readIdentity(first.provenance, first.invitation_id);
    return { userId, active: true, roles: collectRoles(membership.rows), ...identity };
  } catch (error) {
    throw mapError(error);
  }
};

export const deactivateStaffMember = async (
  client: Client,
  input: DeactivateStaffMemberInput,
): Promise<StaffMembershipSnapshot> => {
  if (typeof input !== "object" || input === null) throw new StaffLifecycleError("INVALID_INPUT");
  const actorUserId = readExactUserId(input.actorUserId);
  const targetUserId = readExactUserId(input.targetUserId);
  const requestedNow = readNow(input.now);
  return withStaffWriteTransaction(client, async (transaction) => {
    const actor = await transaction.execute({
      sql: "SELECT m.user_id FROM staff_membership AS m JOIN user AS u ON u.id = m.user_id JOIN staff_membership_role AS r ON r.user_id = m.user_id WHERE m.user_id = ? AND m.active = 1 AND u.email_verified = 1 AND r.role = 'administration' LIMIT 1",
      args: [actorUserId],
    });
    if (actor.rows.length === 0) throw new StaffLifecycleError("ACTOR_NOT_AUTHORIZED");
    const targetResult = await transaction.execute({
      sql: "SELECT m.active, m.provenance, m.invitation_id, m.updated_at, u.email_verified FROM staff_membership AS m JOIN user AS u ON u.id = m.user_id WHERE m.user_id = ?",
      args: [targetUserId],
    });
    const target = targetResult.rows[0];
    if (!target) throw new StaffLifecycleError("TARGET_NOT_FOUND");
    if (Number(target.active) !== 1) throw new StaffLifecycleError("TARGET_NOT_ACTIVE");
    const identity = readIdentity(target.provenance, target.invitation_id);
    const roleRows = await transaction.execute({
      sql: "SELECT role FROM staff_membership_role WHERE user_id = ? ORDER BY role",
      args: [targetUserId],
    });
    const roles = collectRoles(roleRows.rows);
    if (Number(target.email_verified) === 1 && roles.includes("administration")) {
      const otherAdministrators = await transaction.execute({
        sql: "SELECT COUNT(DISTINCT m.user_id) AS total FROM staff_membership AS m JOIN user AS u ON u.id = m.user_id JOIN staff_membership_role AS r ON r.user_id = m.user_id WHERE m.active = 1 AND u.email_verified = 1 AND r.role = 'administration' AND m.user_id <> ?",
        args: [targetUserId],
      });
      if (Number(otherAdministrators.rows[0]?.total ?? 0) < 1) {
        throw new StaffLifecycleError("LAST_VERIFIED_ADMINISTRATOR");
      }
    }
    const updatedAt = Math.max(requestedNow, Number(target.updated_at) + 1);
    const update = await transaction.execute({
      sql: "UPDATE staff_membership SET active = 0, updated_at = ? WHERE user_id = ? AND active = 1",
      args: [updatedAt, targetUserId],
    });
    if (update.rowsAffected !== 1) throw new StaffLifecycleError("TARGET_NOT_ACTIVE");
    await transaction.execute({
      sql: "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, target_invitation_id, occurred_at, details) VALUES (?, 'staff.deactivated', ?, ?, NULL, ?, ?)",
      args: [randomUUID(), actorUserId, targetUserId, updatedAt, JSON.stringify({ active: false, provenance: identity.provenance, roles })],
    });
    return { userId: targetUserId, active: false, roles, ...identity };
  });
};
