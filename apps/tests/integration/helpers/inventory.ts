import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { InventoryClient } from "../../../../packages/db/src/inventory/inventory";
import { collectGarbage } from "./staff";

type LibsqlModule = { createClient(config: { url: string }): InventoryClient };
const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
const CATALOG_SQL = readFileSync(
  new URL("../../../../packages/db/src/catalog/001-catalog.sql", import.meta.url),
  "utf8",
);
const CATALOG_ARCHIVE_SQL = readFileSync(
  new URL("../../../../packages/db/src/catalog/002-catalog-archive.sql", import.meta.url),
  "utf8",
);
const INVENTORY_SQL = readFileSync(
  new URL("../../../../packages/db/src/inventory/001-inventory.sql", import.meta.url),
  "utf8",
);
const INVENTORY_IDEMPOTENCY_SQL = readFileSync(
  new URL("../../../../packages/db/src/inventory/002-movement-idempotency.sql", import.meta.url),
  "utf8",
);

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
  await client.executeMultiple(CATALOG_SQL);
  await client.executeMultiple(CATALOG_ARCHIVE_SQL);
  await client.executeMultiple(INVENTORY_SQL);
  await client.executeMultiple(INVENTORY_IDEMPOTENCY_SQL);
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
