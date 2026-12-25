import { Link, useNavigate } from "@tanstack/react-router";
import { Package, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  CATALOG_DEFAULT_PAGE_SIZE,
  CatalogListFilters,
  type CatalogPageSize,
} from "@/components/catalog-list-filters";
import { CatalogListPagination } from "@/components/catalog-list-pagination";
import { CatalogListSkeleton } from "@/components/catalog-list-skeleton";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { DataTable, DataTableCell, DataTableTitle } from "@/components/data-table";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { listCatalogProducts, type CatalogProductListResponse } from "@/lib/catalog-api";
import { ListCatalogQuerySchema } from "@/lib/catalog-contracts";
import { API_BASE } from "@/lib/server-api";

const SEARCH_DEBOUNCE_MS = 300;

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "invalid" }
  | { phase: "error" }
  | { phase: "ready"; products: CatalogProductListResponse; hasNext: boolean };

export function CatalogProductList() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("catalog:manage");
  const [queryInput, setQueryInput] = useState("");
  const [query, setQuery] = useState("");
  const [includeArchived, setIncludeArchived] = useState(false);
  const [pageSize, setPageSize] = useState<CatalogPageSize>(CATALOG_DEFAULT_PAGE_SIZE);
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);
  const currentCursor = cursors[cursors.length - 1];
  const page = cursors.length;

  useEffect(() => {
    const nextQuery = queryInput.trim();
    if (nextQuery === query) {
      return;
    }
    const timer = setTimeout(() => {
      setState({ phase: "loading" });
      setQuery(nextQuery);
      setCursors([undefined]);
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [queryInput, query]);

  useEffect(() => {
    const loadKey = `${query}|${includeArchived}|${pageSize}|${currentCursor ?? ""}|${nonce}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    const parsedQuery = ListCatalogQuerySchema.safeParse({
      query: query.length > 0 ? query : undefined,
      includeArchived: includeArchived ? "true" : undefined,
      limit: pageSize + 1,
      after: currentCursor,
    });
    if (!parsedQuery.success) {
      requestIdRef.current += 1;
      setState({ phase: "invalid" });
      return;
    }
    if (!API_BASE) {
      requestIdRef.current += 1;
      setState({ phase: "error" });
      return;
    }
    const requestId = requestIdRef.current + 1;
    requestIdRef.current = requestId;
    setState({ phase: "loading" });
    void listCatalogProducts(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
      limit: parsedQuery.data.limit,
      after: parsedQuery.data.after,
    }).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({
          phase: "ready",
          products: result.data.slice(0, pageSize),
          hasNext: result.data.length > pageSize,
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
  }, [query, includeArchived, pageSize, currentCursor, nonce, navigate]);

  function handleIncludeArchivedChange(checked: boolean) {
    setState({ phase: "loading" });
    setIncludeArchived(checked);
    setQuery(queryInput.trim());
    setCursors([undefined]);
  }

  function handlePageSizeChange(nextPageSize: CatalogPageSize) {
    if (nextPageSize === pageSize) {
      return;
    }
    setState({ phase: "loading" });
    setPageSize(nextPageSize);
    setQuery(queryInput.trim());
    setCursors([undefined]);
  }

  function handlePreviousPage() {
    if (cursors.length <= 1) {
      return;
    }
    setState({ phase: "loading" });
    setCursors((current) => (current.length > 1 ? current.slice(0, -1) : current));
  }

  function handleNextPage() {
    if (state.phase !== "ready" || !state.hasNext) {
      return;
    }
    const lastProduct = state.products[state.products.length - 1];
    if (!lastProduct) {
      return;
    }
    setState({ phase: "loading" });
    setCursors((current) => [...current, lastProduct.id]);
  }

  function handleRetry() {
    setState({ phase: "loading" });
    setNonce((current) => current + 1);
  }

  const filtered = query.length > 0 || includeArchived;

  return (
    <section aria-labelledby="catalog-title" className="space-y-6">
      <PageHeader
        title="Catálogo"
        titleId="catalog-title"
        className="border-b pb-6"
        description="Consultá y gestioná los productos del catálogo."
        breadcrumb={[
          { label: "Inicio", to: "/" },
          { label: "Catálogo", to: "/catalogo" },
        ]}
        actions={
          canManage ? (
            <Link to="/catalogo/nuevo" className={buttonVariants({ className: "min-h-11" })}>
              <Plus aria-hidden="true" />
              Nuevo producto
            </Link>
          ) : undefined
        }
      />

      <div className="space-y-4">
        <CatalogListFilters
          query={queryInput}
          includeArchived={includeArchived}
          pageSize={pageSize}
          onQueryChange={setQueryInput}
          onIncludeArchivedChange={handleIncludeArchivedChange}
          onPageSizeChange={handlePageSizeChange}
        />

        {state.phase === "loading" ? <CatalogListSkeleton canManage={canManage} /> : null}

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
            variant="framed"
            label="Productos del catálogo"
            className="min-w-2xl"
            columns={[
              { label: "Producto" },
              { label: "Variantes", align: "end" },
              { label: "Presentaciones", align: "end" },
              { label: "Estado" },
              ...(canManage ? [{ label: "Acción", align: "end" as const }] : []),
            ]}
            footer={
              <CatalogListPagination
                page={page}
                hasPrevious={cursors.length > 1}
                hasNext={state.hasNext}
                onPrevious={handlePreviousPage}
                onNext={handleNextPage}
              />
            }
          >
            {state.products.map((product) => (
              <tr
                key={product.id}
                className="transition-colors hover:bg-muted/50 motion-reduce:transition-none"
              >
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
      </div>
    </section>
  );
}
