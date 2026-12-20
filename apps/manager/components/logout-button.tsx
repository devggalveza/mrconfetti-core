"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { API_BASE, signOut } from "@/lib/server-api";

export function LogoutButton() {
  const router = useRouter();
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  async function handleLogout() {
    if (busy || !mounted) {
      return;
    }
    if (!API_BASE) {
      setFailed(true);
      return;
    }
    setBusy(true);
    setFailed(false);
    const signedOut = await signOut(API_BASE);
    if (signedOut) {
      router.replace("/login");
      return;
    }
    setBusy(false);
    setFailed(true);
  }

  return (
    <div className="space-y-2">
      <Button
        type="button"
        variant="outline"
        size="lg"
        className="min-h-11"
        onClick={handleLogout}
        disabled={busy || !mounted}
      >
        {busy ? "Cerrando sesión…" : "Cerrar sesión"}
      </Button>
      {failed ? (
        <p role="status" aria-live="polite" className="text-sm text-destructive">
          No pudimos cerrar la sesión. Intentá nuevamente.
        </p>
      ) : null}
    </div>
  );
}
