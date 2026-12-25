import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CatalogArchiveAction } from "@/components/catalog-archive-action";
import { ProductNameForm } from "@/components/catalog-edit-forms";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { ProductVariantAttributesSection } from "@/components/catalog-variant-attributes";
import { AddCatalogVariantForm, CatalogVariantCard } from "@/components/catalog-variant-management";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { FormSectionHeader } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { getCatalogProduct, type CatalogProductResponse } from "@/lib/catalog-api";
import { API_BASE } from "@/lib/server-api";

type DetailState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; product: CatalogProductResponse };

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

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

  const product = state.phase === "ready" ? state.product : null;
  const title = product ? product.name : "Producto";

  return (
    <section aria-labelledby="product-title" className="mx-auto max-w-4xl space-y-8 sm:py-4">
      <PageHeader
        title={title}
        titleId="product-title"
        description="Consultá y editá las variantes y presentaciones del producto."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
          { label: title },
        ]}
        badge={
          product ? (
            product.archivedAt !== null ? (
              <StatusBadge tone="neutral">Archivado</StatusBadge>
            ) : (
              <StatusBadge tone="success">Activo</StatusBadge>
            )
          ) : undefined
        }
        actions={
          product && canManage ? (
            <>
              {product.archivedAt === null ? (
                <ProductNameForm
                  product={product}
                  disabled={refreshState !== "idle"}
                  onChanged={reloadProduct}
                  onNotFound={handleNotFound}
                />
              ) : null}
              <CatalogArchiveAction
                target="product"
                id={product.id}
                archived={product.archivedAt !== null}
                disabled={refreshState !== "idle"}
                onChanged={reloadProduct}
                onNotFound={handleNotFound}
              />
            </>
          ) : undefined
        }
      />

      {state.phase === "loading" ? (
        <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
          <span className="sr-only">Cargando producto…</span>
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      ) : null}

      {state.phase === "denied" ? (
        <CatalogDenied message="No tenés permiso para consultar este producto." />
      ) : null}

      {state.phase === "not-found" ? (
        <p
          role="status"
          className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
        >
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
          {state.product.archivedAt !== null ? (
            <p
              role="status"
              className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
            >
              Este producto está archivado y es de solo lectura.
            </p>
          ) : null}
          <ProductVariantAttributesSection
            productId={state.product.id}
            attributes={state.product.variantAttributes}
            canManage={canManage}
            archived={state.product.archivedAt !== null}
            disabled={refreshState !== "idle"}
            onChanged={reloadProduct}
            onNotFound={handleNotFound}
          />
          <section aria-label="Variantes del producto" className="space-y-5 border-t pt-8">
            <FormSectionHeader
              title="Variantes"
              description={`${countLabel(state.product.variants.length, "variante", "variantes")} · ${countLabel(
                state.product.variants.reduce(
                  (total, variant) => total + variant.presentations.length,
                  0,
                ),
                "presentación",
                "presentaciones",
              )}`}
              actions={
                canManage && state.product.archivedAt === null ? (
                  <AddCatalogVariantForm
                    productId={state.product.id}
                    variantAttributes={state.product.variantAttributes}
                    onChanged={reloadProduct}
                    onNotFound={handleNotFound}
                  />
                ) : undefined
              }
            />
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
                    variantAttributes={state.product.variantAttributes}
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
          </section>
        </>
      ) : null}
    </section>
  );
}
