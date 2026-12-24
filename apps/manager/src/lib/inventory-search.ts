import type { SearchMiddleware } from "@tanstack/react-router";

export type InventorySearch = {
  q?: string;
  archivados?: true;
};

function readQuery(value: unknown): string | undefined {
  if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
    return undefined;
  }
  return String(value).trim() || undefined;
}

export function validateInventorySearch(search: Record<string, unknown>): InventorySearch {
  const result: InventorySearch = {};
  if ("q" in search) {
    result.q = readQuery(search.q);
  }
  if ("archivados" in search) {
    result.archivados = search.archivados === true ? true : undefined;
  }
  return result;
}

export const retainInventorySearch: SearchMiddleware<InventorySearch> = ({ search, next }) => {
  const result = next(search);
  if ("q" in result || "archivados" in result) {
    return result;
  }
  return { ...result, q: search.q, archivados: search.archivados };
};
