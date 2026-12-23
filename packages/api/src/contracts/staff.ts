import { extendZodWithOpenApi, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

import { UnauthorizedResponseSchema } from "./private";

extendZodWithOpenApi(z);

export const StaffRoleSchema = z.enum(["administration", "sales", "fulfillment"]);
export type StaffRole = z.infer<typeof StaffRoleSchema>;

export const StaffCapabilitySchema = z.enum([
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
]);
export type StaffCapability = z.infer<typeof StaffCapabilitySchema>;

export const StaffProfileResponseSchema = z
  .object({
    userId: z.string(),
    roles: z.array(StaffRoleSchema),
    capabilities: z.array(StaffCapabilitySchema),
  })
  .openapi("StaffProfileResponse");

export type StaffProfileResponse = z.infer<typeof StaffProfileResponseSchema>;

export const DeactivateStaffMemberParamsSchema = z.object({
  userId: z.string().min(1),
});

export const DeactivateStaffMemberResponseSchema = z
  .object({
    userId: z.string(),
    active: z.literal(false),
    roles: z.array(StaffRoleSchema),
  })
  .openapi("DeactivateStaffMemberResponse");

export type DeactivateStaffMemberResponse = z.infer<typeof DeactivateStaffMemberResponseSchema>;

export const StaffErrorResponseSchema = z
  .object({
    message: z.string(),
  })
  .openapi("StaffErrorResponse");

export type StaffErrorResponse = z.infer<typeof StaffErrorResponseSchema>;

export const staffProfileRoute = {
  method: "get" as const,
  path: "/api/staff/me" as const,
  tags: ["Staff"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Current staff profile",
      content: {
        "application/json": {
          schema: StaffProfileResponseSchema,
        },
      },
    },
    401: {
      description: "Authentication required",
      content: {
        "application/json": {
          schema: UnauthorizedResponseSchema,
        },
      },
    },
    403: {
      description: "Active staff access required",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
  },
} satisfies RouteConfig;

export type StaffProfileRoute = typeof staffProfileRoute;

export const deactivateStaffMemberRoute = {
  method: "post" as const,
  path: "/api/staff/members/{userId}/deactivate" as const,
  tags: ["Staff"],
  security: [{ bearerAuth: [] }],
  request: {
    params: DeactivateStaffMemberParamsSchema,
  },
  responses: {
    200: {
      description: "Staff member deactivated",
      content: {
        "application/json": {
          schema: DeactivateStaffMemberResponseSchema,
        },
      },
    },
    400: {
      description: "Invalid request",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    401: {
      description: "Authentication required",
      content: {
        "application/json": {
          schema: UnauthorizedResponseSchema,
        },
      },
    },
    403: {
      description: "Permission denied",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    404: {
      description: "Staff member not found",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    409: {
      description: "Staff state conflict",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    500: {
      description: "Internal server error",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
  },
} satisfies RouteConfig;

export type DeactivateStaffMemberRoute = typeof deactivateStaffMemberRoute;

export const CreateStaffInvitationBodySchema = z.object({
  email: z.string().min(3).max(320),
  roles: z.array(StaffRoleSchema).min(1).max(3),
});

export type CreateStaffInvitationBody = z.infer<typeof CreateStaffInvitationBodySchema>;

export const CreateStaffInvitationResponseSchema = z
  .object({
    invitationId: z.string().min(1),
    expiresAt: z.number().int(),
    acceptanceLink: z.string().min(1),
  })
  .openapi("CreateStaffInvitationResponse");

export type CreateStaffInvitationResponse = z.infer<typeof CreateStaffInvitationResponseSchema>;

export const AcceptStaffInvitationBodySchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

export type AcceptStaffInvitationBody = z.infer<typeof AcceptStaffInvitationBodySchema>;

export const AcceptStaffInvitationResponseSchema = z
  .object({
    accepted: z.literal(true),
  })
  .openapi("AcceptStaffInvitationResponse");

export type AcceptStaffInvitationResponse = z.infer<typeof AcceptStaffInvitationResponseSchema>;

export const createStaffInvitationRoute = {
  method: "post" as const,
  path: "/api/staff/invitations" as const,
  tags: ["Staff"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: CreateStaffInvitationBodySchema,
        },
      },
    },
  },
  responses: {
    201: {
      description: "Staff invitation created",
      content: {
        "application/json": {
          schema: CreateStaffInvitationResponseSchema,
        },
      },
    },
    400: {
      description: "Invalid request",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    401: {
      description: "Authentication required",
      content: {
        "application/json": {
          schema: UnauthorizedResponseSchema,
        },
      },
    },
    403: {
      description: "Permission denied",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    409: {
      description: "Staff state conflict",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    500: {
      description: "Internal server error",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
  },
} satisfies RouteConfig;

export type CreateStaffInvitationRoute = typeof createStaffInvitationRoute;

export const acceptStaffInvitationRoute = {
  method: "post" as const,
  path: "/api/staff/invitations/accept" as const,
  tags: ["Staff"],
  security: [{ bearerAuth: [] }],
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: AcceptStaffInvitationBodySchema,
        },
      },
    },
  },
  responses: {
    200: {
      description: "Staff invitation accepted",
      content: {
        "application/json": {
          schema: AcceptStaffInvitationResponseSchema,
        },
      },
    },
    400: {
      description: "Invalid request",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    401: {
      description: "Authentication required",
      content: {
        "application/json": {
          schema: UnauthorizedResponseSchema,
        },
      },
    },
    403: {
      description: "Permission denied",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    409: {
      description: "Staff state conflict",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    410: {
      description: "Invitation not available",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
    500: {
      description: "Internal server error",
      content: {
        "application/json": {
          schema: StaffErrorResponseSchema,
        },
      },
    },
  },
} satisfies RouteConfig;

export type AcceptStaffInvitationRoute = typeof acceptStaffInvitationRoute;
