import { OpenAPIHono } from "@hono/zod-openapi";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { logger } from "hono/logger";

import type { StaffLookup } from "./lib/staff-authorization";
import { registerPrivateRoutes, type SessionLookup } from "./modules/private";
import {
  registerStaffRoutes,
  type StaffDeactivation,
  type StaffInvitationAcceptor,
  type StaffInvitationCreator,
} from "./modules/staff";
import { registerSystemDocumentation, registerSystemRoutes } from "./modules/system";

export type AuthDependency = {
  handler: (request: Request) => Promise<Response> | Response;
  getSession: SessionLookup;
};

export type CreateAppDependencies = {
  corsOrigin: string;
  managerOrigin?: string;
  auth: AuthDependency;
  getStaffMembership?: StaffLookup;
  deactivateStaffMember?: StaffDeactivation;
  createStaffInvitation?: StaffInvitationCreator;
  acceptStaffInvitation?: StaffInvitationAcceptor;
};

const denyAllStaffLookup: StaffLookup = async () => null;

const unavailableStaffDeactivation: StaffDeactivation = async () => {
  throw new Error("Staff deactivation is unavailable");
};

const unavailableStaffInvitationCreation: StaffInvitationCreator = async () => {
  throw new Error("Staff invitation creation is unavailable");
};

const unavailableStaffInvitationAcceptance: StaffInvitationAcceptor = async () => {
  throw new Error("Staff invitation acceptance is unavailable");
};

function normalizeManagerOrigin(value: string): string {
  const candidate = value.trim();
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    throw new Error("Invalid manager origin");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Invalid manager origin");
  }
  if (url.username !== "" || url.password !== "") {
    throw new Error("Invalid manager origin");
  }
  if (url.origin !== candidate) {
    throw new Error("Invalid manager origin");
  }
  return url.origin;
}

export function createApp({
  corsOrigin,
  managerOrigin = corsOrigin,
  auth,
  getStaffMembership = denyAllStaffLookup,
  deactivateStaffMember = unavailableStaffDeactivation,
  createStaffInvitation = unavailableStaffInvitationCreation,
  acceptStaffInvitation = unavailableStaffInvitationAcceptance,
}: CreateAppDependencies) {
  const resolvedManagerOrigin = normalizeManagerOrigin(managerOrigin);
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
    createStaffInvitation,
    acceptStaffInvitation,
    managerOrigin: resolvedManagerOrigin,
  });
  registerSystemDocumentation(openApiApp);
  app.route("/", openApiApp);

  app.get("/", (c) => {
    return c.text("OK");
  });

  return app;
}
