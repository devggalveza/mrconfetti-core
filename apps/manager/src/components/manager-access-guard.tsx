import { useNavigate } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AccessError } from "@/components/access-error";
import {
  API_BASE,
  loadSession,
  loadStaffProfile,
  type StaffProfile,
} from "@/lib/server-api";

type AccessState =
  | { phase: "checking" }
  | { phase: "granted"; profile: StaffProfile }
  | { phase: "error" };

const StaffProfileContext = createContext<StaffProfile | null>(null);

export function useStaffProfile(): StaffProfile {
  const profile = useContext(StaffProfileContext);
  if (profile === null) {
    throw new Error("Staff profile is not available");
  }
  return profile;
}

export function ManagerAccessGuard({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [state, setState] = useState<AccessState>({ phase: "checking" });
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef(-1);

  useEffect(() => {
    if (startedRef.current === attempt) {
      return;
    }
    startedRef.current = attempt;
    if (!API_BASE) {
      void navigate({ to: "/login", replace: true });
      return;
    }
    async function resolveAccess(base: string) {
      const session = await loadSession(base);
      if (session !== "verified") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      const staff = await loadStaffProfile(base);
      if (staff.status === "member") {
        setState({ phase: "granted", profile: staff.profile });
        return;
      }
      if (staff.status === "needs-session") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (staff.status === "forbidden") {
        void navigate({ to: "/sin-acceso", replace: true });
        return;
      }
      setState({ phase: "error" });
    }
    void resolveAccess(API_BASE);
  }, [attempt, navigate]);

  function handleRetry() {
    setState({ phase: "checking" });
    setAttempt((value) => value + 1);
  }

  if (state.phase === "error") {
    return (
      <AccessError
        message="No pudimos verificar tu acceso. Intentá nuevamente."
        onRetry={handleRetry}
      />
    );
  }

  if (state.phase !== "granted") {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Verificando acceso…
        </p>
      </main>
    );
  }

  return (
    <StaffProfileContext.Provider value={state.profile}>{children}</StaffProfileContext.Provider>
  );
}
