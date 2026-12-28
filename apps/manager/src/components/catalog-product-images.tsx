import { ImagePlus, X } from "lucide-react";
import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import {
  CATALOG_DRAFT_IMAGE_ACCEPT,
  CATALOG_DRAFT_IMAGE_TYPE_ERROR,
  isCatalogDraftImageFile,
  releaseCatalogDraftImages,
  type CatalogDraftImage,
} from "@/lib/catalog-draft-images";
import { cn } from "@/lib/utils";

let nextImageSequence = 0;

function nextImageId() {
  nextImageSequence += 1;
  return `draft-image-${nextImageSequence}`;
}

export function CatalogProductImages({
  images,
  onChange,
  disabled = false,
}: {
  images: readonly CatalogDraftImage[];
  onChange: (images: CatalogDraftImage[]) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragActive, setDragActive] = useState(false);

  function addFiles(fileList: FileList | readonly File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) {
      return;
    }
    const accepted = files.filter(isCatalogDraftImageFile);
    setError(accepted.length < files.length ? CATALOG_DRAFT_IMAGE_TYPE_ERROR : null);
    if (accepted.length === 0) {
      return;
    }
    const nextImages = accepted.map((file) => ({
      id: nextImageId(),
      name: file.name,
      url: URL.createObjectURL(file),
    }));
    onChange([...images, ...nextImages]);
  }

  function handleInputChange(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files !== null) {
      addFiles(event.target.files);
    }
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!disabled) {
      setDragActive(true);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragActive(false);
    if (disabled || event.dataTransfer === null) {
      return;
    }
    addFiles(event.dataTransfer.files);
  }

  function handleRemove(image: CatalogDraftImage) {
    releaseCatalogDraftImages([image]);
    onChange(images.filter((entry) => entry.id !== image.id));
  }

  return (
    <div className="space-y-4">
      {images.length > 0 ? (
        <ul aria-label="Imágenes seleccionadas" className="flex flex-wrap gap-3">
          {images.map((image, index) => (
            <li key={image.id} className="w-[110px]">
              <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
                <img
                  src={image.url}
                  alt={`Vista previa de ${image.name}`}
                  className="size-full object-cover"
                />
                <button
                  type="button"
                  aria-label={`Quitar imagen ${image.name}`}
                  title={`Quitar imagen ${image.name}`}
                  disabled={disabled}
                  onClick={() => handleRemove(image)}
                  className="absolute top-1.5 right-1.5 grid size-6 place-items-center rounded-full bg-background text-foreground shadow-sm outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
                {index === 0 ? (
                  <span className="absolute bottom-1.5 left-1.5 rounded-md bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">
                    Principal
                  </span>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
      <div
        data-slot="catalog-image-dropzone"
        onDragOver={handleDragOver}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={cn(
          "rounded-xl border border-dashed bg-primary/5 px-4 py-8 text-center transition-colors motion-reduce:transition-none",
          dragActive ? "border-primary bg-primary/10" : "border-primary/40",
        )}
      >
        <input
          ref={inputRef}
          type="file"
          accept={CATALOG_DRAFT_IMAGE_ACCEPT}
          multiple
          className="sr-only"
          aria-label="Seleccionar archivos de imagen"
          disabled={disabled}
          onChange={handleInputChange}
        />
        <ImagePlus className="mx-auto mb-3 size-7 text-primary" aria-hidden="true" />
        <p className="text-sm text-muted-foreground">
          <button
            type="button"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            className="rounded-sm font-medium text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60"
          >
            Seleccionar imágenes
          </button>{" "}
          o arrastrar una o varias aquí
        </p>
        <p className="mt-2 text-xs text-muted-foreground">JPG, PNG o WebP</p>
      </div>
      {error !== null ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">
        Vista previa temporal: las imágenes no se guardan.
      </p>
    </div>
  );
}

export function CatalogProductImagesPreview({
  images,
}: {
  images: readonly CatalogDraftImage[];
}) {
  if (images.length === 0) {
    return <p className="text-sm text-muted-foreground">Sin imágenes</p>;
  }
  return (
    <ul aria-label="Imágenes del producto" className="flex flex-wrap gap-3">
      {images.map((image, index) => (
        <li key={image.id} className="w-[92px]">
          <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
            <img
              src={image.url}
              alt={`Vista previa de ${image.name}`}
              className="size-full object-cover"
            />
            {index === 0 ? (
              <span className="absolute bottom-1 left-1 rounded bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                Principal
              </span>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}
