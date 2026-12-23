import { closeSync, lstatSync, openSync, readSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";

import { StaffLifecycleError, bootstrapFirstAdministrator, isStaffLifecycleError } from "./lifecycle";

export const STAFF_BOOTSTRAP_USAGE = [
  "Usage: bun run packages/db/src/staff/bootstrap.ts --db <existing-local-sqlite-file> --user-id <verified-user-id>",
  "",
  "Creates the verified first administrator once in an existing local development SQLite file.",
  "Remote URLs, missing files, directories, symlinks, defaults and environment variables are rejected.",
  "Use only disposable synthetic local development data, never real or production data.",
].join("\n");

export interface StaffBootstrapCliIo {
  stdout(line: string): void;
  stderr(line: string): void;
}

const defaultIo: StaffBootstrapCliIo = {
  stdout: (line) => console.log(line),
  stderr: (line) => console.error(line),
};
const URL_SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]+:/;
const SQLITE_HEADER = Buffer.from("SQLite format 3\u0000", "binary");

const validateLocalDatabasePath = (rawPath: string): string => {
  if (
    rawPath.trim().length === 0 ||
    rawPath === ":memory:" ||
    URL_SCHEME.test(rawPath) ||
    rawPath.startsWith("//") ||
    rawPath.startsWith("\\\\")
  ) {
    throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  }
  const databasePath = resolve(rawPath);
  let stats;
  try {
    stats = lstatSync(databasePath);
  } catch {
    throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  }
  if (stats.isSymbolicLink() || !stats.isFile() || stats.size < SQLITE_HEADER.length) {
    throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  }
  const header = Buffer.alloc(SQLITE_HEADER.length);
  let descriptor: number;
  try {
    descriptor = openSync(databasePath, "r");
  } catch {
    throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  }
  try {
    if (readSync(descriptor, header, 0, header.length, 0) !== header.length || !header.equals(SQLITE_HEADER)) {
      throw new StaffLifecycleError("INVALID_DATABASE_PATH");
    }
  } catch (error) {
    if (isStaffLifecycleError(error)) throw error;
    throw new StaffLifecycleError("INVALID_DATABASE_PATH");
  } finally {
    closeSync(descriptor);
  }
  return databasePath;
};

const mapCliError = (error: unknown): StaffLifecycleError =>
  isStaffLifecycleError(error) ? error : new StaffLifecycleError("PERSISTENCE_FAILED");

const fail = (io: StaffBootstrapCliIo, error: unknown): number => {
  const failure = mapCliError(error);
  io.stderr(`${failure.code}: ${failure.message}`);
  return 1;
};

const failArguments = (io: StaffBootstrapCliIo): number => {
  io.stderr("Invalid arguments.");
  io.stderr(STAFF_BOOTSTRAP_USAGE);
  return 1;
};

export const runStaffBootstrapCli = async (
  argv: readonly string[],
  io: StaffBootstrapCliIo = defaultIo,
): Promise<number> => {
  if (argv.length === 1 && (argv[0] === "--help" || argv[0] === "-h")) {
    io.stdout(STAFF_BOOTSTRAP_USAGE);
    return 0;
  }
  const options = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if ((flag !== "--db" && flag !== "--user-id") || value === undefined || value.startsWith("--") || options.has(flag)) {
      return failArguments(io);
    }
    options.set(flag, value);
  }
  const databaseOption = options.get("--db");
  const userOption = options.get("--user-id");
  if (databaseOption === undefined || userOption === undefined) return failArguments(io);
  let client: ReturnType<typeof createClient>;
  try {
    const databasePath = validateLocalDatabasePath(databaseOption);
    try {
      client = createClient({ url: pathToFileURL(databasePath).href });
    } catch {
      throw new StaffLifecycleError("INVALID_DATABASE_PATH");
    }
  } catch (error) {
    return fail(io, error);
  }
  try {
    const db = drizzle({ client });
    await bootstrapFirstAdministrator(db, { userId: userOption });
    io.stdout("First administrator bootstrapped.");
    return 0;
  } catch (error) {
    return fail(io, error);
  } finally {
    client.close();
  }
};

if (import.meta.main) {
  process.exitCode = await runStaffBootstrapCli(process.argv.slice(2));
}
