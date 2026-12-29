import { randomUUID } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  addPresentation,
  addVariant,
  archivePresentation,
  createProduct,
} from "../../../packages/db/src/catalog/catalog";
import {
  getPresentationStock,
  listInventoryMovements,
  recordStockMovement,
} from "../../../packages/db/src/inventory/inventory";
import {
  createInventoryApp,
  membershipFor,
  sessionFor,
} from "./helpers/inventory-app";
import {
  createInventoryTestDatabase,
  disposeInventoryDatabases,
  type InventoryTestDatabase,
} from "./helpers/inventory";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const databases: InventoryTestDatabase[] = [];
const roots: string[] = [];

const openingPath = (presentationId: string) =>
  `/api/inventory/presentations/${presentationId}/openings`;
const movementsPath = (presentationId: string) =>
  `/api/inventory/presentations/${presentationId}/movements`;

interface OpeningSeed {
  sourceId: string;
  targetId: string;
}

interface SeedOptions {
  name?: string;
  source?: {
    packagingType?: "closed_packaging" | "loose_units";
    unitsPerPresentation?: number;
    soldOnlyComplete?: boolean;
  };
  target?: {
    packagingType?: "closed_packaging" | "loose_units";
    unitsPerPresentation?: number;
    otherVariant?: boolean;
  };
}

async function openDatabase(): Promise<InventoryTestDatabase> {
  const database = await createInventoryTestDatabase();
  databases.push(database);
  roots.push(database.root);
  return database;
}

async function seedOpeningPair(
  database: InventoryTestDatabase,
  options: SeedOptions = {},
): Promise<OpeningSeed> {
  const product = await createProduct(database.db, {
    name: options.name ?? "Globo plateado tamaño #5",
    variantAttributes: [{ name: "Color" }],
    now: 1_000,
  });
  const attribute = product.variantAttributes[0];
  if (attribute === undefined) throw new Error("Missing attribute");
  const sourceVariant = await addVariant(database.db, {
    productId: product.id,
    attributes: [{ attributeId: attribute.id, value: "Rojo" }],
    now: 1_100,
  });
  const targetVariant = options.target?.otherVariant
    ? await addVariant(database.db, {
        productId: product.id,
        attributes: [{ attributeId: attribute.id, value: "Azul" }],
        now: 1_150,
      })
    : sourceVariant;
  const source = await addPresentation(database.db, {
    variantId: sourceVariant.id,
    packagingType: options.source?.packagingType ?? "closed_packaging",
    unitsPerPresentation: options.source?.unitsPerPresentation ?? 100,
    soldOnlyComplete: options.source?.soldOnlyComplete ?? false,
    now: 1_200,
  });
  const target = await addPresentation(database.db, {
    variantId: targetVariant.id,
    packagingType: options.target?.packagingType ?? "loose_units",
    unitsPerPresentation: options.target?.unitsPerPresentation ?? 1,
    soldOnlyComplete: false,
    now: 1_300,
  });
  return { sourceId: source.id, targetId: target.id };
}

function adminApp(database: InventoryTestDatabase) {
  return createInventoryApp(database, {
    session: sessionFor("admin-1"),
    lookup: membershipFor(["administration"]),
  });
}

function jsonHeaders(key?: string) {
  return {
    "content-type": "application/json",
    ...(key === undefined ? {} : { "Idempotency-Key": key }),
  };
}

function postOpening(
  app: ReturnType<typeof createInventoryApp>,
  sourceId: string,
  key: string | undefined,
  body: unknown,
) {
  return app.request(openingPath(sourceId), {
    method: "POST",
    headers: jsonHeaders(key),
    body: JSON.stringify(body),
  });
}

async function receive(
  database: InventoryTestDatabase,
  presentationId: string,
  quantity: number,
  now = 2_000,
) {
  return recordStockMovement(database.db, {
    presentationId,
    idempotencyKey: randomUUID(),
    kind: "receipt",
    quantity,
    now,
  });
}

afterEach(async () => {
  await disposeInventoryDatabases(databases, roots);
});

describe("inventory package openings", () => {
  it("opens one of two bags into 100 loose units and links both histories to the same opening", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    await receive(database, seed.sourceId, 2);
    const app = adminApp(database);

    const response = await postOpening(app, seed.sourceId, randomUUID(), {
      targetPresentationId: seed.targetId,
      quantity: 1,
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual([
      "createdAt",
      "id",
      "packagesOpened",
      "sourcePresentationId",
      "targetPresentationId",
      "unitsAdded",
    ]);
    expect(body).toMatchObject({
      sourcePresentationId: seed.sourceId,
      targetPresentationId: seed.targetId,
      packagesOpened: 1,
      unitsAdded: 100,
    });
    expect(typeof body.id).toBe("string");
    expect(typeof body.createdAt).toBe("number");
    expect(JSON.stringify(body)).not.toContain("cost");

    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual({
      presentationId: seed.sourceId,
      onHand: 1,
      reserved: 0,
      available: 1,
    });
    await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
      presentationId: seed.targetId,
      onHand: 100,
      reserved: 0,
      available: 100,
    });

    const sourceHistory = await listInventoryMovements(database.db, seed.sourceId);
    const targetHistory = await listInventoryMovements(database.db, seed.targetId);
    expect(sourceHistory).toHaveLength(2);
    expect(targetHistory).toHaveLength(1);
    expect(sourceHistory.find((entry) => entry.kind === "receipt")?.openingId).toBeNull();
    expect(sourceHistory.find((entry) => entry.kind === "adjustment")).toMatchObject({
      presentationId: seed.sourceId,
      kind: "adjustment",
      direction: "decrease",
      quantity: 1,
      reason: "Apertura de empaque",
      openingId: body.id,
      createdAt: body.createdAt,
    });
    expect(targetHistory[0]).toMatchObject({
      presentationId: seed.targetId,
      kind: "adjustment",
      direction: "increase",
      quantity: 100,
      reason: "Apertura de empaque",
      openingId: body.id,
      createdAt: body.createdAt,
    });
  });

  it("rejects sold-only-complete and loose sources without changing stock or history", async () => {
    const database = await openDatabase();
    const app = adminApp(database);
    const cases: SeedOptions[] = [
      {
        name: "Inflador solo completo",
        source: { soldOnlyComplete: true },
      },
      {
        name: "Globo suelto",
        source: { packagingType: "loose_units", unitsPerPresentation: 5 },
      },
    ];
    for (const options of cases) {
      const seed = await seedOpeningPair(database, options);
      await receive(database, seed.sourceId, 2);
      const sourceBefore = await getPresentationStock(database.db, seed.sourceId);
      const sourceHistoryBefore = await listInventoryMovements(database.db, seed.sourceId);

      const response = await postOpening(app, seed.sourceId, randomUUID(), {
        targetPresentationId: seed.targetId,
        quantity: 1,
      });
      expect(response.status).toBe(409);
      await expect(response.json()).resolves.toEqual({
        message: "Source presentation cannot be opened",
      });
      await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual(sourceBefore);
      await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
        presentationId: seed.targetId,
        onHand: 0,
        reserved: 0,
        available: 0,
      });
      await expect(listInventoryMovements(database.db, seed.sourceId)).resolves.toEqual(
        sourceHistoryBefore,
      );
      await expect(listInventoryMovements(database.db, seed.targetId)).resolves.toEqual([]);
    }
  });

  it("rejects same presentation, other variant, non-loose and non-single-unit targets without changes", async () => {
    const database = await openDatabase();
    const app = adminApp(database);
    const cases: Array<{ options: SeedOptions; target: (seed: OpeningSeed) => string; message: string }> = [
      {
        options: { name: "Mismo destino" },
        target: (seed) => seed.sourceId,
        message: "Opening target must differ from the source presentation",
      },
      {
        options: { name: "Otra variante", target: { otherVariant: true } },
        target: (seed) => seed.targetId,
        message: "Opening target must belong to the same variant as the source presentation",
      },
      {
        options: {
          name: "Destino cerrado",
          target: { packagingType: "closed_packaging", unitsPerPresentation: 50 },
        },
        target: (seed) => seed.targetId,
        message: "Opening target must be a loose units presentation with one unit per presentation",
      },
      {
        options: {
          name: "Destino de diez",
          target: { unitsPerPresentation: 10 },
        },
        target: (seed) => seed.targetId,
        message: "Opening target must be a loose units presentation with one unit per presentation",
      },
    ];
    for (const entry of cases) {
      const seed = await seedOpeningPair(database, entry.options);
      await receive(database, seed.sourceId, 1);
      const sourceBefore = await getPresentationStock(database.db, seed.sourceId);
      const sourceHistoryBefore = await listInventoryMovements(database.db, seed.sourceId);

      const response = await postOpening(app, seed.sourceId, randomUUID(), {
        targetPresentationId: entry.target(seed),
        quantity: 1,
      });
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toEqual({ message: entry.message });
      await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual(sourceBefore);
      await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
        presentationId: seed.targetId,
        onHand: 0,
        reserved: 0,
        available: 0,
      });
      await expect(listInventoryMovements(database.db, seed.sourceId)).resolves.toEqual(
        sourceHistoryBefore,
      );
      await expect(listInventoryMovements(database.db, seed.targetId)).resolves.toEqual([]);
    }
  });

  it("rejects archived source or target presentations without changes", async () => {
    const appDatabase = await openDatabase();
    const app = adminApp(appDatabase);
    const archivedSourceSeed = await seedOpeningPair(appDatabase, {
      name: "Origen archivado",
    });
    await receive(appDatabase, archivedSourceSeed.sourceId, 2);
    await archivePresentation(appDatabase.db, {
      presentationId: archivedSourceSeed.sourceId,
      now: 9_000,
    });

    const archivedSource = await postOpening(
      app,
      archivedSourceSeed.sourceId,
      randomUUID(),
      { targetPresentationId: archivedSourceSeed.targetId, quantity: 1 },
    );
    expect(archivedSource.status).toBe(409);
    await expect(archivedSource.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });
    await expect(getPresentationStock(appDatabase.db, archivedSourceSeed.sourceId)).resolves.toEqual({
      presentationId: archivedSourceSeed.sourceId,
      onHand: 2,
      reserved: 0,
      available: 2,
    });
    await expect(getPresentationStock(appDatabase.db, archivedSourceSeed.targetId)).resolves.toEqual({
      presentationId: archivedSourceSeed.targetId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    await expect(listInventoryMovements(appDatabase.db, archivedSourceSeed.sourceId)).resolves.toHaveLength(1);
    await expect(listInventoryMovements(appDatabase.db, archivedSourceSeed.targetId)).resolves.toEqual([]);

    const archivedTargetSeed = await seedOpeningPair(appDatabase, {
      name: "Destino archivado",
    });
    await receive(appDatabase, archivedTargetSeed.sourceId, 2);
    await archivePresentation(appDatabase.db, {
      presentationId: archivedTargetSeed.targetId,
      now: 9_000,
    });

    const archivedTarget = await postOpening(
      app,
      archivedTargetSeed.sourceId,
      randomUUID(),
      { targetPresentationId: archivedTargetSeed.targetId, quantity: 1 },
    );
    expect(archivedTarget.status).toBe(409);
    await expect(archivedTarget.json()).resolves.toEqual({
      message: "Catalog presentation is archived",
    });
    await expect(getPresentationStock(appDatabase.db, archivedTargetSeed.sourceId)).resolves.toEqual({
      presentationId: archivedTargetSeed.sourceId,
      onHand: 2,
      reserved: 0,
      available: 2,
    });
    await expect(getPresentationStock(appDatabase.db, archivedTargetSeed.targetId)).resolves.toEqual({
      presentationId: archivedTargetSeed.targetId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    await expect(listInventoryMovements(appDatabase.db, archivedTargetSeed.sourceId)).resolves.toHaveLength(1);
    await expect(listInventoryMovements(appDatabase.db, archivedTargetSeed.targetId)).resolves.toEqual([]);
  });

  it("rejects opening reserved bags and leaves both stocks and histories unchanged", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    await receive(database, seed.sourceId, 2);
    await recordStockMovement(database.db, {
      presentationId: seed.sourceId,
      idempotencyKey: randomUUID(),
      kind: "reservation",
      quantity: 2,
      now: 2_100,
    });
    const sourceBefore = await getPresentationStock(database.db, seed.sourceId);
    const sourceHistoryBefore = await listInventoryMovements(database.db, seed.sourceId);
    const app = adminApp(database);

    const response = await postOpening(app, seed.sourceId, randomUUID(), {
      targetPresentationId: seed.targetId,
      quantity: 1,
    });
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({
      message: "Available stock cannot cover the package opening",
    });
    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual(sourceBefore);
    await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
      presentationId: seed.targetId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    await expect(listInventoryMovements(database.db, seed.sourceId)).resolves.toEqual(
      sourceHistoryBefore,
    );
    await expect(listInventoryMovements(database.db, seed.targetId)).resolves.toEqual([]);
  });

  it("replays the same opening and rejects keys reused across openings and movements", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    const app = adminApp(database);
    const movementKey = randomUUID();
    const receipt = await app.request(movementsPath(seed.sourceId), {
      method: "POST",
      headers: jsonHeaders(movementKey),
      body: JSON.stringify({ kind: "receipt", quantity: 2 }),
    });
    expect(receipt.status).toBe(201);

    const openingKey = randomUUID();
    const body = { targetPresentationId: seed.targetId, quantity: 1 };
    const first = await postOpening(app, seed.sourceId, openingKey, body);
    expect(first.status).toBe(201);
    const firstBody = await first.json();
    const sourceAfterFirst = await getPresentationStock(database.db, seed.sourceId);
    const sourceHistoryAfterFirst = await listInventoryMovements(database.db, seed.sourceId);
    const targetHistoryAfterFirst = await listInventoryMovements(database.db, seed.targetId);

    const replay = await postOpening(app, seed.sourceId, openingKey, body);
    expect(replay.status).toBe(201);
    await expect(replay.json()).resolves.toEqual(firstBody);
    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual(
      sourceAfterFirst,
    );
    await expect(listInventoryMovements(database.db, seed.sourceId)).resolves.toEqual(
      sourceHistoryAfterFirst,
    );
    await expect(listInventoryMovements(database.db, seed.targetId)).resolves.toEqual(
      targetHistoryAfterFirst,
    );

    const changed = await postOpening(app, seed.sourceId, openingKey, {
      targetPresentationId: seed.targetId,
      quantity: 2,
    });
    expect(changed.status).toBe(409);
    await expect(changed.json()).resolves.toEqual({
      message: "Idempotency key already used with a different request",
    });

    const openingKeyAsMovement = await app.request(movementsPath(seed.sourceId), {
      method: "POST",
      headers: jsonHeaders(openingKey),
      body: JSON.stringify({
        kind: "adjustment",
        direction: "decrease",
        quantity: 1,
        reason: "Apertura de empaque",
      }),
    });
    expect(openingKeyAsMovement.status).toBe(409);
    await expect(openingKeyAsMovement.json()).resolves.toEqual({
      message: "Idempotency key already used with a different request",
    });

    const movementKeyAsOpening = await postOpening(app, seed.sourceId, movementKey, body);
    expect(movementKeyAsOpening.status).toBe(409);
    await expect(movementKeyAsOpening.json()).resolves.toEqual({
      message: "Idempotency key already used with a different request",
    });

    await archivePresentation(database.db, {
      presentationId: seed.sourceId,
      now: 9_000,
    });
    await archivePresentation(database.db, {
      presentationId: seed.targetId,
      now: 9_000,
    });
    const replayAfterArchive = await postOpening(app, seed.sourceId, openingKey, body);
    expect(replayAfterArchive.status).toBe(201);
    await expect(replayAfterArchive.json()).resolves.toEqual(firstBody);

    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual(
      sourceAfterFirst,
    );
    await expect(listInventoryMovements(database.db, seed.sourceId)).resolves.toEqual(
      sourceHistoryAfterFirst,
    );
    await expect(listInventoryMovements(database.db, seed.targetId)).resolves.toEqual(
      targetHistoryAfterFirst,
    );
  });

  it("resolves one of two concurrent openings of the last bag", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    await receive(database, seed.sourceId, 1);
    const app = adminApp(database);
    const body = { targetPresentationId: seed.targetId, quantity: 1 };

    const responses = await Promise.all([
      postOpening(app, seed.sourceId, randomUUID(), body),
      postOpening(app, seed.sourceId, randomUUID(), body),
    ]);
    const statuses = responses.map((response) => response.status).sort();
    expect(statuses).toEqual([201, 409]);
    const accepted = responses.find((response) => response.status === 201);
    const rejected = responses.find((response) => response.status === 409);
    if (accepted === undefined || rejected === undefined) throw new Error("Missing response");
    const acceptedBody = (await accepted.json()) as Record<string, unknown>;
    expect(acceptedBody).toMatchObject({ packagesOpened: 1, unitsAdded: 100 });
    await expect(rejected.json()).resolves.toEqual({
      message: "Available stock cannot cover the package opening",
    });

    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual({
      presentationId: seed.sourceId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
      presentationId: seed.targetId,
      onHand: 100,
      reserved: 0,
      available: 100,
    });
    const sourceHistory = await listInventoryMovements(database.db, seed.sourceId);
    const targetHistory = await listInventoryMovements(database.db, seed.targetId);
    expect(sourceHistory).toHaveLength(2);
    expect(targetHistory).toHaveLength(1);
    expect(sourceHistory.find((entry) => entry.kind === "adjustment")?.openingId).toBe(
      acceptedBody.id,
    );
    expect(targetHistory[0]?.openingId).toBe(acceptedBody.id);
  });

  it("replays concurrent openings that share the same key and body once", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    await receive(database, seed.sourceId, 2);
    const app = adminApp(database);
    const key = randomUUID();
    const body = { targetPresentationId: seed.targetId, quantity: 1 };

    const responses = await Promise.all([
      postOpening(app, seed.sourceId, key, body),
      postOpening(app, seed.sourceId, key, body),
    ]);
    expect(responses.map((response) => response.status)).toEqual([201, 201]);
    const bodies = (await Promise.all(responses.map((response) => response.json()))) as Array<
      Record<string, unknown>
    >;
    expect(bodies[0]).toEqual(bodies[1]);
    expect(bodies[0]).toMatchObject({
      sourcePresentationId: seed.sourceId,
      targetPresentationId: seed.targetId,
      packagesOpened: 1,
      unitsAdded: 100,
    });

    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual({
      presentationId: seed.sourceId,
      onHand: 1,
      reserved: 0,
      available: 1,
    });
    await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
      presentationId: seed.targetId,
      onHand: 100,
      reserved: 0,
      available: 100,
    });
    const sourceHistory = await listInventoryMovements(database.db, seed.sourceId);
    const targetHistory = await listInventoryMovements(database.db, seed.targetId);
    expect(sourceHistory).toHaveLength(2);
    expect(targetHistory).toHaveLength(1);
    expect(sourceHistory.find((entry) => entry.kind === "adjustment")?.openingId).toBe(
      bodies[0]?.id,
    );
    expect(targetHistory[0]?.openingId).toBe(bodies[0]?.id);
  });

  it("opens two packages and moves exact stock on both presentations", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    await receive(database, seed.sourceId, 2);
    const app = adminApp(database);

    const response = await postOpening(app, seed.sourceId, randomUUID(), {
      targetPresentationId: seed.targetId,
      quantity: 2,
    });
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({
      sourcePresentationId: seed.sourceId,
      targetPresentationId: seed.targetId,
      packagesOpened: 2,
      unitsAdded: 200,
    });

    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual({
      presentationId: seed.sourceId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
      presentationId: seed.targetId,
      onHand: 200,
      reserved: 0,
      available: 200,
    });
    const sourceHistory = await listInventoryMovements(database.db, seed.sourceId);
    const targetHistory = await listInventoryMovements(database.db, seed.targetId);
    expect(sourceHistory.find((entry) => entry.kind === "adjustment")).toMatchObject({
      direction: "decrease",
      quantity: 2,
      reason: "Apertura de empaque",
      openingId: body.id,
    });
    expect(targetHistory).toHaveLength(1);
    expect(targetHistory[0]).toMatchObject({
      direction: "increase",
      quantity: 200,
      reason: "Apertura de empaque",
      openingId: body.id,
    });
  });

  it("requires authentication and stock:manage, a UUID key and a known presentation", async () => {
    const database = await openDatabase();
    const seed = await seedOpeningPair(database);
    await receive(database, seed.sourceId, 1);
    const body = { targetPresentationId: seed.targetId, quantity: 1 };

    const anonymous = createInventoryApp(database, { session: sessionFor(null) });
    const unauthenticated = await postOpening(anonymous, seed.sourceId, randomUUID(), body);
    expect(unauthenticated.status).toBe(401);
    await expect(unauthenticated.json()).resolves.toEqual({
      message: "Authentication required",
    });

    const sales = createInventoryApp(database, {
      session: sessionFor("sales-1"),
      lookup: membershipFor(["sales"]),
    });
    const forbidden = await postOpening(sales, seed.sourceId, randomUUID(), body);
    expect(forbidden.status).toBe(403);
    await expect(forbidden.json()).resolves.toEqual({ message: "Permission denied" });

    const admin = adminApp(database);
    const missingKey = await admin.request(openingPath(seed.sourceId), {
      method: "POST",
      headers: jsonHeaders(),
      body: JSON.stringify(body),
    });
    expect(missingKey.status).toBe(400);
    await expect(missingKey.json()).resolves.toEqual({ message: "Invalid request" });

    const invalidKey = await postOpening(admin, seed.sourceId, "not-a-uuid", body);
    expect(invalidKey.status).toBe(400);
    await expect(invalidKey.json()).resolves.toEqual({ message: "Invalid request" });

    const missingQuantity = await postOpening(admin, seed.sourceId, randomUUID(), {
      targetPresentationId: seed.targetId,
    });
    expect(missingQuantity.status).toBe(400);
    await expect(missingQuantity.json()).resolves.toEqual({ message: "Invalid request" });

    const unknownSource = await postOpening(admin, MISSING_ID, randomUUID(), body);
    expect(unknownSource.status).toBe(404);
    await expect(unknownSource.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });

    const unknownTarget = await postOpening(admin, seed.sourceId, randomUUID(), {
      targetPresentationId: MISSING_ID,
      quantity: 1,
    });
    expect(unknownTarget.status).toBe(404);
    await expect(unknownTarget.json()).resolves.toEqual({
      message: "Catalog presentation not found",
    });

    await expect(getPresentationStock(database.db, seed.sourceId)).resolves.toEqual({
      presentationId: seed.sourceId,
      onHand: 1,
      reserved: 0,
      available: 1,
    });
    await expect(getPresentationStock(database.db, seed.targetId)).resolves.toEqual({
      presentationId: seed.targetId,
      onHand: 0,
      reserved: 0,
      available: 0,
    });
    await expect(listInventoryMovements(database.db, seed.sourceId)).resolves.toHaveLength(1);
    await expect(listInventoryMovements(database.db, seed.targetId)).resolves.toEqual([]);
  });
});
