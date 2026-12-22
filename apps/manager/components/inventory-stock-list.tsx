"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { buttonVariants } from "@/components/ui/button";
import {
  listInventoryStock,
  packagingTypeLabel,
  variantLabel,
  type InventoryStockResponse,
} from "@/lib/inventory-api";
import { ListInventoryQuerySchema } from "@/lib/inventory-contracts";
import { API_BASE } from "@/lib/server-api";

const PAGE_LIMIT = 20;

type ListRequest = {
  query: string;
  includeArchived: boolean;
  nonce: number;
};

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "invalid" }
  | { phase: "error" }
  | { phase: "ready"; rows: InventoryStockResponse[]; end: boolean };

type LoadMoreState = "idle" | "pending" | "failed";

export function InventoryStockList() {
  const router = useRouter();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("stock:manage");
  const [queryInput, setQueryInput] = useState("");
  const [includeArchivedInput, setIncludeArchivedInput] = useState(false);
  const [request, setRequest] = useState<ListRequest>({
    query: "",
    includeArchived: false,
    nonce: 0,
  });
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const [loadMoreState, setLoadMoreState] = useState<LoadMoreState>("idle");
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${request.query}|${request.includeArchived}|${request.nonce}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    const parsedQuery = ListInventoryQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
      limit: PAGE_LIMIT,
    });
    if (!parsedQuery.success) {
      requestIdRef.current += 1;
      setLoadMoreState("idle");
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
    setLoadMoreState("idle");
    void listInventoryStock(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
      limit: parsedQuery.data.limit,
    }).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({
          phase: "ready",
          rows: result.data,
          end: result.data.length < PAGE_LIMIT,
        });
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
      setState({ phase: "error" });
    });
  }, [request, router]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setRequest((current) => ({
      query: queryInput.trim(),
      includeArchived: includeArchivedInput,
      nonce: current.nonce + 1,
    }));
  }

  function handleClear() {
    setQueryInput("");
    setIncludeArchivedInput(false);
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setRequest((current) => ({
      query: "",
      includeArchived: false,
      nonce: current.nonce + 1,
    }));
  }

  function handleRetry() {
    setState({ phase: "loading" });
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setRequest((current) => ({
      query: current.query,
      includeArchived: current.includeArchived,
      nonce: current.nonce + 1,
    }));
  }

  async function handleLoadMore() {
    if (
      !API_BASE ||
      state.phase !== "ready" ||
      state.end ||
      loadMoreState === "pending"
    ) {
      return;
    }
    const lastRow = state.rows[state.rows.length - 1];
    if (!lastRow) {
      return;
    }
    const parsedQuery = ListInventoryQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
      limit: PAGE_LIMIT,
      after: lastRow.presentationId,
    });
    if (!parsedQuery.success) {
      setLoadMoreState("idle");
      return;
    }
    const requestId = requestIdRef.current;
    setLoadMoreState("pending");
    const result = await listInventoryStock(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
      limit: parsedQuery.data.limit,
      after: parsedQuery.data.after,
    });
    if (requestIdRef.current !== requestId) {
      return;
    }
    if (result.ok) {
      setState((current) =>
        current.phase === "ready"
          ? {
              phase: "ready",
              rows: [...current.rows, ...result.data],
              end: result.data.length < PAGE_LIMIT,
            }
          : current,
      );
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (result.failure.kind === "forbidden") {
      setState({ phase: "denied" });
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "invalid") {
      setState({ phase: "invalid" });
      setLoadMoreState("idle");
      return;
    }
    setLoadMoreState("failed");
  }

  const filtered = request.query.length > 0 || request.includeArchived;

  return (
    <section aria-labelledby="inventory-title" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="inventory-title" className="text-2xl font-semibold tracking-tight">
          Inventario
        </h1>
      </div>

      <form
        aria-label="Filtrar inventario"
        className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 text-card-foreground"
        onSubmit={handleSearch}
      >
        <div className="min-w-56 flex-1 space-y-2">
          <label htmlFor="inventory-search" className="text-sm font-medium">
            Buscar productos
          </label>
          <input
            id="inventory-search"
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
            id="inventory-include-archived"
            name="includeArchived"
            type="checkbox"
            checked={includeArchivedInput}
            onChange={(event) => setIncludeArchivedInput(event.target.checked)}
            className="size-4 rounded border border-input accent-primary"
          />
          <label htmlFor="inventory-include-archived" className="text-sm font-medium">
            Mostrar archivados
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
          Cargando inventario…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar el inventario." />
      ) : null}

      {state.phase === "invalid" ? (
        <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el inventario. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && state.rows.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          {filtered
            ? "No encontramos presentaciones con esos criterios."
            : "Todavía no hay presentaciones para consultar stock."}
        </p>
      ) : null}

      {state.phase === "ready" && state.rows.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          {state.rows.map((row) => {
            const archived =
              row.archivedAt !== null ||
              row.variantArchivedAt !== null ||
              row.productArchivedAt !== null;
            return (
              <li
                key={row.presentationId}
                className="flex flex-wrap items-start justify-between gap-4 px-4 py-4"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/inventario/${row.presentationId}`}
                      className="font-medium underline-offset-4 hover:underline"
                    >
                      {row.productName}
                    </Link>
                    {archived ? (
                      <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                        Archivado
                      </span>
                    ) : null}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {variantLabel(row)} · {packagingTypeLabel(row.packagingType)} ·{" "}
                    {row.unitsPerPresentation} unidades
                  </p>
                  <p className="text-sm">
                    Existencia: {row.onHand} · Reservado: {row.reserved} · Disponible:{" "}
                    {row.available}
                  </p>
                </div>
                {canManage && !archived ? (
                  <Link
                    href={`/inventario/${row.presentationId}`}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Registrar movimiento
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      {state.phase === "ready" && state.rows.length > 0 && !state.end ? (
        loadMoreState === "failed" ? (
          <CatalogRetry
            message="No pudimos cargar más presentaciones. Intentá nuevamente."
            onRetry={() => {
              void handleLoadMore();
            }}
          />
        ) : (
          <div className="flex justify-center">
            <button
              type="button"
              className={buttonVariants({ variant: "outline", size: "sm" })}
              disabled={loadMoreState === "pending"}
              onClick={() => {
                void handleLoadMore();
              }}
            >
              {loadMoreState === "pending" ? "Cargando más…" : "Cargar más"}
            </button>
          </div>
        )
      ) : null}
    </section>
  );
}
