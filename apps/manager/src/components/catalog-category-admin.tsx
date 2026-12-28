import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  FolderTree,
  Pencil,
  Plus,
} from "lucide-react";
import { Fragment, useEffect, useState, type FormEvent } from "react";
import { CategoryFormModal } from "@/components/catalog-category-admin-form";
import { ClassificationArchiveAction } from "@/components/catalog-classification-admin";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogRetry,
} from "@/components/catalog-states";
import { DataTable, DataTableCell, type DataTableColumn } from "@/components/data-table";
import { ListFilters } from "@/components/list-filters";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ModalTrigger } from "@/components/ui/modal";
import {
  ListClassificationQuerySchema,
  classificationCategoriesQueryOptions,
  classificationQueryFailure,
  type CatalogCategory,
} from "@/lib/catalog-classification";
import { buildCategoryForest } from "@/lib/catalog-classification-model";

type CategoryFilters = { query: string; includeArchived: boolean };

function productsText(count: number): string {
  return `${count} ${count === 1 ? "producto" : "productos"}`;
}

function CategoryName({
  category,
  depth,
  hasChildren,
  expanded,
  onToggle,
}: {
  category: CatalogCategory;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <th scope="row" className="px-3 py-3.5 font-medium text-foreground">
      <div className={depth === 0 ? "flex items-center gap-3" : "flex items-center gap-3 pl-8"}>
        <span
          aria-hidden="true"
          className="grid size-8 shrink-0 place-items-center rounded-md bg-muted text-muted-foreground [&_svg]:size-4"
        >
          {depth === 0 ? <FolderTree /> : <CornerDownRight />}
        </span>
        <span className="min-w-0 break-words">{category.name}</span>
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
  onEdit,
}: {
  category: CatalogCategory;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  onToggle: () => void;
  canManage: boolean;
  onEdit: () => void;
}) {
  const archived = category.archivedAt !== null;
  return (
    <tr className="transition-colors hover:bg-muted/50 motion-reduce:transition-none">
      <CategoryName
        category={category}
        depth={depth}
        hasChildren={hasChildren}
        expanded={expanded}
        onToggle={onToggle}
      />
      <DataTableCell align="end">{category.sortOrder}</DataTableCell>
      <DataTableCell align="end">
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
              <ModalTrigger
                label={`Editar ${category.name}`}
                icon={Pencil}
                iconOnly
                onClick={onEdit}
              />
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
  const [queryInput, setQueryInput] = useState("");
  const [includeArchivedInput, setIncludeArchivedInput] = useState(false);
  const [filters, setFilters] = useState<CategoryFilters>({
    query: "",
    includeArchived: false,
  });
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const [editor, setEditor] = useState<{ category: CatalogCategory | null } | null>(null);
  const parsedQuery = ListClassificationQuerySchema.safeParse({
    query: filters.query.length > 0 ? filters.query : undefined,
    includeArchived: filters.includeArchived ? "true" : undefined,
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
  const usingAllCategories =
    filters.query.length === 0 && !filters.includeArchived;
  const parentOptionsQuery = useQuery({
    ...classificationCategoriesQueryOptions({}, queryClient),
    enabled: canRead && canManage && editor !== null && !usingAllCategories,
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

  const loading =
    isUnauthenticated ||
    (canRead && parsedQuery.success && categoriesQuery.isLoading);
  const denied = !canRead || failure?.kind === "forbidden";
  const invalid = !parsedQuery.success || failure?.kind === "invalid";
  const errored =
    failure !== null &&
    failure.kind !== "unauthenticated" &&
    failure.kind !== "forbidden" &&
    failure.kind !== "invalid";
  const ready =
    !loading && !denied && !invalid && !errored && categoriesQuery.data !== undefined;
  const categories = categoriesQuery.data ?? [];
  const forest = buildCategoryForest(categories);
  const allCategories = usingAllCategories
    ? categories
    : (parentOptionsQuery.data ?? categories);
  const filtered = filters.query.length > 0 || filters.includeArchived;
  const columns: DataTableColumn[] = [
    { label: "Categoría", className: "w-1/2" },
    { label: "Orden", align: "end", className: "w-20" },
    { label: "Productos", align: "end", className: "w-28" },
    { label: "Estado", className: "w-28 text-center" },
    ...(canManage ? [{ label: "Acciones", align: "end" as const, className: "w-32" }] : []),
  ];

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilters({ query: queryInput.trim(), includeArchived: includeArchivedInput });
  }

  function handleFilterClear() {
    setQueryInput("");
    setIncludeArchivedInput(false);
    setFilters({ query: "", includeArchived: false });
  }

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

  return (
    <section aria-labelledby="categories-title" className="space-y-6">
      <PageHeader
        title="Categorías"
        titleId="categories-title"
        description="Organizá las categorías del catálogo en dos niveles."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
          { label: "Categorías" },
        ]}
        actions={
          canManage ? (
            <ModalTrigger
              label="Nueva categoría"
              icon={Plus}
              variant="default"
              size="default"
              onClick={() => setEditor({ category: null })}
            />
          ) : undefined
        }
      />

      <div className="space-y-4">
        <ListFilters
          idPrefix="category"
          label="Filtrar categorías"
          searchLabel="Buscar categorías"
          archivedLabel="Incluir archivadas"
          query={queryInput}
          includeArchived={includeArchivedInput}
          onQueryChange={setQueryInput}
          onIncludeArchivedChange={setIncludeArchivedInput}
          onSubmit={handleFilterSubmit}
          onClear={handleFilterClear}
        />

        {loading ? (
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            Cargando categorías…
          </p>
        ) : null}

        {!loading && denied ? (
          <CatalogDenied message="No tenés permiso para consultar las categorías." />
        ) : null}

        {!loading && !denied && invalid ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {!loading && !denied && !invalid && errored ? (
          <CatalogRetry
            message="No pudimos cargar las categorías. Intentá nuevamente."
            onRetry={() => {
              void categoriesQuery.refetch();
            }}
          />
        ) : null}

        {ready && forest.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {filtered
              ? "No encontramos categorías con esos criterios."
              : "Todavía no hay categorías en el catálogo."}
          </p>
        ) : null}

        {ready && forest.length > 0 ? (
          <DataTable variant="framed" label="Categorías del catálogo" className="min-w-2xl" columns={columns}>
            {forest.map(({ category, children }) => {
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
                    onEdit={() => setEditor({ category })}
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
                          onEdit={() => setEditor({ category: child })}
                        />
                      ))
                    : null}
                </Fragment>
              );
            })}
          </DataTable>
        ) : null}
      </div>

      {editor ? (
        <CategoryFormModal
          key={editor.category?.id ?? "new"}
          category={editor.category}
          allCategories={allCategories}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </section>
  );
}
