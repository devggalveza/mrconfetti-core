import { auth } from "@mrconfetti-core/auth";
import { env } from "@mrconfetti-core/env/server";

import { createApp } from "./app";

const app = createApp({
  corsOrigin: env.CORS_ORIGIN,
  auth: {
    handler: (request) => auth.handler(request),
    getSession: (headers) => auth.api.getSession({ headers }),
  },
});

export default app;
