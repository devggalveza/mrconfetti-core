import { CatalogCategorySelect } from "@/components/catalog-category-select";
import { CatalogTagSelect } from "@/components/catalog-tag-select";
import type { CatalogCategory, CatalogTag } from "@/lib/catalog-classification";
import type { CatalogCategoryRef, CatalogTagRef } from "@/lib/catalog-contracts";

export type CatalogClassificationSource = {
  categories: CatalogCategory[];
  tags: CatalogTag[];
  isLoading: boolean;
  isError: boolean;
  createTag: (name: string) => Promise<CatalogTag>;
};

export function CatalogClassificationFields({
  idPrefix,
  classification,
  categoryId,
  tagIds,
  knownCategories,
  knownTags,
  disabled = false,
  onCategoryChange,
  onTagIdsChange,
}: {
  idPrefix: string;
  classification: CatalogClassificationSource;
  categoryId: string | null;
  tagIds: readonly string[];
  knownCategories?: readonly CatalogCategoryRef[];
  knownTags?: readonly CatalogTagRef[];
  disabled?: boolean;
  onCategoryChange: (categoryId: string | null) => void;
  onTagIdsChange: (tagIds: string[]) => void;
}) {
  const unavailable = classification.isLoading || classification.isError;
  return (
    <div data-slot="classification-fields" className="space-y-5">
      {classification.isError ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
        >
          No pudimos cargar las categorías y etiquetas.
        </p>
      ) : null}
      {classification.isLoading ? (
        <p role="status" aria-live="polite" className="text-sm text-muted-foreground">
          Cargando clasificación…
        </p>
      ) : null}
      <CatalogCategorySelect
        idPrefix={`${idPrefix}-category`}
        categories={classification.categories}
        knownCategories={knownCategories}
        value={categoryId}
        disabled={disabled || unavailable}
        onChange={onCategoryChange}
      />
      <CatalogTagSelect
        idPrefix={`${idPrefix}-tags`}
        tags={classification.tags}
        selectedIds={tagIds}
        knownTags={knownTags}
        disabled={disabled || unavailable}
        onChange={onTagIdsChange}
        onCreateTag={classification.createTag}
      />
    </div>
  );
}
