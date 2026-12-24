import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { CustomerAddresses } from "@/components/customer-addresses";
import { CustomerArchiveAction } from "@/components/customer-archive-action";
import { CustomerEditForm } from "@/components/customer-edit-form";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import {
  customerTaxIdLabel,
  customerTypeLabel,
  getCustomer,
  type CustomerDetailResponse,
} from "@/lib/customers-api";
import { API_BASE } from "@/lib/server-api";

type DetailState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; customer: CustomerDetailResponse };

type RefreshState = "idle" | "pending" | "failed";

export function CustomerDetail({ customerId }: { customerId: string }) {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("customers:manage");
  const [state, setState] = useState<DetailState>({ phase: "loading" });
  const [refreshState, setRefreshState] = useState<RefreshState>("idle");
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${customerId}:${attempt}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    setRefreshState("idle");
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setState({ phase: "loading" });
    void getCustomer(API_BASE, customerId).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({ phase: "ready", customer: result.data });
        return;
      }
      if (result.failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (result.failure.kind === "forbidden") {
        setState({ phase: "denied" });
        return;
      }
      if (result.failure.kind === "not-found") {
        setState({ phase: "not-found" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [attempt, customerId, navigate]);

  function reloadCustomer(showPending: boolean) {
    if (!API_BASE) {
      if (showPending) {
        setRefreshState("failed");
      }
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    if (showPending) {
      setRefreshState("pending");
    }
    void getCustomer(API_BASE, customerId).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({ phase: "ready", customer: result.data });
        setRefreshState("idle");
        return;
      }
      if (result.failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (result.failure.kind === "forbidden") {
        setState({ phase: "denied" });
        setRefreshState("idle");
        return;
      }
      if (result.failure.kind === "not-found") {
        setState({ phase: "not-found" });
        setRefreshState("idle");
        return;
      }
      setRefreshState(showPending ? "failed" : "idle");
    });
  }

  function handleChanged() {
    reloadCustomer(true);
  }

  function handleRetry() {
    setState({ phase: "loading" });
    setAttempt((value) => value + 1);
  }

  function handleNotFound() {
    setState({ phase: "not-found" });
    setRefreshState("idle");
  }

  const customer = state.phase === "ready" ? state.customer : null;
  const title = customer ? customer.name : "Cliente";

  return (
    <section aria-labelledby="customer-title" className="space-y-6">
      <PageHeader
        title={title}
        titleId="customer-title"
        description="Consultá y editá los datos y direcciones del cliente."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Clientes", to: "/clientes" },
          { label: title },
        ]}
        badge={
          customer && customer.archivedAt !== null ? (
            <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
              Archivado
            </span>
          ) : undefined
        }
      />

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando cliente…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar este cliente." />
      ) : null}

      {state.phase === "not-found" ? (
        <p
          role="status"
          className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
        >
          No encontramos el cliente solicitado.
        </p>
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el cliente. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && refreshState === "pending" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Actualizando el cliente…
        </p>
      ) : null}

      {state.phase === "ready" && refreshState === "failed" ? (
        <CatalogRetry
          message="El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente."
          onRetry={() => reloadCustomer(true)}
        />
      ) : null}

      {state.phase === "ready" ? (
        <>
          {state.customer.archivedAt !== null ? (
            <p
              role="status"
              className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
            >
              Este cliente está archivado y es de solo lectura.
            </p>
          ) : null}

          <dl className="grid gap-3 rounded-xl border bg-card p-4 text-sm text-card-foreground sm:grid-cols-3">
            <div>
              <dt className="text-muted-foreground">Tipo de cliente</dt>
              <dd className="mt-1 font-medium">{customerTypeLabel(state.customer.type)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Identificación</dt>
              <dd className="mt-1 font-medium">{customerTaxIdLabel(state.customer)}</dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Teléfono</dt>
              <dd className="mt-1 font-medium">{state.customer.phone ?? "Sin teléfono"}</dd>
            </div>
          </dl>

          {canManage ? (
            <>
              {state.customer.archivedAt === null ? (
                <CustomerEditForm
                  key={state.customer.id}
                  customer={state.customer}
                  onSaved={handleChanged}
                  onNotFound={handleNotFound}
                  disabled={refreshState !== "idle"}
                />
              ) : null}
              <CustomerArchiveAction
                customerId={state.customer.id}
                archived={state.customer.archivedAt !== null}
                onChanged={handleChanged}
                onNotFound={handleNotFound}
                disabled={refreshState !== "idle"}
              />
            </>
          ) : null}

          <CustomerAddresses
            customerId={state.customer.id}
            addresses={state.customer.addresses}
            editable={state.customer.archivedAt === null && canManage}
            disabled={refreshState !== "idle"}
            onChanged={handleChanged}
            onNotFound={handleNotFound}
          />
        </>
      ) : null}
    </section>
  );
}
