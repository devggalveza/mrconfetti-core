import { db } from "@mrconfetti-core/db";
import * as schema from "@mrconfetti-core/db/schema/auth";
import { env } from "@mrconfetti-core/env/server";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { createDevMailboxSender } from "./dev-mailbox";

const devMailboxSender = createDevMailboxSender({
  baseUrl: env.BETTER_AUTH_URL,
  trustedOrigins: [env.CORS_ORIGIN],
  env: process.env,
});

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "sqlite",

    schema: schema,
  }),
  trustedOrigins: [env.CORS_ORIGIN],
  emailAndPassword: {
    enabled: true,
  },
  ...(devMailboxSender
    ? {
        emailVerification: {
          sendVerificationEmail: devMailboxSender,
        },
      }
    : {}),
  advanced: {
    defaultCookieAttributes: {
      sameSite: "none",
      secure: true,
      httpOnly: true,
    },
  },
  plugins: [],
});
