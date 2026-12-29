import { expect, test, type Page } from "@playwright/test";
import {
  openCatalogApi,
  type MockCatalogFailure,
  type MockCategory,
  type MockProfile,
  type MockTag,
} from "./helpers/catalog-mock";

const ADMIN: MockProfile = {
  roles: ["administration"],
  capabilities: ["catalog:read", "catalog:manage"],
};

const READER: MockProfile = {
  roles: ["sales"],
  capabilities: ["catalog:read"],
};

const NO_CATALOG: MockProfile = {
  roles: ["fulfillment"],
  capabilities: ["preparation:read", "dispatch:read"],
};

function seedCategories(): MockCategory[] {
  return [
    {
      id: "cat-1",
      name: "Globos",
      parentId: null,
      sortOrder: 1,
      archivedAt: null,
      createdAt: 1000,
      updatedAt: 1000,
    },
    {
      id: "cat-2",
      name: "Globos de látex",
      parentId: "cat-1",
      sortOrder: 1,
      archivedAt: null,
      createdAt: 1100,
      updatedAt: 1100,
    },
    {
      id: "cat-3",
      name: "Temporada",
      parentId: null,
      sortOrder: 2,
      archivedAt: null,
      createdAt: 1200,
      updatedAt: 1200,
    },
    {
      id: "cat-4",
      name: "Categoría vieja",
      parentId: null,
      sortOrder: 3,
      archivedAt: 1500,
      createdAt: 1300,
      updatedAt: 1500,
    },
  ];
}

function seedTags(): MockTag[] {
  return [
    { id: "tag-1", name: "Cumpleaños", archivedAt: null, createdAt: 1000, updatedAt: 1000 },
    { id: "tag-2", name: "Boda", archivedAt: null, createdAt: 1100, updatedAt: 1100 },
    { id: "tag-3", name: "Vieja", archivedAt: 1400, createdAt: 1200, updatedAt: 1400 },
  ];
}

async function openPages(
  page: Page,
  options: {
    profile?: MockProfile;
    classificationFailures?: {
      categories?: MockCatalogFailure[];
      tags?: MockCatalogFailure[];
    };
  } = {},
) {
  return openCatalogApi(page, {
    profile: options.profile ?? ADMIN,
    categories: seedCategories(),
    tags: seedTags(),
    classificationFailures: options.classificationFailures,
  });
}

function breadcrumb(page: Page) {
  return page.getByRole("navigation", { name: "Ruta de navegación" });
}

test("creates and edits categories from dedicated page routes", async ({ page }) => {
  const api = await openPages(page);

  await page.goto("/catalogo/categorias/nueva");
  await expect(page.getByRole("heading", { level: 1, name: "Nueva categoría" })).toBeVisible();
  const newBreadcrumb = breadcrumb(page);
  await expect(newBreadcrumb.locator('[aria-current="page"]')).toHaveText("Nueva categoría");
  await expect(newBreadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(newBreadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(newBreadcrumb.getByRole("link", { name: "Categorías" })).toHaveAttribute(
    "href",
    "/catalogo/categorias",
  );

  const parentSelect = page.getByLabel("Categoría padre");
  await expect(parentSelect.locator("option")).toHaveText(["Sin categoría padre", "Globos", "Temporada"]);

  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Ingresá el nombre de la categoría.")).toBeVisible();

  await page.getByLabel("Nombre de la categoría").fill("Juguetes");
  await parentSelect.selectOption("cat-1");
  await page.getByLabel("Orden").fill("3");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
  const createEntry = (await api.fetchLog()).find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/categories"),
  );
  expect(createEntry?.credentials).toBe("include");
  expect(JSON.parse(createEntry?.body ?? "{}")).toEqual({
    name: "Juguetes",
    parentId: "cat-1",
    sortOrder: 3,
  });

  await page.goto("/catalogo/categorias/cat-2");
  await expect(page.getByRole("heading", { level: 1, name: "Editar categoría" })).toBeVisible();
  const editBreadcrumb = breadcrumb(page);
  await expect(editBreadcrumb.locator('[aria-current="page"]')).toHaveText("Editar categoría");
  await expect(editBreadcrumb.getByRole("link", { name: "Categorías" })).toHaveAttribute(
    "href",
    "/catalogo/categorias",
  );
  await expect(page.getByLabel("Nombre de la categoría")).toHaveValue("Globos de látex");
  await expect(page.getByLabel("Categoría padre")).toHaveValue("cat-1");
  await expect(page.getByLabel("Orden")).toHaveValue("1");

  await page.getByLabel("Nombre de la categoría").fill("Globos de látex premium");
  await page.getByLabel("Categoría padre").selectOption("");
  await page.getByLabel("Orden").fill("4");
  await page.getByRole("button", { name: "Actualizar" }).click();

  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
  const editEntry = (await api.fetchLog()).find(
    (entry) => entry.method === "PATCH" && entry.url.endsWith("/api/catalog/categories/cat-2"),
  );
  expect(JSON.parse(editEntry?.body ?? "{}")).toEqual({
    name: "Globos de látex premium",
    parentId: null,
    sortOrder: 4,
  });

  await page.goto("/catalogo/categorias/cat-1");
  const parentField = page.getByLabel("Categoría padre");
  await expect(parentField).toBeDisabled();
  await expect(parentField.locator("option")).toHaveText([
    "Sin categoría padre",
    "Temporada",
    "Globos de látex premium",
  ]);
  await expect(
    page.getByText("No podés cambiar la categoría padre mientras tenga subcategorías."),
  ).toBeVisible();
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
});

test("validates category forms and handles missing and archived records", async ({ page }) => {
  await openPages(page);

  await page.goto("/catalogo/categorias/nueva");
  await page.getByLabel("Nombre de la categoría").fill("Globos");
  await page.getByLabel("Orden").fill("-1");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Ingresá un orden mayor o igual a 0.")).toBeVisible();

  await page.getByLabel("Orden").fill("0");
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Ya existe un registro con ese nombre." }),
  ).toBeVisible();

  await page.goto("/catalogo/categorias/missing");
  await expect(page.getByRole("heading", { level: 1, name: "Editar categoría" })).toBeVisible();
  await expect(page.getByText("No encontramos la categoría solicitada.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);

  await page.goto("/catalogo/categorias/cat-4");
  await expect(
    page.getByText("Esta categoría está archivada y es de solo lectura."),
  ).toBeVisible();
  await expect(page.getByLabel("Nombre de la categoría")).toBeDisabled();
  await expect(page.getByLabel("Categoría padre")).toBeDisabled();
  await expect(page.getByLabel("Orden")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
});

test("creates and edits tags from dedicated page routes", async ({ page }) => {
  const api = await openPages(page);

  await page.goto("/catalogo/etiquetas/nueva");
  await expect(page.getByRole("heading", { level: 1, name: "Nueva etiqueta" })).toBeVisible();
  const newBreadcrumb = breadcrumb(page);
  await expect(newBreadcrumb.locator('[aria-current="page"]')).toHaveText("Nueva etiqueta");
  await expect(newBreadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(newBreadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(newBreadcrumb.getByRole("link", { name: "Etiquetas" })).toHaveAttribute(
    "href",
    "/catalogo/etiquetas",
  );

  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(page.getByText("Ingresá el nombre de la etiqueta.")).toBeVisible();

  await page.getByLabel("Nombre de la etiqueta").fill("Cumpleaños");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Ya existe un registro con ese nombre." }),
  ).toBeVisible();

  await page.getByLabel("Nombre de la etiqueta").fill("Navidad");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas$/);
  const createEntry = (await api.fetchLog())
    .filter((entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/tags"))
    .at(-1);
  expect(createEntry?.credentials).toBe("include");
  expect(JSON.parse(createEntry?.body ?? "{}")).toEqual({ name: "Navidad" });

  await page.goto("/catalogo/etiquetas/tag-2");
  await expect(page.getByRole("heading", { level: 1, name: "Editar etiqueta" })).toBeVisible();
  const editBreadcrumb = breadcrumb(page);
  await expect(editBreadcrumb.locator('[aria-current="page"]')).toHaveText("Editar etiqueta");
  await expect(editBreadcrumb.getByRole("link", { name: "Etiquetas" })).toHaveAttribute(
    "href",
    "/catalogo/etiquetas",
  );
  await expect(page.getByLabel("Nombre de la etiqueta")).toHaveValue("Boda");
  await page.getByLabel("Nombre de la etiqueta").fill("Bodas");
  await page.getByRole("button", { name: "Actualizar" }).click();

  await expect(page).toHaveURL(/\/catalogo\/etiquetas$/);
  const editEntry = (await api.fetchLog()).find(
    (entry) => entry.method === "PATCH" && entry.url.endsWith("/api/catalog/tags/tag-2"),
  );
  expect(JSON.parse(editEntry?.body ?? "{}")).toEqual({ name: "Bodas" });

  await page.goto("/catalogo/etiquetas/missing");
  await expect(page.getByRole("heading", { level: 1, name: "Editar etiqueta" })).toBeVisible();
  await expect(page.getByText("No encontramos la etiqueta solicitada.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas/tag-3");
  await expect(page.getByText("Esta etiqueta está archivada y es de solo lectura.")).toBeVisible();
  await expect(page.getByLabel("Nombre de la etiqueta")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas$/);
});

test("preserves permissions and recovers from classification page errors", async ({ page }) => {
  await openPages(page, { profile: READER });

  await page.goto("/catalogo/categorias/nueva");
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para crear categorías." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear categoría" })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas/nueva");
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para crear etiquetas." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Crear etiqueta" })).toHaveCount(0);

  await page.goto("/catalogo/categorias/cat-1");
  await expect(page.getByLabel("Nombre de la categoría")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);

  await page.unrouteAll();
  await openPages(page, { profile: NO_CATALOG });
  await page.goto("/catalogo/categorias/cat-1");
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para consultar las categorías." }),
  ).toBeVisible();

  await page.unrouteAll();
  await openPages(page, { classificationFailures: { categories: [503] } });
  await page.goto("/catalogo/categorias/nueva");
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar las categorías. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("button", { name: "Crear categoría" })).toBeVisible();

  await page.unrouteAll();
  await openPages(page, { classificationFailures: { tags: [503] } });
  await page.goto("/catalogo/etiquetas/tag-2");
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar la etiqueta. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByLabel("Nombre de la etiqueta")).toHaveValue("Boda");

  await page.unrouteAll();
  await openPages(page, { classificationFailures: { categories: [401] } });
  await page.goto("/catalogo/categorias/nueva");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("keeps classification actions flat and in the form flow", async ({ page }) => {
  await openPages(page);
  for (const path of ["categorias/nueva", "categorias/cat-1", "etiquetas/nueva", "etiquetas/tag-2"]) {
    await page.goto(`/catalogo/${path}`);
    for (const width of [1366, 390]) {
      await page.setViewportSize({ width, height: 844 });
      const back = page.getByRole("button", { name: "Atrás" });
      await expect(back).toBeVisible();
      const primary = page.getByRole("button", { name: /^(Crear categoría|Crear etiqueta|Actualizar)$/ });
      await expect(primary).toBeVisible();
      const left = (await back.boundingBox())!;
      const right = (await primary.boundingBox())!;
      expect(right.x - left.x - left.width).toBeCloseTo(8, 0);
      expect(right.y).toBeCloseTo(left.y, 0);
      const framed = await back.evaluate((button) => {
        for (let el = button.parentElement; el && el.tagName !== "FORM"; el = el.parentElement) {
          const style = getComputedStyle(el);
          if (
            style.borderTopWidth !== "0px" ||
            style.boxShadow !== "none" ||
            style.backgroundColor !== "rgba(0, 0, 0, 0)" ||
            ["sticky", "fixed"].includes(style.position)
          ) {
            return el.className;
          }
        }
        return null;
      });
      expect(framed, `${path} at ${width}px`).toBeNull();
    }
  }
});

test("keeps classification form breadcrumbs contained on mobile", async ({ page }) => {
  await openPages(page);
  await page.setViewportSize({ width: 390, height: 844 });

  const cases = [
    {
      path: "/catalogo/categorias/nueva",
      current: "Nueva categoría",
      listLabel: "Categorías",
      listHref: "/catalogo/categorias",
    },
    {
      path: "/catalogo/etiquetas/tag-2",
      current: "Editar etiqueta",
      listLabel: "Etiquetas",
      listHref: "/catalogo/etiquetas",
    },
  ];

  for (const item of cases) {
    await page.goto(item.path);
    const nav = breadcrumb(page);
    const current = nav.locator('[aria-current="page"]');
    await expect(current).toBeVisible();
    await expect(current).toHaveText(item.current);
    const listLink = nav.getByRole("link", { name: item.listLabel });
    await expect(listLink).toBeVisible();
    await expect(listLink).toHaveAttribute("href", item.listHref);
    await expect(nav.getByRole("link", { name: "Inicio" })).toBeHidden();
    await expect(nav.getByRole("link", { name: "Catálogo" })).toBeHidden();

    const layout = await page.evaluate(() => {
      const nav = document.querySelector('nav[aria-label="Ruta de navegación"]');
      const theme = document.querySelector('[role="group"][aria-label="Tema"]');
      if (!(nav instanceof HTMLElement) || !(theme instanceof HTMLElement)) {
        return null;
      }
      const themeRect = theme.getBoundingClientRect();
      const rects = Array.from(nav.querySelectorAll("a, [aria-current='page']"))
        .map((element) => element.getBoundingClientRect())
        .filter((rect) => rect.width > 0 && rect.height > 0);
      return {
        maxRight: Math.max(...rects.map((rect) => rect.right)),
        minLeft: Math.min(...rects.map((rect) => rect.left)),
        themeLeft: themeRect.left,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
      };
    });
    expect(layout).not.toBeNull();
    expect(layout!.minLeft).toBeGreaterThanOrEqual(0);
    expect(layout!.maxRight).toBeLessThanOrEqual(layout!.themeLeft);
    expect(layout!.overflow).toBeLessThanOrEqual(0);
  }
});

test("keeps a single active sidebar item on classification routes", async ({ page }) => {
  await openPages(page);
  await page.setViewportSize({ width: 1366, height: 768 });

  const cases = [
    { path: "/catalogo", active: "Catálogo" },
    { path: "/catalogo/categorias", active: "Categorías" },
    { path: "/catalogo/categorias/nueva", active: "Categorías" },
    { path: "/catalogo/categorias/cat-1", active: "Categorías" },
    { path: "/catalogo/etiquetas", active: "Etiquetas" },
    { path: "/catalogo/etiquetas/nueva", active: "Etiquetas" },
    { path: "/catalogo/etiquetas/tag-2", active: "Etiquetas" },
  ];
  const nav = page.getByRole("navigation", { name: "Navegación principal" });

  for (const item of cases) {
    await page.goto(item.path);
    await expect(nav.locator('a[aria-current="page"]')).toHaveCount(1);
    await expect(nav.getByRole("link", { name: item.active })).toHaveAttribute(
      "aria-current",
      "page",
    );
  }
});
