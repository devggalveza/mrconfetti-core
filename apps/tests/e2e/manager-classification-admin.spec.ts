import { expect, test, type Page, type Route } from "@playwright/test";
import { openCatalogApi, type MockProfile } from "./helpers/catalog-mock";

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

type MockCategory = {
  id: string;
  name: string;
  parentId: string | null;
  sortOrder: number;
  productCount: number;
  archivedAt: number | null;
};

type MockTag = {
  id: string;
  name: string;
  productCount: number;
  archivedAt: number | null;
};

type MockFailure = { status: number; message?: string };

type MockClassificationOptions = {
  profile: MockProfile;
  categories?: MockCategory[];
  tags?: MockTag[];
  gates?: {
    categories?: (Promise<void> | undefined)[];
    tags?: (Promise<void> | undefined)[];
  };
  failures?: {
    listCategories?: MockFailure[];
    listTags?: MockFailure[];
    createCategory?: MockFailure[];
    updateCategory?: MockFailure[];
    archiveCategory?: MockFailure[];
    createTag?: MockFailure[];
    updateTag?: MockFailure[];
    archiveTag?: MockFailure[];
  };
};

function seedCategories(): MockCategory[] {
  return [
    {
      id: "cat-1",
      name: "Globos",
      parentId: null,
      sortOrder: 1,
      productCount: 4,
      archivedAt: null,
    },
    {
      id: "cat-2",
      name: "Globos de látex",
      parentId: "cat-1",
      sortOrder: 1,
      productCount: 2,
      archivedAt: null,
    },
    {
      id: "cat-3",
      name: "Globos metálicos",
      parentId: "cat-1",
      sortOrder: 2,
      productCount: 2,
      archivedAt: null,
    },
    {
      id: "cat-4",
      name: "Temporada",
      parentId: null,
      sortOrder: 2,
      productCount: 0,
      archivedAt: null,
    },
    {
      id: "cat-5",
      name: "Categoría vieja",
      parentId: null,
      sortOrder: 5,
      productCount: 1,
      archivedAt: 1500,
    },
  ];
}

function seedTags(): MockTag[] {
  return [
    { id: "tag-1", name: "Cumpleaños", productCount: 3, archivedAt: null },
    { id: "tag-2", name: "Boda", productCount: 1, archivedAt: null },
    { id: "tag-3", name: "Vieja", productCount: 1, archivedAt: 1400 },
  ];
}

function manyCategories(count: number): MockCategory[] {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return {
      id: `cat-${number}`,
      name: `Categoría ${number}`,
      parentId: null,
      sortOrder: number,
      productCount: 1,
      archivedAt: null,
    };
  });
}

function manyTags(count: number): MockTag[] {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1;
    return {
      id: `tag-${number}`,
      name: `Etiqueta ${number}`,
      productCount: 1,
      archivedAt: null,
    };
  });
}

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalize(value: string): string {
  return value
    .trim()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function corsHeaders(route: Route) {
  return {
    "Access-Control-Allow-Origin": route.request().headers().origin ?? "http://localhost:3002",
    "Access-Control-Allow-Credentials": "true",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
  };
}

async function fulfillJson(route: Route, status: number, body: unknown) {
  await route.fulfill({
    status,
    headers: { ...corsHeaders(route), "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function readBody(route: Route): Record<string, unknown> {
  const raw = route.request().postData();
  if (!raw) {
    return {};
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    return isRecord(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function nextFailure(sequence: MockFailure[] | undefined): MockFailure | null {
  if (!sequence || sequence.length === 0) {
    return null;
  }
  return sequence.shift() ?? null;
}

function defaultMessage(status: number): string {
  if (status === 400) {
    return "Invalid request";
  }
  if (status === 401) {
    return "Authentication required";
  }
  if (status === 403) {
    return "Permission denied";
  }
  if (status === 404) {
    return "Catalog record not found";
  }
  if (409 === status) {
    return "Conflict";
  }
  return "Temporary failure";
}

async function fulfillFailure(route: Route, failure: MockFailure) {
  await fulfillJson(route, failure.status, {
    message: failure.message ?? defaultMessage(failure.status),
  });
}

async function installClassificationMock(page: Page, options: MockClassificationOptions) {
  const categories = (options.categories ?? seedCategories()).map((category) => ({ ...category }));
  const tags = (options.tags ?? seedTags()).map((tag) => ({ ...tag }));
  const gates = {
    categories: [...(options.gates?.categories ?? [])],
    tags: [...(options.gates?.tags ?? [])],
  };
  const failures = {
    listCategories: [...(options.failures?.listCategories ?? [])],
    listTags: [...(options.failures?.listTags ?? [])],
    createCategory: [...(options.failures?.createCategory ?? [])],
    updateCategory: [...(options.failures?.updateCategory ?? [])],
    archiveCategory: [...(options.failures?.archiveCategory ?? [])],
    createTag: [...(options.failures?.createTag ?? [])],
    updateTag: [...(options.failures?.updateTag ?? [])],
    archiveTag: [...(options.failures?.archiveTag ?? [])],
  };
  let nextCategory = 20;
  let nextTag = 20;

  await page.route(/\/api\/catalog\/(categories|tags)(?:[/?].*)?$/, async (route) => {
    const request = route.request();
    const method = request.method();
    if (method === "OPTIONS") {
      await route.fulfill({ status: 204, headers: corsHeaders(route) });
      return;
    }
    const url = new URL(request.url());
    const match = /^\/api\/catalog\/(categories|tags)(?:\/([^/]+))?(?:\/(archive|unarchive))?$/.exec(
      url.pathname,
    );
    if (!match) {
      await fulfillJson(route, 404, { message: "Not found" });
      return;
    }
    const resource = match[1] === "categories" ? "categories" : "tags";
    const id = match[2] ?? null;
    const action = match[3] ?? null;
    const capabilities = options.profile.capabilities;
    if (method === "GET") {
      if (!capabilities.includes("catalog:read")) {
        await fulfillJson(route, 403, { message: "Permission denied" });
        return;
      }
    } else if (!capabilities.includes("catalog:manage")) {
      await fulfillJson(route, 403, { message: "Permission denied" });
      return;
    }

    if (resource === "categories") {
      if (id === null && method === "GET") {
        const failure = nextFailure(failures.listCategories);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        const query = normalize(url.searchParams.get("query") ?? "");
        const includeArchived = url.searchParams.get("includeArchived") === "true";
        const gate = gates.categories.shift();
        if (gate) {
          await gate;
        }
        const result = categories.filter(
          (category) =>
            (includeArchived || category.archivedAt === null) &&
            (query.length === 0 || normalize(category.name).includes(query)),
        );
        await fulfillJson(route, 200, result);
        return;
      }
      if (id === null && method === "POST") {
        const failure = nextFailure(failures.createCategory);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        const body = readBody(route);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const parentId =
          body.parentId === null || body.parentId === undefined
            ? null
            : typeof body.parentId === "string"
              ? body.parentId
              : null;
        const sortOrder =
          typeof body.sortOrder === "number" && Number.isInteger(body.sortOrder) && body.sortOrder >= 0
            ? body.sortOrder
            : 0;
        if (name.length === 0) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        if (
          categories.some(
            (category) =>
              category.archivedAt === null &&
              category.parentId === parentId &&
              normalize(category.name) === normalize(name),
          )
        ) {
          await fulfillJson(route, 409, {
            message: "Catalog category name already exists among its siblings",
          });
          return;
        }
        const created: MockCategory = {
          id: `cat-${nextCategory++}`,
          name,
          parentId,
          sortOrder,
          productCount: 0,
          archivedAt: null,
        };
        categories.push(created);
        await fulfillJson(route, 201, created);
        return;
      }
      const category = categories.find((item) => item.id === id);
      if (!category) {
        await fulfillJson(route, 404, { message: "Catalog record not found" });
        return;
      }
      if (id !== null && action === null && method === "GET") {
        await fulfillJson(route, 200, category);
        return;
      }
      if (id !== null && action === null && method === "PATCH") {
        const failure = nextFailure(failures.updateCategory);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        const body = readBody(route);
        if (typeof body.name === "string") {
          const name = body.name.trim();
          if (name.length === 0) {
            await fulfillJson(route, 400, { message: "Invalid request" });
            return;
          }
          if (
            categories.some(
              (item) =>
                item.id !== category.id &&
                item.archivedAt === null &&
                item.parentId === (body.parentId !== undefined ? body.parentId : category.parentId) &&
                normalize(item.name) === normalize(name),
            )
          ) {
            await fulfillJson(route, 409, {
              message: "Catalog category name already exists among its siblings",
            });
            return;
          }
          category.name = name;
        }
        if (body.parentId === null || typeof body.parentId === "string") {
          category.parentId = body.parentId;
        }
        if (typeof body.sortOrder === "number" && Number.isInteger(body.sortOrder) && body.sortOrder >= 0) {
          category.sortOrder = body.sortOrder;
        }
        await fulfillJson(route, 200, category);
        return;
      }
      if (id !== null && (action === "archive" || action === "unarchive") && method === "POST") {
        const failure = nextFailure(failures.archiveCategory);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        if (action === "archive") {
          if (categories.some((item) => item.parentId === category.id)) {
            await fulfillJson(route, 409, {
              message: "Catalog category with children cannot be archived",
            });
            return;
          }
          if (category.productCount > 0) {
            await fulfillJson(route, 409, {
              message: "Catalog category with active products cannot be archived",
            });
            return;
          }
          category.archivedAt = 1900;
        } else {
          category.archivedAt = null;
        }
        await fulfillJson(route, 200, category);
        return;
      }
    }

    if (resource === "tags") {
      if (id === null && method === "GET") {
        const failure = nextFailure(failures.listTags);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        const query = normalize(url.searchParams.get("query") ?? "");
        const includeArchived = url.searchParams.get("includeArchived") === "true";
        const gate = gates.tags.shift();
        if (gate) {
          await gate;
        }
        const result = tags.filter(
          (tag) =>
            (includeArchived || tag.archivedAt === null) &&
            (query.length === 0 || normalize(tag.name).includes(query)),
        );
        await fulfillJson(route, 200, result);
        return;
      }
      if (id === null && method === "POST") {
        const failure = nextFailure(failures.createTag);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        const body = readBody(route);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (name.length === 0) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        if (
          tags.some(
            (tag) => tag.archivedAt === null && normalize(tag.name) === normalize(name),
          )
        ) {
          await fulfillJson(route, 409, { message: "Catalog tag name already exists" });
          return;
        }
        const created: MockTag = {
          id: `tag-${nextTag++}`,
          name,
          productCount: 0,
          archivedAt: null,
        };
        tags.push(created);
        await fulfillJson(route, 201, created);
        return;
      }
      const tag = tags.find((item) => item.id === id);
      if (!tag) {
        await fulfillJson(route, 404, { message: "Catalog record not found" });
        return;
      }
      if (id !== null && action === null && method === "GET") {
        await fulfillJson(route, 200, tag);
        return;
      }
      if (id !== null && action === null && method === "PATCH") {
        const failure = nextFailure(failures.updateTag);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        const body = readBody(route);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        if (name.length === 0) {
          await fulfillJson(route, 400, { message: "Invalid request" });
          return;
        }
        if (
          tags.some(
            (item) =>
              item.id !== tag.id &&
              item.archivedAt === null &&
              normalize(item.name) === normalize(name),
          )
        ) {
          await fulfillJson(route, 409, { message: "Catalog tag name already exists" });
          return;
        }
        tag.name = name;
        await fulfillJson(route, 200, tag);
        return;
      }
      if (id !== null && (action === "archive" || action === "unarchive") && method === "POST") {
        const failure = nextFailure(failures.archiveTag);
        if (failure) {
          await fulfillFailure(route, failure);
          return;
        }
        tag.archivedAt = action === "archive" ? 1900 : null;
        await fulfillJson(route, 200, tag);
        return;
      }
    }

    await fulfillJson(route, 404, { message: "Not found" });
  });

  return { categories, tags };
}

async function openAdmin(page: Page, options: MockClassificationOptions) {
  const api = await openCatalogApi(page, { profile: options.profile });
  await installClassificationMock(page, options);
  return api;
}

async function expectClassificationListGeometry(
  page: Page,
  config: {
    titleId: string;
    listLabel: string;
    searchLabel: string;
    createLabel: string;
    createHref: string;
    pageSizeLabel: string;
    pageSizeId: string;
    navLabel: string;
    centeredHeaders: string[];
  },
) {
  const section = page.locator(`section[aria-labelledby="${config.titleId}"]`);
  const header = section.locator(":scope > div").first();
  await expect(header).toHaveCSS("border-bottom-width", "0px");

  const searchBox = (await page.getByLabel(config.searchLabel).boundingBox())!;
  const createLink = page.getByRole("link", { name: config.createLabel });
  await expect(createLink).toHaveAttribute("href", config.createHref);
  const createBox = (await createLink.boundingBox())!;
  expect(
    Math.abs(searchBox.y + searchBox.height / 2 - (createBox.y + createBox.height / 2)),
  ).toBeLessThanOrEqual(2);
  expect(searchBox.height).toBeGreaterThanOrEqual(44);
  expect(createBox.height).toBeGreaterThanOrEqual(44);

  const framed = page.locator('[data-slot="framed-table"]');
  const region = page.getByRole("region", { name: config.listLabel });
  const regionBox = (await region.boundingBox())!;
  expect(createBox.x + createBox.width).toBeCloseTo(regionBox.x + regionBox.width, 0);

  await expect(framed).toHaveCSS("border-top-width", "0px");
  await expect(region).toHaveCSS("border-top-width", "1px");
  for (const headerLabel of config.centeredHeaders) {
    await expect(page.getByRole("columnheader", { name: headerLabel })).toHaveCSS(
      "text-align",
      "center",
    );
  }

  const tableHeader = framed.locator("thead");
  const headerStyle = await tableHeader.evaluate((element) => {
    const header = getComputedStyle(element);
    const label = element.querySelector("th");
    return {
      background: header.backgroundColor,
      weight: label === null ? "0" : getComputedStyle(label).fontWeight,
    };
  });
  expect(headerStyle.background).not.toBe("rgba(0, 0, 0, 0)");
  expect(headerStyle.background).not.toBe("rgb(255, 255, 255)");
  expect(Number(headerStyle.weight)).toBeGreaterThanOrEqual(600);

  const columnWidths = await page.getByRole("table").evaluate((table) => {
    const headers = [...table.querySelectorAll("thead th")];
    return {
      first: headers[0]?.getBoundingClientRect().width ?? 0,
      total: table.getBoundingClientRect().width,
    };
  });
  expect(columnWidths.first / columnWidths.total).toBeGreaterThan(0.45);
  expect(columnWidths.first / columnWidths.total).toBeLessThan(0.55);

  const nav = page.getByRole("navigation", { name: config.navLabel });
  const previous = nav.getByRole("button", { name: "Anterior" });
  const next = nav.getByRole("button", { name: "Siguiente" });
  await expect(previous.locator("svg")).toBeVisible();
  await expect(next.locator("svg")).toBeVisible();
  expect((await previous.textContent())?.trim()).toBe("");
  expect((await next.textContent())?.trim()).toBe("");

  const frameFooter = framed.locator(":scope > div").last();
  await expect(frameFooter).toHaveCSS("border-top-width", "0px");
  const navBox = (await nav.boundingBox())!;
  const sizeSelect = page.getByLabel(config.pageSizeLabel);
  await expect(sizeSelect).toHaveValue("20");
  await expect(sizeSelect.locator("option")).toHaveText(["10", "20", "50"]);
  expect(await sizeSelect.getAttribute("id")).toBe(config.pageSizeId);
  const sizeBox = (await sizeSelect.boundingBox())!;
  expect(navBox.y).toBeGreaterThanOrEqual(regionBox.y + regionBox.height);
  expect(
    Math.abs(navBox.y + navBox.height / 2 - (sizeBox.y + sizeBox.height / 2)),
  ).toBeLessThanOrEqual(2);
  expect(sizeBox.x + sizeBox.width).toBeCloseTo(regionBox.x + regionBox.width, 0);
  expect(navBox.x).toBeCloseTo(regionBox.x, 0);
}

test("shows classification navigation, hierarchy and filtered listing links", async ({ page }) => {
  await openAdmin(page, { profile: ADMIN });

  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Categorías" })).toHaveAttribute(
    "href",
    "/catalogo/categorias",
  );
  await expect(nav.getByRole("link", { name: "Etiquetas" })).toHaveAttribute(
    "href",
    "/catalogo/etiquetas",
  );

  await nav.getByRole("link", { name: "Categorías" }).click();
  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
  await expect(page).toHaveTitle("Categorías · MrConfetti");
  await expect(page.getByRole("heading", { level: 1, name: "Categorías" })).toBeVisible();
  const breadcrumb = page.getByRole("navigation", { name: "Ruta de navegación" });
  await expect(breadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Categorías");
  await expect(
    nav.getByRole("link", { name: "Categorías" }),
  ).toHaveAttribute("aria-current", "page");

  const parentCount = page.getByRole("link", { name: "Ver 4 productos de Globos" });
  await expect(parentCount).toHaveAttribute("href", "/catalogo?categoryId=cat-1");
  await expect(page.getByRole("link", { name: "Globos", exact: true })).toHaveAttribute(
    "href",
    "/catalogo/categorias/cat-1",
  );
  await expect(
    page.getByRole("link", { name: "Globos de látex", exact: true }),
  ).toHaveAttribute("href", "/catalogo/categorias/cat-2");
  await expect(page.getByRole("link", { name: "Nueva categoría" })).toHaveAttribute(
    "href",
    "/catalogo/categorias/nueva",
  );
  await expect(page.getByRole("link", { name: "Editar Globos", exact: true })).toHaveAttribute(
    "href",
    "/catalogo/categorias/cat-1",
  );
  await expect(page.getByRole("link", { name: "Ver 2 productos de Globos de látex" })).toBeVisible();

  const collapse = page.getByRole("button", { name: "Contraer subcategorías de Globos" });
  await collapse.click();
  await expect(page.getByRole("link", { name: "Ver 2 productos de Globos de látex" })).toHaveCount(0);
  await page.getByRole("button", { name: "Expandir subcategorías de Globos" }).click();
  await expect(page.getByRole("link", { name: "Ver 2 productos de Globos de látex" })).toBeVisible();

  await page.goto("/catalogo/etiquetas");
  await expect(page).toHaveTitle("Etiquetas · MrConfetti");
  await expect(page.getByRole("heading", { level: 1, name: "Etiquetas" })).toBeVisible();
  const tagCount = page.getByRole("link", {
    name: "Ver 3 productos con la etiqueta Cumpleaños",
  });
  await expect(tagCount).toHaveAttribute("href", "/catalogo?tagId=tag-1");
  await expect(page.getByRole("link", { name: "Cumpleaños", exact: true })).toHaveAttribute(
    "href",
    "/catalogo/etiquetas/tag-1",
  );
  await expect(page.getByRole("link", { name: "Nueva etiqueta" })).toHaveAttribute(
    "href",
    "/catalogo/etiquetas/nueva",
  );
  await expect(page.getByRole("link", { name: "Editar Cumpleaños" })).toHaveAttribute(
    "href",
    "/catalogo/etiquetas/tag-1",
  );

  await tagCount.click();
  await expect(page).toHaveURL(/\/catalogo\?tagId=tag-1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeVisible();
});

test("creates, edits, moves, orders, archives and recovers categories", async ({ page }) => {
  const api = await openAdmin(page, { profile: ADMIN });

  await page.goto("/catalogo/categorias");
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();

  await page.getByRole("link", { name: "Nueva categoría" }).click();
  await expect(page).toHaveURL(/\/catalogo\/categorias\/nueva$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Nueva categoría" }),
  ).toBeVisible();
  await expect(page.getByText("Ingresá el nombre de la categoría.")).toHaveCount(0);
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Ingresá el nombre de la categoría.")).toBeVisible();
  await page.getByLabel("Nombre de la categoría").fill("Juguetes");
  await page.getByLabel("Categoría padre").selectOption("cat-1");
  await page.getByLabel("Orden").fill("3");
  await page.getByRole("button", { name: "Crear categoría" }).click();

  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
  await expect(page.getByRole("link", { name: "Ver 0 productos de Juguetes" })).toBeVisible();
  const logAfterCreate = await api.fetchLog();
  const createEntry = logAfterCreate.find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/categories"),
  );
  expect(createEntry?.credentials).toBe("include");
  expect(JSON.parse(createEntry?.body ?? "{}")).toEqual({
    name: "Juguetes",
    parentId: "cat-1",
    sortOrder: 3,
  });

  await page.getByRole("link", { name: "Editar Juguetes" }).click();
  await expect(page).toHaveURL(/\/catalogo\/categorias\/cat-\d+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Editar categoría" }),
  ).toBeVisible();
  await page.getByLabel("Nombre de la categoría").fill("Juguetes de fiesta");
  await page.getByLabel("Categoría padre").selectOption("");
  await page.getByLabel("Orden").fill("4");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/catalogo\/categorias$/);
  await expect(
    page.getByRole("link", { name: "Ver 0 productos de Juguetes de fiesta" }),
  ).toBeVisible();
  const logAfterEdit = await api.fetchLog();
  const patchEntry = logAfterEdit.find(
    (entry) => entry.method === "PATCH" && entry.url.includes("/api/catalog/categories/cat-"),
  );
  expect(JSON.parse(patchEntry?.body ?? "{}")).toEqual({
    name: "Juguetes de fiesta",
    parentId: null,
    sortOrder: 4,
  });

  await page.getByRole("button", { name: "Archivar Globos", exact: true }).click();
  const conflictDialog = page.getByRole("alertdialog");
  await expect(conflictDialog.getByRole("heading", { name: "¿Archivar esta categoría?" })).toBeVisible();
  await conflictDialog.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(
    conflictDialog.getByRole("alert").filter({ hasText: "No se puede archivar porque tiene subcategorías." }),
  ).toBeVisible();
  await conflictDialog.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Archivar Temporada" }).click();
  const archiveDialog = page.getByRole("alertdialog");
  await archiveDialog.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(page.getByRole("link", { name: "Ver 0 productos de Temporada" })).toHaveCount(0);
  const archived = (await api.fetchLog()).find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/categories/cat-4/archive"),
  );
  expect(archived?.credentials).toBe("include");

  await page.getByLabel("Mostrar archivadas").check();
  await expect(page.getByRole("link", { name: "Ver 0 productos de Temporada" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Desarchivar Temporada" })).toBeVisible();
  await page.getByRole("button", { name: "Desarchivar Temporada" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(page.getByRole("button", { name: "Archivar Temporada" })).toBeVisible();
});

test("filters categories and tags through the API and recovers from failures", async ({ page }) => {
  const api = await openAdmin(page, {
    profile: ADMIN,
    failures: { listCategories: [{ status: 503 }] },
  });

  await page.goto("/catalogo/categorias");
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar las categorías. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();

  await page.getByLabel("Buscar categorías").fill("Temporada");
  await expect(page.getByRole("link", { name: "Ver 0 productos de Temporada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toHaveCount(0);
  const searchLog = await api.fetchLog();
  expect(searchLog).toContainEqual(
    expect.objectContaining({
      method: "GET",
      credentials: "include",
      url: expect.stringContaining("/api/catalog/categories?query=Temporada"),
    }),
  );

  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 0 productos de Temporada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 1 producto de Categoría vieja" })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas");
  await page.getByLabel("Buscar etiquetas").fill("Cumple");
  await expect(
    page.getByRole("link", { name: "Ver 3 productos con la etiqueta Cumpleaños" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 1 producto con la etiqueta Boda" })).toHaveCount(0);
  const tagLog = await api.fetchLog();
  expect(tagLog).toContainEqual(
    expect.objectContaining({
      method: "GET",
      url: expect.stringContaining("/api/catalog/tags?query=Cumple"),
    }),
  );
});

test("creates, renames, archives and recovers tags with conflict feedback", async ({ page }) => {
  const api = await openAdmin(page, { profile: ADMIN });

  await page.goto("/catalogo/etiquetas");
  await page.getByRole("link", { name: "Nueva etiqueta" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas\/nueva$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Nueva etiqueta" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(page.getByText("Ingresá el nombre de la etiqueta.")).toBeVisible();
  await page.getByLabel("Nombre de la etiqueta").fill("Navidad");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas$/);
  await expect(
    page.getByRole("link", { name: "Ver 0 productos con la etiqueta Navidad" }),
  ).toBeVisible();
  const createEntry = (await api.fetchLog()).find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/tags"),
  );
  expect(JSON.parse(createEntry?.body ?? "{}")).toEqual({ name: "Navidad" });

  await page.getByRole("link", { name: "Nueva etiqueta" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas\/nueva$/);
  await page.getByLabel("Nombre de la etiqueta").fill("Cumpleaños");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Ya existe un registro con ese nombre." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas$/);

  await page.getByRole("link", { name: "Editar Boda" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas\/tag-2$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Editar etiqueta" }),
  ).toBeVisible();
  await page.getByLabel("Nombre de la etiqueta").fill("Bodas");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/catalogo\/etiquetas$/);
  await expect(
    page.getByRole("link", { name: "Ver 1 producto con la etiqueta Bodas" }),
  ).toBeVisible();
  const patchEntry = (await api.fetchLog()).find(
    (entry) => entry.method === "PATCH" && entry.url.endsWith("/api/catalog/tags/tag-2"),
  );
  expect(JSON.parse(patchEntry?.body ?? "{}")).toEqual({ name: "Bodas" });

  await page.getByRole("button", { name: "Archivar Bodas" }).click();
  const archiveDialog = page.getByRole("alertdialog");
  await expect(archiveDialog.getByRole("heading", { name: "¿Archivar esta etiqueta?" })).toBeVisible();
  await archiveDialog.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(
    page.getByRole("link", { name: "Ver 1 producto con la etiqueta Bodas" }),
  ).toHaveCount(0);

  await page.getByLabel("Mostrar archivadas").check();
  await expect(page.getByRole("button", { name: "Desarchivar Bodas" })).toBeVisible();
  await page.getByRole("button", { name: "Desarchivar Bodas" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(page.getByRole("button", { name: "Archivar Bodas" })).toBeVisible();
});

test("respects read-only and denied classification permissions", async ({ page }) => {
  await openAdmin(page, { profile: READER });

  await page.goto("/catalogo/categorias");
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Nueva categoría" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Editar / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Archivar / })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas");
  await expect(
    page.getByRole("link", { name: "Ver 3 productos con la etiqueta Cumpleaños" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Nueva etiqueta" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /^Editar / })).toHaveCount(0);

  await page.unrouteAll();
  await openAdmin(page, { profile: NO_CATALOG });

  await page.goto("/catalogo/categorias");
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para consultar las categorías." }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Categorías" })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas");
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para consultar las etiquetas." }),
  ).toBeVisible();
});

test("aligns category and tag lists with the catalog reference layout", async ({ page }) => {
  await openAdmin(page, { profile: ADMIN });

  await page.goto("/catalogo/categorias");
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();
  await expectClassificationListGeometry(page, {
    titleId: "categories-title",
    listLabel: "Categorías del catálogo",
    searchLabel: "Buscar categorías",
    createLabel: "Nueva categoría",
    createHref: "/catalogo/categorias/nueva",
    pageSizeLabel: "Categorías por página",
    pageSizeId: "categories-page-size",
    navLabel: "Paginación de categorías",
    centeredHeaders: ["Orden", "Productos", "Estado"],
  });

  await page.goto("/catalogo/etiquetas");
  await expect(
    page.getByRole("link", { name: "Ver 3 productos con la etiqueta Cumpleaños" }),
  ).toBeVisible();
  await expectClassificationListGeometry(page, {
    titleId: "tags-title",
    listLabel: "Etiquetas del catálogo",
    searchLabel: "Buscar etiquetas",
    createLabel: "Nueva etiqueta",
    createHref: "/catalogo/etiquetas/nueva",
    pageSizeLabel: "Etiquetas por página",
    pageSizeId: "tags-page-size",
    navLabel: "Paginación de etiquetas",
    centeredHeaders: ["Productos", "Estado"],
  });
});

test("paginates categories by roots and tags locally with shared page sizes", async ({
  page,
}) => {
  const categories = manyCategories(25);
  categories.push({
    id: "cat-25-child",
    name: "Subcategoría 25",
    parentId: "cat-25",
    sortOrder: 0,
    productCount: 1,
    archivedAt: null,
  });
  const api = await openAdmin(page, {
    profile: ADMIN,
    categories,
    tags: manyTags(25),
  });

  const categoryCount = (name: string) =>
    page.getByRole("link", { name: `Ver 1 producto de ${name}`, exact: true });
  const tagCount = (name: string) =>
    page.getByRole("link", { name: `Ver 1 producto con la etiqueta ${name}`, exact: true });

  await page.goto("/catalogo/categorias");
  const categoryNav = page.getByRole("navigation", { name: "Paginación de categorías" });
  await expect(categoryCount("Categoría 1")).toBeVisible();
  await expect(categoryCount("Categoría 20")).toBeVisible();
  await expect(categoryCount("Categoría 21")).toHaveCount(0);
  await expect(categoryCount("Subcategoría 25")).toHaveCount(0);
  await expect(categoryNav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(categoryNav.getByRole("button", { name: "Anterior" })).toBeDisabled();
  await categoryNav.getByRole("button", { name: "Siguiente" }).click();
  await expect(categoryCount("Categoría 21")).toBeVisible();
  await expect(categoryCount("Categoría 25")).toBeVisible();
  await expect(categoryCount("Subcategoría 25")).toBeVisible();
  await expect(categoryCount("Categoría 1")).toHaveCount(0);
  await expect(categoryNav.getByText("Página 2", { exact: true })).toBeVisible();
  await expect(categoryNav.getByRole("button", { name: "Siguiente" })).toBeDisabled();
  await expect(categoryNav.getByRole("button", { name: "Anterior" })).toBeEnabled();

  await page.getByLabel("Categorías por página").selectOption("10");
  await expect(categoryCount("Categoría 1")).toBeVisible();
  await expect(categoryCount("Categoría 10")).toBeVisible();
  await expect(categoryCount("Categoría 11")).toHaveCount(0);
  await expect(categoryNav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(categoryNav.getByRole("button", { name: "Anterior" })).toBeDisabled();

  await categoryNav.getByRole("button", { name: "Siguiente" }).click();
  await expect(categoryNav.getByText("Página 2", { exact: true })).toBeVisible();
  await page.getByLabel("Buscar categorías").fill("Categoría 25");
  await expect(categoryCount("Categoría 25")).toBeVisible();
  await expect(categoryCount("Subcategoría 25")).toBeVisible();
  await expect(categoryCount("Categoría 1")).toHaveCount(0);
  await expect(categoryNav.getByText("Página 1", { exact: true })).toBeVisible();
  await expect(categoryNav.getByRole("button", { name: "Siguiente" })).toBeDisabled();

  await page.getByRole("button", { name: "Limpiar filtros" }).click();
  await expect(categoryCount("Categoría 1")).toBeVisible();
  await expect(categoryCount("Categoría 11")).toHaveCount(0);

  await page.goto("/catalogo/etiquetas");
  const tagNav = page.getByRole("navigation", { name: "Paginación de etiquetas" });
  await expect(tagCount("Etiqueta 1")).toBeVisible();
  await expect(tagCount("Etiqueta 20")).toBeVisible();
  await expect(tagCount("Etiqueta 21")).toHaveCount(0);
  await tagNav.getByRole("button", { name: "Siguiente" }).click();
  await expect(tagCount("Etiqueta 21")).toBeVisible();
  await expect(tagCount("Etiqueta 25")).toBeVisible();
  await expect(tagCount("Etiqueta 1")).toHaveCount(0);
  await expect(tagNav.getByText("Página 2", { exact: true })).toBeVisible();
  await page.getByLabel("Etiquetas por página").selectOption("10");
  await expect(tagCount("Etiqueta 1")).toBeVisible();
  await expect(tagCount("Etiqueta 10")).toBeVisible();
  await expect(tagCount("Etiqueta 11")).toHaveCount(0);
  await expect(tagNav.getByText("Página 1", { exact: true })).toBeVisible();

  const log = await api.fetchLog();
  const classificationLists = log.filter((entry) => {
    if (entry.method !== "GET") {
      return false;
    }
    const pathname = new URL(entry.url).pathname;
    return pathname === "/api/catalog/categories" || pathname === "/api/catalog/tags";
  });
  expect(classificationLists.length).toBeGreaterThan(0);
  for (const entry of classificationLists) {
    const params = new URL(entry.url).searchParams;
    expect(params.has("limit")).toBe(false);
    expect(params.has("after")).toBe(false);
  }
});

test("shows an accessible classification skeleton while the list loads", async ({ page }) => {
  const gate = deferred();
  await openAdmin(page, { profile: ADMIN, gates: { categories: [gate.promise] } });
  const listRequest = page.waitForRequest(
    (request) =>
      request.method() === "GET" &&
      new URL(request.url()).pathname === "/api/catalog/categories",
  );

  await page.goto("/catalogo/categorias");
  await listRequest;
  const status = page.getByRole("status", { name: "Cargando categorías" });
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute("aria-busy", "true");
  const region = page.getByRole("region", { name: "Categorías del catálogo" });
  await expect(region).toBeVisible();
  await expect(region.locator('tbody tr[aria-hidden="true"]')).not.toHaveCount(0);
  const skeletonBlock = region.locator('[data-slot="skeleton"]').first();
  await expect(skeletonBlock).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toHaveCount(0);

  gate.resolve();
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();
  await expect(status).toHaveCount(0);
});

test("renders empty classification lists inside the framed table", async ({ page }) => {
  await openAdmin(page, { profile: ADMIN, categories: [], tags: [] });

  await page.goto("/catalogo/categorias");
  const categoryFrame = page.locator('[data-slot="framed-table"]');
  await expect(categoryFrame).toBeVisible();
  const categoryTable = categoryFrame.getByRole("table");
  await expect(categoryTable.getByText("Todavía no hay categorías en el catálogo.")).toBeVisible();
  const categoryEmptyRow = categoryTable
    .getByRole("row")
    .filter({ hasText: "Todavía no hay categorías en el catálogo." });
  await expect(categoryEmptyRow.locator("td")).toHaveAttribute("colspan", "5");
  await expect(page.getByLabel("Categorías por página")).toHaveValue("20");

  await page.goto("/catalogo/etiquetas");
  const tagFrame = page.locator('[data-slot="framed-table"]');
  await expect(tagFrame).toBeVisible();
  const tagTable = tagFrame.getByRole("table");
  await expect(tagTable.getByText("Todavía no hay etiquetas en el catálogo.")).toBeVisible();
  const tagEmptyRow = tagTable
    .getByRole("row")
    .filter({ hasText: "Todavía no hay etiquetas en el catálogo." });
  await expect(tagEmptyRow.locator("td")).toHaveAttribute("colspan", "4");
  await expect(page.getByLabel("Etiquetas por página")).toHaveValue("20");
});

test("keeps classification lists and pagination usable on a phone viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openAdmin(page, { profile: ADMIN });

  const pages = [
    {
      path: "/catalogo/categorias",
      title: "Categorías",
      description: "Organizá las categorías del catálogo en dos niveles.",
      searchId: "category-search",
      createLabel: "Nueva categoría",
      listLabel: "Categorías del catálogo",
      rowText: "Globos",
    },
    {
      path: "/catalogo/etiquetas",
      title: "Etiquetas",
      description: "Gestioná las etiquetas del catálogo.",
      searchId: "tag-search",
      createLabel: "Nueva etiqueta",
      listLabel: "Etiquetas del catálogo",
      rowText: "Cumpleaños",
    },
  ];

  for (const config of pages) {
    await page.goto(config.path);
    await expect(
      page.getByRole("heading", { level: 1, name: config.title }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: config.createLabel })).toBeVisible();
    const descriptionBox = (await page.getByText(config.description, { exact: true }).boundingBox())!;
    expect(descriptionBox.height).toBeLessThanOrEqual(21);
    const fits = await page.evaluate(
      ({ searchId, createLabel }) => {
        const inside = (element: Element | null) => {
          if (element === null) {
            return false;
          }
          const rect = element.getBoundingClientRect();
          return rect.left >= -1 && rect.right <= window.innerWidth + 1;
        };
        const create = [...document.querySelectorAll("a")].find(
          (link) => link.textContent?.includes(createLabel) ?? false,
        );
        return {
          search: inside(document.getElementById(searchId)),
          create: inside(create ?? null),
          size: inside(document.querySelector('select[name="pageSize"]')),
          overflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
        };
      },
      { searchId: config.searchId, createLabel: config.createLabel },
    );
    expect(fits).toEqual({ search: true, create: true, size: true, overflow: true });
    const region = page.getByRole("region", { name: config.listLabel });
    const scrolled = await region.evaluate((element) => {
      element.scrollLeft = element.scrollWidth;
      return {
        scrollLeft: element.scrollLeft,
        scrollWidth: element.scrollWidth,
        clientWidth: element.clientWidth,
      };
    });
    expect(scrolled.scrollWidth).toBeGreaterThan(scrolled.clientWidth);
    expect(scrolled.scrollLeft).toBeGreaterThan(0);
    const row = page.getByRole("row").filter({ hasText: config.rowText }).first();
    const actionCheck = await row.evaluate((element) => {
      const cells = [...element.querySelectorAll("td")];
      const action = cells.at(-1);
      const previous = cells.at(-2);
      if (!action || !previous) {
        return null;
      }
      const actionRect = action.getBoundingClientRect();
      const previousRect = previous.getBoundingClientRect();
      const controls = [...action.querySelectorAll("a, button")].map((control) =>
        control.getBoundingClientRect(),
      );
      return {
        overflow: action.scrollWidth > action.clientWidth + 1,
        controlCount: controls.length,
        inside: controls.every(
          (rect) => rect.left >= actionRect.left - 1 && rect.right <= actionRect.right + 1,
        ),
        noOverlap: controls.every((rect) => rect.left >= previousRect.right - 1),
        withinViewport: actionRect.left >= -1 && actionRect.right <= window.innerWidth + 1,
      };
    });
    expect(actionCheck).toEqual({
      overflow: false,
      controlCount: 2,
      inside: true,
      noOverlap: true,
      withinViewport: true,
    });
  }
});

test("redirects classification administration to login when the session expires", async ({ page }) => {
  await openAdmin(page, {
    profile: ADMIN,
    failures: { listCategories: [{ status: 401 }] },
  });

  await page.goto("/catalogo/categorias");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});
