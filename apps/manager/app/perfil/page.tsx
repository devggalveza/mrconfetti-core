"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { AccessError } from "@/components/access-error";
import { LogoutButton } from "@/components/logout-button";
import { ManagerAccessGuard } from "@/components/manager-access-guard";
import { buttonVariants } from "@/components/ui/button";
import {
  API_BASE,
  loadSessionState,
  loadStaffProfile,
  type SessionUser,
  type StaffProfile,
  type StaffRole,
} from "@/lib/server-api";

const ROLE_LABELS: Record<StaffRole, string> = {
  administration: "Administración",
  sales: "Atención y ventas",
  fulfillment: "Preparación y despacho",
};

type ProfileState =
  | { phase: "loading" }
  | { phase: "error" }
  | { phase: "ready"; user: SessionUser; profile: StaffProfile };

export default function ProfilePage() {
  return (
    <ManagerAccessGuard>
      <ProfileContent />
    </ManagerAccessGuard>
  );
}

function ProfileContent() {
  const router = useRouter();
  const [state, setState] = useState<ProfileState>({ phase: "loading" });
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef(-1);

  useEffect(() => {
    if (startedRef.current === attempt) {
      return;
    }
    startedRef.current = attempt;
    if (!API_BASE) {
      router.replace("/login");
      return;
    }
    async function resolveProfile(base: string) {
      const [session, staff] = await Promise.all([
        loadSessionState(base),
        loadStaffProfile(base),
      ]);
      if (session.result !== "verified" || !session.user) {
        router.replace("/login");
        return;
      }
      if (staff.status === "member") {
        setState({ phase: "ready", user: session.user, profile: staff.profile });
        return;
      }
      if (staff.status === "needs-session") {
        router.replace("/login");
        return;
      }
      if (staff.status === "forbidden") {
        router.replace("/sin-acceso");
        return;
      }
      setState({ phase: "error" });
    }
    void resolveProfile(API_BASE);
  }, [attempt, router]);

  function handleRetry() {
    setState({ phase: "loading" });
    setAttempt((value) => value + 1);
  }

  if (state.phase === "error") {
    return (
      <AccessError
        message="No pudimos cargar tu perfil. Intentá nuevamente."
        onRetry={handleRetry}
      />
    );
  }

  if (state.phase !== "ready") {
    return (
      <main className="grid min-h-screen place-items-center bg-background px-4 text-foreground">
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando tu perfil…
        </p>
      </main>
    );
  }

  const { user, profile } = state;

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground sm:py-16">
      <section
        aria-labelledby="profile-title"
        className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8"
      >
        <p className="text-sm font-medium text-muted-foreground">MrConfetti Manager</p>
        <h1 id="profile-title" className="mt-2 text-2xl font-semibold tracking-tight sm:text-3xl">
          Mi perfil
        </h1>
        <dl className="mt-6 space-y-3 text-sm">
          {user.name ? (
            <div>
              <dt className="font-medium text-muted-foreground">Nombre</dt>
              <dd className="mt-1 text-base">{user.name}</dd>
            </div>
          ) : null}
          <div>
            <dt className="font-medium text-muted-foreground">Correo electrónico</dt>
            <dd className="mt-1 text-base">{user.email}</dd>
          </div>
          <div>
            <dt className="font-medium text-muted-foreground">Identificador</dt>
            <dd className="mt-1 break-all text-base">{profile.userId}</dd>
          </div>
        </dl>
        <div className="mt-6">
          <h2 className="text-base font-semibold">Perfiles asignados</h2>
          {profile.roles.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Sin perfiles asignados.</p>
          ) : (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-base">
              {profile.roles.map((role) => (
                <li key={role}>{ROLE_LABELS[role]}</li>
              ))}
            </ul>
          )}
        </div>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link href="/" className={buttonVariants({ variant: "outline", size: "lg" })}>
            Volver al inicio
          </Link>
          <LogoutButton />
        </div>
      </section>
    </main>
  );
}
