import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  STAFF_BOOTSTRAP_USAGE,
  runStaffBootstrapCli,
  type StaffBootstrapCliIo,
} from "../../../packages/db/src/staff/bootstrap";
import { getActiveVerifiedStaff } from "../../../packages/db/src/staff/lifecycle";
import {
  createTestDatabase,
  disposeDatabases,
  seedUser,
  type TestDatabase,
} from "./helpers/staff";

const databases: TestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<TestDatabase> => {
  const database = await createTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

afterEach(async () => {
  await disposeDatabases(databases, roots);
});

const captureCli = (): { io: StaffBootstrapCliIo; stdout: string[]; stderr: string[] } => {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const io: StaffBootstrapCliIo = {
    stdout: (line) => stdout.push(line),
    stderr: (line) => stderr.push(line),
  };
  return { io, stdout, stderr };
};

const runCli = async (
  argv: readonly string[],
): Promise<{ code: number; stdout: string; stderr: string }> => {
  const captured = captureCli();
  const code = await runStaffBootstrapCli(argv, captured.io);
  return { code, stdout: captured.stdout.join("\n"), stderr: captured.stderr.join("\n") };
};

const historyCount = async (client: TestDatabase["client"]): Promise<number> => {
  const result = await client.execute("SELECT COUNT(*) AS total FROM staff_bootstrap_history");
  return Number(result.rows[0]?.total ?? 0);
};

describe("local operator bootstrap cli", () => {
  it("documents usage and requires explicit local options without defaults or env reads", async () => {
    const help = await runCli(["--help"]);
    expect(help.code).toBe(0);
    expect(help.stdout).toContain(STAFF_BOOTSTRAP_USAGE);
    expect(help.stderr).toBe("");

    const database = await openDatabase();
    await seedUser(database.client, "admin-1", "admin1@example.test", true);
    const invalidPaths: Array<[string, string]> = [
      ["remote https URL", "https://remote.example.test/db"],
      ["file URL", `file://${database.dbPath}`],
      ["memory database", ":memory:"],
      ["missing path", join(database.root, "missing.sqlite")],
    ];
    for (const [label, path] of invalidPaths) {
      const result = await runCli(["--db", path, "--user-id", "admin-1"]);
      expect(result.code, label).toBe(1);
      expect(result.stderr, label).toContain("INVALID_DATABASE_PATH");
    }
    expect(existsSync(join(database.root, "missing.sqlite"))).toBe(false);

    const directory = join(database.root, "directory.sqlite");
    await mkdir(directory);
    const directoryRun = await runCli(["--db", directory, "--user-id", "admin-1"]);
    expect(directoryRun.code).toBe(1);
    expect(directoryRun.stderr).toContain("INVALID_DATABASE_PATH");

    const plainPath = join(database.root, "plain.sqlite");
    await writeFile(plainPath, "not a database");
    const plainRun = await runCli(["--db", plainPath, "--user-id", "admin-1"]);
    expect(plainRun.code).toBe(1);
    expect(plainRun.stderr).toContain("INVALID_DATABASE_PATH");

    const missingUser = await runCli(["--db", database.dbPath]);
    expect(missingUser.code).toBe(1);
    expect(missingUser.stderr).toContain(STAFF_BOOTSTRAP_USAGE);
    await expect(historyCount(database.client)).resolves.toBe(0);
  });

  it("bootstraps once from an explicit existing synthetic sqlite file", async () => {
    const database = await openDatabase();
    await seedUser(database.client, "admin-1", "admin1@example.test", true);
    await seedUser(database.client, "pending-1", "pending1@example.test");

    const pendingRun = await runCli(["--db", database.dbPath, "--user-id", "pending-1"]);
    expect(pendingRun.code).toBe(1);
    expect(pendingRun.stderr).toContain("USER_NOT_VERIFIED");
    await expect(historyCount(database.client)).resolves.toBe(0);

    const success = await runCli(["--db", database.dbPath, "--user-id", "admin-1"]);
    expect(success.code).toBe(0);
    expect(success.stdout).toContain("First administrator bootstrapped.");
    await expect(getActiveVerifiedStaff(database.db, "admin-1")).resolves.not.toBeNull();

    const repeated = await runCli(["--db", database.dbPath, "--user-id", "admin-1"]);
    expect(repeated.code).toBe(1);
    expect(repeated.stderr).toContain("ALREADY_BOOTSTRAPPED");
    await expect(historyCount(database.client)).resolves.toBe(1);
    const memberships = await database.client.execute("SELECT COUNT(*) AS total FROM staff_membership");
    expect(Number(memberships.rows[0]?.total ?? 0)).toBe(1);
  });

  it("reports persistence failures without leaking database parameters or sql", async () => {
    const database = await openDatabase();
    await seedUser(database.client, "secret-admin-id", "secret.admin@example.test", true);
    await database.client.execute(
      "CREATE TRIGGER synthetic_cli_failure BEFORE INSERT ON staff_membership BEGIN SELECT RAISE(ABORT, 'synthetic cli failure'); END",
    );

    const result = await runCli(["--db", database.dbPath, "--user-id", "secret-admin-id"]);

    expect(result.code).toBe(1);
    expect(result.stderr).toContain("PERSISTENCE_FAILED");
    expect(result.stderr).not.toContain("secret-admin-id");
    expect(result.stderr).not.toContain("secret.admin@example.test");
    expect(result.stderr).not.toContain("INSERT");
    expect(result.stderr).not.toContain("params");
    await expect(historyCount(database.client)).resolves.toBe(0);
  });
});
