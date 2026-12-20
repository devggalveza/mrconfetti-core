import { mkdir, mkdtemp, readdir, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  DEFAULT_DEV_MAILBOX_DIRECTORY,
  createDevMailboxSender,
  type DevMailboxOptions,
  type DevMailboxSender,
  type VerificationEmailData,
} from "../../../packages/auth/src/dev-mailbox";
import { auth } from "../../../packages/auth/src/index";

const roots: string[] = [];
const developmentEnv = { NODE_ENV: "development", AUTH_DEV_MAILBOX: "true" };

const createTempRoot = async (): Promise<string> => {
  const root = await mkdtemp(join(tmpdir(), "dev-mailbox-"));
  roots.push(root);
  return root;
};

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const createFixtureSender = (overrides: Partial<DevMailboxOptions> = {}): DevMailboxSender | undefined =>
  createDevMailboxSender({
    env: developmentEnv,
    baseUrl: "http://localhost:3000",
    trustedOrigins: ["http://localhost:3001"],
    ...overrides,
  });

const syntheticEmail: VerificationEmailData = {
  user: { id: "synthetic-user", email: "synthetic@example.test", name: "Synthetic Person" },
  url: "http://localhost:3000/api/auth/verify-email?token=synthetic-token",
  token: "synthetic-token",
};

describe("dev mailbox gating", () => {
  it("requires explicit opt-in", () => {
    expect(createFixtureSender({ env: { NODE_ENV: "development" } })).toBeUndefined();
    expect(createFixtureSender({ env: { NODE_ENV: "development", AUTH_DEV_MAILBOX: "false" } })).toBeUndefined();
    expect(createFixtureSender({ env: { NODE_ENV: "development", AUTH_DEV_MAILBOX: "1" } })).toBeUndefined();
  });

  it.each([
    ["production", { NODE_ENV: "production", AUTH_DEV_MAILBOX: "true" }],
    ["test", { NODE_ENV: "test", AUTH_DEV_MAILBOX: "true" }],
    ["missing NODE_ENV", { AUTH_DEV_MAILBOX: "true" }],
  ])("stays disabled outside explicit development: %s", (_label, env) => {
    expect(createFixtureSender({ env })).toBeUndefined();
  });

  it.each([
    ["non-loopback trusted origin", { trustedOrigins: ["https://example.test"] }],
    ["mixed loopback and external origins", { trustedOrigins: ["http://localhost:3001", "https://example.test"] }],
    ["non-loopback base url", { baseUrl: "https://auth.example.test" }],
    ["malformed base url", { baseUrl: "not-a-url" }],
    ["empty trusted origins", { trustedOrigins: [] }],
    ["loopback with credentials", { baseUrl: "http://person:secret@localhost:3000" }],
  ])("stays disabled for %s", (_label, overrides) => {
    expect(createFixtureSender(overrides)).toBeUndefined();
  });

  it("enables only with explicit development opt-in and loopback urls", () => {
    expect(createFixtureSender()).toBeTypeOf("function");
    expect(
      createFixtureSender({ baseUrl: "http://127.0.0.1:3000", trustedOrigins: ["http://[::1]:3001"] }),
    ).toBeTypeOf("function");
  });
});

describe("dev mailbox storage", () => {
  it("uses a project-local default directory name", () => {
    expect(basename(DEFAULT_DEV_MAILBOX_DIRECTORY)).toBe(".dev-mailbox");
  });

  it("delivers a synthetic verification email as a private randomly named file", async () => {
    const root = await createTempRoot();
    const mailboxDir = join(root, "mailbox");
    const sender = createFixtureSender({ mailboxDir });
    expect(sender).toBeTypeOf("function");
    if (!sender) return;

    await sender(syntheticEmail, new Request("http://localhost:3000/api/auth/send-verification-email"));
    await sender(syntheticEmail);
    const entries = await readdir(mailboxDir);
    expect(entries).toHaveLength(2);
    expect(new Set(entries).size).toBe(2);
    for (const name of entries) {
      expect(name).toMatch(/^[0-9a-f]{32}\.json$/);
      expect(name).not.toContain("synthetic");
      expect(name).not.toContain("example");
      expect(name).not.toContain("token");
    }

    const stored = JSON.parse(await readFile(join(mailboxDir, entries[0] ?? ""), "utf8")) as {
      to: string;
      url: string;
      token: string;
      createdAt: string;
    };
    expect(stored.to).toBe(syntheticEmail.user.email);
    expect(stored.url).toBe(syntheticEmail.url);
    expect(stored.token).toBe(syntheticEmail.token);
    expect(Number.isNaN(Date.parse(stored.createdAt))).toBe(false);
    if (process.platform !== "win32") {
      expect((await stat(mailboxDir)).mode & 0o077).toBe(0);
      expect((await stat(join(mailboxDir, entries[0] ?? ""))).mode & 0o077).toBe(0);
    }
  });

  it("rejects a symbolic-link mailbox directory without writing through it", async () => {
    const root = await createTempRoot();
    const target = join(root, "target");
    const mailboxDir = join(root, "mailbox");
    await mkdir(target);
    try {
      await symlink(target, mailboxDir, process.platform === "win32" ? "junction" : "dir");
    } catch {
      return;
    }
    const sender = createFixtureSender({ mailboxDir });
    expect(sender).toBeTypeOf("function");
    if (!sender) return;

    await expect(sender(syntheticEmail)).rejects.toThrow();
    await expect(readdir(target)).resolves.toEqual([]);
  });

  it("rejects a mailbox path that is an existing regular file", async () => {
    const root = await createTempRoot();
    const filePath = join(root, "mailbox");
    await writeFile(filePath, "not a directory");
    const sender = createFixtureSender({ mailboxDir: filePath });
    expect(sender).toBeTypeOf("function");
    if (!sender) return;

    await expect(sender(syntheticEmail)).rejects.toThrow();
  });
});

describe("auth integration", () => {
  it("preserves email and password sign-in without requiring verification", () => {
    expect(auth.options.emailAndPassword?.enabled).toBe(true);
    expect(Object.hasOwn(auth.options.emailAndPassword ?? {}, "requireEmailVerification")).toBe(false);
  });
});
