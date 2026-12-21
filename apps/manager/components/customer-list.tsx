"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { buttonVariants } from "@/components/ui/button";
import {
  customerTaxIdLabel,
  customerTypeLabel,
  listCustomers,
  type CustomerListResponse,
} from "@/lib/customers-api";
import { ListCustomersQuerySchema } from "@/lib/customers-contracts";
import { API_BASE } from "@/lib/server-api";

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "invalid" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; customers: CustomerListResponse };

type ListRequest = {
  query: string;
  includeArchived: boolean;
  nonce: number;
};

export function CustomerList() {
  const router = useRouter();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("customers:manage");
  const [queryInput, setQueryInput] = useState("");
  const [includeArchivedInput, setIncludeArchivedInput] = useState(false);
  const [request, setRequest] = useState<ListRequest>({
    query: "",
    includeArchived: false,
    nonce: 0,
  });
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${request.query}|${request.includeArchived}|${request.nonce}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    const parsedQuery = ListCustomersQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
    });
    if (!parsedQuery.success) {
      setState({ phase: "invalid" });
      return;
    }
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setState({ phase: "loading" });
    void listCustomers(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
    }).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({ phase: "ready", customers: result.data });
        return;
      }
      if (result.failure.kind === "unauthenticated") {
        router.replace("/login");
        return;
      }
      if (result.failure.kind === "forbidden") {
        setState({ phase: "denied" });
        return;
      }
      if (result.failure.kind === "invalid") {
        setState({ phase: "invalid" });
        return;
      }
      if (result.failure.kind === "not-found") {
        setState({ phase: "not-found" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [request, router]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequest((current) => ({
      query: queryInput.trim(),
      includeArchived: includeArchivedInput,
      nonce: current.nonce + 1,
    }));
  }

  function handleClear() {
    setQueryInput("");
    setIncludeArchivedInput(false);
    setRequest((current) => ({
      query: "",
      includeArchived: false,
      nonce: current.nonce + 1,
    }));
  }

  function handleRetry() {
    setState({ phase: "loading" });
    setRequest((current) => ({
      query: current.query,
      includeArchived: current.includeArchived,
      nonce: current.nonce + 1,
    }));
  }

  const filtered = request.query.length > 0 || request.includeArchived;

  return (
    <section aria-labelledby="customers-title" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="customers-title" className="text-2xl font-semibold tracking-tight">
          Clientes
        </h1>
        {canManage ? (
          <Link href="/clientes/nuevo" className={buttonVariants({ size: "sm" })}>
            Nuevo cliente
          </Link>
        ) : null}
      </div>

      <form
        aria-label="Filtrar clientes"
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 text-card-foreground"
        onSubmit={handleSearch}
      >
        <div className="min-w-56 flex-1 space-y-2">
          <label htmlFor="customer-search" className="text-sm font-medium">
            Buscar clientes
          </label>
          <input
            id="customer-search"
            name="query"
            type="search"
            autoComplete="off"
            value={queryInput}
            onChange={(event) => setQueryInput(event.target.value)}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </div>
        <div className="flex items-center gap-2 pb-2">
          <input
            id="customer-include-archived"
            name="includeArchived"
            type="checkbox"
            checked={includeArchivedInput}
            onChange={(event) => setIncludeArchivedInput(event.target.checked)}
            className="size-4 rounded border border-input accent-primary"
          />
          <label htmlFor="customer-include-archived" className="text-sm font-medium">
            Incluir archivados
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            Buscar
          </button>
          <button
            type="button"
            className={buttonVariants({ variant: "ghost", size: "sm" })}
            onClick={handleClear}
          >
            Limpiar
          </button>
        </div>
      </form>

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando clientes…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar los clientes." />
      ) : null}

      {state.phase === "invalid" ? (
        <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
      ) : null}

      {state.phase === "not-found" ? (
        <p
          role="status"
          className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
        >
          No encontramos el listado de clientes.
        </p>
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar los clientes. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && state.customers.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {filtered
            ? "No encontramos clientes con esos criterios."
            : "Todavía no hay clientes registrados."}
        </p>
      ) : null}

      {state.phase === "ready" && state.customers.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          {state.customers.map((customer) => (
            <li
              key={customer.id}
              className="flex flex-wrap items-start justify-between gap-3 px-4 py-4"
            >
              <div className="min-w-0 space-y-1">
                <Link
                  href={`/clientes/${customer.id}`}
                  className="font-medium underline-offset-4 hover:underline"
                >
                  {customer.name}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {customerTypeLabel(customer.type)} · {customerTaxIdLabel(customer)}
                  {customer.phone ? ` · ${customer.phone}` : ""}
                </p>
              </div>
              {customer.archivedAt !== null ? (
                <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                  Archivado
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
