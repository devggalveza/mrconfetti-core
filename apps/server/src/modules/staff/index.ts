import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { deactivateStaffMemberRoute, staffProfileRoute } from "@mrconfetti-core/api";
import {
  acceptStaffInvitationRoute,
  createStaffInvitationRoute,
} from "@mrconfetti-core/api/contracts/staff";
import {
  isStaffLifecycleError,
  type StaffErrorCode,
  type StaffMembershipSnapshot,
} from "@mrconfetti-core/db/staff/lifecycle";
import type { StaffInvitationErrorCode } from "@mrconfetti-core/db/staff/invitations";
import type { MiddlewareHandler } from "hono";

import {
  STAFF_ROLES,
  capabilitiesForRoles,
  createStaffGuard,
  type StaffLookup,
  type StaffRole,
} from "../../lib/staff-authorization";
import type { SessionLookup } from "../private";

export type StaffDeactivation = (input: {
  actorUserId: string;
  targetUserId: string;
}) => Promise<StaffMembershipSnapshot>;

export type StaffInvitationCreated = {
  invitationId: string;
  token: string;
  expiresAt: number;
};

export type StaffInvitationCreator = (input: {
  actorUserId: string;
  email: string;
  roles: readonly StaffRole[];
}) => Promise<StaffInvitationCreated>;

export type StaffInvitationAccepted = {
  accepted: true;
  userId: string;
  roles: readonly StaffRole[];
};

export type StaffInvitationAcceptor = (input: {
  token: string;
  userId: string;
}) => Promise<StaffInvitationAccepted>;

export type StaffRouteDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
  deactivateStaffMember: StaffDeactivation;
  createStaffInvitation: StaffInvitationCreator;
  acceptStaffInvitation: StaffInvitationAcceptor;
  managerOrigin: string;
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
}

async function readSessionUserId(getSession: SessionLookup, headers: Headers): Promise<string | null> {
  try {
    const session: unknown = await getSession(headers);
    if (!isRecord(session) || !isRecord(session.user)) {
      return null;
    }
    const id = session.user.id;
    if (typeof id !== "string" || id.trim().length === 0) {
      return null;
    }
    return id;
  } catch {
    return null;
  }
}

function readActiveStaffRoles(value: unknown): readonly StaffRole[] | null {
  if (!isRecord(value) || value.active !== true) {
    return null;
  }
  const invitation = value.invitation;
  if (!isRecord(invitation)) {
    return null;
  }
  if (invitation.source !== "administration" || invitation.accepted !== true) {
    return null;
  }
  const roles = value.roles;
  if (!Array.isArray(roles) || roles.length === 0) {
    return null;
  }
  const validatedRoles: StaffRole[] = [];
  for (const role of Array.from<unknown>(roles)) {
    if (!isStaffRole(role)) {
      return null;
    }
    validatedRoles.push(role);
  }
  return validatedRoles;
}

const ERROR_RESPONSES: Record<
  StaffErrorCode,
  { status: 400 | 403 | 404 | 409 | 500; message: string }
> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  USER_NOT_FOUND: { status: 404, message: "Staff member not found" },
  USER_NOT_VERIFIED: { status: 403, message: "Permission denied" },
  ALREADY_BOOTSTRAPPED: { status: 409, message: "Conflict" },
  ACTOR_NOT_AUTHORIZED: { status: 403, message: "Permission denied" },
  TARGET_NOT_FOUND: { status: 404, message: "Staff member not found" },
  TARGET_NOT_ACTIVE: { status: 409, message: "Staff member is not active" },
  LAST_VERIFIED_ADMINISTRATOR: {
    status: 409,
    message: "Cannot deactivate the last active administrator",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

const CREATE_INVITATION_ERROR_RESPONSES: Record<
  StaffErrorCode,
  { status: 400 | 403 | 409 | 500; message: string }
> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  USER_NOT_FOUND: { status: 403, message: "Permission denied" },
  USER_NOT_VERIFIED: { status: 403, message: "Permission denied" },
  ALREADY_BOOTSTRAPPED: { status: 409, message: "Conflict" },
  ACTOR_NOT_AUTHORIZED: { status: 403, message: "Permission denied" },
  TARGET_NOT_FOUND: { status: 403, message: "Permission denied" },
  TARGET_NOT_ACTIVE: { status: 409, message: "Staff member is not active" },
  LAST_VERIFIED_ADMINISTRATOR: {
    status: 409,
    message: "Cannot deactivate the last active administrator",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
};

const ACCEPT_INVITATION_ERROR_RESPONSES: Record<
  StaffInvitationErrorCode,
  { status: 400 | 403 | 409 | 410 | 500; message: string }
> = {
  INVALID_INPUT: { status: 400, message: "Invalid request" },
  INVALID_DATABASE_PATH: { status: 500, message: "Internal server error" },
  USER_NOT_FOUND: { status: 403, message: "Permission denied" },
  USER_NOT_VERIFIED: { status: 403, message: "Permission denied" },
  ALREADY_BOOTSTRAPPED: { status: 409, message: "Conflict" },
  ACTOR_NOT_AUTHORIZED: { status: 403, message: "Permission denied" },
  TARGET_NOT_FOUND: { status: 403, message: "Permission denied" },
  TARGET_NOT_ACTIVE: { status: 409, message: "Staff member is not active" },
  LAST_VERIFIED_ADMINISTRATOR: {
    status: 409,
    message: "Cannot deactivate the last active administrator",
  },
  FOREIGN_KEYS_DISABLED: { status: 500, message: "Internal server error" },
  CONCURRENCY_CONFLICT: { status: 409, message: "Conflict" },
  PERSISTENCE_FAILED: { status: 500, message: "Internal server error" },
  INVITATION_NOT_FOUND: { status: 410, message: "Invitation is not available" },
  INVITATION_EXPIRED: { status: 410, message: "Invitation is not available" },
  INVITATION_ALREADY_USED: { status: 410, message: "Invitation is not available" },
  EMAIL_MISMATCH: { status: 403, message: "Permission denied" },
  INVITATION_NOT_APPLICABLE: { status: 409, message: "Invitation cannot be applied" },
};

function mapCreateInvitationError(error: unknown): {
  status: 400 | 403 | 409 | 500;
  message: string;
} {
  if (isStaffLifecycleError(error)) {
    const mapped = CREATE_INVITATION_ERROR_RESPONSES[error.code];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}

function mapAcceptInvitationError(error: unknown): {
  status: 400 | 403 | 409 | 410 | 500;
  message: string;
} {
  if (isStaffLifecycleError(error)) {
    const mapped = ACCEPT_INVITATION_ERROR_RESPONSES[error.code as StaffInvitationErrorCode];
    if (mapped !== undefined) {
      return mapped;
    }
  }
  return { status: 500, message: "Internal server error" };
}

export function registerStaffRoutes(app: OpenAPIHono, dependencies: StaffRouteDependencies) {
  const {
    getSession,
    getStaffMembership,
    deactivateStaffMember,
    createStaffInvitation,
    acceptStaffInvitation,
    managerOrigin,
  } = dependencies;

  app.openapi(createRoute(staffProfileRoute), async (c) => {
    const userId = await readSessionUserId(getSession, c.req.raw.headers);
    if (userId === null) {
      return c.json({ message: "Authentication required" }, 401);
    }
    let membership: unknown;
    try {
      membership = await getStaffMembership(userId);
    } catch {
      return c.json({ message: "Permission denied" }, 403);
    }
    const roles = readActiveStaffRoles(membership);
    if (roles === null) {
      return c.json({ message: "Permission denied" }, 403);
    }
    return c.json(
      {
        userId,
        roles: [...roles],
        capabilities: [...capabilitiesForRoles(roles)],
      },
      200,
    );
  });

  const staffManageGuard = createStaffGuard({ getSession, getStaffMembership })("staff:manage");

  app.openapi(
    createRoute({ ...deactivateStaffMemberRoute, middleware: staffManageGuard }),
    async (c) => {
      const actorUserId = await readSessionUserId(getSession, c.req.raw.headers);
      if (actorUserId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { userId } = c.req.valid("param");
      try {
        const snapshot = await deactivateStaffMember({ actorUserId, targetUserId: userId });
        return c.json(
          {
            userId: snapshot.userId,
            active: false as const,
            roles: [...snapshot.roles],
          },
          200,
        );
      } catch (error) {
        if (isStaffLifecycleError(error)) {
          const mapped = ERROR_RESPONSES[error.code];
          return c.json({ message: mapped.message }, mapped.status);
        }
        return c.json({ message: "Internal server error" }, 500);
      }
    },
  );

  app.openapi(
    createRoute({ ...createStaffInvitationRoute, middleware: staffManageGuard }),
    async (c) => {
      const actorUserId = await readSessionUserId(getSession, c.req.raw.headers);
      if (actorUserId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { email, roles } = c.req.valid("json");
      try {
        const created = await createStaffInvitation({ actorUserId, email, roles });
        return c.json(
          {
            invitationId: created.invitationId,
            expiresAt: created.expiresAt,
            acceptanceLink: `${managerOrigin}/invitations/accept#token=${created.token}`,
          },
          201,
        );
      } catch (error) {
        const mapped = mapCreateInvitationError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );

  const requireSession: MiddlewareHandler = async (c, next) => {
    const userId = await readSessionUserId(getSession, c.req.raw.headers);
    if (userId === null) {
      return c.json({ message: "Authentication required" }, 401);
    }
    await next();
  };

  app.openapi(
    createRoute({ ...acceptStaffInvitationRoute, middleware: requireSession }),
    async (c) => {
      const userId = await readSessionUserId(getSession, c.req.raw.headers);
      if (userId === null) {
        return c.json({ message: "Authentication required" }, 401);
      }
      const { token } = c.req.valid("json");
      try {
        await acceptStaffInvitation({ token, userId });
        return c.json({ accepted: true as const }, 200);
      } catch (error) {
        const mapped = mapAcceptInvitationError(error);
        return c.json({ message: mapped.message }, mapped.status);
      }
    },
  );
}
