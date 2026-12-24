import { expect, test, type Page } from "@playwright/test";
import { openInventoryApi } from "./helpers/inventory-mock";

const ADMIN = {
  roles: ["administration"],
  capabilities: [
    "costs:read",
    "catalog:read",
    "catalog:manage",
    "stock:read",
    "stock:manage",
    "customers:manage",
  ],
};

const MINIMUM_CONTRAST = 3;

const TITLES = [
  ["/inventario", "Inventario · MrConfetti"],
  ["/inventario/presentation-1", "Stock de presentación · MrConfetti"],
  ["/catalogo", "Catálogo · MrConfetti"],
  ["/catalogo/nuevo", "Nuevo producto · MrConfetti"],
  ["/catalogo/product-1", "Detalle de producto · MrConfetti"],
  ["/clientes", "Clientes · MrConfetti"],
  ["/clientes/nuevo", "Nuevo cliente · MrConfetti"],
  ["/clientes/customer-1", "Detalle de cliente · MrConfetti"],
  ["/perfil", "Mi perfil · MrConfetti"],
  ["/login", "Iniciar sesión · MrConfetti"],
  ["/sin-acceso", "Sin acceso · MrConfetti"],
  ["/invitations/accept", "Aceptar invitación · MrConfetti"],
] as const;

type Indicator = { name: string; contrast: number };

async function focusedIndicator(page: Page): Promise<Indicator | null> {
  return page.evaluate(() => {
    const element = document.activeElement;
    if (!(element instanceof HTMLElement) || element === document.body) {
      return null;
    }
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) {
      throw new Error("Canvas is unavailable");
    }
    const paint = (colors: string[]) => {
      context.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
    };
    const luminance = (rgb: number[]) => {
      const [red = 0, green = 0, blue = 0] = rgb.map((channel) => {
        const value = channel / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const backdrops: string[] = [];
    for (let node = element.parentElement; node !== null; node = node.parentElement) {
      backdrops.unshift(getComputedStyle(node).backgroundColor);
    }
    const base = luminance(paint(backdrops));
    const ratio = (color: string) => {
      const value = luminance(paint([...backdrops, color]));
      return (Math.max(value, base) + 0.05) / (Math.min(value, base) + 0.05);
    };
    const style = getComputedStyle(element);
    const candidates: string[] = [];
    for (const shadow of style.boxShadow.split(/,(?![^(]*\))/)) {
      const color = shadow.match(/(?:[a-z]+\([^)]*\)|#[0-9a-f]+)/i)?.[0];
      const spread = shadow.match(/(-?[\d.]+)px\s*$/)?.[1];
      if (color && spread && Number(spread) >= 2) {
        candidates.push(color);
      }
    }
    if (style.outlineStyle !== "none" && Number.parseFloat(style.outlineWidth) >= 1) {
      candidates.push(style.outlineColor);
    }
    if (Number.parseFloat(style.borderTopWidth) >= 1) {
      candidates.push(style.borderTopColor);
    }
    return {
      name: element.getAttribute("aria-label") ?? element.textContent?.trim().slice(0, 40) ?? "",
      contrast: Math.max(1, ...candidates.map(ratio)),
    };
  });
}

for (const [path, title] of TITLES) {
  test(`titles ${path} on its own`, async ({ page }) => {
    await openInventoryApi(page, { profile: ADMIN });
    await page.goto(path);
    await expect(page).toHaveTitle(title);
  });
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`gives every focus stop a visible indicator in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    await openInventoryApi(page, { profile: ADMIN });
    for (const path of ["/inventario", "/inventario/presentation-1"]) {
      await page.goto(path);
      await expect(page.getByText("Disponible", { exact: true }).first()).toBeVisible();
      const seen: Indicator[] = [];
      for (let stop = 0; stop < 24; stop += 1) {
        await page.keyboard.press("Tab");
        await page.waitForTimeout(200);
        const indicator = await focusedIndicator(page);
        if (indicator === null) {
          break;
        }
        seen.push(indicator);
      }
      expect(seen.length).toBeGreaterThan(12);
      expect(seen.filter(({ contrast }) => contrast < MINIMUM_CONTRAST)).toEqual([]);
    }
  });

  test(`draws field borders with enough contrast in ${colorScheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await openInventoryApi(page, { profile: ADMIN });
    await page.goto("/inventario/presentation-1");
    const field = page.getByLabel("Cantidad");
    await expect(field).toBeVisible();
    const contrast = await field.evaluate((element) => {
      const channels = (color: string) => {
        const canvas = document.createElement("canvas");
        canvas.width = 1;
        canvas.height = 1;
        const context = canvas.getContext("2d");
        if (context === null) {
          throw new Error("Canvas is unavailable");
        }
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const luminance = (color: string) => {
        const [red = 0, green = 0, blue = 0] = channels(color).map((channel) => {
          const value = channel / 255;
          return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
      };
      const style = getComputedStyle(element);
      const border = luminance(style.borderTopColor);
      const fill = luminance(style.backgroundColor);
      return (Math.max(border, fill) + 0.05) / (Math.min(border, fill) + 0.05);
    });
    expect(contrast).toBeGreaterThanOrEqual(MINIMUM_CONTRAST);
  });
}
