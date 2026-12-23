import { execFileSync } from "node:child_process";
import { readdir, readlink, realpath } from "node:fs/promises";

import { describe, expect, it } from "vitest";

import {
  CustomerError,
  createCustomer,
  updateCustomer,
  type CustomerErrorCode,
} from "../../../packages/db/src/customers/customers";
import {
  createCustomersTestDatabase,
  disposeCustomersDatabases,
  type CustomersTestDatabase,
} from "./helpers/customers";

const MISSING_ID = "99999999-9999-4999-8999-999999999999";
const SUCCESSFUL_TRANSACTIONS = 32;
const ROLLED_BACK_TRANSACTIONS = 16;
const MAX_OPEN_DATABASE_HANDLES = 4;
const HANDLE_MATCH_SUFFIX = "-";

let handleProbeWarmed = false;

const readWindowsHandleCount = (): number => {
  const command = `(Get-Process -Id ${process.pid}).HandleCount`;
  const args = ["-NoProfile", "-NonInteractive", "-Command", command];
  if (!handleProbeWarmed) {
    execFileSync("powershell.exe", args, { encoding: "utf8" });
    handleProbeWarmed = true;
  }
  return Number(execFileSync("powershell.exe", args, { encoding: "utf8" }).trim());
};

const countOpenDatabaseDescriptors = async (dbPath: string): Promise<number> => {
  const targetPath = await realpath(dbPath);
  if (process.platform === "linux") {
    const entries = await readdir("/proc/self/fd");
    let count = 0;
    for (const entry of entries) {
      try {
        const target = await readlink(`/proc/self/fd/${entry}`);
        if (target === targetPath || target.startsWith(`${targetPath}${HANDLE_MATCH_SUFFIX}`)) {
          count += 1;
        }
      } catch {
        continue;
      }
    }
    return count;
  }
  const output = execFileSync("lsof", ["-p", String(process.pid), "-Fn"], { encoding: "utf8" });
  return output
    .split("\n")
    .filter((line) => {
      if (!line.startsWith("n")) return false;
      const path = line.slice(1);
      return path === targetPath || path.startsWith(`${targetPath}${HANDLE_MATCH_SUFFIX}`);
    }).length;
};

const measureDatabaseHandles = async (dbPath: string): Promise<number> => {
  if (process.platform === "win32") return readWindowsHandleCount();
  return countOpenDatabaseDescriptors(dbPath);
};

const expectCustomerCode = async (
  action: Promise<unknown>,
  code: CustomerErrorCode,
): Promise<void> => {
  let caught: unknown;
  try {
    await action;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CustomerError);
  expect((caught as CustomerError).code).toBe(code);
};

const exerciseTransactions = async (
  database: CustomersTestDatabase,
  successful: number,
  rolledBack: number,
): Promise<void> => {
  for (let index = 0; index < successful; index += 1) {
    await createCustomer(database.db, {
      type: "individual",
      name: `Customer ${index}`,
      taxIdType: "consumidor_final",
      now: 1_000 + index,
    });
  }
  for (let index = 0; index < rolledBack; index += 1) {
    await expectCustomerCode(
      updateCustomer(database.db, {
        customerId: MISSING_ID,
        name: `Rollback ${index}`,
        now: 2_000 + index,
      }),
      "CUSTOMER_NOT_FOUND",
    );
  }
};

const runConnectionLifecycleTest = async (
  successful: number,
  rolledBack: number,
): Promise<void> => {
  const database = await createCustomersTestDatabase();
  try {
    const before = await measureDatabaseHandles(database.dbPath);
    await exerciseTransactions(database, successful, rolledBack);
    database.close();
    const after = await measureDatabaseHandles(database.dbPath);
    expect(after - before).toBeLessThanOrEqual(MAX_OPEN_DATABASE_HANDLES);
  } finally {
    await disposeCustomersDatabases([database], [database.root]);
  }
};

describe("database connection lifecycle", () => {
  it("releases connections after successful write transactions", async () => {
    await runConnectionLifecycleTest(SUCCESSFUL_TRANSACTIONS, 0);
  });

  it("releases connections after rolled back write transactions", async () => {
    await runConnectionLifecycleTest(0, ROLLED_BACK_TRANSACTIONS);
  });
});
