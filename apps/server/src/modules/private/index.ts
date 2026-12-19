import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { PrivateDataResponseSchema, UnauthorizedResponseSchema } from "@mrconfetti-core/api";

export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
};

export type PrivateSession = {
  user: SessionUser;
};

export type SessionLookup = (headers: Headers) => Promise<PrivateSession | null>;

export function registerPrivateRoutes(app: OpenAPIHono, getSession: SessionLookup) {
  const privateRoute = createRoute({
    method: "get",
    path: "/private",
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
  });

  app.openapi(privateRoute, async (c) => {
    const session = await getSession(c.req.raw.headers);
    if (!session) {
      return c.json({ message: "Authentication required" }, 401);
    }

    return c.json({
      message: "This is private",
      user: session.user,
    });
  });
}
