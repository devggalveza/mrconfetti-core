import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
} from "drizzle-orm/sqlite-core";

import { user } from "../schema/auth";

const restrictReference = { onDelete: "restrict", onUpdate: "restrict" } as const;

export const staffBootstrapHistory = sqliteTable(
  "staff_bootstrap_history",
  {
    singleton: integer("singleton").primaryKey(),
    userId: text("user_id")
      .notNull()
      .unique()
      .references(() => user.id, restrictReference),
    bootstrappedAt: integer("bootstrapped_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("staff_bootstrap_singleton_check", sql`${table.singleton} = 1`),
    check(
      "staff_bootstrap_time_check",
      sql`typeof(${table.bootstrappedAt}) = 'integer' and ${table.bootstrappedAt} >= 0`,
    ),
  ],
);

export const staffInvitation = sqliteTable(
  "staff_invitation",
  {
    id: text("id").primaryKey(),
    destinationEmail: text("destination_email").notNull(),
    tokenDigest: text("token_digest").notNull().unique(),
    invitedByUserId: text("invited_by_user_id")
      .notNull()
      .references(() => user.id, restrictReference),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    acceptedByUserId: text("accepted_by_user_id").references(() => user.id, restrictReference),
    acceptedAt: integer("accepted_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
  },
  (table) => [
    index("staff_invitation_destination_idx").on(table.destinationEmail, table.createdAt),
    index("staff_invitation_expires_idx").on(table.expiresAt),
    check("staff_invitation_id_check", sql`length(trim(${table.id})) > 0`),
    check("staff_invitation_digest_check", sql`length(trim(${table.tokenDigest})) > 0`),
    check(
      "staff_invitation_created_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0`,
    ),
    check(
      "staff_invitation_expiry_check",
      sql`${table.expiresAt} = ${table.createdAt} + 86400000`,
    ),
    check(
      "staff_invitation_destination_check",
      sql`length(${table.destinationEmail}) > 3
        and ${table.destinationEmail} = lower(trim(${table.destinationEmail}))
        and instr(${table.destinationEmail}, '@') > 1
        and instr(${table.destinationEmail}, '@') < length(${table.destinationEmail})
        and ${table.destinationEmail} not glob '* *'`,
    ),
    check(
      "staff_invitation_acceptance_pair_check",
      sql`(${table.acceptedByUserId} is null) = (${table.acceptedAt} is null)`,
    ),
    check(
      "staff_invitation_decision_exclusion_check",
      sql`${table.acceptedByUserId} is null or ${table.revokedAt} is null`,
    ),
    check(
      "staff_invitation_times_check",
      sql`(${table.acceptedAt} is null or (typeof(${table.acceptedAt}) = 'integer' and ${table.acceptedAt} >= ${table.createdAt} and ${table.acceptedAt} <= ${table.expiresAt}))
        and (${table.revokedAt} is null or (typeof(${table.revokedAt}) = 'integer' and ${table.revokedAt} >= ${table.createdAt}))`,
    ),
  ],
);

export const staffInvitationRole = sqliteTable(
  "staff_invitation_role",
  {
    invitationId: text("invitation_id")
      .notNull()
      .references(() => staffInvitation.id, restrictReference),
    role: text("role").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.invitationId, table.role] }),
    check("staff_invitation_role_check", sql`${table.role} in ('administration', 'sales', 'fulfillment')`),
  ],
);

export const staffMembership = sqliteTable(
  "staff_membership",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, restrictReference),
    active: integer("active", { mode: "boolean" }).default(sql`0`).notNull(),
    provenance: text("provenance").notNull(),
    invitationId: text("invitation_id")
      .unique()
      .references(() => staffInvitation.id, restrictReference),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    check("staff_membership_active_check", sql`${table.active} in (0, 1)`),
    check("staff_membership_provenance_check", sql`${table.provenance} in ('bootstrap', 'invitation')`),
    check(
      "staff_membership_invitation_provenance_check",
      sql`(${table.provenance} = 'bootstrap' and ${table.invitationId} is null)
        or (${table.provenance} = 'invitation' and ${table.invitationId} is not null)`,
    ),
    check(
      "staff_membership_times_check",
      sql`typeof(${table.createdAt}) = 'integer' and ${table.createdAt} >= 0
        and typeof(${table.updatedAt}) = 'integer' and ${table.updatedAt} >= 0
        and ${table.updatedAt} >= ${table.createdAt}`,
    ),
  ],
);

export const staffMembershipRole = sqliteTable(
  "staff_membership_role",
  {
    userId: text("user_id")
      .notNull()
      .references(() => staffMembership.userId, restrictReference),
    role: text("role").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.role] }),
    index("staff_membership_role_role_idx").on(table.role, table.userId),
    check("staff_membership_role_check", sql`${table.role} in ('administration', 'sales', 'fulfillment')`),
  ],
);

export const staffAuditEvent = sqliteTable(
  "staff_audit_event",
  {
    id: text("id").primaryKey(),
    eventType: text("event_type").notNull(),
    actorUserId: text("actor_user_id").references(() => user.id, restrictReference),
    targetUserId: text("target_user_id").references(() => user.id, restrictReference),
    targetInvitationId: text("target_invitation_id").references(
      () => staffInvitation.id,
      restrictReference,
    ),
    occurredAt: integer("occurred_at", { mode: "timestamp_ms" }).notNull(),
    details: text("details").default("{}").notNull(),
  },
  (table) => [
    index("staff_audit_event_target_user_idx").on(table.targetUserId, table.occurredAt),
    index("staff_audit_event_target_invitation_idx").on(
      table.targetInvitationId,
      table.occurredAt,
    ),
    index("staff_audit_event_actor_idx").on(table.actorUserId, table.occurredAt),
    check("staff_audit_event_id_check", sql`length(trim(${table.id})) > 0`),
    check("staff_audit_event_type_check", sql`length(trim(${table.eventType})) > 0`),
    check(
      "staff_audit_event_occurred_check",
      sql`typeof(${table.occurredAt}) = 'integer' and ${table.occurredAt} >= 0`,
    ),
    check(
      "staff_audit_event_target_check",
      sql`${table.targetUserId} is not null or ${table.targetInvitationId} is not null`,
    ),
    check(
      "staff_audit_event_details_check",
      sql`json_valid(${table.details}) and json_type(${table.details}) = 'object'`,
    ),
  ],
);
