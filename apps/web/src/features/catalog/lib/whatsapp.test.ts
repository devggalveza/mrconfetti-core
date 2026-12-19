import { describe, expect, it } from "vitest";

import { PRODUCT_WHATSAPP_COPY } from "@/features/catalog/data/product-detail-content";
import { whatsappOrderHref } from "@/features/catalog/lib/whatsapp";
import { WHATSAPP_PHONE } from "@/lib/constants";

describe("whatsappOrderHref", () => {
  it("builds a wa.me link whose text is the percent-encoded message", () => {
    const href = whatsappOrderHref("50255551234", "Hola, quiero pedir 2 × Globo");

    expect(href.startsWith("https://wa.me/50255551234?text=")).toBe(true);
    expect(href.slice("https://wa.me/50255551234?text=".length)).toBe(
      encodeURIComponent("Hola, quiero pedir 2 × Globo"),
    );
  });

  it("keeps only the digits of the configured number, so a formatted number still dials", () => {
    expect(whatsappOrderHref("+502 5555-1234", "Hola")).toBe(
      `https://wa.me/50255551234?text=${encodeURIComponent("Hola")}`,
    );
  });
});

describe("PRODUCT_WHATSAPP_COPY", () => {
  it("names the product, the quantity and the colour in the prefilled message", () => {
    const message = PRODUCT_WHATSAPP_COPY.message({
      productName: "Globo confeti",
      quantity: 2,
      colorName: "Rosa",
    });

    expect(message).toContain("Globo confeti");
    expect(message).toContain("2");
    expect(message).toContain("Rosa");
  });

  it("keeps the shop number as digits only, so the link needs no sanitising step", () => {
    expect(WHATSAPP_PHONE).toMatch(/^\d+$/);
  });
});
