export type SessionResult = "verified" | "needs-session" | "needs-verification" | "unavailable";
export type StaffAccessResult = "member" | "needs-session" | "forbidden" | "unavailable";
export type SessionUser = {
  id: string;
  email: string;
  name: string | null;
};
export type SessionState = {
  result: SessionResult;
  user: SessionUser | null;
};
export type StaffRole = "administration" | "sales" | "fulfillment";
export type StaffProfile = {
  userId: string;
  roles: StaffRole[];
  capabilities: string[];
};
export type StaffProfileResult =
  | { status: "member"; profile: StaffProfile }
  | { status: "needs-session" }
  | { status: "forbidden" }
  | { status: "unavailable" };
export type SignInOutcome =
  | "verified"
  | "unverified"
  | "sign-out-failed"
  | "invalid-credentials"
  | "rate-limited"
  | "unavailable";

function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "::1" ||
    normalized === "[::1]" ||
    normalized.startsWith("127.") ||
    normalized.endsWith(".localhost")
  );
}

export function resolveApiBase(): string | null {
  const configured = process.env.NEXT_PUBLIC_SERVER_URL?.trim();
  const isProduction = process.env.NODE_ENV === "production";
  if (!configured) {
    return isProduction ? null : "http://localhost:3000";
  }
  try {
    const url = new URL(configured);
    if (url.username || url.password || url.search || url.hash || url.pathname !== "/") {
      return null;
    }
    if (url.protocol !== "https:" && (isProduction || url.protocol !== "http:")) {
      return null;
    }
    if (isProduction && isLoopbackHostname(url.hostname)) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const STAFF_ROLES: StaffRole[] = ["administration", "sales", "fulfillment"];
const REQUEST_TIMEOUT_MS = 5_000;

export const API_BASE = resolveApiBase();

type TimedResponse = {
  status: number;
  text: () => Promise<string>;
  close: () => void;
};

export async function openTimedRequest(url: string, init: RequestInit): Promise<TimedResponse> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  const clear = () => {
    clearTimeout(timer);
  };
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    return {
      status: response.status,
      text: async () => {
        try {
          return await response.text();
        } finally {
          clear();
        }
      },
      close: () => {
        clear();
        if (response.body) {
          void response.body.cancel().catch(() => {});
        }
      },
    };
  } catch (error) {
    clear();
    throw error;
  }
}

function parseJsonOrNull(body: string): unknown {
  try {
    return JSON.parse(body);
  } catch {
    return null;
  }
}

export async function loadSessionState(base: string): Promise<SessionState> {
  try {
    const response = await openTimedRequest(`${base}/api/auth/get-session`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) {
      response.close();
      return { result: "needs-session", user: null };
    }
    if (response.status !== 200) {
      response.close();
      return { result: "unavailable", user: null };
    }
    const data: unknown = JSON.parse(await response.text());
    if (data === null) {
      return { result: "needs-session", user: null };
    }
    if (!isRecord(data) || !isRecord(data.user)) {
      return { result: "unavailable", user: null };
    }
    if (data.user.emailVerified !== true) {
      return { result: "needs-verification", user: null };
    }
    if (typeof data.user.id !== "string" || typeof data.user.email !== "string") {
      return { result: "verified", user: null };
    }
    const name = typeof data.user.name === "string" ? data.user.name : null;
    return {
      result: "verified",
      user: { id: data.user.id, email: data.user.email, name },
    };
  } catch {
    return { result: "unavailable", user: null };
  }
}

export async function loadSession(base: string): Promise<SessionResult> {
  const { result } = await loadSessionState(base);
  return result;
}

export async function loadStaffProfile(base: string): Promise<StaffProfileResult> {
  try {
    const response = await openTimedRequest(`${base}/api/staff/me`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) {
      response.close();
      return { status: "needs-session" };
    }
    if (response.status === 403) {
      response.close();
      return { status: "forbidden" };
    }
    if (response.status !== 200) {
      response.close();
      return { status: "unavailable" };
    }
    const data: unknown = JSON.parse(await response.text());
    if (!isRecord(data) || typeof data.userId !== "string" || !Array.isArray(data.roles)) {
      return { status: "unavailable" };
    }
    const roles = data.roles.filter((role): role is StaffRole =>
      typeof role === "string" && STAFF_ROLES.some((allowed) => allowed === role),
    );
    if (roles.length !== data.roles.length) {
      return { status: "unavailable" };
    }
    let capabilities: string[] = [];
    const rawCapabilities: unknown = data.capabilities;
    if (rawCapabilities !== undefined) {
      if (
        !Array.isArray(rawCapabilities) ||
        !rawCapabilities.every((capability): capability is string => typeof capability === "string")
      ) {
        return { status: "unavailable" };
      }
      capabilities = rawCapabilities;
    }
    return {
      status: "member",
      profile: { userId: data.userId, roles, capabilities },
    };
  } catch {
    return { status: "unavailable" };
  }
}

export async function checkStaffAccess(base: string): Promise<StaffAccessResult> {
  const result = await loadStaffProfile(base);
  return result.status;
}

export async function signOut(base: string): Promise<boolean> {
  try {
    const response = await openTimedRequest(`${base}/api/auth/sign-out`, {
      method: "POST",
      credentials: "include",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    const status = response.status;
    response.close();
    return status === 200 || status === 401;
  } catch {
    return false;
  }
}

export async function signInWithEmail(
  base: string,
  email: string,
  password: string,
): Promise<SignInOutcome> {
  try {
    const response = await openTimedRequest(`${base}/api/auth/sign-in/email`, {
      method: "POST",
      credentials: "include",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 200) {
      const payload: unknown = parseJsonOrNull(await response.text());
      if (!isRecord(payload) || !isRecord(payload.user) || typeof payload.user.id !== "string") {
        return "unavailable";
      }
      if (payload.user.emailVerified === true) {
        return "verified";
      }
      const signedOut = await signOut(base);
      return signedOut ? "unverified" : "sign-out-failed";
    }
    const status = response.status;
    response.close();
    if (status === 403) {
      return "unverified";
    }
    if (status === 400 || status === 401) {
      return "invalid-credentials";
    }
    if (status === 429) {
      return "rate-limited";
    }
    return "unavailable";
  } catch {
    return "unavailable";
  }
}
