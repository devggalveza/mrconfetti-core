import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import dotenv from "dotenv";

const ROOT = resolve(import.meta.dir, "..");
const SERVER_DIR = resolve(ROOT, "apps/server");
const WEB_DIR = resolve(ROOT, "apps/web");
const MANAGER_DIR = resolve(ROOT, "apps/manager");
const SETUP_SCRIPT = resolve(ROOT, "packages/auth/src/local-admin.ts");
const SERVER_ENV_PATH = resolve(SERVER_DIR, ".env.admin.local");
const WEB_ENV_PATH = resolve(WEB_DIR, ".env.admin.local");
const MANAGER_ENV_PATH = resolve(MANAGER_DIR, ".env.admin.local");
const SERVER_PORT = 3100;
const WEB_PORT = 3101;
const MANAGER_PORT = 3102;

const readEnvFile = (path: string): Record<string, string> =>
  dotenv.parse(readFileSync(path));

const setup = Bun.spawnSync({
  cmd: [process.execPath, "run", SETUP_SCRIPT],
  cwd: ROOT,
  stdout: "inherit",
  stderr: "inherit",
});
if (setup.exitCode !== 0) {
  process.exit(setup.exitCode ?? 1);
}

const baseEnv: Record<string, string | undefined> = { ...process.env };
const serverEnv = { ...baseEnv, ...readEnvFile(SERVER_ENV_PATH), PORT: String(SERVER_PORT) };
const webEnv = { ...baseEnv, ...readEnvFile(WEB_ENV_PATH) };
const managerEnv = { ...baseEnv, ...readEnvFile(MANAGER_ENV_PATH) };

console.log("");
console.log("Local admin services:");
console.log(`  Server:  http://localhost:${SERVER_PORT}`);
console.log(`  Web:     http://localhost:${WEB_PORT}`);
console.log(`  Manager: http://localhost:${MANAGER_PORT}`);
console.log("");

const spawnService = (
  dir: string,
  script: string,
  env: Record<string, string | undefined>,
) =>
  Bun.spawn({
    cmd: [process.execPath, "run", "--cwd", dir, script],
    cwd: dir,
    env,
    stdout: "inherit",
    stderr: "inherit",
    stdin: "inherit",
  });

const children = [
  spawnService(SERVER_DIR, "dev:admin", serverEnv),
  spawnService(WEB_DIR, "dev:admin", webEnv),
  spawnService(MANAGER_DIR, "dev:admin", managerEnv),
];

let shuttingDown = false;
const shutdown = (code: number): void => {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  for (const child of children) {
    child.kill();
  }
  process.exit(code);
};

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

for (const child of children) {
  void child.exited.then((code) => {
    if (!shuttingDown) {
      console.error(`A local admin service exited with code ${code}.`);
      shutdown(code === 0 ? 1 : code);
    }
  });
}

await Promise.all(children.map((child) => child.exited));
