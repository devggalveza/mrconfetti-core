"use client";

import { Search } from "lucide-react";
import type { FormEvent } from "react";
import { Button } from "@/components/ui/button";

export function ListFilters({
  idPrefix,
  label,
  searchLabel,
  archivedLabel,
  query,
  includeArchived,
  onQueryChange,
  onIncludeArchivedChange,
  onSubmit,
  onClear,
}: {
  idPrefix: string;
  label: string;
  searchLabel: string;
  archivedLabel: string;
  query: string;
  includeArchived: boolean;
  onQueryChange: (value: string) => void;
  onIncludeArchivedChange: (value: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onClear: () => void;
}) {
  const searchId = `${idPrefix}-search`;
  const archivedId = `${idPrefix}-include-archived`;

  return (
    <form
      aria-label={label}
      className="flex flex-wrap items-center justify-between gap-3"
      onSubmit={onSubmit}
    >
      <div className="relative w-full sm:w-72">
        <label htmlFor={searchId} className="sr-only">
          {searchLabel}
        </label>
        <input
          id={searchId}
          name="query"
          type="search"
          autoComplete="off"
          placeholder={searchLabel}
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          className="h-9 w-full rounded-lg border border-input bg-card pr-3 pl-9 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
        />
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label
          htmlFor={archivedId}
          className="flex h-9 items-center gap-2 rounded-lg border px-3 text-sm font-medium"
        >
          <input
            id={archivedId}
            name="includeArchived"
            type="checkbox"
            checked={includeArchived}
            onChange={(event) => onIncludeArchivedChange(event.target.checked)}
            className="size-4 accent-primary"
          />
          {archivedLabel}
        </label>
        <Button type="submit" variant="outline">
          Buscar
        </Button>
        <Button type="button" variant="ghost" onClick={onClear}>
          Limpiar
        </Button>
      </div>
    </form>
  );
}
