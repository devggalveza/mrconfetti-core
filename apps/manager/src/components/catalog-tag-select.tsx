import { useNavigate } from "@tanstack/react-router";
import { useRef, useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FIELD_INPUT_CLASS, FIELD_LABEL_CLASS } from "@/components/ui/field";
import {
  classificationMutationFailure,
  type CatalogTag,
} from "@/lib/catalog-classification";
import type { CatalogTagRef } from "@/lib/catalog-contracts";
import { cn } from "@/lib/utils";

function normalizeSearchText(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function searchWords(query: string): string[] {
  return normalizeSearchText(query).split(/\s+/).filter(Boolean);
}

function tagLabel(name: string, archived: boolean): string {
  return archived ? `${name} (archivada)` : name;
}

export function CatalogTagSelect({
  idPrefix,
  tags,
  selectedIds,
  knownTags = [],
  disabled = false,
  onChange,
  onCreateTag,
}: {
  idPrefix: string;
  tags: readonly CatalogTagRef[];
  selectedIds: readonly string[];
  knownTags?: readonly CatalogTagRef[];
  disabled?: boolean;
  onChange: (ids: string[]) => void;
  onCreateTag?: (name: string) => Promise<CatalogTag>;
}) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [newName, setNewName] = useState("");
  const [createdTags, setCreatedTags] = useState<CatalogTagRef[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const searchId = `${idPrefix}-tag-search`;
  const createId = `${idPrefix}-tag-new`;
  const words = searchWords(search);
  const available = [
    ...tags,
    ...createdTags.filter((created) => !tags.some((tag) => tag.id === created.id)),
  ];
  const filtered =
    words.length === 0
      ? available
      : available.filter((tag) => {
          const text = normalizeSearchText(tag.name);
          return words.every((word) => text.includes(word));
        });
  const allKnown = [...available, ...knownTags, ...createdTags];
  const selectedTags = selectedIds.map((id) => {
    const tag = allKnown.find((item) => item.id === id);
    const archived = tag === undefined ? false : !tags.some((item) => item.id === id) &&
      (tag.archivedAt ?? null) !== null;
    return {
      id,
      name: tag?.name ?? id,
      archived,
    };
  });

  function toggleTag(tagId: string, checked: boolean) {
    if (checked) {
      onChange(selectedIds.some((id) => id === tagId) ? [...selectedIds] : [...selectedIds, tagId]);
      return;
    }
    onChange(selectedIds.filter((id) => id !== tagId));
  }

  async function createTag() {
    if (disabled || creating || onCreateTag === undefined) {
      return;
    }
    const trimmed = newName.trim();
    if (trimmed.length === 0) {
      setCreateError("Ingresá un nombre para la etiqueta.");
      return;
    }
    setCreating(true);
    setCreateError(null);
    try {
      const created = await onCreateTag(trimmed);
      const ref: CatalogTagRef = {
        id: created.id,
        name: created.name,
        archivedAt: created.archivedAt,
      };
      setCreatedTags((current) =>
        current.some((tag) => tag.id === ref.id) ? current : [...current, ref],
      );
      const latestIds = selectedIdsRef.current;
      if (!latestIds.some((id) => id === ref.id)) {
        onChange([...latestIds, ref.id]);
      }
      setNewName("");
    } catch (error) {
      const failure = classificationMutationFailure(error);
      if (failure.kind === "unauthenticated") {
        void navigate({ to: "/login", replace: true });
        return;
      }
      if (failure.kind === "forbidden") {
        setCreateError("No tenés permiso para crear etiquetas.");
        return;
      }
      if (failure.kind === "conflict") {
        setCreateError("Ya existe una etiqueta con ese nombre.");
        return;
      }
      if (failure.kind === "invalid") {
        setCreateError("Ingresá un nombre válido para la etiqueta.");
        return;
      }
      setCreateError("No pudimos crear la etiqueta. Intentá nuevamente.");
    } finally {
      setCreating(false);
    }
  }

  function handleCreateKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter") {
      event.preventDefault();
      void createTag();
    }
  }

  return (
    <div data-slot="tag-select" className="space-y-3">
      <p className={FIELD_LABEL_CLASS}>Etiquetas</p>
      <div
        aria-label="Etiquetas seleccionadas"
        className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-card px-2 py-1.5"
      >
        {selectedTags.length === 0 ? (
          <span className="text-sm text-muted-foreground">Sin etiquetas</span>
        ) : (
          selectedTags.map((tag) => (
            <span
              key={tag.id}
              className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs font-medium text-foreground"
            >
              <span className="truncate">{tagLabel(tag.name, tag.archived)}</span>
              <button
                type="button"
                aria-label={`Quitar etiqueta ${tag.name}`}
                title={`Quitar etiqueta ${tag.name}`}
                disabled={disabled}
                onClick={() => toggleTag(tag.id, false)}
                className="grid size-4 shrink-0 place-items-center rounded-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))
        )}
      </div>
      <div className="space-y-2">
        <label htmlFor={searchId} className="sr-only">
          Buscar etiqueta
        </label>
        <input
          id={searchId}
          type="search"
          autoComplete="off"
          aria-label="Buscar etiqueta"
          placeholder="Buscar etiqueta"
          value={search}
          disabled={disabled}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
            }
          }}
          className={cn(FIELD_INPUT_CLASS, "h-9")}
        />
        {filtered.length === 0 ? (
          <p role="status" className="text-xs text-muted-foreground">
            {search.trim().length > 0
              ? "No encontramos etiquetas con esa búsqueda."
              : "No hay etiquetas disponibles."}
          </p>
        ) : (
          <div className="flex flex-wrap gap-x-4 gap-y-2">
            {filtered.map((tag) => {
              const checked = selectedIds.includes(tag.id);
              return (
                <label
                  key={tag.id}
                  className="inline-flex items-center gap-2 text-sm text-foreground"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disabled}
                    onChange={(event) => toggleTag(tag.id, event.target.checked)}
                    className="size-4 rounded accent-primary focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                  />
                  {tag.name}
                </label>
              );
            })}
          </div>
        )}
      </div>
      {onCreateTag !== undefined ? (
        <div className="space-y-2">
          <label htmlFor={createId} className="sr-only">
            Nueva etiqueta
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id={createId}
              type="text"
              autoComplete="off"
              aria-label="Nueva etiqueta"
              placeholder="Nombre de la nueva etiqueta"
              value={newName}
              disabled={disabled || creating}
              aria-invalid={createError ? "true" : undefined}
              onChange={(event) => {
                setNewName(event.target.value);
                setCreateError(null);
              }}
              onKeyDown={handleCreateKeyDown}
              className={cn(FIELD_INPUT_CLASS, "h-9 min-w-40 flex-1")}
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9"
              disabled={disabled || creating}
              onClick={() => {
                void createTag();
              }}
            >
              {creating ? "Creando…" : "Crear etiqueta"}
            </Button>
          </div>
          {createError ? (
            <p role="alert" className="text-sm text-destructive">
              {createError}
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
