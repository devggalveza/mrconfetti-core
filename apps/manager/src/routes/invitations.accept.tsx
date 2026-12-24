import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { API_BASE, isRecord, loadSession } from "@/lib/server-api";
import { pageTitle } from "@/lib/page-title";

type Stage =
  | "loading"
  | "invalid-link"
  | "session-unavailable"
  | "needs-session"
  | "needs-verification"
  | "ready"
  | "submitting"
  | "accepted"
  | "accept-rejected"
  | "accept-unavailable";

const MESSAGES: Record<Stage, string> = {
  loading: "Estamos comprobando tu invitación…",
  "invalid-link": "El enlace de invitación no es válido o está incompleto.",
  "session-unavailable": "El servicio no está disponible en este momento. Intentá nuevamente más tarde.",
  "needs-session": "Necesitás iniciar sesión con una cuenta para aceptar la invitación.",
  "needs-verification": "Verificá tu correo electrónico antes de aceptar la invitación.",
  ready: "Tu sesión está verificada. Confirmá para aceptar la invitación.",
  submitting: "Estamos aceptando tu invitación…",
  accepted: "Invitación aceptada. Ya podés usar tu cuenta.",
  "accept-rejected": "No se pudo aceptar la invitación. Es posible que haya vencido o ya se haya utilizado.",
  "accept-unavailable": "No pudimos conectar con el servicio. Intentá nuevamente.",
};

export const Route = createFileRoute("/invitations/accept")({
  head: () => pageTitle("Aceptar invitación"),
  component: AcceptInvitationPage,
});

function AcceptInvitationPage() {
  const [stage, setStage] = useState<Stage>("loading");
  const [token, setToken] = useState<string | null>(null);
  const bootstrappedRef = useRef(false);
  const submittingRef = useRef(false);

  useEffect(() => {
    if (bootstrappedRef.current) {
      return;
    }
    bootstrappedRef.current = true;
    const { hash, pathname, search } = window.location;
    if (hash) {
      window.history.replaceState(null, "", `${pathname}${search}`);
    }
    const match = /^#token=([A-Za-z0-9_-]{43})$/.exec(hash);
    const candidate = match?.[1] ?? null;
    if (!candidate) {
      setStage("invalid-link");
      return;
    }
    setToken(candidate);
    if (!API_BASE) {
      setStage("session-unavailable");
      return;
    }
    void loadSession(API_BASE).then((result) => {
      if (result === "verified") {
        setStage("ready");
      } else if (result === "needs-session") {
        setStage("needs-session");
      } else if (result === "needs-verification") {
        setStage("needs-verification");
      } else {
        setStage("session-unavailable");
      }
    });
  }, []);

  async function handleAccept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!token || !API_BASE || submittingRef.current) {
      return;
    }
    submittingRef.current = true;
    setStage("submitting");
    let accepted = false;
    try {
      const response = await fetch(`${API_BASE}/api/staff/invitations/accept`, {
        method: "POST",
        credentials: "include",
        redirect: "error",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      if (response.status === 200) {
        const payload: unknown = await response.json().catch(() => null);
        accepted = isRecord(payload) && payload.accepted === true;
        setStage(accepted ? "accepted" : "accept-rejected");
      } else if (response.status === 401) {
        setStage("needs-session");
      } else if (response.status === 429 || response.status >= 500) {
        setStage("accept-unavailable");
      } else {
        setStage("accept-rejected");
      }
    } catch {
      setStage("accept-unavailable");
    } finally {
      if (!accepted) {
        submittingRef.current = false;
      }
    }
  }

  const showButton = stage === "ready" || stage === "submitting";
  const busy = stage === "loading" || stage === "submitting";

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground sm:py-16">
      <section
        aria-labelledby="accept-invitation-title"
        aria-busy={busy}
        className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8"
      >
        <p className="text-sm font-medium text-muted-foreground">MrConfetti Manager</p>
        <PageHeader
          className="mt-2"
          title="Aceptar invitación"
          titleId="accept-invitation-title"
          description="Confirmá tu invitación al equipo del Manager."
          breadcrumb={[{ label: "Aceptar invitación" }]}
        />
        <p role="status" aria-live="polite" className="mt-4 text-base leading-7 text-muted-foreground">
          {MESSAGES[stage]}
        </p>
        {showButton ? (
          <form className="mt-6" onSubmit={handleAccept}>
            <Button type="submit" size="lg" className="min-h-11 w-full" disabled={stage === "submitting"}>
              {stage === "submitting" ? "Aceptando…" : "Aceptar invitación"}
            </Button>
          </form>
        ) : null}
      </section>
    </main>
  );
}
