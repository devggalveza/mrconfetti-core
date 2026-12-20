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
  "stock:read",
  "customers:manage",
  "orders:manage",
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
