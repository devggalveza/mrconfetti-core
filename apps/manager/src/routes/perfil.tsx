import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AccessError } from "@/components/access-error";
import { ManagerAuthenticated } from "@/components/manager-authenticated";
import { PageHeader } from "@/components/page-header";
import {
  API_BASE,
  loadSessionState,
  loadStaffProfile,
  type SessionUser,
  type StaffProfile,
  type StaffRole,
} from "@/lib/server-api";
import { pageTitle } from "@/lib/page-title";

const ROLE_LABELS: Record<StaffRole, string> = {
  administration: "Administración",
  sales: "Atención y ventas",
  fulfillment: "Preparación y despacho",
};

type ProfileState =
  | { phase: "loading" }
  | { phase: "error" }
  | { phase: "ready"; user: SessionUser; profile: StaffProfile };

export const Route = createFileRoute("/perfil")({
  head: () => pageTitle("Mi perfil"),
  component: ProfilePage,
});

function ProfilePage() {
  return (
    <ManagerAuthenticated>
      <ProfileContent />
    </ManagerAuthenticated>
  );
}

function ProfileContent() {
  const navigate = useNavigate();
  const [state, setState] = useState<ProfileState>({ phase: "loading" });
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
    async function resolveProfile(base: string) {
      const [session, staff] = await Promise.all([
        loadSessionState(base),
        loadStaffProfile(base),
      ]);
      if (session.result !== "verified" || !session.user) {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (staff.status === "member") {
        setState({ phase: "ready", user: session.user, profile: staff.profile });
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
    void resolveProfile(API_BASE);
  }, [attempt, navigate]);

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
      <section aria-labelledby="profile-title" className="space-y-4">
        <PageHeader
          title="Mi perfil"
          titleId="profile-title"
          description="Consultá tus datos de cuenta y perfiles asignados."
          breadcrumb={[{ label: "Inicio", to: "/" }, { label: "Mi perfil", to: "/perfil" }]}
        />
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando tu perfil…
        </p>
      </section>
    );
  }

  const { user, profile } = state;

  return (
    <section aria-labelledby="profile-title" className="space-y-6">
      <PageHeader
        title="Mi perfil"
        titleId="profile-title"
        description="Consultá tus datos de cuenta y perfiles asignados."
        breadcrumb={[{ label: "Inicio", to: "/" }, { label: "Mi perfil", to: "/perfil" }]}
      />
      <dl className="space-y-3 rounded-xl border bg-card p-6 text-sm text-card-foreground">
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
      <div>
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
    </section>
  );
}
