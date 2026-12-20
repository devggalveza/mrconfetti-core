import { OpenAPIHono } from "@hono/zod-openapi";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import type { StaffLookup } from "./lib/staff-authorization";
import { registerPrivateRoutes, type SessionLookup } from "./modules/private";
import { registerStaffRoutes, type StaffDeactivation } from "./modules/staff";
import { registerSystemDocumentation, registerSystemRoutes } from "./modules/system";

export type AuthDependency = {
  handler: (request: Request) => Promise<Response> | Response;
  getSession: SessionLookup;
};

export type CreateAppDependencies = {
  corsOrigin: string;
  auth: AuthDependency;
  getStaffMembership?: StaffLookup;
  deactivateStaffMember?: StaffDeactivation;
};

const denyAllStaffLookup: StaffLookup = async () => null;

const unavailableStaffDeactivation: StaffDeactivation = async () => {
  throw new Error("Staff deactivation is unavailable");
};

export function createApp({
  corsOrigin,
  auth,
  getStaffMembership = denyAllStaffLookup,
  deactivateStaffMember = unavailableStaffDeactivation,
}: CreateAppDependencies) {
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
  registerStaffRoutes(openApiApp, {
    getSession: auth.getSession,
    getStaffMembership,
    deactivateStaffMember,
  });
  registerSystemDocumentation(openApiApp);
  app.route("/", openApiApp);

  app.get("/", (c) => {
    return c.text("OK");
  });

  return app;
}
