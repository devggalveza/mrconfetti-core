import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { setFlagsFromString } from "node:v8";

import type { StaffClient } from "../../../../packages/db/src/staff/lifecycle";

type LibsqlModule = { createClient(config: { url: string; timeout?: number }): StaffClient };
const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
const MIGRATION_SQL = readFileSync(
  new URL("../../../../packages/db/src/staff/001-staff.sql", import.meta.url),
  "utf8",
);
const DAY_MS = 86_400_000;

export interface TestDatabase {
  root: string;
  dbPath: string;
  client: StaffClient;
  open(timeout?: number): StaffClient;
  close(): void;
}

export const openStaffClient = (dbPath: string, timeout?: number): StaffClient =>
  createClient({
    url: pathToFileURL(dbPath).href,
    ...(timeout === undefined ? {} : { timeout }),
  });

export async function createTestDatabase(): Promise<TestDatabase> {
  const root = await mkdtemp(join(tmpdir(), "staff-"));
  const dbPath = join(root, "test.sqlite");
  const clients: StaffClient[] = [];
  const open = (timeout?: number): StaffClient => {
    const client = openStaffClient(dbPath, timeout);
    clients.push(client);
    return client;
  };
  const client = open();
  await client.executeMultiple(
    "CREATE TABLE user (id TEXT PRIMARY KEY NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, email_verified INTEGER NOT NULL DEFAULT 0, image TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL)",
  );
  await client.executeMultiple(MIGRATION_SQL);
  return {
    root,
    dbPath,
    client,
    open,
    close: () => {
      for (const current of clients.splice(0)) current.close();
    },
  };
}

export const seedUser = (
  client: StaffClient,
  id: string,
  email: string,
  verified = false,
): Promise<unknown> =>
  client.execute({
    sql: "INSERT INTO user (id, name, email, email_verified, image, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, 1000, 1000)",
    args: [id, id, email, verified ? 1 : 0],
  });

export interface InvitedStaffSeed {
  userId: string;
  invitationId: string;
  issuer: string;
  roles: readonly string[];
  createdAt?: number;
}

export async function seedInvitedStaff(client: StaffClient, seed: InvitedStaffSeed): Promise<void> {
  const createdAt = seed.createdAt ?? 2_000;
  const digest = createHash("sha256").update(seed.invitationId).digest("hex");
  await client.execute({
    sql: "INSERT INTO staff_invitation (id, destination_email, token_digest, invited_by_user_id, created_at, expires_at) VALUES (?, (SELECT email FROM user WHERE id = ?), ?, ?, ?, ?)",
    args: [seed.invitationId, seed.userId, digest, seed.issuer, createdAt, createdAt + DAY_MS],
  });
  for (const role of seed.roles) {
    await client.execute({
      sql: "INSERT INTO staff_invitation_role (invitation_id, role) VALUES (?, ?)",
      args: [seed.invitationId, role],
    });
  }
  await client.execute({
    sql: "UPDATE staff_invitation SET accepted_by_user_id = ?, accepted_at = ? WHERE id = ?",
    args: [seed.userId, createdAt + 500, seed.invitationId],
  });
  await client.execute({
    sql: "INSERT INTO staff_membership (user_id, active, provenance, invitation_id, created_at, updated_at) VALUES (?, 1, 'invitation', ?, ?, ?)",
    args: [seed.userId, seed.invitationId, createdAt + 600, createdAt + 600],
  });
  for (const role of seed.roles) {
    await client.execute({
      sql: "INSERT INTO staff_membership_role (user_id, role) VALUES (?, ?)",
      args: [seed.userId, role],
    });
  }
}

let gc: (() => void) | undefined;
export const collectGarbage = (): void => {
  if (!gc) {
    setFlagsFromString("--expose_gc");
    gc = runInNewContext("gc") as () => void;
  }
  gc();
};

const closeDatabases = (databases: TestDatabase[]): void => {
  for (const database of databases.splice(0)) database.close();
};

export const disposeDatabases = async (databases: TestDatabase[], roots: string[]): Promise<void> => {
  closeDatabases(databases);
  for (let pass = 0; pass < 2; pass += 1) {
    collectGarbage();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
};
