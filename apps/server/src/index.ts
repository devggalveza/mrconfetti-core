import { auth } from "@mrconfetti-core/auth";
import { db } from "@mrconfetti-core/db";
import { acceptStaffInvitation, createStaffInvitation } from "@mrconfetti-core/db/staff/invitations";
import { deactivateStaffMember } from "@mrconfetti-core/db/staff/lifecycle";
import { env, parseManagerOrigin } from "@mrconfetti-core/env/server";

import { createApp } from "./app";
import { createStaffLookup } from "./lib/staff-lookup";

const staffClient = db.$client;

const app = createApp({
  corsOrigin: env.CORS_ORIGIN,
  managerOrigin: parseManagerOrigin(env.MANAGER_ORIGIN),
  auth: {
    handler: (request) => auth.handler(request),
    getSession: (headers) => auth.api.getSession({ headers }),
  },
  getStaffMembership: createStaffLookup(staffClient),
  deactivateStaffMember: (input) => deactivateStaffMember(staffClient, input),
  createStaffInvitation: (input) => createStaffInvitation(staffClient, input),
  acceptStaffInvitation: (input) => acceptStaffInvitation(staffClient, input),
});

export default app;
