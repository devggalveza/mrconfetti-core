export interface VariantSearchFields {
  attributeValues: readonly string[];
}

export const foldSearchText = (value: string) =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

export const parseSearchWords = (query: string) =>
  foldSearchText(query).split(/\s+/).filter(Boolean);

export const matchesSearchWords = (
  productName: string,
  variant: VariantSearchFields | null,
  words: string[],
) => {
  const text = foldSearchText(
    [productName, ...(variant?.attributeValues ?? [])].filter(Boolean).join(" "),
  );
  return words.every((word) => text.includes(word));
};
