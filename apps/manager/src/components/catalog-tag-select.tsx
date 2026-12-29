import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { SearchSelect } from "@/components/ui/search-select";
import {
  classificationMutationFailure,
  type CatalogTag,
} from "@/lib/catalog-classification";
import type { CatalogTagRef } from "@/lib/catalog-contracts";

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
  const [createdTags, setCreatedTags] = useState<CatalogTagRef[]>([]);
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const selectedIdsRef = useRef(selectedIds);
  selectedIdsRef.current = selectedIds;
  const available = [
    ...tags,
    ...createdTags.filter((created) => !tags.some((tag) => tag.id === created.id)),
  ];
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

  async function createTag(trimmed: string) {
    if (disabled || creating || onCreateTag === undefined) {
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

  return (
    <div className="space-y-2">
      <SearchSelect
        multiple
        id={`${idPrefix}-tag-search`}
        label="Etiquetas"
        placeholder="Buscar etiqueta"
        options={available.map((tag) => ({ id: tag.id, label: tag.name }))}
        value={selectedTags.map((tag) => ({ id: tag.id, label: tagLabel(tag.name, tag.archived) }))}
        removeLabel="Quitar etiqueta"
        disabled={disabled}
        onChange={onChange}
        create={onCreateTag ? { label: "Crear etiqueta", pending: creating, run: createTag } : undefined}
      />
      {createError && <p role="alert" className="text-sm text-destructive">{createError}</p>}
    </div>
  );
}
