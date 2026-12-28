import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { CatalogDenied, CatalogRetry } from "@/components/catalog-states";
import { CatalogProductGeneral } from "@/components/catalog-product-general";
import { CatalogProductImages } from "@/components/catalog-product-images";
import { CatalogProductTabs, type CatalogProductTab } from "@/components/catalog-product-tabs";
import { ProductVariantAttributesSection } from "@/components/catalog-variant-attributes";
import { AddCatalogVariantForm, CatalogVariantCard } from "@/components/catalog-variant-management";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { FormSectionHeader } from "@/components/ui/field";
import { Skeleton } from "@/components/ui/skeleton";
import { getCatalogProduct, type CatalogProductResponse } from "@/lib/catalog-api";
import { releaseCatalogDraftImages, type CatalogDraftImage } from "@/lib/catalog-draft-images";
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

function ProductPanelHeader({ title }: { title: string }) {
  return (
    <PageHeader
      title={title}
      titleId="product-title"
      description="Actualiza la información del producto en el catálogo."
      breadcrumb={[
        { label: "Inicio", to: "/" },
        { label: "Catálogo", to: "/catalogo" },
        { label: title },
      ]}
    />
  );
}

export function CatalogProductDetail({ productId }: { productId: string }) {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canReadCosts = profile.capabilities.includes("costs:read");
  const canManage = profile.capabilities.includes("catalog:manage");
  const [state, setState] = useState<DetailState>({ phase: "loading" });
  const [refreshState, setRefreshState] = useState<RefreshState>("idle");
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<CatalogProductTab>("general");
  const [images, setImages] = useState<CatalogDraftImage[]>([]);
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const imagesRef = useRef(images);
  imagesRef.current = images;

  useEffect(
    () => () => {
      releaseCatalogDraftImages(imagesRef.current);
    },
    [],
  );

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

  const title = state.phase === "ready" ? state.product.name : "Producto";
  const readyProduct = state.phase === "ready" ? state.product : null;
  const productBanner =
    readyProduct === null ? undefined : (
      <>
        {readyProduct.archivedAt !== null ? (
          <p
            role="status"
            className="rounded-xl border border-dashed px-4 py-3 text-sm text-muted-foreground"
          >
            Este producto está archivado y es de solo lectura.
          </p>
        ) : null}
        {refreshState === "pending" ? (
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            Actualizando el producto…
          </p>
        ) : null}
        {refreshState === "failed" ? (
          <CatalogRetry
            message="El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente."
            onRetry={reloadProduct}
          />
        ) : null}
      </>
    );

  return (
    <section aria-labelledby="product-title" className="w-full">
      {state.phase !== "ready" ? (
        <div className="mx-auto w-full max-w-4xl space-y-8 sm:py-4">
          <ProductPanelHeader title={title} />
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
        </div>
      ) : (
        <CatalogProductTabs
          value={tab}
          onValueChange={setTab}
          banner={
            state.product.archivedAt !== null || refreshState !== "idle"
              ? productBanner
              : undefined
          }
          general={
            <div
              data-slot="product-general"
              className="mx-auto w-full max-w-[810px] space-y-8 pt-6 sm:pt-8"
            >
              <ProductPanelHeader title={state.product.name} />
              <CatalogProductGeneral
                key={state.product.id}
                product={state.product}
                canManage={canManage}
                disabled={refreshState !== "idle"}
                onChanged={reloadProduct}
                onNotFound={handleNotFound}
              />
            </div>
          }
          variants={
            <div
              data-slot="product-variants"
              className="mx-auto w-full max-w-4xl space-y-8 pt-6 sm:pt-8"
            >
              <ProductPanelHeader title={state.product.name} />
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
                        mode="variants"
                        onChanged={reloadProduct}
                        onNotFound={handleNotFound}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
          images={
            <div
              data-slot="product-images"
              className="mx-auto w-full max-w-[810px] space-y-8 pt-6 sm:pt-8"
            >
              <ProductPanelHeader title={state.product.name} />
              <section aria-label="Imágenes del producto" className="space-y-4">
                <FormSectionHeader
                  title="Imágenes del producto"
                  description="Agregá una o varias imágenes. La primera será la portada del producto."
                />
                <CatalogProductImages
                  images={images}
                  disabled={refreshState !== "idle"}
                  onChange={setImages}
                />
              </section>
            </div>
          }
          presentations={
            <div
              data-slot="product-presentations"
              className="mx-auto w-full max-w-4xl space-y-8 pt-6 sm:pt-8"
            >
              <ProductPanelHeader title={state.product.name} />
              <section aria-label="Presentaciones del producto" className="space-y-5">
                <FormSectionHeader
                  title="Presentaciones"
                  description={`${countLabel(state.product.variants.length, "variante", "variantes")} · ${countLabel(
                    state.product.variants.reduce(
                      (total, variant) => total + variant.presentations.length,
                      0,
                    ),
                    "presentación",
                    "presentaciones",
                  )}`}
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
                        mode="presentations"
                        onChanged={reloadProduct}
                        onNotFound={handleNotFound}
                      />
                    ))}
                  </div>
                )}
              </section>
            </div>
          }
        />
      )}
    </section>
  );
}
