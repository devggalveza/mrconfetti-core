import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { runInNewContext } from "node:vm";
import { setFlagsFromString } from "node:v8";

import type { Database } from "../../../../packages/db/src/database";

type RawClient = Database["$client"];
type LibsqlModule = { createClient(config: { url: string }): RawClient };
type DrizzleModule = { drizzle(config: { client: RawClient }): unknown };
type MigratorModule = {
  migrate(database: unknown, config: { migrationsFolder: string }): Promise<void>;
};

const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
const { drizzle } = requireFromDb("drizzle-orm/libsql") as DrizzleModule;
const { migrate } = requireFromDb("drizzle-orm/libsql/migrator") as MigratorModule;

export const MIGRATIONS_FOLDER = fileURLToPath(
  new URL("../../../../packages/db/src/migrations", import.meta.url),
);

interface JournalEntry {
  tag: string;
  when: number;
}

function readJournal(): { entries: JournalEntry[] } {
  return JSON.parse(
    readFileSync(join(MIGRATIONS_FOLDER, "meta", "_journal.json"), "utf8"),
  ) as { entries: JournalEntry[] };
}

function readMigrationSql(tag: string): string {
  return readFileSync(join(MIGRATIONS_FOLDER, `${tag}.sql`), "utf8");
}

export async function migrateDatabase(client: RawClient): Promise<void> {
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });
}

export async function migrateDatabaseThrough(client: RawClient, tag: string): Promise<void> {
  const journal = readJournal();
  const entries: JournalEntry[] = [];
  for (const entry of journal.entries) {
    entries.push(entry);
    if (entry.tag === tag) break;
  }
  if (entries[entries.length - 1]?.tag !== tag) {
    throw new Error(`Unknown migration tag ${tag}`);
  }
  const statements = entries.flatMap((entry) =>
    readMigrationSql(entry.tag)
      .split("--> statement-breakpoint")
      .filter((statement) => statement.trim().length > 0),
  );
  await client.migrate(statements);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS "__drizzle_migrations" (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at numeric
    )
  `);
  for (const entry of entries) {
    const hash = createHash("sha256").update(readMigrationSql(entry.tag)).digest("hex");
    await client.execute({
      sql: 'INSERT INTO "__drizzle_migrations" ("hash", "created_at") VALUES (?, ?)',
      args: [hash, entry.when],
    });
  }
}

export interface MigratedDatabaseFile {
  root: string;
  dbPath: string;
  dispose(): Promise<void>;
}

let gc: (() => void) | undefined;
const collectGarbage = (): void => {
  if (!gc) {
    setFlagsFromString("--expose_gc");
    gc = runInNewContext("gc") as () => void;
  }
  gc();
};

export async function createMigratedDatabaseFile(
  prefix = "migrations-",
): Promise<MigratedDatabaseFile> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  const dbPath = join(root, "test.sqlite");
  const client = createClient({ url: pathToFileURL(dbPath).href });
  try {
    await migrateDatabase(client);
  } finally {
    client.close();
  }
  return {
    root,
    dbPath,
    dispose: async () => {
      for (let pass = 0; pass < 2; pass += 1) {
        collectGarbage();
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await rm(root, { recursive: true, force: true });
    },
  };
}

export async function createMigratedDatabaseFileThrough(
  tag: string,
  prefix = "migrations-",
): Promise<MigratedDatabaseFile> {
  const root = await mkdtemp(join(tmpdir(), prefix));
  const dbPath = join(root, "test.sqlite");
  const client = createClient({ url: pathToFileURL(dbPath).href });
  try {
    await migrateDatabaseThrough(client, tag);
  } finally {
    client.close();
  }
  return {
    root,
    dbPath,
    dispose: async () => {
      for (let pass = 0; pass < 2; pass += 1) {
        collectGarbage();
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      await rm(root, { recursive: true, force: true });
    },
  };
}
