import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, Tag } from "lucide-react";
import { useEffect, useState } from "react";
import {
  CLASSIFICATION_DEFAULT_SKELETON_ROWS,
  CLASSIFICATION_FRAMED_LIST_CLASSES,
  CLASSIFICATION_MINIMUM_LOADING_MS,
  ClassificationListEmptyRow,
  ClassificationListFilters,
  ClassificationListLoadingStatus,
  ClassificationListSkeleton,
  useClassificationListState,
} from "@/components/catalog-classification-list";
import { ClassificationArchiveAction } from "@/components/catalog-classification-admin";
import { CatalogListPagination } from "@/components/catalog-list-pagination";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogRetry,
} from "@/components/catalog-states";
import { DataTable, DataTableCell, DataTableTitle, type DataTableColumn } from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useMinimumLoading } from "@/hooks/use-minimum-loading";
import {
  ListClassificationQuerySchema,
  classificationQueryFailure,
  classificationTagsQueryOptions,
} from "@/lib/catalog-classification";
import { paginateClassification } from "@/lib/catalog-classification-model";

type ListPhase = "loading" | "denied" | "invalid" | "error" | "ready";

function productsText(count: number): string {
  return `${count} ${count === 1 ? "producto" : "productos"}`;
}

export function CatalogTagAdmin() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const profile = useStaffProfile();
  const canRead = profile.capabilities.includes("catalog:read");
  const canManage = profile.capabilities.includes("catalog:manage");
  const {
    queryInput,
    query,
    includeArchived,
    page,
    pageSize,
    pendingSearch,
    hasActiveFilters,
    setQueryInput,
    setIncludeArchived,
    clearFilters,
    setPage,
    setPageSize,
  } = useClassificationListState();
  const [displayedRows, setDisplayedRows] = useState(CLASSIFICATION_DEFAULT_SKELETON_ROWS);
  const [lastHasPrevious, setLastHasPrevious] = useState(false);
  const [lastHasNext, setLastHasNext] = useState(false);
  const parsedQuery = ListClassificationQuerySchema.safeParse({
    query: query.length > 0 ? query : undefined,
    includeArchived: includeArchived ? "true" : undefined,
  });
  const queryFilters = parsedQuery.success
    ? {
        query: parsedQuery.data.query,
        includeArchived: parsedQuery.data.includeArchived === true,
      }
    : {};
  const tagsQuery = useQuery({
    ...classificationTagsQueryOptions(queryFilters, queryClient),
    enabled: canRead && parsedQuery.success,
  });
  const failure = tagsQuery.isError ? classificationQueryFailure(tagsQuery.error) : null;
  const isUnauthenticated = failure?.kind === "unauthenticated";

  useEffect(() => {
    if (isUnauthenticated) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isUnauthenticated, navigate]);

  const baseLoading =
    isUnauthenticated ||
    (canRead &&
      (pendingSearch ||
        (parsedQuery.success &&
          (tagsQuery.isFetching ||
            (tagsQuery.data === undefined && failure === null)))));
  const tableLoading = useMinimumLoading(baseLoading, CLASSIFICATION_MINIMUM_LOADING_MS);
  const resolvedPhase: ListPhase = !parsedQuery.success
    ? "invalid"
    : !canRead
      ? "denied"
      : isUnauthenticated
        ? "loading"
        : failure?.kind === "forbidden"
          ? "denied"
          : failure?.kind === "invalid"
            ? "invalid"
            : failure !== null
              ? "error"
              : tagsQuery.data !== undefined
                ? "ready"
                : "loading";
  const loading = tableLoading || resolvedPhase === "loading";
  const ready = !loading && resolvedPhase === "ready";
  const tags = tagsQuery.data ?? [];
  const pagination = paginateClassification(tags, page, pageSize);
  const pageTags = pagination.items;
  const displayPage = loading ? page : pagination.page;
  const visualHasPrevious = loading ? lastHasPrevious : pagination.hasPrevious;
  const visualHasNext = loading ? lastHasNext : pagination.hasNext;
  const filtered = query.length > 0 || includeArchived;
  const columns: DataTableColumn[] = [
    { label: "Etiqueta", className: "w-1/2" },
    { label: "Productos", className: `text-center ${canManage ? "w-[13%]" : "w-[25%]"}` },
    { label: "Estado", className: `text-center ${canManage ? "w-[13%]" : "w-[25%]"}` },
    ...(canManage ? [{ label: "Acciones", align: "end" as const, className: "w-32" }] : []),
  ];

  useEffect(() => {
    if (loading || resolvedPhase !== "ready") {
      return;
    }
    setDisplayedRows(Math.max(1, pageTags.length));
    setLastHasPrevious(pagination.hasPrevious);
    setLastHasNext(pagination.hasNext);
  }, [
    loading,
    resolvedPhase,
    pageTags.length,
    pagination.hasPrevious,
    pagination.hasNext,
  ]);

  useEffect(() => {
    if (loading || resolvedPhase !== "ready") {
      return;
    }
    if (page !== pagination.page) {
      setPage(pagination.page);
    }
  }, [loading, resolvedPhase, page, pagination.page, setPage]);

  function handlePreviousPage() {
    if (loading || pagination.page <= 1) {
      return;
    }
    setPage(pagination.page - 1);
  }

  function handleNextPage() {
    if (loading || !pagination.hasNext) {
      return;
    }
    setPage(pagination.page + 1);
  }

  return (
    <section aria-labelledby="tags-title" className="space-y-10">
      <PageHeader
        title="Etiquetas"
        titleId="tags-title"
        description="Gestioná las etiquetas del catálogo."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
          { label: "Etiquetas" },
        ]}
      />

      <div className="space-y-4">
        <ClassificationListFilters
          idPrefix="tag"
          label="Filtrar etiquetas"
          searchLabel="Buscar etiquetas"
          archivedLabel="Mostrar archivadas"
          query={queryInput}
          includeArchived={includeArchived}
          hasActiveFilters={hasActiveFilters}
          onQueryChange={setQueryInput}
          onIncludeArchivedChange={setIncludeArchived}
          onClearFilters={clearFilters}
          action={
            canManage ? (
              <Link
                to="/catalogo/etiquetas/nueva"
                className={buttonVariants({ className: "min-h-11 w-full sm:w-auto" })}
              >
                <Plus aria-hidden="true" />
                Nueva etiqueta
              </Link>
            ) : undefined
          }
        />

        {loading ? <ClassificationListLoadingStatus label="Cargando etiquetas" /> : null}

        {loading || ready ? (
          <div className={CLASSIFICATION_FRAMED_LIST_CLASSES}>
            <DataTable
              variant="framed"
              label="Etiquetas del catálogo"
              className="min-w-xl table-fixed"
              columns={columns}
              footer={
                <CatalogListPagination
                  page={displayPage}
                  hasPrevious={visualHasPrevious}
                  hasNext={visualHasNext}
                  pageSize={pageSize}
                  onPrevious={handlePreviousPage}
                  onNext={handleNextPage}
                  onPageSizeChange={setPageSize}
                  navLabel="Paginación de etiquetas"
                  pageSizeLabel="Etiquetas por página"
                  pageSizeId="tags-page-size"
                />
              }
            >
              {loading ? (
                <ClassificationListSkeleton
                  rows={displayedRows}
                  columns={columns.length}
                  hasActions={canManage}
                />
              ) : pageTags.length === 0 ? (
                <ClassificationListEmptyRow
                  colSpan={columns.length}
                  message={
                    filtered
                      ? "No encontramos etiquetas con esos criterios."
                      : "Todavía no hay etiquetas en el catálogo."
                  }
                />
              ) : (
                pageTags.map((tag) => {
                  const archived = tag.archivedAt !== null;
                  return (
                    <tr
                      key={tag.id}
                      className="transition-colors hover:bg-muted/50 motion-reduce:transition-none"
                    >
                      <DataTableTitle icon={<Tag />}>
                        {canManage && !archived ? (
                          <Link
                            to="/catalogo/etiquetas/$tagId"
                            params={{ tagId: tag.id }}
                            className="block min-w-0 break-words underline-offset-4 hover:underline"
                          >
                            {tag.name}
                          </Link>
                        ) : (
                          <span className="min-w-0 break-words">{tag.name}</span>
                        )}
                      </DataTableTitle>
                      <DataTableCell className="text-center">
                        <Link
                          to="/catalogo"
                          search={{ tagId: tag.id }}
                          aria-label={`Ver ${productsText(tag.productCount)} con la etiqueta ${tag.name}`}
                          className="tabular-nums underline-offset-4 hover:underline"
                        >
                          {tag.productCount}
                        </Link>
                      </DataTableCell>
                      <DataTableCell className="text-center">
                        {archived ? (
                          <StatusBadge tone="neutral">Archivada</StatusBadge>
                        ) : (
                          <StatusBadge tone="success">Activa</StatusBadge>
                        )}
                      </DataTableCell>
                      {canManage ? (
                        <DataTableCell align="end">
                          <div className="flex items-center justify-end gap-1">
                            {archived ? null : (
                              <Link
                                to="/catalogo/etiquetas/$tagId"
                                params={{ tagId: tag.id }}
                                aria-label={`Editar ${tag.name}`}
                                className={buttonVariants({ variant: "outline", size: "sm" })}
                              >
                                Editar
                              </Link>
                            )}
                            <ClassificationArchiveAction
                              target="tag"
                              id={tag.id}
                              name={tag.name}
                              archived={archived}
                            />
                          </div>
                        </DataTableCell>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </DataTable>
          </div>
        ) : null}

        {!loading && resolvedPhase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar las etiquetas." />
        ) : null}

        {!loading && resolvedPhase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {!loading && resolvedPhase === "error" ? (
          <CatalogRetry
            message="No pudimos cargar las etiquetas. Intentá nuevamente."
            onRetry={() => {
              void tagsQuery.refetch();
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
