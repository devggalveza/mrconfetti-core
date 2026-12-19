import { createRoute, type OpenAPIHono } from "@hono/zod-openapi";
import { privateRoute } from "@mrconfetti-core/api";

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
  const route = createRoute(privateRoute);

  app.openapi(route, async (c) => {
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
