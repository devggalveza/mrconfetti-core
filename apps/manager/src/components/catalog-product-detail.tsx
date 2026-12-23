import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CatalogArchiveAction } from "@/components/catalog-archive-action";
import { ProductNameForm } from "@/components/catalog-edit-forms";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import {
  AddCatalogVariantForm,
  CatalogVariantCard,
} from "@/components/catalog-variant-management";
import { useStaffProfile } from "@/components/manager-access-guard";
import { getCatalogProduct, type CatalogProductResponse } from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

type DetailState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; product: CatalogProductResponse };

type RefreshState = "idle" | "pending" | "failed";

export function CatalogProductDetail({ productId }: { productId: string }) {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canReadCosts = profile.capabilities.includes("costs:read");
  const canManage = profile.capabilities.includes("catalog:manage");
  const [state, setState] = useState<DetailState>({ phase: "loading" });
  const [refreshState, setRefreshState] = useState<RefreshState>("idle");
  const [attempt, setAttempt] = useState(0);
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${productId}:${attempt}`;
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
    void getCatalogProduct(API_BASE, productId).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({ phase: "ready", product: result.data });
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
  }, [attempt, productId, navigate]);

  function reloadProduct() {
    if (!API_BASE) {
      setRefreshState("failed");
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setRefreshState("pending");
    void getCatalogProduct(API_BASE, productId).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({ phase: "ready", product: result.data });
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

  return (
    <section aria-labelledby="product-title" className="space-y-6">
      <Link to="/catalogo" activeOptions={{ exact: true }} className="text-sm text-muted-foreground underline-offset-4 hover:underline">
        Volver al catálogo
      </Link>

      {state.phase === "loading" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando producto…
        </p>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar este producto." />
      ) : null}

      {state.phase === "not-found" ? (
        <p role="status" className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          No encontramos el producto solicitado.
        </p>
      ) : null}

      {state.phase === "error" ? (
        <CatalogRetry
          message="No pudimos cargar el producto. Intentá nuevamente."
          onRetry={handleRetry}
        />
      ) : null}

      {state.phase === "ready" && refreshState === "pending" ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Actualizando el producto…
        </p>
      ) : null}

      {state.phase === "ready" && refreshState === "failed" ? (
        <CatalogRetry
          message="El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente."
          onRetry={reloadProduct}
        />
      ) : null}

      {state.phase === "ready" ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h1 id="product-title" className="text-2xl font-semibold tracking-tight">
                {state.product.name}
              </h1>
              {state.product.archivedAt !== null ? (
                <span className="rounded-full bg-muted px-2 py-1 text-xs font-medium text-muted-foreground">
                  Archivado
                </span>
              ) : null}
            </div>
            {canManage ? (
              <CatalogArchiveAction
                target="product"
                id={state.product.id}
                archived={state.product.archivedAt !== null}
                disabled={refreshState !== "idle"}
                onChanged={reloadProduct}
                onNotFound={handleNotFound}
              />
            ) : null}
          </div>
          {state.product.archivedAt !== null ? (
            <p
              role="status"
              className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
            >
              Este producto está archivado y es de solo lectura.
            </p>
          ) : null}
          {canManage && state.product.archivedAt === null ? (
            <ProductNameForm
              product={state.product}
              disabled={refreshState !== "idle"}
              onChanged={reloadProduct}
              onNotFound={handleNotFound}
            />
          ) : null}
          {canManage && state.product.archivedAt === null ? (
            <AddCatalogVariantForm productId={state.product.id} onChanged={reloadProduct} />
          ) : null}
          {state.product.variants.length === 0 ? (
            <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
              Este producto todavía no tiene variantes.
            </p>
          ) : (
            <div className="space-y-4">
              {state.product.variants.map((variant) => (
                <CatalogVariantCard
                  key={variant.id}
                  variant={variant}
                  productArchived={state.product.archivedAt !== null}
                  canManage={canManage}
                  canReadCosts={canReadCosts}
                  disabled={refreshState !== "idle"}
                  onChanged={reloadProduct}
                  onNotFound={handleNotFound}
                />
              ))}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
