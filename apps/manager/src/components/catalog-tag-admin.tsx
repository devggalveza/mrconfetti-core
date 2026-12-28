import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { Pencil, Plus, Tag } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { ClassificationArchiveAction } from "@/components/catalog-classification-admin";
import {
  CatalogDenied,
  CatalogFormAlert,
  CatalogRetry,
} from "@/components/catalog-states";
import { TagFormModal } from "@/components/catalog-tag-admin-form";
import { DataTable, DataTableCell, DataTableTitle, type DataTableColumn } from "@/components/data-table";
import { ListFilters } from "@/components/list-filters";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { ModalTrigger } from "@/components/ui/modal";
import {
  ListClassificationQuerySchema,
  classificationQueryFailure,
  classificationTagsQueryOptions,
  type CatalogTag,
} from "@/lib/catalog-classification";

type TagFilters = { query: string; includeArchived: boolean };

function productsText(count: number): string {
  return `${count} ${count === 1 ? "producto" : "productos"}`;
}

export function CatalogTagAdmin() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const profile = useStaffProfile();
  const canRead = profile.capabilities.includes("catalog:read");
  const canManage = profile.capabilities.includes("catalog:manage");
  const [queryInput, setQueryInput] = useState("");
  const [includeArchivedInput, setIncludeArchivedInput] = useState(false);
  const [filters, setFilters] = useState<TagFilters>({ query: "", includeArchived: false });
  const [editor, setEditor] = useState<{ tag: CatalogTag | null } | null>(null);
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

  const loading = isUnauthenticated || (canRead && parsedQuery.success && tagsQuery.isLoading);
  const denied = !canRead || failure?.kind === "forbidden";
  const invalid = !parsedQuery.success || failure?.kind === "invalid";
  const errored =
    failure !== null &&
    failure.kind !== "unauthenticated" &&
    failure.kind !== "forbidden" &&
    failure.kind !== "invalid";
  const ready = !loading && !denied && !invalid && !errored && tagsQuery.data !== undefined;
  const tags = tagsQuery.data ?? [];
  const filtered = filters.query.length > 0 || filters.includeArchived;
  const columns: DataTableColumn[] = [
    { label: "Etiqueta", className: "w-1/2" },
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

  return (
    <section aria-labelledby="tags-title" className="space-y-6">
      <PageHeader
        title="Etiquetas"
        titleId="tags-title"
        description="Gestioná las etiquetas que agrupan productos del catálogo."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
          { label: "Etiquetas" },
        ]}
        actions={
          canManage ? (
            <ModalTrigger
              label="Nueva etiqueta"
              icon={Plus}
              variant="default"
              size="default"
              onClick={() => setEditor({ tag: null })}
            />
          ) : undefined
        }
      />

      <div className="space-y-4">
        <ListFilters
          idPrefix="tag"
          label="Filtrar etiquetas"
          searchLabel="Buscar etiquetas"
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
            Cargando etiquetas…
          </p>
        ) : null}

        {!loading && denied ? (
          <CatalogDenied message="No tenés permiso para consultar las etiquetas." />
        ) : null}

        {!loading && !denied && invalid ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {!loading && !denied && !invalid && errored ? (
          <CatalogRetry
            message="No pudimos cargar las etiquetas. Intentá nuevamente."
            onRetry={() => {
              void tagsQuery.refetch();
            }}
          />
        ) : null}

        {ready && tags.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {filtered
              ? "No encontramos etiquetas con esos criterios."
              : "Todavía no hay etiquetas en el catálogo."}
          </p>
        ) : null}

        {ready && tags.length > 0 ? (
          <DataTable variant="framed" label="Etiquetas del catálogo" className="min-w-xl" columns={columns}>
            {tags.map((tag) => {
              const archived = tag.archivedAt !== null;
              return (
                <tr
                  key={tag.id}
                  className="transition-colors hover:bg-muted/50 motion-reduce:transition-none"
                >
                  <DataTableTitle icon={<Tag />}>{tag.name}</DataTableTitle>
                  <DataTableCell align="end">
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
                          <ModalTrigger
                            label={`Editar ${tag.name}`}
                            icon={Pencil}
                            iconOnly
                            onClick={() => setEditor({ tag })}
                          />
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
            })}
          </DataTable>
        ) : null}
      </div>

      {editor ? (
        <TagFormModal
          key={editor.tag?.id ?? "new"}
          tag={editor.tag}
          onClose={() => setEditor(null)}
        />
      ) : null}
    </section>
  );
}
