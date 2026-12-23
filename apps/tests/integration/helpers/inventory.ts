import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { InventoryClient } from "../../../../packages/db/src/inventory/inventory";
import { migrateDatabase } from "./migrations";
import { collectGarbage } from "./staff";

type LibsqlModule = { createClient(config: { url: string }): InventoryClient };
const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
export interface InventoryTestDatabase {
  root: string;
  dbPath: string;
  client: InventoryClient;
  close(): void;
}

export async function createInventoryTestDatabase(): Promise<InventoryTestDatabase> {
  const root = await mkdtemp(join(tmpdir(), "inventory-"));
  const dbPath = join(root, "test.sqlite");
  const client = createClient({ url: pathToFileURL(dbPath).href });
  await migrateDatabase(client);
  return {
    root,
    dbPath,
    client,
    close: () => {
      client.close();
    },
  };
}

export async function disposeInventoryDatabases(
  databases: InventoryTestDatabase[],
  roots: string[],
): Promise<void> {
  for (const database of databases.splice(0)) database.close();
  for (let pass = 0; pass < 2; pass += 1) {
    collectGarbage();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
}
