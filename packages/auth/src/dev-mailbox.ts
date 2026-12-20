import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { chmod, lstat, mkdir, open } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const DEFAULT_DEV_MAILBOX_DIRECTORY = resolve(
  fileURLToPath(new URL("../.dev-mailbox/", import.meta.url)),
);
const DEV_MAILBOX_OPT_IN = "AUTH_DEV_MAILBOX";
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const PRIVATE_FILE_MODE = 0o600;
const PRIVATE_DIRECTORY_MODE = 0o700;

export type DevMailboxEnvironment = Record<string, string | undefined>;

export interface VerificationEmailData {
  user: { id: string; email: string; name?: string | null };
  url: string;
  token: string;
}

export type DevMailboxSender = (data: VerificationEmailData, request?: Request) => Promise<void>;

export interface DevMailboxOptions {
  env?: DevMailboxEnvironment;
  baseUrl: string;
  trustedOrigins: readonly string[];
  mailboxDir?: string;
}

const isLoopbackUrl = (value: string): boolean => {
  try {
    const url = new URL(value);
    const protocolAllowed = url.protocol === "http:" || url.protocol === "https:";
    return protocolAllowed && url.username === "" && url.password === "" && LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
};

const isDevMailboxEnabled = (options: DevMailboxOptions): boolean => {
  const env = options.env ?? process.env;
  return (
    env[DEV_MAILBOX_OPT_IN] === "true" &&
    env.NODE_ENV === "development" &&
    isLoopbackUrl(options.baseUrl) &&
    options.trustedOrigins.length > 0 &&
    options.trustedOrigins.every(isLoopbackUrl)
  );
};

const ensurePrivateDirectory = async (directory: string): Promise<void> => {
  await mkdir(directory, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
  const stats = await lstat(directory);
  if (stats.isSymbolicLink() || !stats.isDirectory()) {
    throw new Error("Dev mailbox path must be a real directory");
  }
  if (process.platform !== "win32") await chmod(directory, PRIVATE_DIRECTORY_MODE);
};

const writeEntry = async (directory: string, data: VerificationEmailData): Promise<void> => {
  await ensurePrivateDirectory(directory);
  const filePath = join(directory, `${randomBytes(16).toString("hex")}.json`);
  const flags = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | (constants.O_NOFOLLOW ?? 0);
  const handle = await open(filePath, flags, PRIVATE_FILE_MODE);
  try {
    const entry = { to: data.user.email, url: data.url, token: data.token, createdAt: new Date().toISOString() };
    await handle.writeFile(JSON.stringify(entry, null, 2));
  } finally {
    await handle.close();
  }
};

export const createDevMailboxSender = (options: DevMailboxOptions): DevMailboxSender | undefined => {
  if (!isDevMailboxEnabled(options)) return undefined;
  const directory = resolve(options.mailboxDir ?? DEFAULT_DEV_MAILBOX_DIRECTORY);
  return async (data) => {
    await writeEntry(directory, data);
  };
};
