import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import dotenv from "dotenv";

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const SERVER_DIR = resolve(ROOT, "apps/server");
const SERVER_ENV_PATH = resolve(SERVER_DIR, ".env.admin.local");
const MANAGER_ENV_PATH = resolve(ROOT, "apps/manager/.env.admin.local");
const WEB_ENV_PATH = resolve(ROOT, "apps/web/.env.admin.local");
const SERVER_PORT = 3100;
const WEB_PORT = 3101;
const MANAGER_PORT = 3102;
const ADMIN_EMAIL = "admin@mrconfetti.local";
const ADMIN_PASSWORD = "admin12345";
const ADMIN_NAME = "Administrador local";

const ensureEnvFile = (path: string, content: () => string): void => {
  if (!existsSync(path)) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content(), { encoding: "utf8", mode: 0o600 });
  }
};

const ensureAdminEnvFiles = (): void => {
  ensureEnvFile(
    SERVER_ENV_PATH,
    () =>
      [
        "DATABASE_URL=file:../../local-admin.db",
        `BETTER_AUTH_SECRET=${randomBytes(32).toString("hex")}`,
        `BETTER_AUTH_URL=http://localhost:${SERVER_PORT}`,
        `CORS_ORIGIN=http://localhost:${WEB_PORT}`,
        `MANAGER_ORIGIN=http://localhost:${MANAGER_PORT}`,
        "NODE_ENV=development",
        "",
      ].join("\n"),
  );
  if (
    existsSync(MANAGER_ENV_PATH) &&
    dotenv.parse(readFileSync(MANAGER_ENV_PATH)).VITE_SERVER_URL === undefined
  ) {
    appendFileSync(MANAGER_ENV_PATH, `\nVITE_SERVER_URL=http://localhost:${SERVER_PORT}\n`);
  }
  ensureEnvFile(MANAGER_ENV_PATH, () => `VITE_SERVER_URL=http://localhost:${SERVER_PORT}\n`);
  ensureEnvFile(WEB_ENV_PATH, () => `VITE_SERVER_URL=http://localhost:${SERVER_PORT}\n`);
};

const resolveDatabasePath = (databaseUrl: string): string => {
  const withoutScheme = databaseUrl.startsWith("file:")
    ? databaseUrl.slice("file:".length)
    : databaseUrl;
  return resolve(SERVER_DIR, withoutScheme);
};

const removeDatabaseFiles = (dbPath: string): void => {
  for (const suffix of ["", "-wal", "-shm"]) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
};

const main = async (): Promise<void> => {
  ensureAdminEnvFiles();
  const serverEnv = dotenv.parse(readFileSync(SERVER_ENV_PATH));
  const databaseUrl = serverEnv.DATABASE_URL;
  if (databaseUrl === undefined || databaseUrl.length === 0) {
    throw new Error("DATABASE_URL is missing in apps/server/.env.admin.local");
  }
  const dbPath = resolveDatabasePath(databaseUrl);
  if (process.argv.includes("--reset")) {
    removeDatabaseFiles(dbPath);
  }
  mkdirSync(dirname(dbPath), { recursive: true });
  for (const [key, value] of Object.entries(serverEnv)) {
    process.env[key] = value;
  }
  process.env.DATABASE_URL = pathToFileURL(dbPath).href;

  const database = await import("@mrconfetti-core/db/local-admin");
  const { auth } = await import("./index");

  await database.migrateLocalAdminDatabase();
  let userId = await database.findLocalUserIdByEmail(ADMIN_EMAIL);
  let created = false;
  if (userId === null) {
    const signedUp = await auth.api.signUpEmail({
      body: {
        email: ADMIN_EMAIL,
        password: ADMIN_PASSWORD,
        name: ADMIN_NAME,
      },
    });
    userId = signedUp.user.id;
    created = true;
  }
  await database.markLocalUserEmailVerified(userId);
  const bootstrap = await database.bootstrapLocalAdministrator(userId);
  const bootstrapped = bootstrap !== "already_bootstrapped";

  console.log("Local admin environment ready.");
  console.log(`Database: ${dbPath}`);
  console.log(`Email: ${ADMIN_EMAIL}`);
  console.log(`Password: ${ADMIN_PASSWORD}`);
  console.log(`Server: http://localhost:${SERVER_PORT}`);
  console.log(`Web: http://localhost:${WEB_PORT}`);
  console.log(`Manager: http://localhost:${MANAGER_PORT}`);
  console.log(`Account: ${created ? "created" : "existing"}`);
  console.log(`Staff: ${bootstrapped ? "bootstrapped" : "already bootstrapped"}`);
  console.log("Start: bun run dev:admin");
  console.log("Reset: bun run db:admin:reset");
};

await main();
process.exit(0);
