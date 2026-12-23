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

export async function migrateDatabase(client: RawClient): Promise<void> {
  const database = drizzle({ client });
  await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });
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
