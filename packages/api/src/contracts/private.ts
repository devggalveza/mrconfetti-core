import { extendZodWithOpenApi, type RouteConfig } from "@asteasolutions/zod-to-openapi";
import { z } from "zod";

extendZodWithOpenApi(z);

export const UnauthorizedResponseSchema = z
  .object({
    message: z.string(),
  })
  .openapi("UnauthorizedResponse");

export type UnauthorizedResponse = z.infer<typeof UnauthorizedResponseSchema>;

export const PrivateDataResponseSchema = z
  .object({
    message: z.string(),
    user: z.object({
      id: z.string(),
      email: z.string(),
      name: z.string().nullable(),
    }),
  })
  .openapi("PrivateDataResponse");

export type PrivateDataResponse = z.infer<typeof PrivateDataResponseSchema>;

export const privateRoute = {
  method: "get" as const,
  path: "/private" as const,
  tags: ["Example"],
  security: [{ bearerAuth: [] }],
  responses: {
    200: {
      description: "Private user data",
      content: {
        "application/json": {
          schema: PrivateDataResponseSchema,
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
  },
} satisfies RouteConfig;

export type PrivateRoute = typeof privateRoute;
