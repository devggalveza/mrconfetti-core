"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { InventoryMovementForm } from "@/components/inventory-movement-form";
import { useStaffProfile } from "@/components/manager-access-guard";
import { formatQuetzales, presentationCost } from "@/lib/catalog-api";
import {
  getInventoryStock,
  loadInventoryPresentation,
  packagingTypeLabel,
  variantLabel,
  type InventoryPresentationContext,
  type InventoryStockResponse,
} from "@/lib/inventory-api";
import { API_BASE } from "@/lib/server-api";

type DetailState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | {
      phase: "ready";
      stock: InventoryStockResponse;
      context: InventoryPresentationContext | null;
    };

type RefreshState = "idle" | "pending" | "failed";

export function InventoryPresentationDetail({ presentationId }: { presentationId: string }) {
  const router = useRouter();
  const profile = useStaffProfile();
  const canReadCosts = profile.capabilities.includes("costs:read");
  const canManage = profile.capabilities.includes("stock:manage");
  const [state, setState] = useState<DetailState>({ phase: "loading" });
  const [refreshState, setRefreshState] = useState<RefreshState>("idle");
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef(-1);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (startedRef.current === attempt) {
      return;
    }
    startedRef.current = attempt;
    setRefreshState("idle");
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    void loadInventoryPresentation(API_BASE, presentationId).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({
          phase: "ready",
          stock: result.data.stock,
          context: result.data.context,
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
      if (result.failure.kind === "not-found") {
        setState({ phase: "not-found" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [attempt, presentationId, router]);

  function reloadStock() {
    if (!API_BASE) {
      setRefreshState("failed");
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setRefreshState("pending");
    void getInventoryStock(API_BASE, presentationId).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState((current) =>
          current.phase === "ready" ? { ...current, stock: result.data } : current,
        );
        setRefreshState("idle");
        return;
      }
      if (result.failure.kind === "unauthenticated") {
        router.replace("/login");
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
      setRefreshState("failed");
    });
  }

  function handleRetry() {
    setState({ phase: "loading" });
    setAttempt((value) => value + 1);
  }

  function handleNotFound() {
    setState({ phase: "not-found" });
    setRefreshState("idle");
  }

  const context = state.phase === "ready" ? state.context : null;
  const cost = context ? presentationCost(context.presentation, canReadCosts) : undefined;

  return (
    <section aria-labelledby="inventory-presentation-title" className="space-y-6">
      <Link
        href="/inventario"
        className="text-sm text-muted-foreground underline-offset-4 hover:underline"
      >
        Volver al inventario
      </Link>

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando stock…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar el stock de esta presentación." />
      ) : null}

      {state.phase === "not-found" ? (
        <p
          role="status"
          className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
        >
          No encontramos la presentación solicitada.
        </p>
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el stock. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && refreshState === "pending" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Actualizando el stock…
        </p>
      ) : null}

      {state.phase === "ready" && refreshState === "failed" ? (
        <CatalogRetry
          message="El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente."
          onRetry={reloadStock}
        />
      ) : null}

      {state.phase === "ready" ? (
        <>
          <div>
            <h1 id="inventory-presentation-title" className="text-2xl font-semibold tracking-tight">
              {context ? context.productName : "Stock de la presentación"}
            </h1>
            {context ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {variantLabel(context.variant)} ·{" "}
                {packagingTypeLabel(context.presentation.packagingType)} ·{" "}
                {context.presentation.unitsPerPresentation} unidades
              </p>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">Presentación {presentationId}</p>
            )}
            {cost !== undefined ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {cost === null ? "Sin costo" : `Costo: ${formatQuetzales(cost)}`}
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border bg-card p-4 text-card-foreground">
            <h2 className="font-semibold">Stock</h2>
            <p className="mt-2 text-sm">
              Existencia: {state.stock.onHand} · Reservado: {state.stock.reserved} · Disponible:{" "}
              {state.stock.available}
            </p>
          </div>
          {canManage ? (
            <InventoryMovementForm
              presentationId={presentationId}
              onRecorded={reloadStock}
              onNotFound={handleNotFound}
            />
          ) : null}
        </>
      ) : null}
    </section>
  );
}
