"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { API_BASE, checkStaffAccess, loadSession } from "@/lib/server-api";

type AccessState = "checking" | "granted";

export function ManagerAccessGuard({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<AccessState>("checking");
  const startedRef = useRef(false);

  useEffect(() => {
    if (startedRef.current) {
      return;
    }
    startedRef.current = true;
    if (!API_BASE) {
      router.replace("/login");
      return;
    }
    async function resolveAccess(base: string) {
      const session = await loadSession(base);
      if (session !== "verified") {
        router.replace("/login");
        return;
      }
      const access = await checkStaffAccess(base);
      if (access === "member") {
        setState("granted");
        return;
      }
      if (access === "needs-session") {
        router.replace("/login");
        return;
      }
      router.replace("/sin-acceso");
    }
    void resolveAccess(API_BASE);
  }, [router]);

  if (state !== "granted") {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Verificando acceso…
        </p>
      </main>
    );
  }

  return <>{children}</>;
}
