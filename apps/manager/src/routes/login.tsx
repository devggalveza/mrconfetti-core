import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, type FormEvent } from "react";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { API_BASE, signInWithEmail, type SignInOutcome } from "@/lib/server-api";
import { pageTitle } from "@/lib/page-title";

const MESSAGES: Record<Exclude<SignInOutcome, "verified">, string> = {
  unverified: "Verificá tu correo electrónico antes de ingresar.",
  "sign-out-failed": "No pudimos cerrar la sesión de la cuenta sin verificar. Intentá nuevamente.",
  "invalid-credentials": "Correo o contraseña incorrectos.",
  "rate-limited": "Demasiados intentos. Esperá unos minutos e intentá nuevamente.",
  unavailable: "No pudimos conectar con el servicio. Intentá nuevamente.",
};

export const Route = createFileRoute("/login")({
  head: () => pageTitle("Iniciar sesión"),
  component: LoginPage,
});

function LoginPage() {
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || !mounted) {
      return;
    }
    setMessage(null);
    if (!API_BASE) {
      setMessage(MESSAGES.unavailable);
      return;
    }
    setSubmitting(true);
    const outcome = await signInWithEmail(API_BASE, email.trim(), password);
    if (outcome === "verified") {
      void navigate({ to: "/", replace: true });
      return;
    }
    setSubmitting(false);
    setMessage(MESSAGES[outcome]);
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-10 text-foreground sm:py-16">
      <section
        aria-labelledby="login-title"
        className="w-full max-w-md rounded-2xl border bg-card p-6 text-card-foreground shadow-sm sm:p-8"
      >
        <p className="text-sm font-medium text-muted-foreground">MrConfetti Manager</p>
        <PageHeader
          className="mt-2"
          title="Iniciar sesión"
          titleId="login-title"
          description="Ingresá con tu cuenta del personal para acceder al Manager."
          breadcrumb={[{ label: "Iniciar sesión" }]}
        />
        <form className="mt-6 space-y-5" onSubmit={handleSubmit}>
          <div>
            <label htmlFor="email" className="text-sm font-medium">
              Correo electrónico
            </label>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              required
              disabled={!mounted}
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          <div>
            <label htmlFor="password" className="text-sm font-medium">
              Contraseña
            </label>
            <input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
              required
              disabled={!mounted}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-2 h-11 w-full rounded-lg border border-input bg-card px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            />
          </div>
          {message ? (
            <p role="status" aria-live="polite" className="text-sm text-destructive">
              {message}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="min-h-11 w-full" disabled={submitting || !mounted}>
            {submitting ? "Ingresando…" : "Iniciar sesión"}
          </Button>
        </form>
      </section>
    </main>
  );
}
