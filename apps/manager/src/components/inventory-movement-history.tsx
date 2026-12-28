import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { buttonVariants } from "@/components/ui/button";
import {
  listInventoryMovements,
  type InventoryMovementHistoryEntry,
} from "@/lib/inventory-api";
import { ListInventoryMovementsQuerySchema } from "@/lib/inventory-contracts";
import { API_BASE } from "@/lib/server-api";

const PAGE_LIMIT = 20;

type HistoryState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; entries: InventoryMovementHistoryEntry[]; end: boolean };

type LoadMoreState = "idle" | "pending" | "failed";

function movementKindLabel(entry: InventoryMovementHistoryEntry): string {
  if (entry.openingId !== null) {
    return "Apertura de empaque";
  }
  if (entry.kind === "receipt") {
    return "Recepción";
  }
  if (entry.kind === "adjustment") {
    return "Ajuste";
  }
  if (entry.kind === "reservation") {
    return "Reserva";
  }
  return "Liberación de reserva";
}

function movementQuantityLabel(entry: InventoryMovementHistoryEntry): string {
  if (entry.openingId !== null) {
    return entry.direction === "decrease" ? `-${entry.quantity}` : `+${entry.quantity}`;
  }
  if (entry.kind === "receipt") {
    return `+${entry.quantity}`;
  }
  if (entry.kind === "adjustment") {
    return entry.direction === "decrease" ? `-${entry.quantity}` : `+${entry.quantity}`;
  }
  if (entry.kind === "reservation") {
    return `Reservado +${entry.quantity}`;
  }
  return `Reservado -${entry.quantity}`;
}

function formatMovementDate(createdAt: number): string {
  return new Intl.DateTimeFormat("es-GT", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(createdAt));
}

export function InventoryMovementHistory({
  presentationId,
  refreshKey,
}: {
  presentationId: string;
  refreshKey: number;
}) {
  const navigate = useNavigate();
  const [state, setState] = useState<HistoryState>({ phase: "loading" });
  const [loadMoreState, setLoadMoreState] = useState<LoadMoreState>("idle");
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${presentationId}|${refreshKey}|${attempt}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setState({ phase: "loading" });
    setLoadMoreState("idle");
    void listInventoryMovements(API_BASE, presentationId, { limit: PAGE_LIMIT }).then(
      (result) => {
        if (requestIdRef.current !== requestId) {
          return;
        }
        if (result.ok) {
          setState({
            phase: "ready",
            entries: result.data,
            end: result.data.length < PAGE_LIMIT,
          });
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
      },
    );
  }, [attempt, presentationId, refreshKey, navigate]);

  function handleRetry() {
    setState({ phase: "loading" });
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setAttempt((value) => value + 1);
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
    const lastEntry = state.entries[state.entries.length - 1];
    if (!lastEntry) {
      return;
    }
    const parsedQuery = ListInventoryMovementsQuerySchema.safeParse({
      limit: PAGE_LIMIT,
      after: lastEntry.id,
    });
    if (!parsedQuery.success) {
      setLoadMoreState("idle");
      return;
    }
    const requestId = requestIdRef.current;
    setLoadMoreState("pending");
    const result = await listInventoryMovements(API_BASE, presentationId, {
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
              entries: [...current.entries, ...result.data],
              end: result.data.length < PAGE_LIMIT,
            }
          : current,
      );
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setState({ phase: "denied" });
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "not-found") {
      setState({ phase: "not-found" });
      setLoadMoreState("idle");
      return;
    }
    setLoadMoreState("failed");
  }

  return (
    <section
      aria-labelledby="movement-history-title"
      className="space-y-3 rounded-xl border bg-card p-4 text-card-foreground"
    >
      <h2 id="movement-history-title" className="font-semibold">
        Historial de movimientos
      </h2>

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando movimientos…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar los movimientos de esta presentación." />
      ) : null}

      {state.phase === "not-found" ? (
        <p role="status" className="text-sm text-muted-foreground">
          No encontramos la presentación solicitada.
        </p>
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar los movimientos. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && state.entries.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Todavía no hay movimientos registrados para esta presentación.
        </p>
      ) : null}

      {state.phase === "ready" && state.entries.length > 0 ? (
        <ol className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          {state.entries.map((entry) => {
            const kindLabel = movementKindLabel(entry);
            const hideReason = entry.openingId !== null && entry.reason === kindLabel;
            return (
              <li
                key={entry.id}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-medium">{kindLabel}</p>
                  {hideReason ? null : (
                    <p className="text-sm text-muted-foreground">
                      Motivo: {entry.reason ?? "Sin motivo"}
                    </p>
                  )}
                </div>
                <div className="space-y-1 text-left sm:text-right">
                  <p className="text-sm font-medium">{movementQuantityLabel(entry)}</p>
                  <time
                    dateTime={new Date(entry.createdAt).toISOString()}
                    className="text-sm text-muted-foreground"
                  >
                    {formatMovementDate(entry.createdAt)}
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      ) : null}

      {state.phase === "ready" && state.entries.length > 0 && !state.end ? (
        loadMoreState === "failed" ? (
          <CatalogRetry
            message="No pudimos cargar más movimientos. Intentá nuevamente."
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
