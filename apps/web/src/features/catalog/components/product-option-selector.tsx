import { useId, useState } from "react";

import { Radio, RadioGroup } from "@/components/ui/radio-group";
import { PRODUCT_OPTION_COPY } from "@/features/catalog/data/product-detail-content";
import type { Product, ProductColor } from "@/features/catalog/schemas/product";

/** Hides the vendored radio indicator: the pill's own border and fill carry the state. */
const OPTION_CLASS = "[&_[data-slot=radio-indicator]]:hidden rounded-full px-4";

type ProductOptionSelectorProps = {
  product: Product;
  /**
   * Reports the selected colour so the caller can name it in the WhatsApp order
   * message. The selection itself is local component state, never URL state.
   */
  onColorChange?: (color: ProductColor) => void;
};

/**
 * The colour radiogroup of the buy box.
 *
 * The selection lives in component state and starts on the first swatch. It is
 * reported upwards through `onColorChange` because the order-by-WhatsApp message
 * names the colour the shopper is looking at. There is no pack group: the buy box
 * sells the product itself, so the catalogue price is the price.
 */
export function ProductOptionSelector({ product, onColorChange }: ProductOptionSelectorProps) {
  const [colorIndex, setColorIndex] = useState(0);
  const colorLabelId = useId();

  const selectedColor = product.colors[colorIndex] ?? product.colors[0];

  return (
    <div className="mt-6">
      <h2 id={colorLabelId} className="mb-2 text-sm font-semibold">
        {PRODUCT_OPTION_COPY.colorLabel}:{" "}
        <span className="text-muted-foreground font-normal">{selectedColor.name}</span>
      </h2>
      <RadioGroup
        aria-labelledby={colorLabelId}
        value={colorIndex}
        onValueChange={(next) => {
          setColorIndex(next);
          onColorChange?.(product.colors[next] ?? product.colors[0]);
        }}
        className="flex-row flex-wrap gap-2"
      >
        {product.colors.map((color, index) => (
          <Radio key={color.name} value={index} className={OPTION_CLASS}>
            <span
              aria-hidden="true"
              style={{ backgroundColor: color.hex }}
              className="border-border block size-[18px] rounded-full border"
            />
            {color.name}
          </Radio>
        ))}
      </RadioGroup>
    </div>
  );
}
