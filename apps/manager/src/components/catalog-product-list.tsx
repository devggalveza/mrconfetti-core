import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Package, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CATALOG_DEFAULT_PAGE_SIZE,
  CatalogListFilters,
  type CatalogPageSize,
} from "@/components/catalog-list-filters";
import { CatalogListPagination } from "@/components/catalog-list-pagination";
import { CatalogListSkeleton } from "@/components/catalog-list-skeleton";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import {
  DataTable,
  DataTableCell,
  DataTableTitle,
  type DataTableColumn,
} from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useMinimumLoading } from "@/hooks/use-minimum-loading";
import { ListCatalogQuerySchema, type CatalogCategoryRef } from "@/lib/catalog-contracts";
import { catalogListQueryOptions, catalogQueryFailure } from "@/lib/catalog-queries";

export type CatalogSearch = {
  categoryId?: string;
  tagId?: string;
  uncategorized?: true;
};

function productCategoryLabel(category: CatalogCategoryRef | null): string {
  if (category === null) {
    return "Sin categoría";
  }
  return category.parent === null
    ? category.name
    : `${category.parent.name} / ${category.name}`;
}

const SEARCH_DEBOUNCE_MS = 300;
const MINIMUM_LOADING_MS = 400;
const DEFAULT_SKELETON_ROWS = 5;
const FRAMED_LIST_CLASSES =
  "[&_[data-slot=framed-table]]:border-0 [&_[data-slot=framed-table]]:bg-transparent [&_[data-slot=framed-table]>div:first-child]:rounded-xl [&_[data-slot=framed-table]>div:first-child]:border [&_[data-slot=framed-table]>div:first-child]:bg-card [&_[data-slot=framed-table]_thead]:bg-muted/50 [&_[data-slot=framed-table]_thead_th]:font-semibold [&_[data-slot=framed-table]>div:last-child]:border-t-0 [&_[data-slot=framed-table]>div:last-child]:px-0 [&_[data-slot=framed-table]>div:last-child]:pt-4";

type ListPhase = "loading" | "denied" | "invalid" | "error" | "ready";

export function CatalogProductList({ search }: { search: CatalogSearch }) {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const categoryId = search.categoryId;
  const tagId = search.tagId;
  const uncategorized = search.uncategorized === true;
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [pageSize, setPageSize] = useState<CatalogPageSize>(CATALOG_DEFAULT_PAGE_SIZE);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [displayedRows, setDisplayedRows] = useState(DEFAULT_SKELETON_ROWS);
  const [lastHasNext, setLastHasNext] = useState(false);
  const currentCursor = cursors[cursors.length - 1];
  const page = cursors.length;

  useEffect(() => {
    const nextQuery = queryInput.trim();
    if (nextQuery === query) {
      return;
    }
    const timer = setTimeout(() => {
      setQuery(nextQuery);
      setCursors([undefined]);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [queryInput, query]);

  const queryClient = useQueryClient();
  const parsedQuery = ListCatalogQuerySchema.safeParse({
    query: query.length > 0 ? query : undefined,
    includeArchived: includeArchived ? "true" : undefined,
    categoryId: categoryId ?? undefined,
    tagId: tagId ?? undefined,
    uncategorized: uncategorized ? "true" : undefined,
    limit: pageSize + 1,
    after: currentCursor,
  });
  const listQuery = useQuery({
    ...catalogListQueryOptions(parsedQuery.success ? parsedQuery.data : {}, queryClient),
    enabled: parsedQuery.success,
  });
  const failure = listQuery.isError ? catalogQueryFailure(listQuery.error) : null;
  const isUnauthenticated = failure?.kind === "unauthenticated";

  useEffect(() => {
    if (isUnauthenticated) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isUnauthenticated, navigate]);

  const pendingSearch = queryInput.trim() !== query;
  const isLoading =
    pendingSearch ||
    (parsedQuery.success &&
      (isUnauthenticated ||
        listQuery.isFetching ||
        (listQuery.data === undefined && failure === null)));
  const showLoading = useMinimumLoading(isLoading, MINIMUM_LOADING_MS);
  const resolvedPhase: ListPhase = !parsedQuery.success
    ? "invalid"
    : isUnauthenticated
      ? "loading"
      : failure?.kind === "forbidden"
        ? "denied"
        : failure?.kind === "invalid"
          ? "invalid"
          : failure !== null
            ? "error"
            : listQuery.data !== undefined
              ? "ready"
              : "loading";
  const tableLoading = showLoading || resolvedPhase === "loading";
  const products = listQuery.data ?? [];
  const pageProducts = products.slice(0, pageSize);
  const hasNext = products.length > pageSize;
  const visualHasNext = tableLoading ? lastHasNext : hasNext;

  useEffect(() => {
    if (tableLoading || resolvedPhase !== "ready") {
      return;
    }
    setDisplayedRows(Math.max(1, pageProducts.length));
    setLastHasNext(hasNext);
  }, [tableLoading, resolvedPhase, pageProducts.length, hasNext]);

  function handleIncludeArchivedChange(checked: boolean) {
    setIncludeArchived(checked);
    setQuery(queryInput.trim());
    setCursors([undefined]);
  }

  function navigateClassificationSearch(
    next: {
      categoryId?: string;
      tagId?: string;
      uncategorized?: boolean;
    },
    nextQuery: string = queryInput.trim(),
  ) {
    setQuery(nextQuery);
    setCursors([undefined]);
    void navigate({
      to: "/catalogo",
      search: {
        categoryId: next.categoryId,
        tagId: next.tagId,
        uncategorized: next.uncategorized === true ? true : undefined,
      },
    });
  }

  function handleCategoryChange(nextCategoryId: string | undefined) {
    navigateClassificationSearch({
      categoryId: nextCategoryId,
      tagId,
      uncategorized: false,
    });
  }

  function handleTagChange(nextTagId: string | undefined) {
    navigateClassificationSearch({
      categoryId,
      tagId: nextTagId,
      uncategorized,
    });
  }

  function handleUncategorizedChange(checked: boolean) {
    navigateClassificationSearch({
      categoryId: checked ? undefined : categoryId,
      tagId,
      uncategorized: checked,
    });
  }

  function handleClearFilters() {
    setQueryInput("");
    setIncludeArchived(false);
    navigateClassificationSearch({}, "");
  }

  function handlePageSizeChange(nextPageSize: CatalogPageSize) {
    if (nextPageSize === pageSize) {
      return;
    }
    setPageSize(nextPageSize);
    setQuery(queryInput.trim());
    setCursors([undefined]);
  }

  function handlePreviousPage() {
    if (cursors.length <= 1) {
      return;
    }
    setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current));
  }

  function handleNextPage() {
    if (tableLoading || resolvedPhase !== "ready" || !hasNext) {
      return;
    }
    const lastProduct = pageProducts[pageProducts.length - 1];
    if (!lastProduct) {
      return;
    }
    setCursors((current) => [...current, lastProduct.id]);
  }

  function handleRetry() {
    void listQuery.refetch();
  }

  const filtered =
    query.length > 0 ||
    includeArchived ||
    categoryId !== undefined ||
    tagId !== undefined ||
    uncategorized;
  const hasActiveFilters = filtered || queryInput.trim().length > 0;

  const columns: DataTableColumn[] = [
    { label: "Producto", className: "w-1/2" },
    ...(canManage
      ? [
          { label: "Variantes", className: "w-[13%] text-center" },
          { label: "Presentaciones", className: "w-[16%] text-center" },
          { label: "Estado", className: "w-[11%] text-center" },
          { label: "Acción", align: "end" as const, className: "w-[10%]" },
        ]
      : [
          { label: "Variantes", className: "w-[16%] text-center" },
          { label: "Presentaciones", className: "w-[20%] text-center" },
          { label: "Estado", className: "w-[14%] text-center" },
        ]),
  ];

  return (
    <section aria-labelledby="catalog-title" className="space-y-10">
      <PageHeader
        title="Catálogo"
        titleId="catalog-title"
        description="Consultá y gestioná los productos del catálogo."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
        ]}
      />

      <div className="space-y-4">
        <CatalogListFilters
          query={queryInput}
          includeArchived={includeArchived}
          categoryId={categoryId}
          tagId={tagId}
          uncategorized={uncategorized}
          hasActiveFilters={hasActiveFilters}
          onQueryChange={setQueryInput}
          onIncludeArchivedChange={handleIncludeArchivedChange}
          onCategoryChange={handleCategoryChange}
          onTagChange={handleTagChange}
          onUncategorizedChange={handleUncategorizedChange}
          onClearFilters={handleClearFilters}
          action={
            canManage ? (
              <Link
                to="/catalogo/nuevo"
                className={buttonVariants({ className: "min-h-11 w-full sm:w-auto" })}
              >
                <Plus aria-hidden="true" />
                Nuevo producto
              </Link>
            ) : undefined
          }
        />

        {tableLoading ? (
          <div
            role="status"
            aria-live="polite"
            aria-busy="true"
            aria-label="Cargando catálogo"
            className="sr-only"
          >
            <span>Cargando catálogo…</span>
          </div>
        ) : null}

        {tableLoading || resolvedPhase === "ready" ? (
          <div className={FRAMED_LIST_CLASSES}>
            <DataTable
              variant="framed"
              label="Productos del catálogo"
              className="min-w-2xl table-fixed"
              columns={columns}
              footer={
                <CatalogListPagination
                  page={page}
                  hasPrevious={cursors.length > 1}
                  hasNext={visualHasNext}
                  pageSize={pageSize}
                  onPrevious={handlePreviousPage}
                  onNext={handleNextPage}
                  onPageSizeChange={handlePageSizeChange}
                />
              }
            >
              {tableLoading ? (
                <CatalogListSkeleton rows={displayedRows} canManage={canManage} />
              ) : pageProducts.length === 0 ? (
                <tr>
                  <td
                    colSpan={columns.length}
                    className="px-4 py-10 text-left text-sm text-muted-foreground sm:text-center"
                  >
                    {filtered
                      ? "No encontramos productos con esos criterios."
                      : "Todavía no hay productos en el catálogo."}
                  </td>
                </tr>
              ) : (
                pageProducts.map((product) => (
                  <tr
                    key={product.id}
                    className="transition-colors hover:bg-muted/50 motion-reduce:transition-none"
                  >
                    <DataTableTitle icon={<Package />}>
                      <div className="min-w-0 space-y-0.5">
                        <Link
                          to="/catalogo/$productId"
                          params={{ productId: product.id }}
                          className="block min-w-0 break-words underline-offset-4 hover:underline"
                        >
                          {product.name}
                        </Link>
                        <p className="text-xs font-normal text-muted-foreground">
                          {productCategoryLabel(product.category ?? null)}
                        </p>
                      </div>
                    </DataTableTitle>
                    <DataTableCell className="text-center tabular-nums">
                      {product.variants.length}
                    </DataTableCell>
                    <DataTableCell className="text-center tabular-nums">
                      {product.variants.reduce(
                        (total, variant) => total + variant.presentations.length,
                        0,
                      )}
                    </DataTableCell>
                    <DataTableCell className="text-center">
                      {product.archivedAt !== null ? (
                        <StatusBadge tone="neutral">Archivado</StatusBadge>
                      ) : (
                        <StatusBadge tone="success">Activo</StatusBadge>
                      )}
                    </DataTableCell>
                    {canManage ? (
                      <DataTableCell align="end">
                        <Link
                          to="/catalogo/$productId"
                          params={{ productId: product.id }}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Editar
                        </Link>
                      </DataTableCell>
                    ) : null}
                  </tr>
                ))
              )}
            </DataTable>
          </div>
        ) : null}

        {!tableLoading && resolvedPhase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar el catálogo." />
        ) : null}

        {!tableLoading && resolvedPhase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {!tableLoading && resolvedPhase === "error" ? (
          <CatalogRetry
            message="No pudimos cargar el catálogo. Intentá nuevamente."
            onRetry={handleRetry}
          />
        ) : null}
      </div>
    </section>
  );
}
