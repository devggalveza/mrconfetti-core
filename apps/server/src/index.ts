import { auth } from "@mrconfetti-core/auth";
import { db } from "@mrconfetti-core/db";
import { deactivateStaffMember } from "@mrconfetti-core/db/staff/lifecycle";
import { env } from "@mrconfetti-core/env/server";

import { createApp } from "./app";
import { createStaffLookup } from "./lib/staff-lookup";

const staffClient = db.$client;

const app = createApp({
  corsOrigin: env.CORS_ORIGIN,
  auth: {
    handler: (request) => auth.handler(request),
    getSession: (headers) => auth.api.getSession({ headers }),
  },
  getStaffMembership: createStaffLookup(staffClient),
  deactivateStaffMember: (input) => deactivateStaffMember(staffClient, input),
});

export default app;
