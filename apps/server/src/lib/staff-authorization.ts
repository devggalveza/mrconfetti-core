import type { MiddlewareHandler } from "hono";

import type { SessionLookup } from "../modules/private";

export const STAFF_ROLES = ["administration", "sales", "fulfillment"] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const STAFF_CAPABILITIES = [
  "staff:manage",
  "staff:invite",
  "permissions:manage",
  "prices:manage",
  "costs:read",
  "catalog:read",
  "catalog:manage",
  "stock:read",
  "stock:manage",
  "customers:manage",
  "orders:manage",
  "orders:administer",
  "preparation:read",
  "dispatch:read",
] as const;
export type StaffCapability = (typeof STAFF_CAPABILITIES)[number];

export const STAFF_PERMISSION_MATRIX = Object.freeze({
  administration: Object.freeze([
    "staff:manage",
    "staff:invite",
    "permissions:manage",
    "prices:manage",
    "costs:read",
    "catalog:read",
    "catalog:manage",
    "stock:read",
    "stock:manage",
    "customers:manage",
    "orders:manage",
    "orders:administer",
    "preparation:read",
    "dispatch:read",
  ] as const),
  sales: Object.freeze([
    "catalog:read",
    "stock:read",
    "customers:manage",
    "orders:manage",
  ] as const),
  fulfillment: Object.freeze(["preparation:read", "dispatch:read"] as const),
}) satisfies Record<StaffRole, readonly StaffCapability[]>;

export type StaffInvitation = {
  source: "administration";
  accepted: boolean;
};

export type StaffMembership = {
  active: boolean;
  invitation: StaffInvitation;
  roles: readonly StaffRole[];
};

export type StaffLookup = (userId: string) => Promise<StaffMembership | null>;

export type StaffGuardDependencies = {
  getSession: SessionLookup;
  getStaffMembership: StaffLookup;
};

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStaffRole(value: unknown): value is StaffRole {
  return typeof value === "string" && (STAFF_ROLES as readonly string[]).includes(value);
}

export async function readSessionUserId(getSession: SessionLookup, headers: Headers): Promise<string | null> {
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

function readValidatedRoles(value: unknown): readonly StaffRole[] | null {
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

export function capabilitiesForRoles(roles: readonly StaffRole[]): ReadonlySet<StaffCapability> {
  const capabilities = new Set<StaffCapability>();
  for (const role of roles) {
    if (!isStaffRole(role)) {
      continue;
    }
    for (const capability of STAFF_PERMISSION_MATRIX[role]) {
      capabilities.add(capability);
    }
  }
  return capabilities;
}

export async function readStaffCapabilities(
  { getSession, getStaffMembership }: StaffGuardDependencies,
  headers: Headers,
): Promise<ReadonlySet<StaffCapability> | null> {
  const userId = await readSessionUserId(getSession, headers);
  if (userId === null) {
    return null;
  }
  let membership: unknown;
  try {
    membership = await getStaffMembership(userId);
  } catch {
    return null;
  }
  const roles = readValidatedRoles(membership);
  return roles === null ? null : capabilitiesForRoles(roles);
}

export function createStaffGuard({ getSession, getStaffMembership }: StaffGuardDependencies): (capability: StaffCapability) => MiddlewareHandler {
  return (capability) => async (c, next) => {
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
    const roles = readValidatedRoles(membership);
    if (roles === null || !capabilitiesForRoles(roles).has(capability)) {
      return c.json({ message: "Permission denied" }, 403);
    }
    await next();
  };
}
