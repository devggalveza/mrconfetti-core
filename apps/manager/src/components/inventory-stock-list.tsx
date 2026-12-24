import { Link, useNavigate } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { DataTable, DataTableCell, DataTableTitle } from "@/components/data-table";
import { InventoryStockSummary } from "@/components/inventory-stock-summary";
import { ListFilters } from "@/components/list-filters";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  listInventoryStock,
  packagingTypeLabel,
  variantLabel,
  type InventoryStockResponse,
} from "@/lib/inventory-api";
import { ListInventoryQuerySchema } from "@/lib/inventory-contracts";
import { API_BASE } from "@/lib/server-api";

const PAGE_LIMIT = 20;

type ListRequest = {
  query: string;
  includeArchived: boolean;
  nonce: number;
};

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "invalid" }
  | { phase: "error" }
  | { phase: "ready"; rows: InventoryStockResponse[]; end: boolean };

type LoadMoreState = "idle" | "pending" | "failed";

export function InventoryStockList() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("stock:manage");
  const [queryInput, setQueryInput] = useState("");
  const [includeArchivedInput, setIncludeArchivedInput] = useState(false);
  const [request, setRequest] = useState<ListRequest>({
    query: "",
    includeArchived: false,
    nonce: 0,
  });
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const [loadMoreState, setLoadMoreState] = useState<LoadMoreState>("idle");
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${request.query}|${request.includeArchived}|${request.nonce}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    const parsedQuery = ListInventoryQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
      limit: PAGE_LIMIT,
    });
    if (!parsedQuery.success) {
      requestIdRef.current += 1;
      setLoadMoreState("idle");
      setState({ phase: "invalid" });
      return;
    }
    if (!API_BASE) {
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setState({ phase: "loading" });
    setLoadMoreState("idle");
    void listInventoryStock(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
      limit: parsedQuery.data.limit,
    }).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({
          phase: "ready",
          rows: result.data,
          end: result.data.length < PAGE_LIMIT,
        });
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
      if (result.failure.kind === "invalid") {
        setState({ phase: "invalid" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [request, navigate]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setRequest((current) => ({
      query: queryInput.trim(),
      includeArchived: includeArchivedInput,
      nonce: current.nonce + 1,
    }));
  }

  function handleClear() {
    setQueryInput("");
    setIncludeArchivedInput(false);
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setRequest((current) => ({
      query: "",
      includeArchived: false,
      nonce: current.nonce + 1,
    }));
  }

  function handleRetry() {
    setState({ phase: "loading" });
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setRequest((current) => ({
      query: current.query,
      includeArchived: current.includeArchived,
      nonce: current.nonce + 1,
    }));
  }

  async function handleLoadMore() {
    if (
      !API_BASE ||
      state.phase !== "ready" ||
      state.end ||
      loadMoreState === "pending"
    ) {
      return;
    }
    const lastRow = state.rows[state.rows.length - 1];
    if (!lastRow) {
      return;
    }
    const parsedQuery = ListInventoryQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
      limit: PAGE_LIMIT,
      after: lastRow.presentationId,
    });
    if (!parsedQuery.success) {
      setLoadMoreState("idle");
      return;
    }
    const requestId = requestIdRef.current;
    setLoadMoreState("pending");
    const result = await listInventoryStock(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
      limit: parsedQuery.data.limit,
      after: parsedQuery.data.after,
    });
    if (requestIdRef.current !== requestId) {
      return;
    }
    if (result.ok) {
      setState((current) =>
        current.phase === "ready"
          ? {
              phase: "ready",
              rows: [...current.rows, ...result.data],
              end: result.data.length < PAGE_LIMIT,
            }
          : current,
      );
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      setState({ phase: "denied" });
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "invalid") {
      setState({ phase: "invalid" });
      setLoadMoreState("idle");
      return;
    }
    setLoadMoreState("failed");
  }

  const filtered = request.query.length > 0 || request.includeArchived;

  return (
    <section aria-labelledby="inventory-title" className="space-y-6">
      <PageHeader
        title="Inventario"
        titleId="inventory-title"
        description="Consultá existencias y movimientos por presentación."
        breadcrumb={[{ label: "Inicio", to: "/" }, { label: "Inventario" }]}
      />

      {state.phase === "ready" && state.rows.length > 0 ? (
        <InventoryStockSummary rows={state.rows} />
      ) : null}

      <div className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground">
        <ListFilters
          idPrefix="inventory"
          label="Filtrar inventario"
          searchLabel="Buscar productos"
          archivedLabel="Mostrar archivados"
          query={queryInput}
          includeArchived={includeArchivedInput}
          onQueryChange={setQueryInput}
          onIncludeArchivedChange={setIncludeArchivedInput}
          onSubmit={handleSearch}
          onClear={handleClear}
        />

        {state.phase === "loading" ? (
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            Cargando inventario…
          </p>
        ) : null}

        {state.phase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar el inventario." />
        ) : null}

        {state.phase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {state.phase === "error" ? (
          <CatalogRetry
            message="No pudimos cargar el inventario. Intentá nuevamente."
            onRetry={handleRetry}
          />
        ) : null}

        {state.phase === "ready" && state.rows.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {filtered
              ? "No encontramos presentaciones con esos criterios."
              : "Todavía no hay presentaciones para consultar stock."}
          </p>
        ) : null}

        {state.phase === "ready" && state.rows.length > 0 ? (
          <DataTable
            label="Existencias por presentación"
            className="min-w-4xl"
            columns={[
              { label: "Producto" },
              { label: "Empaque" },
              { label: "Existencia", align: "end" },
              { label: "Reservado", align: "end" },
              { label: "Disponible", align: "end" },
              { label: "Estado" },
              ...(canManage ? [{ label: "Acción", align: "end" as const }] : []),
            ]}
          >
            {state.rows.map((row) => {
              const archived =
                row.archivedAt !== null ||
                row.variantArchivedAt !== null ||
                row.productArchivedAt !== null;
              return (
                <tr key={row.presentationId}>
                  <DataTableTitle icon={<Package />}>
                    <div>
                      <Link
                        to="/inventario/$presentationId"
                        params={{ presentationId: row.presentationId }}
                        className="underline-offset-4 hover:underline"
                      >
                        {row.productName}
                      </Link>
                      <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                        {variantLabel(row)}
                      </p>
                    </div>
                  </DataTableTitle>
                  <DataTableCell>
                    {packagingTypeLabel(row.packagingType)} · {row.unitsPerPresentation} unidades
                  </DataTableCell>
                  <DataTableCell align="end">{row.onHand}</DataTableCell>
                  <DataTableCell align="end">{row.reserved}</DataTableCell>
                  <DataTableCell align="end" className="font-medium text-foreground">
                    {row.available}
                  </DataTableCell>
                  <DataTableCell>
                    {archived ? (
                      <StatusBadge tone="neutral">Archivado</StatusBadge>
                    ) : row.available > 0 ? (
                      <StatusBadge tone="success">Con disponible</StatusBadge>
                    ) : (
                      <StatusBadge tone="danger">Sin disponible</StatusBadge>
                    )}
                  </DataTableCell>
                  {canManage ? (
                    <DataTableCell align="end">
                      {archived ? null : (
                        <Link
                          to="/inventario/$presentationId"
                          params={{ presentationId: row.presentationId }}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Registrar movimiento
                        </Link>
                      )}
                    </DataTableCell>
                  ) : null}
                </tr>
              );
            })}
          </DataTable>
        ) : null}

        {state.phase === "ready" && state.rows.length > 0 && !state.end ? (
          loadMoreState === "failed" ? (
            <CatalogRetry
              message="No pudimos cargar más presentaciones. Intentá nuevamente."
              onRetry={() => {
                void handleLoadMore();
              }}
            />
          ) : (
            <div className="flex justify-center">
              <button
                type="button"
                className={buttonVariants({ variant: "outline", size: "sm" })}
                disabled={loadMoreState === "pending"}
                onClick={() => {
                  void handleLoadMore();
                }}
              >
                {loadMoreState === "pending" ? "Cargando más…" : "Cargar más"}
              </button>
            </div>
          )
        ) : null}
      </div>
    </section>
  );
}
