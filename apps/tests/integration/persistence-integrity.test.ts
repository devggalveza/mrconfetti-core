import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

function createSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE parent (
      id INTEGER PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      amount_minor INTEGER NOT NULL CHECK (amount_minor >= 0),
      status TEXT NOT NULL CHECK (status IN ('active', 'archived'))
    );

    CREATE TABLE child (
      id INTEGER PRIMARY KEY,
      parent_id INTEGER NOT NULL REFERENCES parent(id) ON DELETE RESTRICT,
      label TEXT NOT NULL UNIQUE
    );
  `);
}

function seedParent(db: DatabaseSync): void {
  db.prepare(
    "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
  ).run(1, "alpha", 100, "active");
}

function rowCount(db: DatabaseSync, table: "parent" | "child"): number {
  const row = db.prepare(`SELECT COUNT(*) AS total FROM ${table}`).get();
  return Number(row?.total ?? 0);
}

function foreignKeysEnabled(db: DatabaseSync): boolean {
  const row = db.prepare("PRAGMA foreign_keys").get();
  return Number(row?.foreign_keys) === 1;
}

function writeAtomically(db: DatabaseSync, writes: () => void): void {
  db.exec("BEGIN");
  try {
    writes();
    db.exec("COMMIT");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function expectFailure(action: () => void): void {
  let failed = false;
  try {
    action();
  } catch {
    failed = true;
  }
  expect(failed).toBe(true);
}

describe("relational persistence conventions", () => {
  let db: DatabaseSync;

  beforeEach(() => {
    db = new DatabaseSync(":memory:");
    db.exec("PRAGMA foreign_keys = ON");
    createSchema(db);
  });

  afterEach(() => {
    db.close();
  });

  it("enables foreign key enforcement explicitly", () => {
    expect(foreignKeysEnabled(db)).toBe(true);
  });

  it("rejects orphan children with missing parents", () => {
    expectFailure(() => {
      db.prepare("INSERT INTO child (id, parent_id, label) VALUES (?, ?, ?)").run(
        10,
        999,
        "orphan",
      );
    });

    expect(rowCount(db, "child")).toBe(0);
  });

  it("blocks deleting a referenced parent while allowing deletion after child removal", () => {
    seedParent(db);
    db.prepare("INSERT INTO child (id, parent_id, label) VALUES (?, ?, ?)").run(
      10,
      1,
      "linked",
    );

    expectFailure(() => {
      db.prepare("DELETE FROM parent WHERE id = ?").run(1);
    });
    expect(rowCount(db, "parent")).toBe(1);
    expect(rowCount(db, "child")).toBe(1);

    db.prepare("DELETE FROM child WHERE id = ?").run(10);
    db.prepare("DELETE FROM parent WHERE id = ?").run(1);
    expect(rowCount(db, "parent")).toBe(0);
  });

  it("rejects duplicate unique values and accepts distinct ones", () => {
    seedParent(db);

    expectFailure(() => {
      db.prepare(
        "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
      ).run(2, "alpha", 200, "archived");
    });
    expect(rowCount(db, "parent")).toBe(1);

    db.prepare(
      "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
    ).run(2, "beta", 0, "archived");
    expect(rowCount(db, "parent")).toBe(2);
  });

  it("rejects rows violating check constraints", () => {
    expectFailure(() => {
      db.prepare(
        "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
      ).run(1, "negative", -1, "active");
    });
    expect(rowCount(db, "parent")).toBe(0);

    expectFailure(() => {
      db.prepare(
        "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
      ).run(1, "unknown-status", 0, "deleted");
    });
    expect(rowCount(db, "parent")).toBe(0);

    seedParent(db);
    expect(rowCount(db, "parent")).toBe(1);
  });

  it("rolls back every write in a failed transaction", () => {
    seedParent(db);

    expectFailure(() => {
      writeAtomically(db, () => {
        db.prepare(
          "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
        ).run(2, "beta", 500, "active");
        db.prepare("INSERT INTO child (id, parent_id, label) VALUES (?, ?, ?)").run(
          10,
          999,
          "orphan",
        );
      });
    });

    expect(rowCount(db, "parent")).toBe(1);
    expect(rowCount(db, "child")).toBe(0);
  });

  it("commits every write in a successful transaction", () => {
    writeAtomically(db, () => {
      db.prepare(
        "INSERT INTO parent (id, code, amount_minor, status) VALUES (?, ?, ?, ?)",
      ).run(1, "alpha", 250, "active");
      db.prepare("INSERT INTO child (id, parent_id, label) VALUES (?, ?, ?)").run(
        10,
        1,
        "linked",
      );
    });

    expect(rowCount(db, "parent")).toBe(1);
    expect(rowCount(db, "child")).toBe(1);
    const child = db.prepare("SELECT parent_id, label FROM child WHERE id = ?").get(10);
    expect(child).toEqual({ parent_id: 1, label: "linked" });
  });
});
