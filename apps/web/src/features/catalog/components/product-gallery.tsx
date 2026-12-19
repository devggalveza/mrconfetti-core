import { useState } from "react";

import { PRODUCT_GALLERY_COPY } from "@/features/catalog/data/product-detail-content";
import type { Product } from "@/features/catalog/schemas/product";
import { cn } from "@/lib/utils";

type ProductGalleryProps = {
  product: Product;
};

/** One image the gallery can show, with the intrinsic size the source declares. */
type GalleryView = {
  image: string;
  width: number;
  height: number;
  label: string;
};

/**
 * The detail gallery: a stage with the active product image and a click/keyboard
 * zoom, plus the thumbnail list.
 *
 * The cover is always `product.image`; the optional `product.gallery` adds the
 * extra angles after it, so a row without a gallery keeps the single-image
 * gallery it always had and a row with one gains thumbnails without any other
 * change. The list stays a pressed-state button list — not a `tablist` — because
 * pressing a thumbnail swaps the stage in place. Every thumbnail names its view
 * and its position, so a gallery of four never announces one name four times, and
 * the stage names itself from the copy module with the product and the state of the
 * zoom, so its accessible name never falls back to a run-on of the image alt and a
 * hint. The stage shows no chip but the position counter, which appears only when
 * there is more than one angle, where "1 / 1" would be noise: the discount badge
 * belongs to the price row, which already states the bargain in figures, and the
 * zoom action is announced by the stage's own name instead of a visible hint.
 *
 * Both the stage and every thumbnail clip their picture to a fixed square and let
 * `object-contain` letterbox it, so a photo that is far taller or wider than its
 * frame shrinks inside the square instead of escaping it.
 */
export function ProductGallery({ product }: ProductGalleryProps) {
  const [isZoomed, setIsZoomed] = useState(false);
  const [activeView, setActiveView] = useState(0);

  const views: GalleryView[] = [
    { image: product.image, width: product.width, height: product.height, label: product.name },
    ...(product.gallery ?? []).map((view) => ({
      image: view.image,
      width: view.width,
      height: view.height,
      label: view.label ?? product.name,
    })),
  ];
  const currentView = views[activeView] ?? views[0];
  const hasMultipleViews = views.length > 1;

  return (
    <div className="grid grid-cols-[72px_minmax(0,1fr)] items-start gap-4 max-md:grid-cols-1">
      <ul
        aria-label={PRODUCT_GALLERY_COPY.thumbnailsLabel}
        className="flex list-none flex-col gap-2 max-md:order-2 max-md:flex-row max-md:overflow-x-auto"
      >
        {views.map((view, index) => (
          <li key={view.image} className="flex-none">
            <button
              type="button"
              aria-pressed={index === activeView}
              aria-label={PRODUCT_GALLERY_COPY.thumbnailLabel(
                view.label,
                index + 1,
                views.length,
              )}
              onClick={() => {
                setActiveView(index);
              }}
              className="bg-background focus-visible:outline-ring grid size-[72px] place-items-center overflow-hidden rounded-lg border border-border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:border-2 aria-pressed:border-brand"
            >
              <img
                src={view.image}
                alt=""
                width={view.width}
                height={view.height}
                className="block size-full object-contain p-1"
              />
            </button>
          </li>
        ))}
      </ul>

      <button
        type="button"
        aria-pressed={isZoomed}
        aria-label={PRODUCT_GALLERY_COPY.stageLabel(product.name, isZoomed)}
        onClick={() => {
          setIsZoomed((zoomed) => !zoomed);
        }}
        className={cn(
          "bg-background relative grid aspect-square cursor-zoom-in place-items-center overflow-hidden rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring",
          isZoomed && "cursor-zoom-out",
        )}
      >
        <img
          src={currentView.image}
          alt={currentView.label}
          width={currentView.width}
          height={currentView.height}
          className={cn(
            "block size-full object-contain transition-transform duration-300 ease-out motion-reduce:transition-none",
            isZoomed && "scale-[1.8]",
          )}
        />

        {hasMultipleViews ? (
          <span className="border-border bg-background text-muted-foreground absolute bottom-4 left-4 rounded-full border px-3 py-0.5 text-xs tabular-nums">
            {PRODUCT_GALLERY_COPY.counter(activeView + 1, views.length)}
          </span>
        ) : null}
      </button>
    </div>
  );
}
