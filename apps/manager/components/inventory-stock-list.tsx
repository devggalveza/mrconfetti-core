"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { useStaffProfile } from "@/components/manager-access-guard";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatQuetzales, presentationCost } from "@/lib/catalog-api";
import {
  getInventoryStock,
  loadInventoryOverview,
  packagingTypeLabel,
  variantLabel,
  type InventoryStockEntry,
} from "@/lib/inventory-api";
import { API_BASE } from "@/lib/server-api";

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; entries: InventoryStockEntry[] };

export function InventoryStockList() {
  const router = useRouter();
  const profile = useStaffProfile();
  const canReadCosts = profile.capabilities.includes("costs:read");
  const canManage = profile.capabilities.includes("stock:manage");
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const [pendingRows, setPendingRows] = useState<Record<string, boolean>>({});
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef(-1);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (startedRef.current === attempt) {
      return;
    }
    startedRef.current = attempt;
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setPendingRows({});
    const isCurrent = () => requestIdRef.current === requestId;
    void loadInventoryOverview(API_BASE, {
      isCurrent,
      onCatalog: (entries) => {
        if (!isCurrent()) {
          return;
        }
        setState({ phase: "ready", entries });
      },
      onStock: (entry) => {
        if (!isCurrent()) {
          return;
        }
        setState((current) =>
          current.phase === "ready"
            ? {
                phase: "ready",
                entries: current.entries.map((item) =>
                  item.presentation.id === entry.presentation.id ? entry : item,
                ),
              }
            : current,
        );
      },
    }).then((result) => {
      if (!isCurrent()) {
        return;
      }
      if (result.ok) {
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
      if (result.failure.kind === "not-found") {
        setState({ phase: "not-found" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [attempt, router]);

  function handleRetry() {
    setState({ phase: "loading" });
    setAttempt((value) => value + 1);
  }

  async function retryRow(presentationId: string) {
    if (!API_BASE) {
      return;
    }
    const listRequestId = requestIdRef.current;
    setPendingRows((current) => ({ ...current, [presentationId]: true }));
    const result = await getInventoryStock(API_BASE, presentationId);
    setPendingRows((current) => {
      const next = { ...current };
      delete next[presentationId];
      return next;
    });
    if (requestIdRef.current !== listRequestId) {
      return;
    }
    if (!result.ok && result.failure.kind === "unauthenticated") {
      router.replace("/login");
      return;
    }
    if (!result.ok && result.failure.kind === "forbidden") {
      setState({ phase: "denied" });
      return;
    }
    setState((current) =>
      current.phase === "ready"
        ? {
            phase: "ready",
            entries: current.entries.map((entry) =>
              entry.presentation.id === presentationId ? { ...entry, stock: result } : entry,
            ),
          }
        : current,
    );
  }

  return (
    <section aria-labelledby="inventory-title" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="inventory-title" className="text-2xl font-semibold tracking-tight">
          Inventario
        </h1>
      </div>

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando inventario…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar el inventario." />
      ) : null}

      {state.phase === "not-found" ? (
        <p
          role="status"
          className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
        >
          No encontramos una presentación del inventario.
        </p>
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el inventario. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && state.entries.length === 0 ? (
        <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Todavía no hay presentaciones para consultar stock.
        </p>
      ) : null}

      {state.phase === "ready" && state.entries.length > 0 ? (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card text-card-foreground">
          {state.entries.map(({ product, variant, presentation, stock }) => {
            const cost = presentationCost(presentation, canReadCosts);
            const retrying = pendingRows[presentation.id] === true;
            return (
              <li
                key={presentation.id}
                className="flex flex-wrap items-start justify-between gap-4 px-4 py-4"
              >
                <div className="min-w-0 space-y-1">
                  <Link
                    href={`/inventario/${presentation.id}`}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {product.name}
                  </Link>
                  <p className="text-sm text-muted-foreground">
                    {variantLabel(variant)} · {packagingTypeLabel(presentation.packagingType)} ·{" "}
                    {presentation.unitsPerPresentation} unidades
                  </p>
                  {cost !== undefined ? (
                    <p className="text-sm text-muted-foreground">
                      {cost === null ? "Sin costo" : `Costo: ${formatQuetzales(cost)}`}
                    </p>
                  ) : null}
                  {stock === null ? (
                    <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
                      Cargando stock…
                    </p>
                  ) : stock.ok ? (
                    <p className="text-sm">
                      Existencia: {stock.data.onHand} · Reservado: {stock.data.reserved} ·
                      Disponible: {stock.data.available}
                    </p>
                  ) : (
                    <div className="space-y-2">
                      <p className="text-sm text-destructive">
                        {stock.failure.kind === "not-found"
                          ? "Esta presentación ya no existe."
                          : "No pudimos consultar el stock de esta presentación."}
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={retrying}
                        onClick={() => {
                          void retryRow(presentation.id);
                        }}
                      >
                        Reintentar
                      </Button>
                    </div>
                  )}
                </div>
                {canManage ? (
                  <Link
                    href={`/inventario/${presentation.id}`}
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
    </section>
  );
}
