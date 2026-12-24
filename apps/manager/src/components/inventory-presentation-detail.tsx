import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { InventoryMovementForm } from "@/components/inventory-movement-form";
import { InventoryMovementHistory } from "@/components/inventory-movement-history";
import { InventoryAvailableQuantity } from "@/components/inventory-quantity";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { formatQuetzales, getCatalogProduct, presentationCost } from "@/lib/catalog-api";
import {
  getInventoryStock,
  variantLabel,
  type InventoryStockResponse,
} from "@/lib/inventory-api";
import { packagingSummary } from "@/lib/inventory-quantity";
import { API_BASE } from "@/lib/server-api";

type StockState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; stock: InventoryStockResponse };

type RefreshState = "idle" | "pending" | "failed";

export function InventoryPresentationDetail({ presentationId }: { presentationId: string }) {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canReadCosts = profile.capabilities.includes("costs:read");
  const canReadCatalog = profile.capabilities.includes("catalog:read");
  const canManage = profile.capabilities.includes("stock:manage");
  const [stockState, setStockState] = useState<StockState>({ phase: "loading" });
  const [cost, setCost] = useState<number | null | undefined>(undefined);
  const [refreshState, setRefreshState] = useState<RefreshState>("idle");
  const [attempt, setAttempt] = useState(0);
  const [historyNonce, setHistoryNonce] = useState(0);
  const startedRef = useRef<string | null>(null);
  const stockRequestIdRef = useRef(0);
  const costRequestIdRef = useRef(0);

  async function loadCost(productId: string, requestId: number) {
    if (!API_BASE) {
      return;
    }
    const result = await getCatalogProduct(API_BASE, productId);
    if (costRequestIdRef.current !== requestId || !result.ok) {
      return;
    }
    for (const variant of result.data.variants) {
      const found = variant.presentations.find((item) => item.id === presentationId);
      if (found) {
        setCost(presentationCost(found, true));
        return;
      }
    }
  }

  useEffect(() => {
    const loadKey = `${presentationId}:${attempt}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    setRefreshState("idle");
    setCost(undefined);
    setStockState({ phase: "loading" });
    const costRequestId = costRequestIdRef.current + 1;
    costRequestIdRef.current = costRequestId;
    if (!API_BASE) {
      setStockState({ phase: "error" });
      return;
    }
    const stockRequestId = stockRequestIdRef.current + 1;
    stockRequestIdRef.current = stockRequestId;
    void getInventoryStock(API_BASE, presentationId).then((result) => {
      if (stockRequestIdRef.current !== stockRequestId) {
        return;
      }
      if (result.ok) {
        setStockState({ phase: "ready", stock: result.data });
        if (canReadCosts && canReadCatalog) {
          void loadCost(result.data.productId, costRequestId);
        }
        return;
      }
      if (result.failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (result.failure.kind === "forbidden") {
        setStockState({ phase: "denied" });
        return;
      }
      if (result.failure.kind === "not-found") {
        setStockState({ phase: "not-found" });
        return;
      }
      setStockState({ phase: "error" });
    });
  }, [attempt, presentationId, navigate, canReadCosts, canReadCatalog]);

  async function refreshStock(reportFailure: boolean): Promise<boolean> {
    if (!API_BASE) {
      if (reportFailure) {
        setRefreshState("failed");
      }
      return false;
    }
    const requestId = stockRequestIdRef.current + 1;
    stockRequestIdRef.current = requestId;
    setRefreshState("pending");
    const result = await getInventoryStock(API_BASE, presentationId);
    if (stockRequestIdRef.current !== requestId) {
      return false;
    }
    if (result.ok) {
      setStockState((current) =>
        current.phase === "ready" ? { phase: "ready", stock: result.data } : current,
      );
      setRefreshState("idle");
      return true;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return false;
    }
    if (result.failure.kind === "forbidden") {
      setStockState({ phase: "denied" });
      setRefreshState("idle");
      return false;
    }
    if (result.failure.kind === "not-found") {
      setStockState({ phase: "not-found" });
      setRefreshState("idle");
      return false;
    }
    if (reportFailure) {
      setRefreshState("failed");
    } else {
      setRefreshState("idle");
    }
    return false;
  }

  function reloadStock() {
    return refreshStock(true);
  }

  async function checkStock() {
    const ok = await refreshStock(false);
    if (ok) {
      setHistoryNonce((value) => value + 1);
    }
    return ok;
  }

  function handleRetry() {
    setStockState({ phase: "loading" });
    setAttempt((value) => value + 1);
  }

  function handleNotFound() {
    setStockState({ phase: "not-found" });
    setRefreshState("idle");
  }

  function handleRecorded() {
    void reloadStock();
    setHistoryNonce((value) => value + 1);
  }

  const archived =
    stockState.phase === "ready" &&
    (stockState.stock.archivedAt !== null ||
      stockState.stock.variantArchivedAt !== null ||
      stockState.stock.productArchivedAt !== null);

  const stock = stockState.phase === "ready" ? stockState.stock : null;
  const title = stock ? stock.productName : "Presentación";

  return (
    <section aria-labelledby="inventory-presentation-title" className="space-y-6">
      <PageHeader
        title={title}
        titleId="inventory-presentation-title"
        description="Consultá el stock y registrá movimientos de esta presentación."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Inventario", to: "/inventario" },
          { label: title },
        ]}
        badge={
          archived ? (
            <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
              Archivado
            </span>
          ) : undefined
        }
      />

      {stockState.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando stock…
        </p>
      ) : null}

      {stockState.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar el stock de esta presentación." />
      ) : null}

      {stockState.phase === "not-found" ? (
        <p
          role="status"
          className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
        >
          No encontramos la presentación solicitada.
        </p>
      ) : null}

      {stockState.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el stock. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {stockState.phase === "ready" && refreshState === "pending" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Actualizando el stock…
        </p>
      ) : null}

      {stockState.phase === "ready" && refreshState === "failed" ? (
        <CatalogRetry
          message="El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente."
          onRetry={() => {
            void reloadStock();
          }}
        />
      ) : null}

      {stockState.phase === "ready" ? (
        <>
          <div>
            <p className="text-sm text-muted-foreground">
              {variantLabel(stockState.stock)} · {packagingSummary(stockState.stock)}
            </p>
            {cost !== undefined ? (
              <p className="mt-1 text-sm text-muted-foreground">
                {cost === null ? "Sin costo" : `Costo: ${formatQuetzales(cost)}`}
              </p>
            ) : null}
          </div>
          <div className="rounded-xl border bg-card p-4 text-card-foreground">
            <h2 className="font-semibold">Stock</h2>
            <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-4 tabular-nums">
              <div className="w-full">
                <dt className="text-sm text-muted-foreground">Disponible</dt>
                <dd className="mt-1 text-sm font-medium">
                  <InventoryAvailableQuantity
                    stock={stockState.stock}
                    valueClassName="text-3xl font-semibold tracking-tight"
                  />
                </dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Existencia</dt>
                <dd className="text-base font-medium">{stockState.stock.onHand}</dd>
              </div>
              <div>
                <dt className="text-sm text-muted-foreground">Reservado</dt>
                <dd className="text-base font-medium">{stockState.stock.reserved}</dd>
              </div>
            </dl>
          </div>
          {canManage && !archived ? (
            <InventoryMovementForm
              presentationId={presentationId}
              onRecorded={handleRecorded}
              onNotFound={handleNotFound}
              onCheckStock={checkStock}
            />
          ) : null}
          <InventoryMovementHistory
            presentationId={presentationId}
            refreshKey={historyNonce}
          />
        </>
      ) : null}
    </section>
  );
}
