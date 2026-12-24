import { expect, test, type Page } from "@playwright/test";
import { openCustomersApi, type MockProfile } from "./helpers/customers-mock";

const ADMIN: MockProfile = {
  roles: ["administration"],
  capabilities: [
    "staff:manage",
    "staff:invite",
    "permissions:manage",
    "prices:manage",
    "costs:read",
    "catalog:read",
    "catalog:manage",
    "stock:read",
    "stock:manage",
    "customers:manage",
    "orders:manage",
    "preparation:read",
    "dispatch:read",
  ],
};

const SALES: MockProfile = {
  roles: ["sales"],
  capabilities: ["catalog:read", "stock:read", "customers:manage", "orders:manage"],
};

const FULFILLMENT: MockProfile = {
  roles: ["fulfillment"],
  capabilities: ["preparation:read", "dispatch:read"],
};

const UNCERTAIN_MESSAGE =
  "No pudimos confirmar si se guardó; revisá el listado antes de reintentar.";

async function postsTo(page: Page, pathSuffix: string) {
  const log = await page.evaluate(() => window.__customersFetchLog ?? []);
  return log.filter((entry) => entry.method === "POST" && entry.url.endsWith(pathSuffix));
}

test("shows Clientes navigation for administration", async ({ page }) => {
  await openCustomersApi(page, { profile: ADMIN });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Navegación principal" });
  await expect(nav.getByRole("link", { name: "Clientes" })).toHaveAttribute("href", "/clientes");
});

test("hides Clientes navigation and denies direct access for fulfillment", async ({ page }) => {
  await openCustomersApi(page, { profile: FULFILLMENT });

  await page.goto("/");
  await expect(page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Clientes" })).toHaveCount(0);

  await page.goto("/clientes");
  await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para consultar los clientes." }),
  ).toBeVisible();
  await expect(page.getByText("María López")).toHaveCount(0);
});

test("lists active customers, searches through the API and keeps PII out of the URL", async ({ page }) => {
  const api = await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes");

  await expect(page.getByRole("heading", { name: "Clientes" })).toBeVisible();
  await expect(
    page.getByRole("navigation", { name: "Navegación principal" }).getByRole("link", { name: "Clientes" }),
  ).toHaveAttribute("href", "/clientes");
  await expect(page.getByRole("link", { name: "María López" })).toHaveAttribute(
    "href",
    "/clientes/customer-1",
  );
  await expect(page.getByRole("link", { name: "Fiesta S.A." })).toBeVisible();
  await expect(page.getByText("Cliente archivado")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Nuevo cliente" })).toHaveAttribute(
    "href",
    "/clientes/nuevo",
  );

  await page.getByLabel("Buscar clientes").fill("Fiesta");
  await page.getByRole("button", { name: "Buscar" }).click();

  await expect(page.getByRole("link", { name: "Fiesta S.A." })).toBeVisible();
  await expect(page.getByRole("link", { name: "María López" })).toHaveCount(0);
  await expect(page).toHaveURL(/\/clientes$/);
  expect(page.url()).not.toContain("Fiesta");
  const log = await api.fetchLog();
  expect(log).toContainEqual(
    expect.objectContaining({
      url: expect.stringContaining("/api/customers?query=Fiesta"),
      method: "GET",
      credentials: "include",
    }),
  );

  await page.getByLabel("Buscar clientes").fill("");
  await page.getByLabel("Incluir archivados").check();
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(page.getByRole("link", { name: "Cliente archivado" })).toBeVisible();
  await expect(page.getByText("Archivado", { exact: true })).toBeVisible();

  await page.getByRole("button", { name: "Limpiar" }).click();
  await expect(page.getByRole("link", { name: "María López" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Cliente archivado" })).toHaveCount(0);
});

test("shows empty and retryable customer list states", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES, failures: { listFailures: [503] } });

  await page.goto("/clientes");
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos cargar los clientes. Intentá nuevamente." }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("link", { name: "María López" })).toBeVisible();

  await page.unrouteAll();
  await openCustomersApi(page, { profile: SALES, customers: [] });
  await page.goto("/clientes");
  await expect(page.getByText("Todavía no hay clientes registrados.")).toBeVisible();
});

test("redirects to login when the customer list session expires", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES, failures: { listFailures: [401] } });

  await page.goto("/clientes");

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
  await expect(page.getByText("María López")).toHaveCount(0);
});

test("creates consumidor final and business with NIT exactly per the contract", async ({ page }) => {
  const api = await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes");
  await page.getByRole("link", { name: "Nuevo cliente" }).click();
  await expect(page.getByRole("heading", { name: "Nuevo cliente" })).toBeVisible();
  await expect(page.getByLabel("NIT")).toHaveCount(0);
  await page.getByLabel("Nombre").fill("Juan Pérez");
  await page.getByLabel("Teléfono").fill("4444-0000");
  await page.getByRole("button", { name: "Crear cliente" }).click();

  await expect(page).toHaveURL(/\/clientes\/customer-\d+$/);
  await expect(page.getByRole("heading", { name: "Juan Pérez" })).toBeVisible();
  await expect(page.locator("dl").getByText("Consumidor final")).toBeVisible();
  const createdLog = await api.fetchLog();
  const firstPost = createdLog.find(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/customers"),
  );
  expect(firstPost?.credentials).toBe("include");
  expect(firstPost?.body).toBe(
    JSON.stringify({
      type: "individual",
      name: "Juan Pérez",
      phone: "4444-0000",
      taxIdType: "consumidor_final",
      taxId: null,
    }),
  );

  await page.goto("/clientes/nuevo");
  await page.getByLabel("Tipo de cliente").selectOption("business");
  await page.getByLabel("Tipo de identificación").selectOption("nit");
  await page.getByLabel("Nombre").fill("Globos del Norte");
  await page.getByLabel("NIT").fill("9876543-2");
  await page.getByRole("button", { name: "Crear cliente" }).click();

  await expect(page).toHaveURL(/\/clientes\/customer-\d+$/);
  await expect(page.getByRole("heading", { name: "Globos del Norte" })).toBeVisible();
  await expect(page.getByText("NIT: 9876543-2")).toBeVisible();
  const posts = await postsTo(page, "/api/customers");
  expect(JSON.parse(posts[posts.length - 1]?.body ?? "{}")).toEqual({
    type: "business",
    name: "Globos del Norte",
    phone: null,
    taxIdType: "nit",
    taxId: "9876543-2",
  });
});

test("validates the create form and surfaces contract-shaped 400 feedback", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES, rejectCustomerName: "Rechazado" });

  await page.goto("/clientes/nuevo");
  await page.getByLabel("Tipo de identificación").selectOption("nit");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByText("Ingresá el nombre del cliente.")).toBeVisible();
  await expect(page.getByText("Ingresá el NIT del cliente.")).toBeVisible();
  expect(await postsTo(page, "/api/customers")).toHaveLength(0);

  await page.getByLabel("Nombre").fill("Rechazado");
  await page.getByLabel("NIT").fill("1111111-1");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Revisá los datos del cliente." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/clientes\/nuevo$/);
  await expect(page.getByLabel("Nombre")).toHaveValue("Rechazado");
});

test("maps create 403 and 409 with neutral conflict copy and allows recovery", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { createFailures: [403, 409] },
  });

  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre").fill("Cliente concurrente");
  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para crear clientes." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Crear cliente" }).click();
  await expect(page.getByRole("heading", { name: "Cliente concurrente" })).toBeVisible();
});

test("redirects to login when customer creation session expires", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES, failures: { createFailures: [401] } });

  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre").fill("Sesión vencida");
  await page.getByRole("button", { name: "Crear cliente" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("warns that a stalled customer create has an uncertain result instead of a safe retry", async ({ page }) => {
  test.setTimeout(20_000);
  await openCustomersApi(page, { profile: SALES, stallCreate: true });

  await page.goto("/clientes/nuevo");
  await page.getByLabel("Nombre").fill("Inflador");
  await page.getByRole("button", { name: "Crear cliente" }).click();

  const alert = page.getByRole("alert").filter({ hasText: UNCERTAIN_MESSAGE });
  await expect(alert).toBeVisible({ timeout: 8_000 });
  await expect(alert.getByRole("link", { name: "Revisar los clientes" })).toHaveAttribute(
    "href",
    "/clientes",
  );
  await expect(page.getByRole("button", { name: "Crear cliente" })).toBeDisabled();
  await expect(page).toHaveURL(/\/clientes\/nuevo$/);
});

function deferred() {
  let resolve: () => void = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

async function requestsTo(page: Page, method: string, pathPart: string) {
  const log = await page.evaluate(() => window.__customersFetchLog ?? []);
  return log.filter((entry) => entry.method === method && entry.url.includes(pathPart));
}

test("shows customer detail with editable data and archived addresses read-only", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes/customer-1");

  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await expect(page.getByText("5555-1234")).toBeVisible();
  await expect(page.locator("dl").getByText("Consumidor final")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Editar cliente" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Archivar cliente" })).toBeVisible();
  const activeCard = page.locator("li", { hasText: "5a avenida 10-20" });
  await expect(activeCard.getByText("Guatemala, Guatemala")).toBeVisible();
  await expect(activeCard.getByText("Referencia: Portón azul")).toBeVisible();
  await expect(activeCard.getByRole("button", { name: "Editar dirección" })).toBeVisible();
  await expect(activeCard.getByRole("button", { name: "Archivar dirección" })).toBeVisible();
  const archivedCard = page.locator("li", { hasText: "Zona 2, casa 4" });
  await expect(archivedCard.getByText("Dirección archivada")).toBeVisible();
  await expect(archivedCard.getByRole("button", { name: "Editar dirección" })).toHaveCount(0);
  await expect(archivedCard.getByRole("button", { name: "Archivar dirección", exact: true })).toHaveCount(0);
  await expect(archivedCard.getByRole("button", { name: "Desarchivar dirección" })).toBeVisible();
  await expect(page.getByRole("form", { name: "Agregar dirección de entrega" })).toBeVisible();
  await expect(page).toHaveURL(/\/clientes\/customer-1$/);
  expect(page.url()).not.toContain("5555");
  expect(page.url()).not.toContain("Mar");
});

test("edits a customer with NIT and reloads detail data", async ({ page }) => {
  const api = await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByLabel("Nombre").fill("María López de Pérez");
  await page.getByLabel("Tipo de identificación").selectOption("nit");
  await page.getByLabel("NIT").fill("5555555-5");
  await page.getByLabel("Teléfono").fill("");
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await expect(page.getByRole("heading", { name: "María López de Pérez" })).toBeVisible();
  await expect(page.getByText("NIT: 5555555-5")).toBeVisible();
  await expect(page.getByText("Sin teléfono")).toBeVisible();
  const patches = await requestsTo(page, "PATCH", "/api/customers/customer-1");
  expect(patches).toHaveLength(1);
  expect(patches[0]?.credentials).toBe("include");
  expect(JSON.parse(patches[0]?.body ?? "{}")).toEqual({
    type: "individual",
    name: "María López de Pérez",
    phone: null,
    taxIdType: "nit",
    taxId: "5555555-5",
  });
  const log = await api.fetchLog();
  expect(
    log.filter(
      (entry) => entry.method === "GET" && entry.url.endsWith("/api/customers/customer-1"),
    ).length,
  ).toBeGreaterThanOrEqual(2);
});

test("validates the edit form, maps 400 and safely retries a transient PATCH", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { updateFailures: [400, { status: 503, apply: true }] },
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByLabel("Nombre").fill("");
  await page.getByLabel("Tipo de identificación").selectOption("nit");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("Ingresá el nombre del cliente.")).toBeVisible();
  await expect(page.getByText("Ingresá el NIT del cliente.")).toBeVisible();
  expect(await requestsTo(page, "PATCH", "/api/customers/customer-1")).toHaveLength(0);

  await page.getByLabel("Nombre").fill("Nombre rechazado");
  await page.getByLabel("NIT").fill("2222222-2");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Revisá los datos del cliente." }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();

  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos guardar los cambios. Intentá nuevamente." }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();

  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByRole("heading", { name: "Nombre rechazado" })).toBeVisible();
  const patches = await requestsTo(page, "PATCH", "/api/customers/customer-1");
  expect(patches).toHaveLength(3);
  expect(patches[1]?.body).toBe(patches[2]?.body);
});

test("shows archived conflict copy only when the backend means CUSTOMER_ARCHIVED", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: {
      updateFailures: [
        { status: 409, message: "Customer is archived" },
        { status: 409, message: "Conflict" },
      ],
    },
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByLabel("Nombre").fill("Intento");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "El cliente está archivado y no admite cambios." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await expect(page.getByText("El cliente está archivado y no admite cambios.")).toHaveCount(0);
});

test("maps edit 403, 404 and 401 responses", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES, failures: { updateFailures: [403] } });
  await page.goto("/clientes/customer-1");
  await page.getByLabel("Nombre").fill("Sin permiso");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para editar clientes." }),
  ).toBeVisible();

  await page.unrouteAll();
  await openCustomersApi(page, { profile: SALES, failures: { updateFailures: [404] } });
  await page.goto("/clientes/customer-1");
  await page.getByLabel("Nombre").fill("Desaparecido");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page.getByText("No encontramos el cliente solicitado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "María López" })).toHaveCount(0);

  await page.unrouteAll();
  await openCustomersApi(page, { profile: SALES, failures: { updateFailures: [401] } });
  await page.goto("/clientes/customer-1");
  await page.getByLabel("Nombre").fill("Sesión vencida");
  await page.getByRole("button", { name: "Guardar cambios" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("shows saved notice with retry when a mutation refresh fails", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { getFailures: [null, 503] },
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByLabel("Nombre").fill("María Actualizada");
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  const notice = page
    .getByRole("alert")
    .filter({ hasText: "El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente." });
  await expect(notice).toBeVisible();
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();

  await notice.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("heading", { name: "María Actualizada" })).toBeVisible();
  await expect(notice).toHaveCount(0);
});

test("locks the customer form while a save refresh is pending and keeps the draft", async ({ page }) => {
  const refreshGate = deferred();
  await openCustomersApi(page, {
    profile: SALES,
    customerGetGates: [undefined, refreshGate.promise],
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByLabel("Nombre").fill("María Guardada");
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await expect(page.getByLabel("Nombre")).toBeDisabled();
  await expect(page.getByLabel("Nombre")).toHaveValue("María Guardada");
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  expect((await requestsTo(page, "PATCH", "/api/customers/customer-1")).length).toBe(1);

  refreshGate.resolve();
  await expect(page.getByRole("heading", { name: "María Guardada" })).toBeVisible();
  await expect(page.getByLabel("Nombre")).toBeEnabled();
  await expect(page.getByLabel("Nombre")).toHaveValue("María Guardada");
});

for (const scenario of [
  { status: 403, message: "No tenés permiso para consultar este cliente." },
  { status: 404, message: "No encontramos el cliente solicitado." },
] as const) {
  test(`maps a ${scenario.status} refresh failure after a mutation to its dedicated state`, async ({ page }) => {
    await openCustomersApi(page, {
      profile: SALES,
      failures: { getFailures: [null, scenario.status] },
    });

    await page.goto("/clientes/customer-1");
    await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
    await page.getByLabel("Nombre").fill("Cambio");
    await page.getByRole("button", { name: "Guardar cambios" }).click();

    await expect(page.getByText(scenario.message)).toBeVisible();
    await expect(page.getByRole("heading", { name: "María López" })).toHaveCount(0);
  });
}

test("redirects to login when a mutation refresh session expires", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { getFailures: [null, 401] },
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByLabel("Nombre").fill("Cambio");
  await page.getByRole("button", { name: "Guardar cambios" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("archives a customer with confirmation and lists it only with includeArchived", async ({ page }) => {
  const api = await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByRole("button", { name: "Archivar cliente" }).click();
  await expect(page.getByText("¿Archivar este cliente?")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: "Archivar cliente" })).toBeVisible();

  await page.getByRole("button", { name: "Archivar cliente" }).click();
  await page.getByRole("button", { name: "Confirmar archivo" }).click();

  await expect(
    page.getByText("Este cliente está archivado y es de solo lectura."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Editar cliente" })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Agregar dirección de entrega" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar cliente", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar dirección" })).toHaveCount(0);
  const archives = await requestsTo(page, "POST", "/api/customers/customer-1/archive");
  expect(archives).toHaveLength(1);
  expect(archives[0]?.credentials).toBe("include");

  await page.goto("/clientes");
  await expect(page.getByRole("link", { name: "Fiesta S.A." })).toBeVisible();
  await expect(page.getByRole("link", { name: "María López" })).toHaveCount(0);
  await page.getByLabel("Incluir archivados").check();
  await page.getByRole("button", { name: "Buscar" }).click();
  const archivedRow = page.getByRole("row").filter({ hasText: "María López" });
  await expect(archivedRow).toBeVisible();
  await expect(archivedRow.getByText("Archivado")).toBeVisible();
  const log = await api.fetchLog();
  expect(log.length).toBeGreaterThan(0);
});

test("retries an ambiguous customer archive idempotently", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { archiveFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByRole("button", { name: "Archivar cliente" }).click();
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "No pudimos confirmar si el cliente quedó archivado. Reintentá; la operación es segura de repetir.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();

  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(
    page.getByText("Este cliente está archivado y es de solo lectura."),
  ).toBeVisible();
  const archives = await requestsTo(page, "POST", "/api/customers/customer-1/archive");
  expect(archives).toHaveLength(2);
});

test("shows an archived customer detail read-only except unarchive", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes/customer-3");

  await expect(page.getByRole("heading", { name: "Cliente archivado" })).toBeVisible();
  await expect(page.getByText("Archivado", { exact: true })).toBeVisible();
  await expect(
    page.getByText("Este cliente está archivado y es de solo lectura."),
  ).toBeVisible();
  await expect(page.getByText("Diagonal 6, zona 10")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Editar cliente" })).toHaveCount(0);
  await expect(page.getByRole("form", { name: "Agregar dirección de entrega" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar cliente", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar dirección" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar dirección", exact: true })).toHaveCount(0);
  const archivedCard = page.locator("li", { hasText: "Diagonal 6, zona 10" });
  await expect(archivedCard.getByText("Dirección archivada")).toBeVisible();
  await expect(archivedCard.getByRole("button", { name: "Desarchivar dirección" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Desarchivar cliente" })).toBeVisible();
});

test("unarchives an archived customer with confirmation and retries idempotently", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { unarchiveFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/clientes/customer-3");
  await expect(page.getByRole("heading", { name: "Cliente archivado" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Desarchivar cliente" })).toBeVisible();

  await page.getByRole("button", { name: "Desarchivar cliente" }).click();
  await expect(page.getByText("¿Desarchivar este cliente?")).toBeVisible();
  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByRole("button", { name: "Desarchivar cliente" })).toBeVisible();

  await page.getByRole("button", { name: "Desarchivar cliente" }).click();
  await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "No pudimos confirmar si el cliente quedó desarchivado. Reintentá; la operación es segura de repetir.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();

  await page.getByRole("button", { name: "Reintentar" }).click();
  await expect(page.getByRole("heading", { name: "Editar cliente" })).toBeVisible();
  await expect(page.getByText("Este cliente está archivado y es de solo lectura.")).toHaveCount(0);
  const archivedCard = page.locator("li", { hasText: "Diagonal 6, zona 10" });
  await expect(archivedCard.getByText("Dirección archivada")).toBeVisible();
  await expect(archivedCard.getByRole("button", { name: "Desarchivar dirección" })).toBeVisible();
  const unarchives = await requestsTo(page, "POST", "/api/customers/customer-3/unarchive");
  expect(unarchives).toHaveLength(2);
  expect(unarchives[0]?.credentials).toBe("include");
});

test("unarchives an address with confirmation and retries idempotently", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { addressUnarchiveFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/clientes/customer-1");
  const card = page.locator("li", { hasText: "Zona 2, casa 4" });
  await expect(card.getByText("Dirección archivada")).toBeVisible();
  await expect(card.getByRole("button", { name: "Desarchivar dirección" })).toBeVisible();

  await card.getByRole("button", { name: "Desarchivar dirección" }).click();
  await expect(card.getByText("¿Desarchivar esta dirección?")).toBeVisible();
  await card.getByRole("button", { name: "Cancelar" }).click();
  await expect(card.getByRole("button", { name: "Desarchivar dirección" })).toBeVisible();

  await card.getByRole("button", { name: "Desarchivar dirección" }).click();
  await card.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(
    card.getByRole("alert").filter({
      hasText:
        "No pudimos confirmar si la dirección quedó desarchivada. Reintentá; la operación es segura de repetir.",
    }),
  ).toBeVisible();

  await card.getByRole("button", { name: "Reintentar" }).click();
  const activeCard = page.locator("li", { hasText: "Zona 2, casa 4" });
  await expect(activeCard.getByText("Dirección archivada")).toHaveCount(0);
  await expect(activeCard.getByRole("button", { name: "Editar dirección" })).toBeVisible();
  await expect(activeCard.getByRole("button", { name: "Archivar dirección" })).toBeVisible();
  const unarchives = await requestsTo(
    page,
    "POST",
    "/api/customers/customer-1/addresses/address-2/unarchive",
  );
  expect(unarchives).toHaveLength(2);
  expect(unarchives[0]?.credentials).toBe("include");
});

test("maps unarchive denials, missing records, session expiry and archived-conflict copy", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { unarchiveFailures: [403, 404] },
  });

  await page.goto("/clientes/customer-3");
  await page.getByRole("button", { name: "Desarchivar cliente" }).click();
  await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para desarchivar clientes." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(page.getByText("No encontramos el cliente solicitado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Cliente archivado" })).toHaveCount(0);

  await page.unrouteAll();
  await openCustomersApi(page, {
    profile: SALES,
    failures: {
      addressUnarchiveFailures: [
        { status: 409, message: "Customer is archived" },
        { status: 409, message: "Conflict" },
      ],
    },
  });
  await page.goto("/clientes/customer-1");
  const card = page.locator("li", { hasText: "Zona 2, casa 4" });
  await card.getByRole("button", { name: "Desarchivar dirección" }).click();
  await card.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(
    card.getByRole("alert").filter({ hasText: "El cliente está archivado y no admite cambios." }),
  ).toBeVisible();
  await expect(card.getByRole("button", { name: "Reintentar" })).toHaveCount(0);

  await card.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(
    card
      .getByRole("alert")
      .filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await expect(card.getByText("El cliente está archivado y no admite cambios.")).toHaveCount(0);

  await page.unrouteAll();
  await openCustomersApi(page, { profile: SALES, failures: { unarchiveFailures: [401] } });
  await page.goto("/clientes/customer-3");
  await page.getByRole("button", { name: "Desarchivar cliente" }).click();
  await page.getByRole("button", { name: "Confirmar desarchivo" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("adds addresses with contract validation and optional null fields", async ({ page }) => {
  await openCustomersApi(page, { profile: SALES });

  await page.goto("/clientes/customer-1");
  const addForm = page.getByRole("form", { name: "Agregar dirección de entrega" });
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(addForm.getByText("Ingresá la dirección.")).toBeVisible();
  expect(await requestsTo(page, "POST", "/api/customers/customer-1/addresses")).toHaveLength(0);

  await addForm.getByLabel("Dirección").fill("Calle Nueva 1");
  await addForm.getByLabel("Municipio").fill("Antigua Guatemala");
  await addForm.getByLabel("Departamento").fill("Sacatepéquez");
  await addForm.getByLabel("Referencia").fill("Frente al parque");
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();

  const newCard = page.locator("li", { hasText: "Calle Nueva 1" });
  await expect(newCard).toBeVisible();
  await expect(newCard.getByText("Antigua Guatemala, Sacatepéquez")).toBeVisible();
  await expect(newCard.getByText("Referencia: Frente al parque")).toBeVisible();
  let posts = await requestsTo(page, "POST", "/api/customers/customer-1/addresses");
  expect(posts).toHaveLength(1);
  expect(posts[0]?.credentials).toBe("include");
  expect(JSON.parse(posts[0]?.body ?? "{}")).toEqual({
    addressLine: "Calle Nueva 1",
    municipio: "Antigua Guatemala",
    departamento: "Sacatepéquez",
    reference: "Frente al parque",
  });

  await addForm.getByLabel("Dirección").fill("Solo dirección");
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(page.locator("li", { hasText: "Solo dirección" })).toBeVisible();
  posts = await requestsTo(page, "POST", "/api/customers/customer-1/addresses");
  expect(JSON.parse(posts[1]?.body ?? "{}")).toEqual({
    addressLine: "Solo dirección",
    municipio: null,
    departamento: null,
    reference: null,
  });
});

test("maps address create 400, 403, 409 and archived copy neutrality", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: {
      addressCreateFailures: [
        400,
        403,
        { status: 409, message: "Customer is archived" },
        { status: 409, message: "Conflict" },
      ],
    },
  });

  await page.goto("/clientes/customer-1");
  const addForm = page.getByRole("form", { name: "Agregar dirección de entrega" });
  await addForm.getByLabel("Dirección").fill("Calle Reintento 9");

  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Revisá los datos de la dirección." }),
  ).toBeVisible();
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No tenés permiso para modificar direcciones." }),
  ).toBeVisible();
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "El cliente está archivado y no admite cambios." }),
  ).toBeVisible();
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();
  await expect(page.locator("li", { hasText: "Calle Reintento 9" })).toBeVisible();
});

test("redirects to login when adding an address session expires", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { addressCreateFailures: [401] },
  });

  await page.goto("/clientes/customer-1");
  const addForm = page.getByRole("form", { name: "Agregar dirección de entrega" });
  await addForm.getByLabel("Dirección").fill("Calle Sesión");
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();

  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
});

test("warns that a stalled address create has an uncertain result instead of a safe retry", async ({ page }) => {
  test.setTimeout(20_000);
  await openCustomersApi(page, { profile: SALES, stallAddressCreate: true });

  await page.goto("/clientes/customer-1");
  const addForm = page.getByRole("form", { name: "Agregar dirección de entrega" });
  await addForm.getByLabel("Dirección").fill("Calle Incierta 1");
  await addForm.getByRole("button", { name: "Agregar dirección" }).click();

  const alert = page.getByRole("alert").filter({ hasText: UNCERTAIN_MESSAGE });
  await expect(alert).toBeVisible({ timeout: 8_000 });
  await expect(alert.getByRole("link", { name: "Revisar los clientes" })).toHaveAttribute(
    "href",
    "/clientes",
  );
  await expect(addForm.getByRole("button", { name: "Agregar dirección" })).toBeDisabled();
});

test("edits an address and safely retries with archived and neutral conflicts", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: {
      addressUpdateFailures: [
        { status: 409, message: "Customer is archived" },
        { status: 409, message: "Conflict" },
        { status: 503, apply: true },
      ],
    },
  });

  await page.goto("/clientes/customer-1");
  const card = page.locator("li", { hasText: "5a avenida 10-20" });
  await card.getByRole("button", { name: "Editar dirección" }).click();
  await card.getByLabel("Dirección").fill("");
  await card.getByRole("button", { name: "Guardar dirección" }).click();
  await expect(card.getByText("Ingresá la dirección.")).toBeVisible();
  expect(await requestsTo(page, "PATCH", "/api/customers/customer-1/addresses/address-1")).toHaveLength(0);

  await card.getByLabel("Dirección").fill("5a avenida 10-25");
  await card.getByLabel("Municipio").fill("Villa Nueva");
  await card.getByLabel("Referencia").fill("");
  await card.getByRole("button", { name: "Guardar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "El cliente está archivado y no admite cambios." }),
  ).toBeVisible();
  await card.getByRole("button", { name: "Guardar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "Otro cambio se guardó al mismo tiempo; intentá de nuevo." }),
  ).toBeVisible();
  await card.getByRole("button", { name: "Guardar dirección" }).click();
  await expect(
    page.getByRole("alert").filter({ hasText: "No pudimos guardar los cambios. Intentá nuevamente." }),
  ).toBeVisible();
  await card.getByRole("button", { name: "Guardar dirección" }).click();

  const updatedCard = page.locator("li", { hasText: "5a avenida 10-25" });
  await expect(updatedCard).toBeVisible();
  await expect(updatedCard.getByText("Villa Nueva, Guatemala")).toBeVisible();
  await expect(updatedCard.getByText("Referencia: Portón azul")).toHaveCount(0);
  const patches = await requestsTo(page, "PATCH", "/api/customers/customer-1/addresses/address-1");
  expect(patches).toHaveLength(4);
  expect(JSON.parse(patches[0]?.body ?? "{}")).toEqual({
    addressLine: "5a avenida 10-25",
    municipio: "Villa Nueva",
    departamento: "Guatemala",
    reference: null,
  });
  expect(patches[2]?.body).toBe(patches[3]?.body);
});

test("archives an address with confirmation and retries idempotently", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { addressArchiveFailures: [{ status: 503, apply: true }] },
  });

  await page.goto("/clientes/customer-1");
  const card = page.locator("li", { hasText: "5a avenida 10-20" });
  await card.getByRole("button", { name: "Archivar dirección" }).click();
  await expect(card.getByText("¿Archivar esta dirección?")).toBeVisible();
  await card.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(
    card.getByRole("alert").filter({
      hasText:
        "No pudimos confirmar si la dirección quedó archivada. Reintentá; la operación es segura de repetir.",
    }),
  ).toBeVisible();

  await card.getByRole("button", { name: "Reintentar" }).click();
  const archivedCard = page.locator("li", { hasText: "5a avenida 10-20" });
  await expect(archivedCard.getByText("Dirección archivada")).toBeVisible();
  await expect(archivedCard.getByRole("button", { name: "Editar dirección" })).toHaveCount(0);
  await expect(archivedCard.getByRole("button", { name: "Archivar dirección", exact: true })).toHaveCount(0);
  const archives = await requestsTo(
    page,
    "POST",
    "/api/customers/customer-1/addresses/address-1/archive",
  );
  expect(archives).toHaveLength(2);
  expect(archives[0]?.credentials).toBe("include");
});

test("maps an address mutation 404 to the customer not found state", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { addressArchiveFailures: [404] },
  });

  await page.goto("/clientes/customer-1");
  const card = page.locator("li", { hasText: "5a avenida 10-20" });
  await card.getByRole("button", { name: "Archivar dirección" }).click();
  await card.getByRole("button", { name: "Confirmar archivo" }).click();

  await expect(page.getByText("No encontramos el cliente solicitado.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "María López" })).toHaveCount(0);
});

test("disables mutations while a post-update refresh fails and recovers from the notice", async ({ page }) => {
  await openCustomersApi(page, {
    profile: SALES,
    failures: { getFailures: [null, 503] },
  });

  await page.goto("/clientes/customer-1");
  const card = page.locator("li", { hasText: "5a avenida 10-20" });
  await card.getByRole("button", { name: "Editar dirección" }).click();
  await card.getByLabel("Dirección").fill("5a avenida 10-25");
  await card.getByRole("button", { name: "Guardar dirección" }).click();

  const notice = page
    .getByRole("alert")
    .filter({ hasText: "El cambio se guardó, pero no pudimos actualizar los datos. Intentá nuevamente." });
  await expect(notice).toBeVisible();
  await expect(card.getByRole("button", { name: "Editar dirección" })).toBeDisabled();
  await expect(card.getByRole("button", { name: "Archivar dirección" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Agregar dirección" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Guardar cambios" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Archivar cliente" })).toBeDisabled();

  await notice.getByRole("button", { name: "Reintentar" }).click();
  const updatedCard = page.locator("li", { hasText: "5a avenida 10-25" });
  await expect(updatedCard).toBeVisible();
  await expect(updatedCard.getByRole("button", { name: "Editar dirección" })).toBeEnabled();
  await updatedCard.getByRole("button", { name: "Editar dirección" }).click();
  await expect(updatedCard.getByLabel("Dirección")).toHaveValue("5a avenida 10-25");
});

test("asks to correct an invalid customer search without offering a retry", async ({ page }) => {
  const api = await openCustomersApi(page, {
    profile: SALES,
    failures: { listFailures: [null, 400, 404] },
  });

  await page.goto("/clientes");
  await expect(page.getByRole("link", { name: "María López" })).toBeVisible();
  const listRequests = async () =>
    (await api.fetchLog()).filter(
      (entry) => entry.method === "GET" && entry.url.includes("/api/customers"),
    );
  const invalidAlert = page
    .getByRole("alert")
    .filter({ hasText: "El criterio de búsqueda no es válido. Corregilo e intentá de nuevo." });

  await page.getByLabel("Buscar clientes").fill("x".repeat(101));
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect(invalidAlert).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
  expect(await listRequests()).toHaveLength(1);

  await page.getByLabel("Buscar clientes").fill("Fiesta");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect.poll(async () => (await listRequests()).length).toBe(2);
  await expect(invalidAlert).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);

  await page.getByLabel("Buscar clientes").fill("Cliente");
  await page.getByRole("button", { name: "Buscar" }).click();
  await expect.poll(async () => (await listRequests()).length).toBe(3);
  await expect(page.getByText("No encontramos el listado de clientes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toHaveCount(0);
});

test("refreshes and locks controls when an ambiguous archive is cancelled", async ({ page }) => {
  const refreshGate = deferred();
  await openCustomersApi(page, {
    profile: SALES,
    failures: { archiveFailures: [{ status: 503, apply: true }] },
    customerGetGates: [undefined, refreshGate.promise],
  });

  await page.goto("/clientes/customer-1");
  await expect(page.getByRole("heading", { name: "María López" })).toBeVisible();
  await page.getByRole("button", { name: "Archivar cliente" }).click();
  await page.getByRole("button", { name: "Confirmar archivo" }).click();
  await expect(
    page.getByRole("alert").filter({
      hasText:
        "No pudimos confirmar si el cliente quedó archivado. Reintentá; la operación es segura de repetir.",
    }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Reintentar" })).toBeVisible();

  await page.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByText("Actualizando el cliente…")).toBeVisible();
  await expect(page.getByLabel("Nombre")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Archivar cliente" })).toBeDisabled();

  refreshGate.resolve();
  await expect(
    page.getByText("Este cliente está archivado y es de solo lectura."),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Editar cliente" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar cliente", exact: true })).toHaveCount(0);
});
