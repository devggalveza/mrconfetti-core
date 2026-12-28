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
  const categories = seedCategories();
  const tags = seedTags();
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

  await tagCount.click();
  await expect(page).toHaveURL(/\/catalogo\?tagId=tag-1$/);
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeVisible();
});

test("creates, edits, moves, orders, archives and recovers categories", async ({ page }) => {
  const api = await openAdmin(page, { profile: ADMIN });

  await page.goto("/catalogo/categorias");
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();

  await page.getByRole("button", { name: "Nueva categoría" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Nueva categoría" })).toBeVisible();
  await expect(page.getByText("Ingresá el nombre de la categoría.")).toHaveCount(0);
  await page.getByRole("button", { name: "Crear categoría" }).click();
  await expect(page.getByText("Ingresá el nombre de la categoría.")).toBeVisible();
  await page.getByLabel("Nombre de la categoría").fill("Juguetes");
  await page.getByLabel("Categoría padre").selectOption("cat-1");
  await page.getByLabel("Orden").fill("3");
  await page.getByRole("button", { name: "Crear categoría" }).click();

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

  await page.getByRole("button", { name: "Editar Juguetes" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Editar categoría" })).toBeVisible();
  await page.getByLabel("Nombre de la categoría").fill("Juguetes de fiesta");
  await page.getByLabel("Categoría padre").selectOption("");
  await page.getByLabel("Orden").fill("4");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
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

  await page.getByLabel("Incluir archivadas").check();
  await page.getByRole("button", { name: "Buscar" }).click();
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
  await page.getByRole("button", { name: "Buscar" }).click();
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

  await page.getByRole("button", { name: "Limpiar" }).click();
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 0 productos de Temporada" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Ver 1 producto de Categoría vieja" })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas");
  await page.getByLabel("Buscar etiquetas").fill("Cumple");
  await page.getByRole("button", { name: "Buscar" }).click();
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
  await page.getByRole("button", { name: "Nueva etiqueta" }).click();
  await expect(page.getByRole("dialog").getByRole("heading", { name: "Nueva etiqueta" })).toBeVisible();
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(page.getByText("Ingresá el nombre de la etiqueta.")).toBeVisible();
  await page.getByLabel("Nombre de la etiqueta").fill("Navidad");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(
    page.getByRole("link", { name: "Ver 0 productos con la etiqueta Navidad" }),
  ).toBeVisible();
  const createEntry = (await api.fetchLog()).find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/tags"),
  );
  expect(JSON.parse(createEntry?.body ?? "{}")).toEqual({ name: "Navidad" });

  await page.getByRole("button", { name: "Nueva etiqueta" }).click();
  await page.getByLabel("Nombre de la etiqueta").fill("Cumpleaños");
  await page.getByRole("button", { name: "Crear etiqueta" }).click();
  await expect(
    page.getByRole("dialog").getByRole("alert").filter({ hasText: "Ya existe un registro con ese nombre." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();

  await page.getByRole("button", { name: "Editar Boda" }).click();
  await page.getByLabel("Nombre de la etiqueta").fill("Bodas");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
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

  await page.getByLabel("Incluir archivadas").check();
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("button", { name: "Desarchivar Bodas" })).toBeVisible();
  await page.getByRole("button", { name: "Desarchivar Bodas" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(page.getByRole("button", { name: "Archivar Bodas" })).toBeVisible();
});

test("respects read-only and denied classification permissions", async ({ page }) => {
  await openAdmin(page, { profile: READER });

  await page.goto("/catalogo/categorias");
  await expect(page.getByRole("link", { name: "Ver 4 productos de Globos" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva categoría" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Editar / })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /^Archivar / })).toHaveCount(0);

  await page.goto("/catalogo/etiquetas");
  await expect(
    page.getByRole("link", { name: "Ver 3 productos con la etiqueta Cumpleaños" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Nueva etiqueta" })).toHaveCount(0);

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

test("redirects classification administration to login when the session expires", async ({ page }) => {
  await openAdmin(page, {
    profile: ADMIN,
    failures: { listCategories: [{ status: 401 }] },
  });

  await page.goto("/catalogo/categorias");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});
