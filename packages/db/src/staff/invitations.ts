import { createHash, randomBytes, randomUUID } from "node:crypto";

import type { Row, Transaction } from "@libsql/client";

import {
  STAFF_ROLES,
  StaffLifecycleError,
  withStaffWriteTransaction,
  type StaffClient,
  type StaffErrorCode,
  type StaffRole,
} from "./lifecycle";

const DAY_MS = 86_400_000;
const TOKEN_BYTES = 32;

const INVITATION_ONLY_ERROR_CODES = [
  "INVITATION_NOT_FOUND",
  "INVITATION_EXPIRED",
  "INVITATION_ALREADY_USED",
  "EMAIL_MISMATCH",
  "INVITATION_NOT_APPLICABLE",
] as const;
export type InvitationOnlyErrorCode = (typeof INVITATION_ONLY_ERROR_CODES)[number];
export type StaffInvitationErrorCode = StaffErrorCode | InvitationOnlyErrorCode;

const INVITATION_ERROR_MESSAGES: Record<InvitationOnlyErrorCode, string> = {
  INVITATION_NOT_FOUND: "Staff invitation not found",
  INVITATION_EXPIRED: "Staff invitation has expired",
  INVITATION_ALREADY_USED: "Staff invitation is no longer available",
  EMAIL_MISMATCH: "Verified user email does not match the invitation",
  INVITATION_NOT_APPLICABLE: "Staff invitation cannot be applied to this membership",
};

export class StaffInvitationError extends StaffLifecycleError {
  constructor(code: StaffInvitationErrorCode) {
    super(code as StaffErrorCode);
    this.name = "StaffInvitationError";
    const message = INVITATION_ERROR_MESSAGES[code as InvitationOnlyErrorCode];
    if (message !== undefined) this.message = message;
  }
}

export const isStaffInvitationError = (error: unknown): error is StaffInvitationError =>
  error instanceof StaffInvitationError;

export interface CreateStaffInvitationInput {
  actorUserId: string;
  email: string;
  roles: readonly StaffRole[];
  now?: number;
}

export interface CreatedStaffInvitation {
  invitationId: string;
  token: string;
  expiresAt: number;
}

export interface AcceptStaffInvitationInput {
  token: string;
  userId: string;
  now?: number;
}

export interface AcceptedStaffInvitation {
  accepted: true;
  userId: string;
  roles: StaffRole[];
}

const isStaffRole = (value: unknown): value is StaffRole =>
  typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);

const readExactUserId = (value: unknown): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  return value;
};

const readNow = (value: unknown): number => {
  if (value === undefined) return Date.now();
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 0) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  return value;
};

const readEmail = (value: unknown): string => {
  if (typeof value !== "string") throw new StaffInvitationError("INVALID_INPUT");
  const normalized = value.trim().toLowerCase();
  const at = normalized.indexOf("@");
  if (
    normalized.length <= 3 ||
    /\s/.test(normalized) ||
    at < 1 ||
    at >= normalized.length - 1 ||
    normalized.indexOf("@", at + 1) !== -1
  ) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  return normalized;
};

const readRoles = (value: unknown): StaffRole[] => {
  if (!Array.isArray(value) || value.length === 0) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  const roles = new Set<StaffRole>();
  for (const role of value) {
    if (!isStaffRole(role) || roles.has(role)) {
      throw new StaffInvitationError("INVALID_INPUT");
    }
    roles.add(role);
  }
  return [...roles].sort();
};

const readToken = (value: unknown): string => {
  if (typeof value !== "string" || value.trim().length === 0) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  return value;
};

const digestToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const collectInvitationRoles = (rows: Row[]): StaffRole[] => {
  if (rows.length === 0) throw new StaffInvitationError("PERSISTENCE_FAILED");
  const roles: StaffRole[] = [];
  for (const entry of rows) {
    if (!isStaffRole(entry.role)) throw new StaffInvitationError("PERSISTENCE_FAILED");
    roles.push(entry.role);
  }
  return roles.sort();
};

const assertActiveVerifiedAdministrator = async (
  transaction: Transaction,
  actorUserId: string,
): Promise<void> => {
  const result = await transaction.execute({
    sql: "SELECT m.user_id FROM staff_membership AS m JOIN user AS u ON u.id = m.user_id JOIN staff_membership_role AS r ON r.user_id = m.user_id WHERE m.user_id = ? AND m.active = 1 AND u.email_verified = 1 AND r.role = 'administration' LIMIT 1",
    args: [actorUserId],
  });
  if (result.rows.length === 0) {
    throw new StaffInvitationError("ACTOR_NOT_AUTHORIZED");
  }
};

export const createStaffInvitation = async (
  client: StaffClient,
  input: CreateStaffInvitationInput,
): Promise<CreatedStaffInvitation> => {
  if (typeof input !== "object" || input === null) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  const actorUserId = readExactUserId(input.actorUserId);
  const email = readEmail(input.email);
  const roles = readRoles(input.roles);
  const now = readNow(input.now);
  if (!Number.isSafeInteger(now + DAY_MS)) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  return withStaffWriteTransaction(client, async (transaction) => {
    await assertActiveVerifiedAdministrator(transaction, actorUserId);
    const invitationId = randomUUID();
    const token = randomBytes(TOKEN_BYTES).toString("base64url");
    const expiresAt = now + DAY_MS;
    await transaction.execute({
      sql: "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)",
      args: [invitationId, email, digestToken(token), actorUserId, now, expiresAt],
    });
    for (const role of roles) {
      await transaction.execute({
        sql: "INSERT INTO staff_invitation_role (invitation_id, role) VALUES (?, ?)",
        args: [invitationId, role],
      });
    }
    await transaction.execute({
      sql: "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, target_invitation_id, occurred_at, details) VALUES (?, 'staff.invitation.created', ?, NULL, ?, ?, ?)",
      args: [randomUUID(), actorUserId, invitationId, now, JSON.stringify({ roles })],
    });
    return { invitationId, token, expiresAt };
  });
};

export const acceptStaffInvitation = async (
  client: StaffClient,
  input: AcceptStaffInvitationInput,
): Promise<AcceptedStaffInvitation> => {
  if (typeof input !== "object" || input === null) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  const token = readToken(input.token);
  const userId = readExactUserId(input.userId);
  const now = readNow(input.now);
  const tokenDigest = digestToken(token);
  return withStaffWriteTransaction(client, async (transaction) => {
    const invitationResult = await transaction.execute({
      sql: "SELECT id, destination_email, created_at, expires_at, accepted_by_user_id, accepted_at, revoked_at FROM staff_invitation WHERE token_digest = ?",
      args: [tokenDigest],
    });
    const invitation = invitationResult.rows[0];
    if (!invitation) throw new StaffInvitationError("INVITATION_NOT_FOUND");
    if (
      invitation.accepted_by_user_id !== null ||
      invitation.accepted_at !== null ||
      invitation.revoked_at !== null
    ) {
      throw new StaffInvitationError("INVITATION_ALREADY_USED");
    }
    const invitationId = invitation.id;
    const destinationEmail = invitation.destination_email;
    const createdAt = Number(invitation.created_at);
    const expiresAt = Number(invitation.expires_at);
    if (
      typeof invitationId !== "string" ||
      invitationId.length === 0 ||
      typeof destinationEmail !== "string" ||
      !Number.isSafeInteger(createdAt) ||
      !Number.isSafeInteger(expiresAt)
    ) {
      throw new StaffInvitationError("PERSISTENCE_FAILED");
    }
    if (now >= expiresAt) throw new StaffInvitationError("INVITATION_EXPIRED");
    if (now < createdAt) throw new StaffInvitationError("INVALID_INPUT");

    const roleRows = await transaction.execute({
      sql: "SELECT role FROM staff_invitation_role WHERE invitation_id = ? ORDER BY role",
      args: [invitationId],
    });
    const roles = collectInvitationRoles(roleRows.rows);

    const userResult = await transaction.execute({
      sql: "SELECT id, email, email_verified FROM user WHERE id = ?",
      args: [userId],
    });
    const user = userResult.rows[0];
    if (!user) throw new StaffInvitationError("USER_NOT_FOUND");
    if (Number(user.email_verified) !== 1) {
      throw new StaffInvitationError("USER_NOT_VERIFIED");
    }
    if (typeof user.email !== "string" || user.email.trim().toLowerCase() !== destinationEmail) {
      throw new StaffInvitationError("EMAIL_MISMATCH");
    }

    const membershipResult = await transaction.execute({
      sql: "SELECT active, updated_at FROM staff_membership WHERE user_id = ?",
      args: [userId],
    });
    const membership = membershipResult.rows[0];
    if (membership) {
      if (Number(membership.active) === 1) {
        throw new StaffInvitationError("INVITATION_NOT_APPLICABLE");
      }
      const previousUpdatedAt = Number(membership.updated_at);
      if (!Number.isSafeInteger(previousUpdatedAt)) {
        throw new StaffInvitationError("PERSISTENCE_FAILED");
      }
      if (createdAt <= previousUpdatedAt) {
        throw new StaffInvitationError("INVITATION_NOT_APPLICABLE");
      }
    }

    const acceptance = await transaction.execute({
      sql: "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ? AND accepted_by_user_id IS NULL AND accepted_at IS NULL AND revoked_at IS NULL",
      args: [userId, now, invitationId],
    });
    if (acceptance.rowsAffected !== 1) {
      throw new StaffInvitationError("INVITATION_ALREADY_USED");
    }

    if (membership) {
      const reactivation = await transaction.execute({
        sql: "UPDATE staff_membership SET active = 1, provenance = 'invitation', invitation_id = ?, updated_at = ? WHERE user_id = ? AND active = 0",
        args: [invitationId, now, userId],
      });
      if (reactivation.rowsAffected !== 1) {
        throw new StaffInvitationError("INVITATION_NOT_APPLICABLE");
      }
    } else {
      await transaction.execute({
        sql: "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 1, 'invitation', ?, ?, ?)",
        args: [userId, invitationId, now, now],
      });
      for (const role of roles) {
        await transaction.execute({
          sql: "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)",
          args: [userId, role],
        });
      }
    }
    const storedRoleRows = await transaction.execute({
      sql: "SELECT role FROM staff_membership_role WHERE user_id = ? ORDER BY role",
      args: [userId],
    });
    const storedRoles = collectInvitationRoles(storedRoleRows.rows);
    if (
      storedRoles.length !== roles.length ||
      storedRoles.some((role, index) => role !== roles[index])
    ) {
      throw new StaffInvitationError("PERSISTENCE_FAILED");
    }

    await transaction.execute({
      sql: "INSERT INTO staff_audit_event (id, event_type, actor_user_id, target_user_id, target_invitation_id, occurred_at, details) VALUES (?, 'staff.invitation.accepted', ?, ?, ?, ?, ?)",
      args: [
        randomUUID(),
        userId,
        userId,
        invitationId,
        now,
        JSON.stringify({ roles: storedRoles, reactivated: membership !== undefined }),
      ],
    });
    return { accepted: true, userId, roles: storedRoles };
  });
};
