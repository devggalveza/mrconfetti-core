// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { ProductGallery } from "@/features/catalog/components/product-gallery";
import { PRODUCT_GALLERY_COPY } from "@/features/catalog/data/product-detail-content";
import { products } from "@/features/catalog/data/products";
import { discountPercent } from "@/features/catalog/lib/selectors";
import type { Product } from "@/features/catalog/schemas/product";
import { formatDiscount } from "@/lib/format";

const baseProduct = products[0];

if (baseProduct === undefined) {
  throw new Error("test fixture expects a first product");
}

/** The same row with two extra angles, each with its own caption. */
const productWithGallery: Product = {
  ...baseProduct,
  gallery: [
    { image: "/products/p03.webp", width: 736, height: 736, label: "Vista frontal" },
    { image: "/products/p05.webp", width: 512, height: 512, label: "Detalle del confeti" },
  ],
};

/**
 * A row whose extra angle is far taller than wide, the shape that used to escape
 * the thumbnail square.
 */
const productWithTallAngle: Product = {
  ...productWithGallery,
  gallery: [
    { image: "/products/p03.webp", width: 400, height: 4000, label: "Vista lateral" },
    { image: "/products/p05.webp", width: 4000, height: 400, label: "Vista amplia" },
  ],
};

/** A row without extra angles, which must keep working exactly as before. */
const productWithoutGallery = products[1];

if (productWithoutGallery === undefined) {
  throw new Error("test fixture expects a second product");
}

/** The stage button, named after the product and the zoom state. */
function stage(zoomed = false): HTMLElement {
  return screen.getByRole("button", {
    name: PRODUCT_GALLERY_COPY.stageLabel(productWithGallery.name, zoomed),
  });
}

afterEach(() => {
  cleanup();
});

describe("ProductGallery", () => {
  it("renders one thumbnail per view and keeps the main image on the stage first", () => {
    render(<ProductGallery product={productWithGallery} />);

    const thumbnails = screen.getByRole("list", {
      name: PRODUCT_GALLERY_COPY.thumbnailsLabel,
    });
    expect(within(thumbnails).getAllByRole("button")).toHaveLength(3);
    expect(within(stage()).getByRole("img").getAttribute("src")).toBe(
      productWithGallery.image,
    );
  });

  it("switches the stage image when another thumbnail is pressed", async () => {
    const user = userEvent.setup();
    render(<ProductGallery product={productWithGallery} />);

    const gallery = productWithGallery.gallery ?? [];
    const firstExtra = gallery[0];

    if (firstExtra === undefined) {
      throw new Error("test fixture expects at least one extra view");
    }

    const thumbnails = screen.getByRole("list", {
      name: PRODUCT_GALLERY_COPY.thumbnailsLabel,
    });
    const target = within(thumbnails).getByRole("button", {
      name: PRODUCT_GALLERY_COPY.thumbnailLabel(firstExtra.label ?? "", 2, 3),
    });

    await user.click(target);

    expect(target.getAttribute("aria-pressed")).toBe("true");
    expect(within(stage()).getByRole("img").getAttribute("src")).toBe(firstExtra.image);

    // The main view's thumbnail went back to unpressed.
    expect(
      within(thumbnails)
        .getByRole("button", {
          name: PRODUCT_GALLERY_COPY.thumbnailLabel(productWithGallery.name, 1, 3),
        })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("prints the position of the active view once there is more than one", async () => {
    const user = userEvent.setup();
    render(<ProductGallery product={productWithGallery} />);

    expect(screen.getByText(PRODUCT_GALLERY_COPY.counter(1, 3))).toBeTruthy();

    const thumbnails = screen.getByRole("list", {
      name: PRODUCT_GALLERY_COPY.thumbnailsLabel,
    });
    const [, secondThumb] = within(thumbnails).getAllByRole("button");

    if (secondThumb === undefined) {
      throw new Error("test fixture expects a second thumbnail");
    }

    await user.click(secondThumb);

    expect(screen.getByText(PRODUCT_GALLERY_COPY.counter(2, 3))).toBeTruthy();
  });

  it("fills the stage with the active image instead of insetting it", () => {
    render(<ProductGallery product={productWithGallery} />);

    const stageImage = within(stage()).getByRole("img");

    // The image box is the stage box, so no inset margin survives around the
    // picture; `object-contain` is what keeps its own proportions inside it.
    expect(stageImage.className).toContain("size-full");
    expect(stageImage.className).toContain("object-contain");
  });

  it("clips the image of every thumbnail to its square, however long the photo is", () => {
    render(<ProductGallery product={productWithTallAngle} />);

    const thumbnails = screen.getByRole("list", {
      name: PRODUCT_GALLERY_COPY.thumbnailsLabel,
    });

    for (const thumbnail of within(thumbnails).getAllByRole("button")) {
      const picture = thumbnail.querySelector("img");

      // The decorative thumbnail picture has no accessible role, so it is read
      // straight from the DOM; the square clips it and `object-contain` shrinks it.
      expect(thumbnail.className).toContain("overflow-hidden");
      expect(picture?.className).toContain("size-full");
      expect(picture?.className).toContain("object-contain");
    }
  });

  it("leaves the discount badge to the price row and keeps it off the image", () => {
    render(<ProductGallery product={productWithGallery} />);

    const percent = discountPercent(productWithGallery);

    expect(percent).toBeGreaterThan(0);
    expect(within(stage()).queryByText(formatDiscount(percent))).toBeNull();

    // With the bargain badge gone, the position counter is the stage's only
    // overlay, so no percentage and no hint can sneak back in beside it.
    expect(stage().textContent).toBe(PRODUCT_GALLERY_COPY.counter(1, 3));
  });

  it("shows no zoom hint chip on the stage", async () => {
    const user = userEvent.setup();
    render(<ProductGallery product={productWithoutGallery} />);

    // A stage with one angle carries no chip at all: only the picture, because the
    // button's accessible name already announces the zoom action, resting or not.
    const resting = screen.getByRole("button", {
      name: PRODUCT_GALLERY_COPY.stageLabel(productWithoutGallery.name, false),
    });
    expect(resting.textContent).toBe("");

    await user.click(resting);

    const zoomed = screen.getByRole("button", {
      name: PRODUCT_GALLERY_COPY.stageLabel(productWithoutGallery.name, true),
    });
    expect(zoomed.textContent).toBe("");
  });

  it("keeps a single thumbnail and no counter for a product without extra angles", () => {
    render(<ProductGallery product={productWithoutGallery} />);

    const thumbnails = screen.getByRole("list", {
      name: PRODUCT_GALLERY_COPY.thumbnailsLabel,
    });
    expect(within(thumbnails).getAllByRole("button")).toHaveLength(1);
    expect(screen.queryByText(PRODUCT_GALLERY_COPY.counter(1, 1))).toBeNull();
  });
});
