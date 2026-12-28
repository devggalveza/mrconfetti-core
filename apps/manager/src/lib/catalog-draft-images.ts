export type CatalogDraftImage = {
  id: string;
  name: string;
  url: string;
};

export const CATALOG_DRAFT_IMAGE_ACCEPT = "image/jpeg,image/png,image/webp";

export const CATALOG_DRAFT_IMAGE_TYPE_ERROR =
  "Formato no admitido. Usá JPG, PNG o WebP.";

const CATALOG_DRAFT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

export function isCatalogDraftImageFile(file: File): boolean {
  return CATALOG_DRAFT_IMAGE_TYPES.has(file.type);
}

export function releaseCatalogDraftImages(images: readonly CatalogDraftImage[]): void {
  for (const image of images) {
    if (image.url.startsWith("blob:")) {
      URL.revokeObjectURL(image.url);
    }
  }
}
