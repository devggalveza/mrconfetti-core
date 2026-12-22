import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { Database } from "../../../../packages/db/src/database";
import { migrateDatabase } from "./migrations";
import { collectGarbage } from "./staff";

type RawClient = Database["$client"];
type LibsqlModule = { createClient(config: { url: string; timeout?: number }): RawClient };
type DrizzleModule = { drizzle(config: { client: RawClient }): Database };
const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
const { drizzle } = requireFromDb("drizzle-orm/libsql") as DrizzleModule;

export interface CatalogTestDatabase {
  root: string;
  dbPath: string;
  db: Database;
  client: RawClient;
  open(timeout?: number): RawClient;
  close(): void;
}

export const catalogDatabaseForClient = (client: RawClient): Database => drizzle({ client });

export async function createCatalogTestDatabase(): Promise<CatalogTestDatabase> {
  const root = await mkdtemp(join(tmpdir(), "catalog-"));
  const dbPath = join(root, "test.sqlite");
  const clients: RawClient[] = [];
  const open = (timeout?: number): RawClient => {
    const current = createClient({
      url: pathToFileURL(dbPath).href,
      ...(timeout === undefined ? {} : { timeout }),
    });
    clients.push(current);
    return current;
  };
  const client = open();
  await migrateDatabase(client);
  const db = catalogDatabaseForClient(client);
  return {
    root,
    dbPath,
    db,
    client,
    open,
    close: () => {
      for (const current of clients.splice(0)) current.close();
    },
  };
}

export async function disposeCatalogDatabases(
  databases: CatalogTestDatabase[],
  roots: string[],
): Promise<void> {
  for (const database of databases.splice(0)) database.close();
  for (let pass = 0; pass < 2; pass += 1) {
    collectGarbage();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
}
