import { createHash, randomBytes, randomUUID } from "node:crypto";

import { and, asc, eq, isNull } from "drizzle-orm";

import type { Database, DatabaseTransaction } from "../database";
import { user } from "../schema/auth";
import {
  STAFF_ROLES,
  StaffLifecycleError,
  withStaffWriteTransaction,
  type StaffErrorCode,
  type StaffRole,
} from "./lifecycle";
import {
  staffAuditEvent,
  staffInvitation,
  staffInvitationRole,
  staffMembership,
  staffMembershipRole,
} from "./schema";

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

const collectInvitationRoles = (rows: ReadonlyArray<{ role: unknown }>): StaffRole[] => {
  if (rows.length === 0) throw new StaffInvitationError("PERSISTENCE_FAILED");
  const roles: StaffRole[] = [];
  for (const entry of rows) {
    if (!isStaffRole(entry.role)) throw new StaffInvitationError("PERSISTENCE_FAILED");
    roles.push(entry.role);
  }
  return roles.sort();
};

const assertActiveVerifiedAdministrator = async <TSchema extends Record<string, unknown>>(
  transaction: DatabaseTransaction<TSchema>,
  actorUserId: string,
): Promise<void> => {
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
  if (actor.length === 0) {
    throw new StaffInvitationError("ACTOR_NOT_AUTHORIZED");
  }
};

export const createStaffInvitation = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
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
  return withStaffWriteTransaction(db, async (transaction) => {
    await assertActiveVerifiedAdministrator(transaction, actorUserId);
    const invitationId = randomUUID();
    const token = randomBytes(TOKEN_BYTES).toString("base64url");
    const expiresAt = now + DAY_MS;
    await transaction.insert(staffInvitation).values({
      id: invitationId,
      destinationEmail: email,
      tokenDigest: digestToken(token),
      invitedByUserId: actorUserId,
      createdAt: new Date(now),
      expiresAt: new Date(expiresAt),
    });
    for (const role of roles) {
      await transaction.insert(staffInvitationRole).values({
        invitationId,
        role,
      });
    }
    await transaction.insert(staffAuditEvent).values({
      id: randomUUID(),
      eventType: "staff.invitation.created",
      actorUserId,
      targetUserId: null,
      targetInvitationId: invitationId,
      occurredAt: new Date(now),
      details: JSON.stringify({ roles }),
    });
    return { invitationId, token, expiresAt };
  });
};

export const acceptStaffInvitation = async <TSchema extends Record<string, unknown>>(
  db: Database<TSchema>,
  input: AcceptStaffInvitationInput,
): Promise<AcceptedStaffInvitation> => {
  if (typeof input !== "object" || input === null) {
    throw new StaffInvitationError("INVALID_INPUT");
  }
  const token = readToken(input.token);
  const userId = readExactUserId(input.userId);
  const now = readNow(input.now);
  const tokenDigest = digestToken(token);
  return withStaffWriteTransaction(db, async (transaction) => {
    const [invitation] = await transaction
      .select({
        id: staffInvitation.id,
        destinationEmail: staffInvitation.destinationEmail,
        createdAt: staffInvitation.createdAt,
        expiresAt: staffInvitation.expiresAt,
        acceptedByUserId: staffInvitation.acceptedByUserId,
        acceptedAt: staffInvitation.acceptedAt,
        revokedAt: staffInvitation.revokedAt,
      })
      .from(staffInvitation)
      .where(eq(staffInvitation.tokenDigest, tokenDigest));
    if (!invitation) throw new StaffInvitationError("INVITATION_NOT_FOUND");
    if (
      invitation.acceptedByUserId !== null ||
      invitation.acceptedAt !== null ||
      invitation.revokedAt !== null
    ) {
      throw new StaffInvitationError("INVITATION_ALREADY_USED");
    }
    const invitationId = invitation.id;
    const destinationEmail = invitation.destinationEmail;
    const createdAt = invitation.createdAt.getTime();
    const expiresAt = invitation.expiresAt.getTime();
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

    const roleRows = await transaction
      .select({ role: staffInvitationRole.role })
      .from(staffInvitationRole)
      .where(eq(staffInvitationRole.invitationId, invitationId))
      .orderBy(asc(staffInvitationRole.role));
    const roles = collectInvitationRoles(roleRows);

    const [foundUser] = await transaction
      .select({ id: user.id, email: user.email, emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.id, userId));
    if (!foundUser) throw new StaffInvitationError("USER_NOT_FOUND");
    if (!foundUser.emailVerified) {
      throw new StaffInvitationError("USER_NOT_VERIFIED");
    }
    if (typeof foundUser.email !== "string" || foundUser.email.trim().toLowerCase() !== destinationEmail) {
      throw new StaffInvitationError("EMAIL_MISMATCH");
    }

    const [membership] = await transaction
      .select({
        active: staffMembership.active,
        updatedAt: staffMembership.updatedAt,
      })
      .from(staffMembership)
      .where(eq(staffMembership.userId, userId));
    if (membership) {
      if (membership.active) {
        throw new StaffInvitationError("INVITATION_NOT_APPLICABLE");
      }
      const previousUpdatedAt = membership.updatedAt.getTime();
      if (!Number.isSafeInteger(previousUpdatedAt)) {
        throw new StaffInvitationError("PERSISTENCE_FAILED");
      }
      if (createdAt <= previousUpdatedAt) {
        throw new StaffInvitationError("INVITATION_NOT_APPLICABLE");
      }
    }

    const acceptance = await transaction
      .update(staffInvitation)
      .set({
        acceptedByUserId: userId,
        acceptedAt: new Date(now),
      })
      .where(
        and(
          eq(staffInvitation.id, invitationId),
          isNull(staffInvitation.acceptedByUserId),
          isNull(staffInvitation.acceptedAt),
          isNull(staffInvitation.revokedAt),
        ),
      );
    if (acceptance.rowsAffected !== 1) {
      throw new StaffInvitationError("INVITATION_ALREADY_USED");
    }

    if (membership) {
      const reactivation = await transaction
        .update(staffMembership)
        .set({
          active: true,
          provenance: "invitation",
          invitationId,
          updatedAt: new Date(now),
        })
        .where(
          and(
            eq(staffMembership.userId, userId),
            eq(staffMembership.active, false),
          ),
        );
      if (reactivation.rowsAffected !== 1) {
        throw new StaffInvitationError("INVITATION_NOT_APPLICABLE");
      }
    } else {
      await transaction.insert(staffMembership).values({
        userId,
        active: true,
        provenance: "invitation",
        invitationId,
        createdAt: new Date(now),
        updatedAt: new Date(now),
      });
      for (const role of roles) {
        await transaction.insert(staffMembershipRole).values({
          userId,
          role,
        });
      }
    }
    const storedRoleRows = await transaction
      .select({ role: staffMembershipRole.role })
      .from(staffMembershipRole)
      .where(eq(staffMembershipRole.userId, userId))
      .orderBy(asc(staffMembershipRole.role));
    const storedRoles = collectInvitationRoles(storedRoleRows);
    if (
      storedRoles.length !== roles.length ||
      storedRoles.some((role, index) => role !== roles[index])
    ) {
      throw new StaffInvitationError("PERSISTENCE_FAILED");
    }

    await transaction.insert(staffAuditEvent).values({
      id: randomUUID(),
      eventType: "staff.invitation.accepted",
      actorUserId: userId,
      targetUserId: userId,
      targetInvitationId: invitationId,
      occurredAt: new Date(now),
      details: JSON.stringify({ roles: storedRoles, reactivated: membership !== undefined }),
    });
    return { accepted: true, userId, roles: storedRoles };
  });
};
