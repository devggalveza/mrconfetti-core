import type { InventoryStockResponse } from "@/lib/inventory-api";

export function InventoryStockSummary({ rows }: { rows: InventoryStockResponse[] }) {
  const available = rows.filter((row) => row.available > 0).length;
  const unavailable = rows.length - available;

  return (
    <section
      aria-label="Resumen de lo cargado"
      className="flex flex-col gap-4 rounded-xl border bg-card p-5 text-card-foreground sm:flex-row sm:items-center sm:gap-8"
    >
      <div className="sm:border-r sm:pr-8">
        <p className="text-sm text-muted-foreground">Presentaciones cargadas</p>
        <p className="mt-1 text-2xl font-semibold tabular-nums">{rows.length}</p>
      </div>
      <div className="w-full max-w-sm space-y-3">
        <div aria-hidden="true" className="flex h-1.5 gap-1">
          {available > 0 ? (
            <span className="rounded-full bg-success-solid" style={{ flexGrow: available }} />
          ) : null}
          {unavailable > 0 ? (
            <span className="rounded-full bg-danger-solid" style={{ flexGrow: unavailable }} />
          ) : null}
        </div>
        <dl className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-1 rounded-full bg-success-solid" />
            <dt className="text-muted-foreground">Con disponible:</dt>
            <dd className="font-semibold tabular-nums">{available}</dd>
          </div>
          <div className="flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-1 rounded-full bg-danger-solid" />
            <dt className="text-muted-foreground">Sin disponible:</dt>
            <dd className="font-semibold tabular-nums">{unavailable}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
}
