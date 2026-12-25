import { afterEach, describe, expect, it } from "vitest";

import {
  CatalogError,
  archiveProduct,
  createProduct,
  getProductForAdministration,
  isCatalogError,
  listCatalogForSales,
  updateProduct,
  type CatalogErrorCode,
} from "../../../packages/db/src/catalog/catalog";
import {
  catalogDatabaseForClient,
  createCatalogTestDatabase,
  disposeCatalogDatabases,
  type CatalogTestDatabase,
} from "./helpers/catalog";

const databases: CatalogTestDatabase[] = [];
const roots: string[] = [];

const openDatabase = async (): Promise<CatalogTestDatabase> => {
  const database = await createCatalogTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
};

const expectCode = async (action: Promise<unknown>, code: CatalogErrorCode): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CatalogError);
  expect(isCatalogError(caught)).toBe(true);
  expect((caught as CatalogError).code).toBe(code);
};

afterEach(async () => {
  await disposeCatalogDatabases(databases, roots);
});

describe("catalog write transaction contract", () => {
  it("fails closed on disabled foreign keys and remote databases and maps lock conflicts", async () => {
    const database = await openDatabase();
    await database.client.execute("PRAGMA foreign_keys = OFF");
    await expectCode(
      createProduct(database.db, { name: "Globo", now: 1_000 }),
      "FOREIGN_KEYS_DISABLED",
    );

    const remote = { $client: { protocol: "http" } } as unknown as Parameters<
      typeof createProduct
    >[0];
    await expectCode(createProduct(remote, { name: "Globo", now: 1_000 }), "INVALID_DATABASE_PATH");
    await expectCode(listCatalogForSales(remote), "INVALID_DATABASE_PATH");
    await expectCode(archiveProduct(remote, { productId: "99999999-9999-4999-8999-999999999999" }), "INVALID_DATABASE_PATH");

    const blocked = await openDatabase();
    const product = await createProduct(blocked.db, { name: "Globo", now: 1_000 });
    const blocker = blocked.open(1);
    const blockerTransaction = await blocker.transaction();
    try {
      await expectCode(
        updateProduct(blocked.db, { productId: product.id, name: "Otro", now: 2_000 }),
        "CONCURRENCY_CONFLICT",
      );
    } finally {
      await blockerTransaction.rollback();
      blocker.close();
    }
    await expect(
      getProductForAdministration(catalogDatabaseForClient(blocked.open()), product.id),
    ).resolves.toMatchObject({
      name: "Globo",
      updatedAt: 1_000,
    });
  });

  it("rejects overlapping writes and preserves the original failure after automatic rollback", async () => {
    const database = await openDatabase();
    const product = await createProduct(database.db, { name: "Globo", now: 1_000 });
    const first = updateProduct(database.db, {
      productId: product.id,
      name: "Primero",
      now: 2_000,
    });
    const overlap = updateProduct(database.db, {
      productId: product.id,
      name: "Segundo",
      now: 3_000,
    });
    await expectCode(overlap, "CONCURRENCY_CONFLICT");
    await expect(first).resolves.toMatchObject({ name: "Primero", updatedAt: 2_000 });

    await database.client.execute(
      "CREATE TRIGGER catalog_product_update_rollback BEFORE UPDATE ON catalog_product BEGIN SELECT RAISE(ROLLBACK, 'synthetic transaction rollback'); END",
    );
    await expectCode(
      updateProduct(database.db, { productId: product.id, name: "Rechazado", now: 4_000 }),
      "PERSISTENCE_FAILED",
    );
    await expect(getProductForAdministration(database.db, product.id)).resolves.toMatchObject({
      name: "Primero",
      updatedAt: 2_000,
    });
    const following = await createProduct(database.db, { name: "Siguiente", now: 5_000 });
    expect(following.name).toBe("Siguiente");

    const restricted = await openDatabase();
    const restrictedProduct = await createProduct(restricted.db, {
      name: "Globo",
      now: 1_000,
    });
    await restricted.client.execute(
      "CREATE TRIGGER catalog_product_update_locked BEFORE UPDATE ON catalog_product BEGIN SELECT RAISE(ABORT, 'database is locked'); END",
    );
    await expectCode(
      updateProduct(restricted.db, {
        productId: restrictedProduct.id,
        name: "Nombre",
        now: 2_000,
      }),
      "CONCURRENCY_CONFLICT",
    );
    await expect(
      getProductForAdministration(restricted.db, restrictedProduct.id),
    ).resolves.toMatchObject({ name: "Globo", updatedAt: 1_000 });
  });
});
