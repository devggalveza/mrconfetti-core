import { readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import type { CustomersClient } from "../../../../packages/db/src/customers/customers";
import { collectGarbage } from "./staff";

type LibsqlModule = { createClient(config: { url: string }): CustomersClient };
const requireFromDb = createRequire(new URL("../../../../packages/db/package.json", import.meta.url));
const { createClient } = requireFromDb("@libsql/client") as LibsqlModule;
const MIGRATION_SQL = readFileSync(
  new URL("../../../../packages/db/src/customers/001-customers.sql", import.meta.url),
  "utf8",
);
export interface CustomersTestDatabase {
  root: string;
  dbPath: string;
  client: CustomersClient;
  close(): void;
}

export async function createCustomersTestDatabase(): Promise<CustomersTestDatabase> {
  const root = await mkdtemp(join(tmpdir(), "customers-"));
  const dbPath = join(root, "test.sqlite");
  const client = createClient({ url: pathToFileURL(dbPath).href });
  await client.executeMultiple(MIGRATION_SQL);
  return {
    root,
    dbPath,
    client,
    close: () => {
      client.close();
    },
  };
}

export async function disposeCustomersDatabases(
  databases: CustomersTestDatabase[],
  roots: string[],
): Promise<void> {
  for (const database of databases.splice(0)) database.close();
  for (let pass = 0; pass < 2; pass += 1) {
    collectGarbage();
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
}
