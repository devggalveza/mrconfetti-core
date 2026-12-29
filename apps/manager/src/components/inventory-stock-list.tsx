import { Link, useNavigate } from "@tanstack/react-router";
import { Package } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { DataTable, DataTableCell, DataTableTitle } from "@/components/data-table";
import { InventoryAvailableQuantity } from "@/components/inventory-quantity";
import { ListFilters } from "@/components/list-filters";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  listInventoryStock,
  variantLabel,
  type InventoryStockResponse,
} from "@/lib/inventory-api";
import { ListInventoryQuerySchema } from "@/lib/inventory-contracts";
import { packagingSummary, presentationCountText } from "@/lib/inventory-quantity";
import type { InventorySearch } from "@/lib/inventory-search";
import { API_BASE } from "@/lib/server-api";
import { cn } from "@/lib/utils";

const PAGE_LIMIT = 20;
const SECONDARY_COLUMN = "hidden @4xl:table-cell";
const PRIMARY_CELL = "px-2 @4xl:px-3";

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "invalid" }
  | { phase: "error" }
  | { phase: "ready"; rows: InventoryStockResponse[]; end: boolean };

type LoadMoreState = "idle" | "pending" | "failed";

type FocusTarget =
  | { kind: "status" }
  | { kind: "load-more" }
  | { kind: "presentation"; id: string };

const LOADING: ListState = { phase: "loading" };

export function InventoryStockList({ search }: { search: InventorySearch }) {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("stock:manage");
  const canManageCatalog = profile.capabilities.includes("catalog:manage");
  const canReadCatalog = profile.capabilities.includes("catalog:read");
  const query = search.q ?? "";
  const includeArchived = search.archivados === true;
  const appliedKey = JSON.stringify([query, includeArchived]);
  const [inputs, setInputs] = useState({ appliedKey, query, includeArchived });
  if (inputs.appliedKey !== appliedKey) {
    setInputs({ appliedKey, query, includeArchived });
  }
  const [nonce, setNonce] = useState(0);
  const loadKey = JSON.stringify([query, includeArchived, nonce]);
  const [loaded, setLoaded] = useState({ key: loadKey, state: LOADING });
  const state = loaded.key === loadKey ? loaded.state : LOADING;
  const [loadMoreState, setLoadMoreState] = useState<LoadMoreState>("idle");
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const retryRef = useRef<HTMLDivElement>(null);
  const focusRef = useRef<FocusTarget | null>(null);
  const retryingRef = useRef(false);

  useEffect(() => {
    function setState(next: ListState) {
      setLoaded({ key: loadKey, state: next });
    }
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    const parsedQuery = ListInventoryQuerySchema.safeParse({
      query: query.length > 0 ? query : undefined,
      includeArchived: includeArchived ? "true" : undefined,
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
  }, [loadKey, query, includeArchived, navigate]);

  useEffect(() => {
    if (!retryingRef.current || state.phase === "loading") {
      return;
    }
    retryingRef.current = false;
    if (state.phase === "error" && document.activeElement === statusRef.current) {
      retryRef.current?.querySelector("button")?.focus();
    }
  }, [state]);

  useEffect(() => {
    const target = focusRef.current;
    if (target === null) {
      return;
    }
    focusRef.current = null;
    const active = document.activeElement;
    const focusIsFree =
      active === null ||
      active === document.body ||
      (loadMoreRef.current?.contains(active) ?? false);
    if (!focusIsFree) {
      return;
    }
    if (target.kind === "status") {
      statusRef.current?.focus();
    } else if (target.kind === "load-more") {
      loadMoreRef.current?.querySelector("button")?.focus();
    } else {
      tableRef.current
        ?.querySelector<HTMLAnchorElement>(`[data-presentation-id="${CSS.escape(target.id)}"]`)
        ?.focus();
    }
  }, [state, loadMoreState]);

  function applyFilters(nextQuery: string, nextIncludeArchived: boolean) {
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    if (nextQuery === query && nextIncludeArchived === includeArchived) {
      setNonce((current) => current + 1);
      return;
    }
    void navigate({
      to: "/inventario",
      search: {
        q: nextQuery || undefined,
        archivados: nextIncludeArchived || undefined,
      },
    });
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    applyFilters(inputs.query.trim(), inputs.includeArchived);
  }

  function handleClear() {
    setInputs({ appliedKey, query: "", includeArchived: false });
    applyFilters("", false);
  }

  function handleRetry() {
    statusRef.current?.focus();
    retryingRef.current = true;
    requestIdRef.current += 1;
    setLoadMoreState("idle");
    setNonce((current) => current + 1);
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
      query: query.length > 0 ? query : undefined,
      includeArchived: includeArchived ? "true" : undefined,
      limit: PAGE_LIMIT,
      after: lastRow.presentationId,
    });
    if (!parsedQuery.success) {
      setLoadMoreState("idle");
      return;
    }
    const requestId = requestIdRef.current;
    focusRef.current = { kind: "load-more" };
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
      const first = result.data[0];
      focusRef.current = first
        ? { kind: "presentation", id: first.presentationId }
        : { kind: "status" };
      setLoaded({
        key: loadKey,
        state: {
          phase: "ready",
          rows: [...state.rows, ...result.data],
          end: result.data.length < PAGE_LIMIT,
        },
      });
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "unauthenticated") {
      void navigate({ to: "/login", replace: true });
      return;
    }
    if (result.failure.kind === "forbidden") {
      focusRef.current = { kind: "status" };
      setLoaded({ key: loadKey, state: { phase: "denied" } });
      setLoadMoreState("idle");
      return;
    }
    if (result.failure.kind === "invalid") {
      focusRef.current = { kind: "status" };
      setLoaded({ key: loadKey, state: { phase: "invalid" } });
      setLoadMoreState("idle");
      return;
    }
    focusRef.current = { kind: "load-more" };
    setLoadMoreState("failed");
  }

  const empty = state.phase === "ready" && state.rows.length === 0;
  const unfilteredEmpty = empty && query.length === 0 && !includeArchived;
  let status = "";
  if (state.phase === "loading") {
    status = "Cargando inventario…";
  } else if (empty) {
    status =
      query.length > 0 || includeArchived
        ? "No encontramos presentaciones con esos criterios."
        : "Todavía no hay presentaciones para consultar stock.";
  } else if (state.phase === "ready") {
    status = state.end
      ? presentationCountText(state.rows.length)
      : `${state.rows.length} presentaciones cargadas`;
  }

  return (
    <section aria-labelledby="inventory-title" className="space-y-6">
      <PageHeader
        title="Inventario"
        titleId="inventory-title"
        description="Consultá existencias y movimientos por presentación."
        breadcrumb={[{ label: "Inicio", to: "/" }, { label: "Inventario", to: "/inventario" }]}
      />

      <div className="@container space-y-4 rounded-xl border bg-card p-4 text-card-foreground">
        <ListFilters
          idPrefix="inventory"
          label="Filtrar inventario"
          searchLabel="Buscar producto o atributo"
          archivedLabel="Mostrar archivados"
          query={inputs.query}
          includeArchived={inputs.includeArchived}
          onQueryChange={(value) => setInputs((current) => ({ ...current, query: value }))}
          onIncludeArchivedChange={(value) =>
            setInputs((current) => ({ ...current, includeArchived: value }))
          }
          onSubmit={handleSearch}
          onClear={handleClear}
        />

        <p
          ref={statusRef}
          role="status"
          tabIndex={-1}
          className={cn(
            "min-h-5 rounded-sm text-sm text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring",
            empty && "rounded-xl border border-dashed px-4 py-8 text-center",
          )}
        >
          {status}
          {unfilteredEmpty ? (
            <>
              <span className="mt-2 block">
                Primero debe existir un producto con al menos una presentación en el catálogo.
              </span>
              {canManageCatalog ? (
                <span className="mt-4 block">
                  <Link
                    to="/catalogo/nuevo"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Nuevo producto
                  </Link>
                </span>
              ) : canReadCatalog ? (
                <span className="mt-4 block">
                  <Link
                    to="/catalogo"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    Ir al catálogo
                  </Link>
                </span>
              ) : null}
            </>
          ) : null}
        </p>

        {state.phase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar el inventario." />
        ) : null}

        {state.phase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {state.phase === "error" ? (
          <div ref={retryRef}>
            <CatalogRetry
              message="No pudimos cargar el inventario. Intentá nuevamente."
              onRetry={handleRetry}
            />
          </div>
        ) : null}

        {state.phase === "ready" && state.rows.length > 0 ? (
          <div ref={tableRef}>
            <DataTable
              label="Existencias por presentación"
              columns={[
                { label: "Producto", className: PRIMARY_CELL },
                { label: "Empaque", className: SECONDARY_COLUMN },
                { label: "Existencia", align: "end", className: SECONDARY_COLUMN },
                { label: "Reservado", align: "end", className: SECONDARY_COLUMN },
                { label: "Disponible", align: "end", className: PRIMARY_CELL },
                { label: "Estado", className: SECONDARY_COLUMN },
                ...(canManage
                  ? [{ label: "Acción", align: "end" as const, className: SECONDARY_COLUMN }]
                  : []),
              ]}
            >
              {state.rows.map((row) => {
                const archived =
                  row.archivedAt !== null ||
                  row.variantArchivedAt !== null ||
                  row.productArchivedAt !== null;
                const actionLabel = `Agregar stock a ${row.productName} (${variantLabel(row)}, ${packagingSummary(row)})`;
                const badge = archived ? (
                  <StatusBadge tone="neutral">Archivado</StatusBadge>
                ) : row.available > 0 ? (
                  <StatusBadge tone="success">Con disponible</StatusBadge>
                ) : (
                  <StatusBadge tone="danger">Sin disponible</StatusBadge>
                );
                return (
                  <tr key={row.presentationId}>
                    <DataTableTitle
                      icon={<Package />}
                      className={PRIMARY_CELL}
                      iconClassName="hidden @4xl:grid"
                    >
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <Link
                          to="/inventario/$presentationId"
                          params={{ presentationId: row.presentationId }}
                          search={search}
                          data-presentation-id={row.presentationId}
                          className="underline-offset-4 hover:underline"
                        >
                          {row.productName}
                        </Link>
                        <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                          {variantLabel(row)}
                        </p>
                        <p className="mt-0.5 text-xs font-normal text-muted-foreground @4xl:hidden">
                          {packagingSummary(row)}
                        </p>
                        {canManage && !archived ? (
                          <Link
                            to="/inventario/$presentationId"
                            params={{ presentationId: row.presentationId }}
                            search={search}
                            hash="movimiento"
                            aria-label={actionLabel}
                            className={cn(
                              buttonVariants({ variant: "outline", size: "sm" }),
                              "mt-2 h-auto min-h-8 max-w-full whitespace-normal px-2 py-1 text-center leading-tight @4xl:hidden",
                            )}
                          >
                            Agregar stock
                          </Link>
                        ) : null}
                      </div>
                    </DataTableTitle>
                    <DataTableCell className={SECONDARY_COLUMN}>
                      {packagingSummary(row)}
                    </DataTableCell>
                    <DataTableCell align="end" className={SECONDARY_COLUMN}>
                      {row.onHand}
                    </DataTableCell>
                    <DataTableCell align="end" className={SECONDARY_COLUMN}>
                      {row.reserved}
                    </DataTableCell>
                    <DataTableCell align="end" className={cn(PRIMARY_CELL, "font-medium text-foreground")}>
                      <InventoryAvailableQuantity
                        stock={row}
                        valueClassName="text-2xl font-semibold @4xl:text-lg"
                      />
                      <span className="mt-1 block @4xl:hidden">{badge}</span>
                    </DataTableCell>
                    <DataTableCell className={SECONDARY_COLUMN}>{badge}</DataTableCell>
                    {canManage ? (
                      <DataTableCell align="end" className={SECONDARY_COLUMN}>
                        {archived ? null : (
                          <Link
                            to="/inventario/$presentationId"
                            params={{ presentationId: row.presentationId }}
                            search={search}
                            hash="movimiento"
                            aria-label={actionLabel}
                            className={buttonVariants({ variant: "outline", size: "sm" })}
                          >
                            Agregar stock
                          </Link>
                        )}
                      </DataTableCell>
                    ) : null}
                  </tr>
                );
              })}
            </DataTable>
          </div>
        ) : null}

        {state.phase === "ready" && state.rows.length > 0 && !state.end ? (
          <div ref={loadMoreRef}>
            {loadMoreState === "failed" ? (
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
                  className={buttonVariants({
                    variant: "outline",
                    size: "sm",
                    className: "aria-disabled:cursor-default aria-disabled:opacity-50",
                  })}
                  aria-disabled={loadMoreState === "pending"}
                  onClick={() => {
                    void handleLoadMore();
                  }}
                >
                  {loadMoreState === "pending" ? "Cargando más…" : "Cargar más"}
                </button>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
