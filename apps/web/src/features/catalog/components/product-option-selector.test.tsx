// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ProductOptionSelector } from "@/features/catalog/components/product-option-selector";
import { PRODUCT_OPTION_COPY } from "@/features/catalog/data/product-detail-content";
import { products } from "@/features/catalog/data/products";

/** A row with more than one swatch, so the remaining group has a choice. */
const product = products[0];
const [firstColor, secondColor] = product.colors;

if (firstColor === undefined || secondColor === undefined) {
  throw new Error("test fixture expects at least two colours");
}

afterEach(() => {
  cleanup();
});

describe("ProductOptionSelector", () => {
  it("starts on the first swatch", () => {
    render(<ProductOptionSelector product={product} />);

    const colors = screen.getByRole("radiogroup", { name: /^Color/ });
    expect(
      within(colors).getByRole("radio", { name: firstColor.name }).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("switches the colour on selection and reports it upwards", async () => {
    const user = userEvent.setup();
    const onColorChange = vi.fn();
    render(<ProductOptionSelector product={product} onColorChange={onColorChange} />);

    const colors = screen.getByRole("radiogroup", { name: /^Color/ });
    await user.click(within(colors).getByRole("radio", { name: secondColor.name }));

    expect(
      within(colors).getByRole("radio", { name: secondColor.name }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(
      within(colors).getByRole("radio", { name: firstColor.name }).getAttribute("aria-checked"),
    ).toBe("false");
    expect(
      screen.getByRole("heading", {
        name: `${PRODUCT_OPTION_COPY.colorLabel}: ${secondColor.name}`,
      }),
    ).toBeTruthy();
    expect(onColorChange).toHaveBeenCalledWith(secondColor);
  });

  it("renders the colour group alone: the buy box no longer offers a pack", () => {
    render(<ProductOptionSelector product={product} />);

    expect(screen.getAllByRole("radiogroup")).toHaveLength(1);
    expect(screen.queryByRole("radiogroup", { name: "Paquete" })).toBeNull();
  });
});
