import { OpenAPIHono } from "@hono/zod-openapi";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import { registerPrivateRoutes, type SessionLookup } from "./modules/private";
import { registerSystemDocumentation, registerSystemRoutes } from "./modules/system";

export type AuthDependency = {
  handler: (request: Request) => Promise<Response> | Response;
  getSession: SessionLookup;
};

export type CreateAppDependencies = {
  corsOrigin: string;
  auth: AuthDependency;
};

export function createApp({ corsOrigin, auth }: CreateAppDependencies) {
  const app = new Hono();

  app.use(logger());
  app.use(
    "/*",
    cors({
      origin: corsOrigin,
      allowMethods: ["GET", "POST", "OPTIONS"],
      allowHeaders: ["Content-Type", "Authorization"],
      credentials: true,
    }),
  );

  app.on(["POST", "GET"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  const openApiApp = new OpenAPIHono();
  registerSystemRoutes(openApiApp);
  registerPrivateRoutes(openApiApp, auth.getSession);
  registerSystemDocumentation(openApiApp);
  app.route("/", openApiApp);

  app.get("/", (c) => {
    return c.text("OK");
  });

  return app;
}
