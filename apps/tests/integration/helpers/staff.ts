import { createHash } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { setFlagsFromString } from "node:v8";

import type { Database } from "../../../../packages/db/src/database";
import { migrateDatabase } from "./migrations";

type RawClient = Database["$client"];
type LibsqlModule = { createClient(config: { url: string; timeout?: number }): RawClient };
type DrizzleModule = { drizzle(config: { client: RawClient }): Database };
type DrizzleOrmModule = { eq(left: unknown, right: unknown): unknown };
type SqliteCoreModule = {
  SQLiteAsyncDialect: new () => { sqlToQuery(statement: unknown): { sql: string } };
};
const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
const { drizzle } = requireFromDb("drizzle-orm/libsql") as DrizzleModule;
const drizzleOrm = requireFromDb("drizzle-orm") as DrizzleOrmModule;
const { SQLiteAsyncDialect } = requireFromDb("drizzle-orm/sqlite-core") as SqliteCoreModule;
const sqlDialect = new SQLiteAsyncDialect();
const DAY_MS = 86_400_000;

export const sqlToQueryText = (statement: unknown): string => sqlDialect.sqlToQuery(statement).sql;

export const staffEq = (left: unknown, right: unknown): never =>
  drizzleOrm.eq(left, right) as never;

export interface TestDatabase {
  root: string;
  dbPath: string;
  db: Database;
  client: RawClient;
  open(timeout?: number): RawClient;
  openDb(timeout?: number): Database;
  close(): void;
}

export const openStaffClient = (dbPath: string, timeout?: number): RawClient =>
  createClient({
    url: pathToFileURL(dbPath).href,
    ...(timeout === undefined ? {} : { timeout }),
  });

export async function createTestDatabase(): Promise<TestDatabase> {
  const root = await mkdtemp(join(tmpdir(), "staff-"));
  const dbPath = join(root, "test.sqlite");
  const clients: RawClient[] = [];
  const open = (timeout?: number): RawClient => {
    const client = openStaffClient(dbPath, timeout);
    clients.push(client);
    return client;
  };
  const openDb = (timeout?: number): Database => drizzle({ client: open(timeout) });
  const client = open();
  await migrateDatabase(client);
  const db = drizzle({ client });
  return {
    root,
    dbPath,
    db,
    client,
    open,
    openDb,
    close: () => {
      for (const current of clients.splice(0)) current.close();
    },
  };
}

export const seedUser = (
  client: RawClient,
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

export async function seedInvitedStaff(client: RawClient, seed: InvitedStaffSeed): Promise<void> {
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
