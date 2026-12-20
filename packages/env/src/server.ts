import "dotenv/config";
import { createEnv } from "@t3-oss/env-core";
import { z } from "zod";

export function parseManagerOrigin(value: string | undefined): string {
  if (value === undefined) {
    throw new Error("Invalid manager origin");
  }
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
  const origin = url.origin;
  if (candidate !== origin && candidate !== `${origin}/`) {
    throw new Error("Invalid manager origin");
  }
  return origin;
}

export const managerOriginSchema = z.string().transform((value, ctx) => {
  try {
    return parseManagerOrigin(value);
  } catch {
    ctx.addIssue({ code: "custom", message: "Invalid manager origin" });
    return z.NEVER;
  }
});

export const env = createEnv({
  server: {
    DATABASE_URL: z.string().min(1),
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: z.url(),
    CORS_ORIGIN: z.url(),
    MANAGER_ORIGIN: managerOriginSchema.optional(),
    NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  },
  runtimeEnv: process.env,
  emptyStringAsUndefined: true,
});
