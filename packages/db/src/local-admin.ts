import { eq } from "drizzle-orm";
import { migrate } from "drizzle-orm/libsql/migrator";
import { fileURLToPath } from "node:url";

import { db } from "./index";
import { user } from "./schema/auth";
import { bootstrapFirstAdministrator, isStaffLifecycleError } from "./staff/lifecycle";
import type { ActiveVerifiedStaff } from "./staff/lifecycle";

const MIGRATIONS_FOLDER = fileURLToPath(new URL("./migrations", import.meta.url));

export const migrateLocalAdminDatabase = async (): Promise<void> => {
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
};

export const findLocalUserIdByEmail = async (email: string): Promise<string | null> => {
  const [row] = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
  return row?.id ?? null;
};

export const markLocalUserEmailVerified = async (userId: string): Promise<void> => {
  await db.update(user).set({ emailVerified: true }).where(eq(user.id, userId));
};

export const bootstrapLocalAdministrator = async (
  userId: string,
): Promise<ActiveVerifiedStaff | "already_bootstrapped"> => {
  try {
    return await bootstrapFirstAdministrator(db, { userId });
  } catch (error) {
    if (isStaffLifecycleError(error) && error.code === "ALREADY_BOOTSTRAPPED") {
      return "already_bootstrapped";
    }
    throw error;
  }
};
