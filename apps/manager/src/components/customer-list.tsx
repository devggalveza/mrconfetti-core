import { Link, useNavigate } from "@tanstack/react-router";
import { Plus, User } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogDenied, CatalogFormAlert, CatalogRetry } from "@/components/catalog-states";
import { DataTable, DataTableCell, DataTableTitle } from "@/components/data-table";
import { ListFilters } from "@/components/list-filters";
import { useStaffProfile } from "@/components/manager-access-guard";
import { PageHeader } from "@/components/page-header";
import { StatusBadge } from "@/components/status-badge";
import { buttonVariants } from "@/components/ui/button";
import {
  customerTaxIdLabel,
  customerTypeLabel,
  listCustomers,
  type CustomerListResponse,
} from "@/lib/customers-api";
import { ListCustomersQuerySchema } from "@/lib/customers-contracts";
import { API_BASE } from "@/lib/server-api";

type ListState =
  | { phase: "loading" }
  | { phase: "denied" }
  | { phase: "invalid" }
  | { phase: "not-found" }
  | { phase: "error" }
  | { phase: "ready"; customers: CustomerListResponse };

type ListRequest = {
  query: string;
  includeArchived: boolean;
  nonce: number;
};

export function CustomerList() {
  const navigate = useNavigate();
  const profile = useStaffProfile();
  const canManage = profile.capabilities.includes("customers:manage");
  const [queryInput, setQueryInput] = useState("");
  const [includeArchivedInput, setIncludeArchivedInput] = useState(false);
  const [request, setRequest] = useState<ListRequest>({
    query: "",
    includeArchived: false,
    nonce: 0,
  });
  const [state, setState] = useState<ListState>({ phase: "loading" });
  const startedRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    const loadKey = `${request.query}|${request.includeArchived}|${request.nonce}`;
    if (startedRef.current === loadKey) {
      return;
    }
    startedRef.current = loadKey;
    const parsedQuery = ListCustomersQuerySchema.safeParse({
      query: request.query.length > 0 ? request.query : undefined,
      includeArchived: request.includeArchived ? "true" : undefined,
    });
    if (!parsedQuery.success) {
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
    void listCustomers(API_BASE, {
      query: parsedQuery.data.query,
      includeArchived: parsedQuery.data.includeArchived,
    }).then((result) => {
      if (requestIdRef.current !== requestId) {
        return;
      }
      if (result.ok) {
        setState({ phase: "ready", customers: result.data });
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
      if (result.failure.kind === "not-found") {
        setState({ phase: "not-found" });
        return;
      }
      setState({ phase: "error" });
    });
  }, [request, navigate]);

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setRequest((current) => ({
      query: queryInput.trim(),
      includeArchived: includeArchivedInput,
      nonce: current.nonce + 1,
    }));
  }

  function handleClear() {
    setQueryInput("");
    setIncludeArchivedInput(false);
    setRequest((current) => ({
      query: "",
      includeArchived: false,
      nonce: current.nonce + 1,
    }));
  }

  function handleRetry() {
    setState({ phase: "loading" });
    setRequest((current) => ({
      query: current.query,
      includeArchived: current.includeArchived,
      nonce: current.nonce + 1,
    }));
  }

  const filtered = request.query.length > 0 || request.includeArchived;

  return (
    <section aria-labelledby="customers-title" className="space-y-6">
      <PageHeader
        title="Clientes"
        titleId="customers-title"
        description="Consultá y gestioná los clientes registrados."
        breadcrumb={[{ label: "Inicio", to: "/" }, { label: "Clientes", to: "/clientes" }]}
        actions={
          canManage ? (
            <Link to="/clientes/nuevo" className={buttonVariants()}>
              <Plus aria-hidden="true" />
              Nuevo cliente
            </Link>
          ) : undefined
        }
      />

      <div className="space-y-4 rounded-xl border bg-card p-4 text-card-foreground">
        <ListFilters
          idPrefix="customer"
          label="Filtrar clientes"
          searchLabel="Buscar clientes"
          archivedLabel="Incluir archivados"
          query={queryInput}
          includeArchived={includeArchivedInput}
          onQueryChange={setQueryInput}
          onIncludeArchivedChange={setIncludeArchivedInput}
          onSubmit={handleSearch}
          onClear={handleClear}
        />

        {state.phase === "loading" ? (
          <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
            Cargando clientes…
          </p>
        ) : null}

        {state.phase === "denied" ? (
          <CatalogDenied message="No tenés permiso para consultar los clientes." />
        ) : null}

        {state.phase === "invalid" ? (
          <CatalogFormAlert message="El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." />
        ) : null}

        {state.phase === "not-found" ? (
          <p
            role="status"
            className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground"
          >
            No encontramos el listado de clientes.
          </p>
        ) : null}

        {state.phase === "error" ? (
          <CatalogRetry
            message="No pudimos cargar los clientes. Intentá nuevamente."
            onRetry={handleRetry}
          />
        ) : null}

        {state.phase === "ready" && state.customers.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
            {filtered
              ? "No encontramos clientes con esos criterios."
              : "Todavía no hay clientes registrados."}
          </p>
        ) : null}

        {state.phase === "ready" && state.customers.length > 0 ? (
          <DataTable
            label="Listado de clientes"
            className="min-w-2xl"
            columns={[
              { label: "Cliente" },
              { label: "Tipo" },
              { label: "Identificación fiscal" },
              { label: "Teléfono" },
              { label: "Estado" },
            ]}
          >
            {state.customers.map((customer) => (
              <tr key={customer.id}>
                <DataTableTitle icon={<User />}>
                  <Link
                    to="/clientes/$customerId"
                    params={{ customerId: customer.id }}
                    className="underline-offset-4 hover:underline"
                  >
                    {customer.name}
                  </Link>
                </DataTableTitle>
                <DataTableCell>{customerTypeLabel(customer.type)}</DataTableCell>
                <DataTableCell>{customerTaxIdLabel(customer)}</DataTableCell>
                <DataTableCell>{customer.phone ? customer.phone : "—"}</DataTableCell>
                <DataTableCell>
                  {customer.archivedAt !== null ? (
                    <StatusBadge tone="neutral">Archivado</StatusBadge>
                  ) : (
                    <StatusBadge tone="success">Activo</StatusBadge>
                  )}
                </DataTableCell>
              </tr>
            ))}
          </DataTable>
        ) : null}
      </div>
    </section>
  );
}
