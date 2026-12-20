export type SessionResult = "verified" | "needs-session" | "needs-verification" | "unavailable";
export type StaffAccessResult = "member" | "needs-session" | "forbidden" | "unavailable";
export type SignInOutcome =
  | "verified"
  | "unverified"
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

export const API_BASE = resolveApiBase();

export async function loadSession(base: string): Promise<SessionResult> {
  try {
    const response = await fetch(`${base}/api/auth/get-session`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) {
      return "needs-session";
    }
    if (response.status !== 200) {
      return "unavailable";
    }
    const data: unknown = await response.json();
    if (data === null) {
      return "needs-session";
    }
    if (!isRecord(data) || !isRecord(data.user)) {
      return "unavailable";
    }
    return data.user.emailVerified === true ? "verified" : "needs-verification";
  } catch {
    return "unavailable";
  }
}

export async function checkStaffAccess(base: string): Promise<StaffAccessResult> {
  try {
    const response = await fetch(`${base}/api/staff/me`, {
      method: "GET",
      credentials: "include",
      cache: "no-store",
      redirect: "error",
    });
    if (response.status === 401) {
      return "needs-session";
    }
    if (response.status === 403) {
      return "forbidden";
    }
    if (response.status !== 200) {
      return "unavailable";
    }
    const data: unknown = await response.json();
    if (!isRecord(data) || typeof data.userId !== "string" || !Array.isArray(data.roles)) {
      return "unavailable";
    }
    return "member";
  } catch {
    return "unavailable";
  }
}

export async function signOut(base: string): Promise<boolean> {
  try {
    const response = await fetch(`${base}/api/auth/sign-out`, {
      method: "POST",
      credentials: "include",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    return response.status === 200;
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
    const response = await fetch(`${base}/api/auth/sign-in/email`, {
      method: "POST",
      credentials: "include",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (response.status === 200) {
      const payload: unknown = await response.json().catch(() => null);
      if (!isRecord(payload) || !isRecord(payload.user) || typeof payload.user.id !== "string") {
        return "unavailable";
      }
      if (payload.user.emailVerified === true) {
        return "verified";
      }
      await signOut(base);
      return "unverified";
    }
    if (response.status === 403) {
      return "unverified";
    }
    if (response.status === 400 || response.status === 401) {
      return "invalid-credentials";
    }
    if (response.status === 429) {
      return "rate-limited";
    }
    return "unavailable";
  } catch {
    return "unavailable";
  }
}
