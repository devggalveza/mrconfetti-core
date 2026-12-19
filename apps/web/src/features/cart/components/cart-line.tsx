import { Link } from "@tanstack/react-router";
import { Trash2 } from "lucide-react";

import { CART_COPY } from "@/features/cart/data/cart-copy";
import type { CartItem } from "@/features/cart/lib/totals";
import { QuantityStepper } from "@/features/catalog/components/quantity-stepper";
import { formatMoney } from "@/lib/format";
import { useCartStore } from "@/stores/cart-store";

/**
 * A fixed square image on the left and one details column on the right.
 * All cart thumbnails use 96px squares on mobile and 160px from sm upward;
 * object-cover fills each rounded square with a centered crop, without distortion.
 * Actions stay inside the details column, using the unchanged quantity stepper.
 */
export function CartLine({ item }: { item: CartItem }) {
  const setQuantity = useCartStore((state) => state.setQuantity);
  const remove = useCartStore((state) => state.remove);
  const { product } = item;

  return (
    <li className="flex items-start gap-4 py-6 sm:gap-6">
      <img
        src={product.image}
        alt={CART_COPY.line.thumbnailAlt(product.name)}
        width={160}
        height={160}
        loading="lazy"
        decoding="async"
        className="size-24 shrink-0 rounded-xl object-cover sm:size-40"
      />

      <div className="flex min-w-0 flex-1 flex-col gap-2 sm:min-h-40">
        <p className="text-brand text-sm font-medium">{product.brand}</p>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
          <h2 className="min-w-0 text-base leading-relaxed font-medium break-words">
            <Link
              to="/products/$productId"
              params={{ productId: String(product.id) }}
              className="rounded-sm hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
              {product.name}
            </Link>
          </h2>
          <p className="shrink-0 text-lg font-bold tabular-nums sm:text-right">
            <span className="sr-only">{CART_COPY.line.subtotalLabel}: </span>
            {formatMoney(item.lineSubtotal)}
          </p>
        </div>

        <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
          <QuantityStepper
            product={product}
            value={item.quantity}
            onChange={(next) => {
              setQuantity(product.id, next);
            }}
          />

          <button
            type="button"
            aria-label={CART_COPY.line.removeLabel(product.name)}
            onClick={() => {
              remove(product.id);
            }}
            className="text-foreground hover:text-destructive focus-visible:outline-ring inline-flex min-h-11 items-center gap-2 rounded-sm px-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 motion-reduce:transition-none"
          >
            <Trash2 aria-hidden="true" className="size-4" />
            <span className="underline underline-offset-2">{CART_COPY.line.remove}</span>
          </button>
        </div>
      </div>
    </li>
  );
}
