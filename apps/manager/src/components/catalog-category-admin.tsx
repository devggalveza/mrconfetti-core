import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FolderTree,
  Plus,
} from "lucide-react";
import { Fragment, useEffect, useState } from "react";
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
import { DataTable, DataTableCell, type DataTableColumn } from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { useMinimumLoading } from "@/hooks/use-minimum-loading";
import {
  ListClassificationQuerySchema,
  classificationCategoriesQueryOptions,
  classificationQueryFailure,
  type CatalogCategory,
} from "@/lib/catalog-classification";
import {
  buildCategoryForest,
  paginateClassification,
} from "@/lib/catalog-classification-model";

type ListPhase = "loading" | "denied" | "invalid" | "error" | "ready";

function productsText(count: number): string {
  return `${count} ${count === 1 ? "producto" : "productos"}`;
}

function CategoryName({
  category,
  depth,
  hasChildren,
  expanded,
  canManage,
  onToggle,
}: {
  category: CatalogCategory;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  canManage: boolean;
  onToggle: () => void;
}) {
  const editable = canManage && category.archivedAt === null;
  return (
    <th scope="row" className="px-3 py-3.5 font-medium text-foreground">
      <div className={depth === 0 ? "flex items-center gap-3" : "flex items-center gap-3 pl-8"}>
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4"
        >
          {depth === 0 ? <FolderTree /> : <CornerDownRight />}
        </span>
        {editable ? (
          <Link
            to="/catalogo/categorias/$categoryId"
            params={{ categoryId: category.id }}
            className="block min-w-0 break-words underline-offset-4 hover:underline"
          >
            {category.name}
          </Link>
        ) : (
          <span className="min-w-0 break-words">{category.name}</span>
        )}
        {depth === 0 && hasChildren ? (
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={
              expanded
                ? `Contraer subcategorías de ${category.name}`
                : `Expandir subcategorías de ${category.name}`
            }
            title={
              expanded
                ? `Contraer subcategorías de ${category.name}`
                : `Expandir subcategorías de ${category.name}`
            }
            onClick={onToggle}
            className="grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring"
          >
            {expanded ? (
              <ChevronDown aria-hidden="true" className="size-4" />
            ) : (
              <ChevronRight aria-hidden="true" className="size-4" />
            )}
          </button>
        ) : null}
      </div>
    </th>
  );
}

function CategoryRow({
  category,
  depth,
  hasChildren,
  expanded,
  onToggle,
  canManage,
}: {
  category: CatalogCategory;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  onToggle: () => void;
  canManage: boolean;
}) {
  const archived = category.archivedAt !== null;
  return (
    <tr className="transition-colors hover:bg-muted/50 motion-reduce:transition-none">
      <CategoryName
        category={category}
        depth={depth}
        hasChildren={hasChildren}
        expanded={expanded}
        canManage={canManage}
        onToggle={onToggle}
      />
      <DataTableCell className="text-center tabular-nums">{category.sortOrder}</DataTableCell>
      <DataTableCell className="text-center">
        <Link
          to="/catalogo"
          search={{ categoryId: category.id }}
          aria-label={`Ver ${productsText(category.productCount)} de ${category.name}`}
          className="tabular-nums underline-offset-4 hover:underline"
        >
          {category.productCount}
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
                to="/catalogo/categorias/$categoryId"
                params={{ categoryId: category.id }}
                aria-label={`Editar ${category.name}`}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                Editar
              </Link>
            )}
            <ClassificationArchiveAction
              target="category"
              id={category.id}
              name={category.name}
              archived={archived}
            />
          </div>
        </DataTableCell>
      ) : null}
    </tr>
  );
}

export function CatalogCategoryAdmin() {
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
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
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
  const categoriesQuery = useQuery({
    ...classificationCategoriesQueryOptions(queryFilters, queryClient),
    enabled: canRead && parsedQuery.success,
  });
  const failure = categoriesQuery.isError
    ? classificationQueryFailure(categoriesQuery.error)
    : null;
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
          (categoriesQuery.isFetching ||
            (categoriesQuery.data === undefined && failure === null)))));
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
              : categoriesQuery.data !== undefined
                ? "ready"
                : "loading";
  const loading = tableLoading || resolvedPhase === "loading";
  const ready = !loading && resolvedPhase === "ready";
  const categories = categoriesQuery.data ?? [];
  const forest = buildCategoryForest(categories);
  const pagination = paginateClassification(forest, page, pageSize);
  const pageRoots = pagination.items;
  const displayPage = loading ? page : pagination.page;
  const visualHasPrevious = loading ? lastHasPrevious : pagination.hasPrevious;
  const visualHasNext = loading ? lastHasNext : pagination.hasNext;
  const filtered = query.length > 0 || includeArchived;
  const columns: DataTableColumn[] = [
    { label: "Categoría", className: "w-1/2" },
    { label: "Orden", className: `text-center ${canManage ? "w-[8%]" : "w-[14%]"}` },
    { label: "Productos", className: `text-center ${canManage ? "w-[11%]" : "w-[18%]"}` },
    { label: "Estado", className: `text-center ${canManage ? "w-[11%]" : "w-[18%]"}` },
    ...(canManage ? [{ label: "Acciones", align: "end" as const, className: "w-32" }] : []),
  ];

  useEffect(() => {
    if (loading || resolvedPhase !== "ready") {
      return;
    }
    setDisplayedRows(Math.max(1, pageRoots.length));
    setLastHasPrevious(pagination.hasPrevious);
    setLastHasNext(pagination.hasNext);
  }, [
    loading,
    resolvedPhase,
    pageRoots.length,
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

  function toggleCollapsed(categoryId: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(categoryId)) {
        next.delete(categoryId);
      } else {
        next.add(categoryId);
      }
      return next;
    });
  }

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
    <section aria-labelledby="categories-title" className="space-y-10">
      <PageHeader
        title="Categorías"
        titleId="categories-title"
        description="Organizá las categorías del catálogo en dos niveles."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
          { label: "Categorías" },
        ]}
      />

      <div className="space-y-4">
        <ClassificationListFilters
          idPrefix="category"
          label="Filtrar categorías"
          searchLabel="Buscar categorías"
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
                to="/catalogo/categorias/nueva"
                className={buttonVariants({ className: "min-h-11 w-full sm:w-auto" })}
              >
                <Plus aria-hidden="true" />
                Nueva categoría
              </Link>
            ) : undefined
          }
        />

        {loading ? <ClassificationListLoadingStatus label="Cargando categorías" /> : null}

        {loading || ready ? (
          <div className={CLASSIFICATION_FRAMED_LIST_CLASSES}>
            <DataTable
              variant="framed"
              label="Categorías del catálogo"
              className="min-w-2xl table-fixed"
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
                  navLabel="Paginación de categorías"
                  pageSizeLabel="Categorías por página"
                  pageSizeId="categories-page-size"
                />
              }
            >
              {loading ? (
                <ClassificationListSkeleton
                  rows={displayedRows}
                  columns={columns.length}
                  hasActions={canManage}
                />
              ) : pageRoots.length === 0 ? (
                <ClassificationListEmptyRow
                  colSpan={columns.length}
                  message={
                    filtered
                      ? "No encontramos categorías con esos criterios."
                      : "Todavía no hay categorías en el catálogo."
                  }
                />
              ) : (
                pageRoots.map(({ category, children }) => {
                  const expanded = !collapsed.has(category.id);
                  return (
                    <Fragment key={category.id}>
                      <CategoryRow
                        category={category}
                        depth={0}
                        hasChildren={children.length > 0}
                        expanded={expanded}
                        onToggle={() => toggleCollapsed(category.id)}
                        canManage={canManage}
                      />
                      {children.length > 0 && expanded
                        ? children.map((child) => (
                            <CategoryRow
                              key={child.id}
                              category={child}
                              depth={1}
                              hasChildren={false}
                              expanded={false}
                              onToggle={() => {}}
                              canManage={canManage}
                            />
                          ))
                        : null}
                    </Fragment>
                  );
                })
              )}
            </DataTable>
          </div>
        ) : null}

        {!loading && resolvedPhase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar las categorías." />
        ) : null}

        {!loading && resolvedPhase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {!loading && resolvedPhase === "error" ? (
          <CatalogRetry
            message="No pudimos cargar las categorías. Intentá nuevamente."
            onRetry={() => {
              void categoriesQuery.refetch();
            }}
          />
        ) : null}
      </div>
    </section>
  );
}
