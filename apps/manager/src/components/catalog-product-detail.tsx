import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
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
import { useCatalogFormStore, useCatalogFormValue } from "@/hooks/use-catalog-form-store";
import { releaseCatalogDraftImages, type CatalogDraftImage } from "@/lib/catalog-draft-images";
import { catalogProductQueryOptions, catalogQueryFailure } from "@/lib/catalog-queries";

type DetailPhase = "loading" | "denied" | "not-found" | "error" | "ready";

function countLabel(count: number, singular: string, plural: string) {
  return `${count} ${count === 1 ? singular : plural}`;
}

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
  const canManageStock = profile.capabilities.includes("stock:manage");
  const canReadStock = profile.capabilities.includes("stock:read");
  const [notFound, setNotFound] = useState(false);
  const [tab, setTab] = useState<CatalogProductTab>("general");
  const imagesStore = useCatalogFormStore<{ images: CatalogDraftImage[] }>(
    () => ({ images: [] }),
    (state) => releaseCatalogDraftImages(state.images),
  );
  const images = useCatalogFormValue(imagesStore, (state) => state.images);

  const queryClient = useQueryClient();
  const productQuery = useQuery(catalogProductQueryOptions(productId, queryClient));
  const failure = productQuery.isError ? catalogQueryFailure(productQuery.error) : null;
  const failureKind = failure?.kind ?? null;
  const isUnauthenticated = failureKind === "unauthenticated";

  useEffect(() => {
    if (isUnauthenticated) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isUnauthenticated, navigate]);

  const product = productQuery.data ?? null;
  const phase: DetailPhase = isUnauthenticated
    ? "loading"
    : failureKind === "forbidden"
      ? "denied"
      : failureKind === "not-found" || notFound
        ? "not-found"
        : product !== null
          ? "ready"
          : productQuery.isFetching
            ? "loading"
            : failure !== null
              ? "error"
              : "loading";
  const readyProduct = phase === "ready" ? product : null;
  const refreshing = readyProduct !== null && productQuery.isFetching;
  const refreshFailed =
    readyProduct !== null &&
    !productQuery.isFetching &&
    failure !== null &&
    failureKind !== "forbidden" &&
    failureKind !== "not-found" &&
    failureKind !== "unauthenticated";
  const detailLocked = refreshing || refreshFailed;

  function reloadProduct() {
    void productQuery.refetch();
  }

  function handleNotFound() {
    setNotFound(true);
  }

  const title = readyProduct === null ? "Producto" : readyProduct.name;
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
        {refreshing ? (
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            Actualizando el producto…
          </p>
        ) : null}
        {refreshFailed ? (
          <CatalogRetry
            message="El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente."
            onRetry={reloadProduct}
          />
        ) : null}
      </>
    );

  return (
    <section aria-labelledby="product-title" className="w-full">
      {readyProduct === null ? (
        <div className="mx-auto w-full max-w-4xl space-y-8 sm:py-4">
          <ProductPanelHeader title={title} />
          {phase === "loading" ? (
            <div role="status" aria-live="polite" aria-busy="true" className="space-y-4">
              <span className="sr-only">Cargando producto…</span>
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-32 w-full rounded-xl" />
              <Skeleton className="h-32 w-full rounded-xl" />
            </div>
          ) : null}
          {phase === "denied" ? (
            <CatalogDenied message="No tenés permiso para consultar este producto." />
          ) : null}
          {phase === "not-found" ? (
            <p
              role="status"
              className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
            >
              No encontramos el producto solicitado.
            </p>
          ) : null}
          {phase === "error" ? (
            <CatalogRetry
              message="No pudimos cargar el producto. Intentá nuevamente."
              onRetry={reloadProduct}
            />
          ) : null}
        </div>
      ) : (
        <CatalogProductTabs
          value={tab}
          onValueChange={setTab}
          banner={
            readyProduct.archivedAt !== null || detailLocked ? productBanner : undefined
          }
          general={
            <div
              data-slot="product-general"
              className="mx-auto w-full max-w-[810px] space-y-8 pt-6 sm:pt-8"
            >
              <ProductPanelHeader title={readyProduct.name} />
              <CatalogProductGeneral
                key={readyProduct.id}
                product={readyProduct}
                canManage={canManage}
                disabled={detailLocked}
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
              <ProductPanelHeader title={readyProduct.name} />
              <ProductVariantAttributesSection
                productId={readyProduct.id}
                attributes={readyProduct.variantAttributes}
                canManage={canManage}
                archived={readyProduct.archivedAt !== null}
                disabled={detailLocked}
                onChanged={reloadProduct}
                onNotFound={handleNotFound}
              />
              <section aria-label="Variantes del producto" className="space-y-5 border-t pt-8">
                <FormSectionHeader
                  title="Variantes"
                  description={`${countLabel(readyProduct.variants.length, "variante", "variantes")} · ${countLabel(
                    readyProduct.variants.reduce(
                      (total, variant) => total + variant.presentations.length,
                      0,
                    ),
                    "presentación",
                    "presentaciones",
                  )}`}
                  actions={
                    canManage && readyProduct.archivedAt === null ? (
                      <AddCatalogVariantForm
                        productId={readyProduct.id}
                        variantAttributes={readyProduct.variantAttributes}
                        onChanged={reloadProduct}
                        onNotFound={handleNotFound}
                      />
                    ) : undefined
                  }
                />
                {readyProduct.variants.length === 0 ? (
                  <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                    Este producto todavía no tiene variantes.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {readyProduct.variants.map((variant) => (
                      <CatalogVariantCard
                        key={variant.id}
                        variant={variant}
                        variantAttributes={readyProduct.variantAttributes}
                        productArchived={readyProduct.archivedAt !== null}
                        canManage={canManage}
                        canReadCosts={canReadCosts}
                        canManageStock={canManageStock}
                        canReadStock={canReadStock}
                        disabled={detailLocked}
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
              <ProductPanelHeader title={readyProduct.name} />
              <section aria-label="Imágenes del producto" className="space-y-4">
                <FormSectionHeader
                  title="Imágenes del producto"
                  description="Agregá una o varias imágenes. La primera será la portada del producto."
                />
                <CatalogProductImages
                  images={images}
                  disabled={detailLocked}
                  onChange={(nextImages) => imagesStore.getState().setField("images", nextImages)}
                />
              </section>
            </div>
          }
          presentations={
            <div
              data-slot="product-presentations"
              className="mx-auto w-full max-w-4xl space-y-8 pt-6 sm:pt-8"
            >
              <ProductPanelHeader title={readyProduct.name} />
              <section aria-label="Presentaciones del producto" className="space-y-5">
                <FormSectionHeader
                  title="Presentaciones"
                  description={`${countLabel(readyProduct.variants.length, "variante", "variantes")} · ${countLabel(
                    readyProduct.variants.reduce(
                      (total, variant) => total + variant.presentations.length,
                      0,
                    ),
                    "presentación",
                    "presentaciones",
                  )}`}
                />
                {readyProduct.variants.length === 0 ? (
                  <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
                    Este producto todavía no tiene variantes.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {readyProduct.variants.map((variant) => (
                      <CatalogVariantCard
                        key={variant.id}
                        variant={variant}
                        variantAttributes={readyProduct.variantAttributes}
                        productArchived={readyProduct.archivedAt !== null}
                        canManage={canManage}
                        canReadCosts={canReadCosts}
                        canManageStock={canManageStock}
                        canReadStock={canReadStock}
                        disabled={detailLocked}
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
