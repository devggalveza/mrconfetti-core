export interface VariantSearchFields {
  size: string | null;
  color: string | null;
  design: string | null;
  material: string | null;
}

const foldSearchText = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const parseSearchWords = (query: string) =>
  foldSearchText(query).split(/\s+/).filter(Boolean);

export const matchesSearchWords = (
  productName: string,
  variant: VariantSearchFields | null,
  words: string[],
) => {
  const text = foldSearchText(
    [productName, variant?.size, variant?.color, variant?.design, variant?.material]
      .filter(Boolean)
      .join(" "),
  );
  return words.every((word) => text.includes(word));
};
