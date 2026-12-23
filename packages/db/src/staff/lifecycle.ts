import { randomUUID } from "node:crypto";

import { and, asc, countDistinct, eq, ne } from "drizzle-orm";

import {
  databaseErrorText,
  ensureLocalDatabase,
  isDatabaseConcurrencyConflict,
  withWriteTransaction,
  type Database,
  type DatabaseTransaction,
} from "../database";
import { user } from "../schema/auth";
import {
  staffAuditEvent,
  staffBootstrapHistory,
  staffMembership,
  staffMembershipRole,
} from "./schema";

export const STAFF_ROLES = ["administration", "sales", "fulfillment"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export type StaffProvenance = "bootstrap" | "invitation";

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
  INVALID_INPUT: "Invalid staff operation input",
  INVALID_DATABASE_PATH: "Database path must be an existing local SQLite file",
  USER_NOT_FOUND: "Staff user not found",
  USER_NOT_VERIFIED: "Staff user email is not verified",
  ALREADY_BOOTSTRAPPED: "First administrator was already bootstrapped",
  ACTOR_NOT_AUTHORIZED: "Active verified administrator required",
  TARGET_NOT_FOUND: "Staff target not found",
  TARGET_NOT_ACTIVE: "Staff target is not active",
  LAST_VERIFIED_ADMINISTRATOR: "Cannot deactivate the last active verified administrator",
  FOREIGN_KEYS_DISABLED: "Foreign key enforcement is disabled",
  CONCURRENCY_CONFLICT: "Staff operation conflicted with a concurrent write",
  PERSISTENCE_FAILED: "Staff persistence failed",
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

const isStaffRole = (value: unknown): value is StaffRole =>
  typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);

const collectRoles = (rows: ReadonlyArray<{ role: unknown }>): StaffRole[] => {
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
  if (isDatabaseConcurrencyConflict(error)) {
    return new StaffLifecycleError("CONCURRENCY_CONFLICT");
  }
  const text = databaseErrorText(error);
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

const ensureReadable = <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
): void => {
  ensureLocalDatabase(db, (code) => new StaffLifecycleError(code));
};

export const withStaffWriteTransaction = async <
  TSchema extends Record<string, unknown>,
  T,
>(
  db: Database<TSchema>,
  work: (transaction: DatabaseTransaction<TSchema>) => Promise<T>,
): Promise<T> =>
  withWriteTransaction(
    db,
    {
      createError: (code) => new StaffLifecycleError(code),
      mapError,
    },
    work,
  );

export const bootstrapFirstAdministrator = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: BootstrapFirstAdministratorInput,
): Promise<ActiveVerifiedStaff> => {
  if (typeof input !== "object" || input === null) throw new StaffLifecycleError("INVALID_INPUT");
  const userId = readExactUserId(input.userId);
  const now = readNow(input.now);
  return withStaffWriteTransaction(db, async (transaction) => {
    const history = await transaction
      .select({ singleton: staffBootstrapHistory.singleton })
      .from(staffBootstrapHistory)
      .where(eq(staffBootstrapHistory.singleton, 1));
    if (history.length > 0) throw new StaffLifecycleError("ALREADY_BOOTSTRAPPED");
    const [userRow] = await transaction
      .select({ id: user.id, emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.id, userId));
    if (!userRow) throw new StaffLifecycleError("USER_NOT_FOUND");
    if (!userRow.emailVerified) throw new StaffLifecycleError("USER_NOT_VERIFIED");
    await transaction.insert(staffBootstrapHistory).values({
      singleton: 1,
      userId,
      bootstrappedAt: new Date(now),
    });
    await transaction.insert(staffMembership).values({
      userId,
      active: true,
      provenance: "bootstrap",
      invitationId: null,
      createdAt: new Date(now),
      updatedAt: new Date(now),
    });
    await transaction.insert(staffMembershipRole).values({
      userId,
      role: "administration",
    });
    await transaction.insert(staffAuditEvent).values({
      id: randomUUID(),
      eventType: "staff.bootstrap",
      actorUserId: null,
      targetUserId: userId,
      targetInvitationId: null,
      occurredAt: new Date(now),
      details: JSON.stringify({ active: true, provenance: "bootstrap", roles: ["administration"] }),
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

export const getActiveVerifiedStaff = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  userId: string,
): Promise<ActiveVerifiedStaff | null> => {
  if (typeof userId !== "string" || userId.trim().length === 0) return null;
  ensureReadable(db);
  try {
    const rows = await db
      .select({
        userId: staffMembership.userId,
        provenance: staffMembership.provenance,
        invitationId: staffMembership.invitationId,
        role: staffMembershipRole.role,
      })
      .from(user)
      .innerJoin(staffMembership, eq(staffMembership.userId, user.id))
      .innerJoin(staffMembershipRole, eq(staffMembershipRole.userId, staffMembership.userId))
      .where(
        and(
          eq(user.id, userId),
          eq(user.emailVerified, true),
          eq(staffMembership.active, true),
        ),
      )
      .orderBy(asc(staffMembershipRole.role));
    const first = rows[0];
    if (!first) return null;
    if (typeof first.userId !== "string" || first.userId !== userId) return null;
    const identity = readIdentity(first.provenance, first.invitationId);
    return { userId, active: true, roles: collectRoles(rows), ...identity };
  } catch (error) {
    throw mapError(error);
  }
};

export const deactivateStaffMember = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: DeactivateStaffMemberInput,
): Promise<StaffMembershipSnapshot> => {
  if (typeof input !== "object" || input === null) throw new StaffLifecycleError("INVALID_INPUT");
  const actorUserId = readExactUserId(input.actorUserId);
  const targetUserId = readExactUserId(input.targetUserId);
  const requestedNow = readNow(input.now);
  return withStaffWriteTransaction(db, async (transaction) => {
    const actor = await transaction
      .select({ userId: staffMembership.userId })
      .from(staffMembership)
      .innerJoin(user, eq(user.id, staffMembership.userId))
      .innerJoin(staffMembershipRole, eq(staffMembershipRole.userId, staffMembership.userId))
      .where(
        and(
          eq(staffMembership.userId, actorUserId),
          eq(staffMembership.active, true),
          eq(user.emailVerified, true),
          eq(staffMembershipRole.role, "administration"),
        ),
      )
      .limit(1);
    if (actor.length === 0) throw new StaffLifecycleError("ACTOR_NOT_AUTHORIZED");
    const [target] = await transaction
      .select({
        active: staffMembership.active,
        provenance: staffMembership.provenance,
        invitationId: staffMembership.invitationId,
        updatedAt: staffMembership.updatedAt,
        emailVerified: user.emailVerified,
      })
      .from(staffMembership)
      .innerJoin(user, eq(user.id, staffMembership.userId))
      .where(eq(staffMembership.userId, targetUserId))
      .limit(1);
    if (!target) throw new StaffLifecycleError("TARGET_NOT_FOUND");
    if (!target.active) throw new StaffLifecycleError("TARGET_NOT_ACTIVE");
    const identity = readIdentity(target.provenance, target.invitationId);
    const roleRows = await transaction
      .select({ role: staffMembershipRole.role })
      .from(staffMembershipRole)
      .where(eq(staffMembershipRole.userId, targetUserId))
      .orderBy(asc(staffMembershipRole.role));
    const roles = collectRoles(roleRows);
    if (target.emailVerified && roles.includes("administration")) {
      const [otherAdministrators] = await transaction
        .select({ total: countDistinct(staffMembership.userId) })
        .from(staffMembership)
        .innerJoin(user, eq(user.id, staffMembership.userId))
        .innerJoin(staffMembershipRole, eq(staffMembershipRole.userId, staffMembership.userId))
        .where(
          and(
            eq(staffMembership.active, true),
            eq(user.emailVerified, true),
            eq(staffMembershipRole.role, "administration"),
            ne(staffMembership.userId, targetUserId),
          ),
        );
      if (Number(otherAdministrators?.total ?? 0) < 1) {
        throw new StaffLifecycleError("LAST_VERIFIED_ADMINISTRATOR");
      }
    }
    const updatedAt = Math.max(requestedNow, target.updatedAt.getTime() + 1);
    const update = await transaction
      .update(staffMembership)
      .set({
        active: false,
        updatedAt: new Date(updatedAt),
      })
      .where(
        and(
          eq(staffMembership.userId, targetUserId),
          eq(staffMembership.active, true),
        ),
      );
    if (update.rowsAffected !== 1) throw new StaffLifecycleError("TARGET_NOT_ACTIVE");
    await transaction.insert(staffAuditEvent).values({
      id: randomUUID(),
      eventType: "staff.deactivated",
      actorUserId,
      targetUserId,
      targetInvitationId: null,
      occurredAt: new Date(updatedAt),
      details: JSON.stringify({ active: false, provenance: identity.provenance, roles }),
    });
    return { userId: targetUserId, active: false, roles, ...identity };
  });
};
