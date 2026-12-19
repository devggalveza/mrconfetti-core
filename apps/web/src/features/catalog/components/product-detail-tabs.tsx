import { Tabs, TabsList, TabsPanel, TabsTab } from "@/components/ui/tabs";
import { PRODUCT_TABS_COPY } from "@/features/catalog/data/product-detail-content";
import type { Product } from "@/features/catalog/schemas/product";
import { cn } from "@/lib/utils";

import { ProductReviews } from "./product-reviews";

/** Stable values of the three detail tabs, in render order. */
export const PRODUCT_TAB_VALUES = {
  description: "description",
  specs: "specs",
  reviews: "reviews",
} as const;

/** One of the detail tabs; `description` is the default the caller starts on. */
export type ProductTabValue = (typeof PRODUCT_TAB_VALUES)[keyof typeof PRODUCT_TAB_VALUES];

/**
 * The shared panel surface: a `--surface` block with the 24px pad, so no text ever
 * sits against the edge. Background change, not a border or a shadow.
 */
const PANEL_CLASS = "bg-surface mt-4 rounded-lg p-6 max-sm:p-4";

type ProductDetailTabsProps = {
  product: Product;
  /** Active tab, owned by the caller so the rating row can jump to the reviews. */
  value: ProductTabValue;
  onValueChange: (value: ProductTabValue) => void;
};

/**
 * The detail tabs below the buy box: description, specifications and reviews.
 *
 * The tab value is controlled, which lets the buy box's review-count link select
 * the reviews tab. The list is a pill rail on `--surface` and each panel is a card
 * of the same tone, so the three readings share one reading width instead of
 * running the full page. Specifications stay a real table — the label/definition
 * pairing is semantic, not decorative — but lose the hairlines and walk in zebra
 * rows on the white card so the eye follows a row across both columns.
 */
export function ProductDetailTabs({ product, value, onValueChange }: ProductDetailTabsProps) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        onValueChange(next as ProductTabValue);
      }}
    >
      <TabsList aria-label={PRODUCT_TABS_COPY.sectionLabel}>
        <TabsTab value={PRODUCT_TAB_VALUES.description}>{PRODUCT_TABS_COPY.description}</TabsTab>
        <TabsTab value={PRODUCT_TAB_VALUES.specs}>{PRODUCT_TABS_COPY.specs}</TabsTab>
        <TabsTab value={PRODUCT_TAB_VALUES.reviews}>
          {PRODUCT_TABS_COPY.reviews(product.reviews)}
        </TabsTab>
      </TabsList>

      <TabsPanel
        value={PRODUCT_TAB_VALUES.description}
        className={cn(PANEL_CLASS, "max-w-[820px]")}
      >
        <p className="text-muted-foreground max-w-[70ch]">{product.description}</p>
        {/* A real `ul`: the markers are brand-tinted, not replaced, so the list keeps
            its native semantics for assistive technology. */}
        <ul className="mt-4 ml-6 grid list-disc gap-2 text-sm marker:text-brand">
          {product.highlights.map((highlight) => (
            <li key={highlight}>{highlight}</li>
          ))}
        </ul>
      </TabsPanel>

      <TabsPanel value={PRODUCT_TAB_VALUES.specs} className={cn(PANEL_CLASS, "max-w-[820px]")}>
        <table className="w-full border-collapse text-sm">
          <tbody>
            {product.specs.map((spec, index) => (
              <tr
                key={spec.label}
                // Zebra walk on the white card: surface rows stay bare so the tone
                // difference carries the separation and no hairline is needed.
                className={index % 2 === 1 ? "bg-background" : undefined}
              >
                <th
                  scope="row"
                  className="text-muted-foreground w-2/5 px-4 py-3 text-left align-top font-medium"
                >
                  {spec.label}
                </th>
                <td className="px-4 py-3 text-left">{spec.value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabsPanel>

      <TabsPanel value={PRODUCT_TAB_VALUES.reviews} className={cn(PANEL_CLASS, "max-w-[820px]")}>
        <ProductReviews product={product} />
      </TabsPanel>
    </Tabs>
  );
}
