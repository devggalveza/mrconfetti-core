import { Link, useNavigate } from "@tanstack/react-router";
import { Package, Plus } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { DataTable, DataTableCell, DataTableTitle } from "@/components/data-table";
import { ListFilters } from "@/components/list-filters";
import { useStaffProfile } from "@/components/manager-access-guard";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  listCatalogProducts,
  type CatalogProductListResponse,
} from "@/lib/catalog-api";
import { ListCatalogQuerySchema } from "@/lib/catalog-contracts";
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
  | { phase: "ready"; products: CatalogProductListResponse; end: boolean };

type LoadMoreState = "idle" | "pending" | "failed";

export function CatalogProductList() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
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
    const parsedQuery = ListCatalogQuerySchema.safeParse({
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
    void listCatalogProducts(API_BASE, {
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
          products: result.data,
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
    const lastProduct = state.products[state.products.length - 1];
    if (!lastProduct) {
      return;
    }
    const parsedQuery = ListCatalogQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
      limit: PAGE_LIMIT,
      after: lastProduct.id,
    });
    if (!parsedQuery.success) {
      setLoadMoreState("idle");
      return;
    }
    const requestId = requestIdRef.current;
    setLoadMoreState("pending");
    const result = await listCatalogProducts(API_BASE, {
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
              products: [...current.products, ...result.data],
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
    <section aria-labelledby="catalog-title" className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 id="catalog-title" className="text-2xl font-semibold tracking-tight">
          Catálogo
        </h1>
        {canManage ? (
          <Link to="/catalogo/nuevo" className={buttonVariants()}>
            <Plus aria-hidden="true" />
            Nuevo producto
          </Link>
        ) : null}
      </div>

      <div className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground">
        <ListFilters
          idPrefix="catalog"
          label="Filtrar catálogo"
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
            Cargando catálogo…
          </p>
        ) : null}

        {state.phase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar el catálogo." />
        ) : null}

        {state.phase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {state.phase === "error" ? (
          <CatalogRetry
            message="No pudimos cargar el catálogo. Intentá nuevamente."
            onRetry={handleRetry}
          />
        ) : null}

        {state.phase === "ready" && state.products.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {filtered
              ? "No encontramos productos con esos criterios."
              : "Todavía no hay productos en el catálogo."}
          </p>
        ) : null}

        {state.phase === "ready" && state.products.length > 0 ? (
          <DataTable
            label="Productos del catálogo"
            className="min-w-2xl"
            columns={[
              { label: "Producto" },
              { label: "Variantes", align: "end" },
              { label: "Presentaciones", align: "end" },
              { label: "Estado" },
              ...(canManage ? [{ label: "Acción", align: "end" as const }] : []),
            ]}
          >
            {state.products.map((product) => (
              <tr key={product.id}>
                <DataTableTitle icon={<Package />}>
                  <Link
                    to="/catalogo/$productId"
                    params={{ productId: product.id }}
                    className="underline-offset-4 hover:underline"
                  >
                    {product.name}
                  </Link>
                </DataTableTitle>
                <DataTableCell align="end">{product.variants.length}</DataTableCell>
                <DataTableCell align="end">
                  {product.variants.reduce(
                    (total, variant) => total + variant.presentations.length,
                    0,
                  )}
                </DataTableCell>
                <DataTableCell>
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
            ))}
          </DataTable>
        ) : null}

        {state.phase === "ready" && state.products.length > 0 && !state.end ? (
          loadMoreState === "failed" ? (
            <CatalogRetry
              message="No pudimos cargar más productos. Intentá nuevamente."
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
