import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  TINY_PNG_BASE64,
  addDraftOption,
  continueCreate,
  imageFile,
  openCreateStep,
} from "./helpers/catalog-create-helpers";
import { openDetailTab } from "./helpers/catalog-detail";
import {
  createSeedCatalog,
  openCatalogApi,
  type CatalogFetchLogEntry,
  type MockProfile,
} from "./helpers/catalog-mock";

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

async function expectVerticalField(scope: Locator, label: string) {
  const labelBox = await scope.getByText(label, { exact: true }).boundingBox();
  const controlBox = await scope.getByLabel(label).boundingBox();
  expect(labelBox).not.toBeNull();
  expect(controlBox).not.toBeNull();
  expect(labelBox!.y + labelBox!.height).toBeLessThanOrEqual(controlBox!.y + 1);
  return controlBox!;
}

async function expectFieldGrid(scope: Locator, labels: string[]) {
  const controls = [];
  for (const label of labels) {
    controls.push(await expectVerticalField(scope, label));
  }
  for (let index = 0; index < controls.length; index += 1) {
    const rowStart = controls[index - (index % 2)]!;
    expect(controls[index]!.y).toBeCloseTo(rowStart.y, 0);
    if (index % 2 === 1) {
      expect(controls[index]!.x).toBeGreaterThan(rowStart.x + rowStart.width);
    } else if (index >= 2) {
      expect(controls[index]!.y).toBeGreaterThan(controls[index - 2]!.y);
    }
  }
}

function createPosts(log: CatalogFetchLogEntry[]) {
  return log.filter(
    (entry) => entry.method === "POST" && entry.url.endsWith("/api/catalog/products"),
  );
}

async function openStepsToPreview(page: Page, name: string) {
  await openCreateStep(page, name, 5);
}

function draftPresentationTarget(page: Page, label: string) {
  return page
    .locator('[data-slot="draft-presentations"] [data-slot="draft-presentation-target"]')
    .filter({ has: page.getByRole("heading", { name: label, exact: true }) });
}

test("renders a centered five-step form with a vertical name field and shared actions without a card", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");

  await expect(page).toHaveTitle("Nuevo producto · MrConfetti");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  const title = page.getByRole("heading", { level: 1, name: "Datos del producto" });
  await expect(title).toBeVisible();
  await expect(title).toHaveAttribute("id", "new-product-title");
  await expect(page.getByRole("heading", { level: 1, name: "Nuevo producto" })).toHaveCount(0);
  await expect(
    page.getByText("Cargá los datos y las variantes para sumarlo al catálogo."),
  ).toHaveCount(0);
  await expect(
    page.getByText("Después de crearlo podrás cargar sus variantes y presentaciones."),
  ).toHaveCount(0);
  const breadcrumb = page.getByRole("navigation", { name: "Ruta de navegación" });
  await expect(breadcrumb.locator('[aria-current="page"]')).toHaveText("Nuevo producto");
  await expect(breadcrumb.getByRole("link", { name: "Inicio" })).toHaveAttribute("href", "/");
  await expect(breadcrumb.getByRole("link", { name: "Catálogo" })).toHaveAttribute("href", "/catalogo");

  const progress = page.getByRole("progressbar", { name: "Datos del producto" });
  await expect(progress).toHaveAttribute("aria-valuemin", "1");
  await expect(progress).toHaveAttribute("aria-valuemax", "5");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await expect(progress).toHaveAttribute("aria-valuetext", "Paso 01/05");
  await expect(page.getByText("01/05")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 2, name: "Datos del producto" })).toHaveCount(0);
  const stepDescription = "Ingresá el nombre con el que se identificará en el catálogo.";
  await expect(page.getByText(stepDescription, { exact: true })).toHaveCount(1);
  await expect(page.getByText(stepDescription, { exact: true })).toBeVisible();
  await expect(progress).toHaveAttribute("aria-describedby", "stepper-1-description");
  await expect(page.locator("#stepper-1-description")).toHaveText(stepDescription);

  const actionBar = page.locator('[data-slot="form-action-bar"]');
  await expect(actionBar).toContainText("El producto todavía no se guardó");
  await expect(actionBar).toHaveCSS("border-top-width", "0px");
  await expect(actionBar).toHaveCSS("border-top-left-radius", "0px");
  await expect(actionBar).toHaveCSS("box-shadow", "none");

  const form = page.getByRole("form", { name: "Datos del producto" });
  await expectFieldGrid(form, ["Nombre del producto"]);
  await expect(page.getByRole("button", { name: "Crear producto" })).toHaveCount(0);

  const back = await page.getByRole("button", { name: "Atrás" }).boundingBox();
  const next = await page.getByRole("button", { name: "Continuar" }).boundingBox();
  const panel = await actionBar.boundingBox();
  expect(back).not.toBeNull();
  expect(next).not.toBeNull();
  expect(panel).not.toBeNull();
  expect(next!.x - back!.x - back!.width).toBeCloseTo(8, 0);
  expect(Math.abs(next!.y - back!.y)).toBeLessThan(2);
  expect(panel!.x + panel!.width - (next!.x + next!.width)).toBeLessThan(20);

  const nameInput = page.getByLabel("Nombre del producto");
  await nameInput.focus();
  await page.keyboard.press("Enter");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Ingresá un nombre para el producto.")).toBeVisible();
  await expect(nameInput).toHaveAttribute("aria-invalid", "true");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await expect(page.getByRole("heading", { level: 1, name: "Catálogo" })).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
});

test("restyles the creation stepper as a full-width horizontal step bar with five steps", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");

  const header = page.getByRole("banner");
  const breadcrumb = page.getByRole("navigation", { name: "Ruta de navegación" });
  const progress = page.getByRole("progressbar", { name: "Datos del producto" });
  await expect(progress).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(1);
  await expect(progress).toHaveAttribute("aria-valuemin", "1");
  await expect(progress).toHaveAttribute("aria-valuemax", "5");
  await expect(progress).toHaveAttribute("aria-valuenow", "1");
  await expect(progress).toHaveAttribute("aria-valuetext", "Paso 01/05");
  await expect(page.getByText("01/05")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { level: 1, name: "Datos del producto" }),
  ).toHaveCount(1);

  const headerBox = (await header.boundingBox())!;
  const barBox = (await progress.boundingBox())!;
  expect(Math.abs(barBox.y - (headerBox.y + headerBox.height))).toBeLessThan(2);
  expect(barBox.height).toBeGreaterThanOrEqual(49);
  expect(barBox.height).toBeLessThanOrEqual(51);
  expect(barBox.width).toBeCloseTo(headerBox.width, 0);
  expect(await progress.evaluate((element) => getComputedStyle(element).borderBottomWidth)).toBe(
    "1px",
  );

  const breadcrumbBox = (await breadcrumb.boundingBox())!;
  const steps = progress.locator('[data-slot="stepper-step"]');
  await expect(steps).toHaveCount(5);
  const firstStepBox = (await steps.first().boundingBox())!;
  expect(Math.abs(firstStepBox.x - breadcrumbBox.x)).toBeLessThan(2);

  const currentStep = progress.locator('[data-slot="stepper-step"][data-state="current"]');
  await expect(currentStep).toContainText("Datos del producto");
  const activePill = currentStep.locator('[data-slot="stepper-pill"]');
  await expect(activePill).toHaveCSS("height", "32px");
  await expect(activePill).toHaveCSS("gap", "9px");
  await expect(activePill).toHaveClass(/rounded-full/);
  const currentCircle = currentStep.locator('[data-slot="stepper-circle"]');
  await expect(currentCircle).toHaveText("1");
  await expect(currentCircle).toHaveCSS("background-color", "rgb(90, 43, 214)");

  const upcoming = progress.locator('[data-slot="stepper-step"][data-state="upcoming"]');
  await expect(upcoming).toHaveCount(4);
  for (const label of ["Variantes", "Imágenes", "Presentaciones", "Revisión"]) {
    await expect(upcoming.filter({ hasText: label })).toBeVisible();
  }
  await expect(upcoming.locator('[data-slot="stepper-circle"]')).toHaveCount(0);
  await expect(progress.locator("svg.lucide-chevron-right")).toHaveCount(4);
  await expect(progress.locator("svg.lucide-chevron-right").first()).toHaveCSS("width", "14px");

  await page.getByLabel("Nombre del producto").fill("Inflador");
  await page.getByRole("button", { name: "Continuar" }).click();

  const variantsProgress = page.getByRole("progressbar", { name: "Variantes" });
  await expect(variantsProgress).toHaveAttribute("aria-valuenow", "2");
  await expect(variantsProgress).toHaveAttribute("aria-valuetext", "Paso 02/05");
  await expect(variantsProgress).toHaveCSS("height", "50px");
  await expect(
    page.getByText("Agregá las opciones que correspondan a este producto o continuá sin variantes."),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Variantes del producto" }),
  ).toHaveCount(1);
  await expect(variantsProgress).toHaveAttribute("aria-describedby", "stepper-2-description");
  const completed = variantsProgress.locator('[data-slot="stepper-step"][data-state="complete"]');
  await expect(completed).toHaveCount(1);
  await expect(completed).toContainText("Datos del producto");
  const completedCircle = completed.locator('[data-slot="stepper-circle"]');
  await expect(completedCircle).toHaveCSS("background-color", "rgb(18, 179, 47)");
  await expect(completedCircle.locator("svg.lucide-check")).toBeVisible();

  await page.getByRole("button", { name: "Continuar" }).click();
  const imagesProgress = page.getByRole("progressbar", { name: "Imágenes" });
  await expect(imagesProgress).toHaveAttribute("aria-valuenow", "3");
  await expect(imagesProgress).toHaveAttribute("aria-valuetext", "Paso 03/05");
  await expect(
    page.getByText("Agregá una o varias imágenes. La primera será la portada del producto."),
  ).toBeVisible();
  await expect(
    imagesProgress.locator('[data-slot="stepper-step"][data-state="complete"]'),
  ).toHaveCount(2);

  await page.getByRole("button", { name: "Continuar" }).click();
  const presentationsProgress = page.getByRole("progressbar", { name: "Presentaciones" });
  await expect(presentationsProgress).toHaveAttribute("aria-valuenow", "4");
  await expect(presentationsProgress).toHaveAttribute("aria-valuetext", "Paso 04/05");
  await expect(
    page.getByText(
      "Agregá las formas de venta de Inflador ahora o más tarde desde el catálogo.",
    ),
  ).toBeVisible();
  await expect(
    presentationsProgress.locator('[data-slot="stepper-step"][data-state="complete"]'),
  ).toHaveCount(3);

  await page.getByRole("button", { name: "Continuar" }).click();
  const reviewProgress = page.getByRole("progressbar", { name: "Revisión" });
  await expect(reviewProgress).toHaveAttribute("aria-valuenow", "5");
  await expect(reviewProgress).toHaveAttribute("aria-valuetext", "Paso 05/05");
  await expect(page.getByText("05/05")).toHaveCount(0);
  await expect(
    reviewProgress.locator('[data-slot="stepper-step"][data-state="complete"]'),
  ).toHaveCount(4);
  await expect(
    reviewProgress.locator('[data-slot="stepper-step"][data-state="current"]'),
  ).toContainText("Revisión");
  await expect(
    page.getByRole("heading", { level: 1, name: "Revisar producto" }),
  ).toHaveCount(1);
  await expect(page.getByText("Revisá el producto antes de guardarlo.")).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 1, name: "Revisar producto" }),
  ).toHaveCount(1);
});

test("stretches the stepper across the page container on wide desktops with the sidebar expanded and collapsed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");

  const header = page.getByRole("banner");
  const breadcrumb = page.getByRole("navigation", { name: "Ruta de navegación" });
  const progress = page.getByRole("progressbar", { name: "Datos del producto" });
  await expect(progress).toBeVisible();

  const expectAligned = async (checkBreadcrumb: boolean) => {
    const headerBox = (await header.boundingBox())!;
    const barBox = (await progress.boundingBox())!;
    expect(barBox.x).toBeCloseTo(headerBox.x, 0);
    expect(barBox.width).toBeCloseTo(headerBox.width, 0);
    expect(barBox.x + barBox.width).toBeCloseTo(headerBox.x + headerBox.width, 0);
    expect(Math.abs(barBox.y - (headerBox.y + headerBox.height))).toBeLessThan(2);
    expect(await progress.evaluate((element) => getComputedStyle(element).borderBottomWidth)).toBe(
      "1px",
    );
    const breadcrumbBox = (await breadcrumb.boundingBox())!;
    const firstStepBox = (
      await progress.locator('[data-slot="stepper-step"]').first().boundingBox()
    )!;
    if (checkBreadcrumb) {
      expect(Math.abs(firstStepBox.x - breadcrumbBox.x)).toBeLessThan(2);
    }
    const container = (await page.locator('[data-slot="page-container"]').boundingBox())!;
    const section = (
      await page.locator('[data-slot="page-container"] > section').boundingBox()
    )!;
    expect(section.width).toBeCloseTo(810, 0);
    expect(section.x + section.width / 2).toBeCloseTo(container.x + container.width / 2, 0);
  };

  await expectAligned(true);

  await page.getByRole("button", { name: "Ocultar menú lateral" }).click();
  await expect(page.locator("#manager-sidebar")).toHaveAttribute("data-collapsed", "true");
  await expect.poll(async () => Math.round((await header.boundingBox())!.width)).toBe(1920);
  await expectAligned(false);
});

test("keeps the current step visible without horizontal overflow on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openCatalogApi(page, { profile: ADMIN });

  await page.goto("/catalogo/nuevo");

  const assertContained = async (name: string) => {
    const bar = page.getByRole("progressbar", { name });
    await expect(bar).toBeVisible();
    const current = bar.locator('[data-slot="stepper-step"][data-state="current"]');
    await expect(current).toBeVisible();
    const box = (await current.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(-1);
    expect(box.x + box.width).toBeLessThanOrEqual(391);
    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);
  };

  await assertContained("Datos del producto");
  await page.getByLabel("Nombre del producto").fill("Inflador móvil");
  await page.getByRole("button", { name: "Continuar" }).click();
  await assertContained("Variantes");
  await page.getByRole("button", { name: "Continuar" }).click();
  await assertContained("Imágenes");
  await page.getByRole("button", { name: "Continuar" }).click();
  await assertContained("Presentaciones");
  await page.getByRole("button", { name: "Continuar" }).click();
  await assertContained("Revisión");
});

test("builds cartesian variants from options, excludes combinations and saves the draft", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await openCreateStep(page, "Globos de látex", 2);
  const variantProgress = page.getByRole("progressbar", { name: "Variantes" });
  await expect(variantProgress).toHaveAttribute("aria-valuemax", "5");
  await expect(variantProgress).toHaveAttribute("aria-valuetext", "Paso 02/05");
  await expect(
    page.getByRole("heading", { level: 1, name: "Variantes del producto" }),
  ).toHaveCount(1);

  const options = page.getByRole("region", { name: "Opciones del producto" });
  await expect(options.getByText("Todavía no definiste opciones.")).toBeVisible();
  const generated = page.getByRole("region", { name: "Variantes generadas" });
  await expect(generated.getByText("Sin variantes generadas")).toBeVisible();
  await expect(page.getByText("0 variantes")).toBeVisible();

  await addDraftOption(page, "Color", ["Violeta", "Blanco"]);
  await addDraftOption(page, "Tamaño", ["12 pulgadas", "18 pulgadas"]);

  const colorCard = page.getByRole("group", { name: "Opción Color" });
  await expect(colorCard.getByRole("button", { name: "Quitar valor Violeta de Color" })).toBeVisible();
  await colorCard.getByLabel("Valores de Color").fill("Violeta");
  await colorCard.getByLabel("Valores de Color").press("Enter");
  await expect(
    options.getByRole("alert").filter({ hasText: "Ya existe un valor con ese nombre en la opción." }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Agregar opción" }).click();
  const extraCard = page.locator('[data-slot="draft-option"]').last();
  const extraName = extraCard.getByLabel("Nombre de la opción");
  await extraName.fill("Color");
  await extraName.press("Tab");
  await expect(
    options.getByRole("alert").filter({ hasText: "Ya existe una opción con ese nombre." }),
  ).toBeVisible();
  await expect(extraName).toHaveValue(/Opción/);
  await extraCard.getByRole("button", { name: /Quitar opción/ }).click();
  await expect(page.locator('[data-slot="draft-option"]')).toHaveCount(2);

  await expect(generated.getByRole("columnheader", { name: "Color" })).toBeVisible();
  await expect(generated.getByRole("columnheader", { name: "Tamaño" })).toBeVisible();
  await expect(generated.getByRole("columnheader", { name: "Acción" })).toBeVisible();
  await expect(page.getByText("4 variantes")).toBeVisible();
  await expect(generated.locator("tbody tr")).toHaveCount(4);
  const excludedRow = generated
    .getByRole("row")
    .filter({ hasText: "Violeta" })
    .filter({ hasText: "12 pulgadas" });
  await expect(excludedRow).toBeVisible();
  await excludedRow.getByRole("button", { name: "Quitar" }).click();
  await expect(generated.locator("tbody tr")).toHaveCount(3);
  await expect(page.getByText("3 variantes")).toBeVisible();
  await expect(
    generated.getByRole("row").filter({ hasText: "Violeta" }).filter({ hasText: "12 pulgadas" }),
  ).toHaveCount(0);

  await expect(page.getByText("Variantes adicionales")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nueva variante" })).toHaveCount(0);
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByRole("progressbar", { name: "Imágenes" })).toHaveAttribute(
    "aria-valuenow",
    "3",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Imágenes del producto" }),
  ).toHaveCount(1);
  await expect(page.getByText("Vista previa temporal: las imágenes no se guardan.")).toBeVisible();

  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Variantes del producto" }),
  ).toHaveCount(1);
  await expect(
    page.getByText("Agregá las opciones que correspondan a este producto o continuá sin variantes."),
  ).toHaveCount(1);
  await expect(page.getByRole("group", { name: "Opción Color" }).getByLabel("Valores de Color")).toBeVisible();
  await expect(generated.locator("tbody tr")).toHaveCount(3);
  await expect(page.getByText("Variantes adicionales")).toHaveCount(0);

  await continueCreate(page, 2);
  await expect(page.getByRole("progressbar", { name: "Presentaciones" })).toHaveAttribute(
    "aria-valuenow",
    "4",
  );
  await expect(
    page.getByText(
      "Agregá las formas de venta de Globos de látex ahora o más tarde desde el catálogo.",
    ),
  ).toBeVisible();
  const presentations = page.locator('[data-slot="draft-presentations"]');
  await expect(presentations.locator('[data-slot="draft-presentation-target"]')).toHaveCount(3);
  for (const label of [
    "Violeta · 18 pulgadas",
    "Blanco · 12 pulgadas",
    "Blanco · 18 pulgadas",
  ]) {
    await expect(draftPresentationTarget(page, label)).toBeVisible();
  }
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Continuar" }).click();
  const reviewProgress = page.getByRole("progressbar", { name: "Revisión" });
  await expect(reviewProgress).toHaveAttribute("aria-valuenow", "5");
  await expect(reviewProgress).toHaveAttribute("aria-valuetext", "Paso 05/05");
  await expect(
    page.getByRole("heading", { level: 1, name: "Revisar producto" }),
  ).toHaveCount(1);
  const review = page.locator('[data-slot="product-form"]');
  await expect(review.getByText("Globos de látex", { exact: true })).toBeVisible();
  await expect(review.getByText("Variantes generadas (3)")).toBeVisible();
  const reviewVariants = page.getByRole("region", { name: "Variantes del producto" });
  await expect(reviewVariants.getByRole("columnheader", { name: "Color" })).toBeVisible();
  await expect(reviewVariants.getByRole("columnheader", { name: "Tamaño" })).toBeVisible();
  await expect(
    reviewVariants.getByRole("row").filter({ hasText: "Violeta" }).filter({ hasText: "18 pulgadas" }),
  ).toBeVisible();
  await expect(reviewVariants.getByRole("row").filter({ hasText: "Especial" })).toHaveCount(0);
  await expect(review.getByText("Sin imágenes")).toBeVisible();
  await expect(review.getByText("Sin presentaciones en las 3 variantes.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Atrás" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Guardar producto" })).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Globos de látex" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);

  const posts = createPosts(await api.fetchLog());
  expect(posts).toHaveLength(1);
  expect(posts[0]?.credentials).toBe("include");
  expect(posts[0]?.body).toBe(
    JSON.stringify({
      name: "Globos de látex",
      variantAttributes: [{ name: "Color" }, { name: "Tamaño" }],
      variants: [
        {
          attributes: [
            { attributeName: "Color", value: "Violeta" },
            { attributeName: "Tamaño", value: "18 pulgadas" },
          ],
        },
        {
          attributes: [
            { attributeName: "Color", value: "Blanco" },
            { attributeName: "Tamaño", value: "12 pulgadas" },
          ],
        },
        {
          attributes: [
            { attributeName: "Color", value: "Blanco" },
            { attributeName: "Tamaño", value: "18 pulgadas" },
          ],
        },
      ],
    }),
  );
  const created = api.products.find((product) => product.name === "Globos de látex");
  expect(created?.variantAttributes.map((attribute) => attribute.name)).toEqual(["Color", "Tamaño"]);
  expect(created?.variants.map((variant) => variant.attributes.map((entry) => entry.value))).toEqual([
    ["Violeta", "18 pulgadas"],
    ["Blanco", "12 pulgadas"],
    ["Blanco", "18 pulgadas"],
  ]);
});

test("opens the presentation dialog per target, discards drafts and resets on reopen", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: ADMIN });
  await openCreateStep(page, "Inflador", 2);
  await addDraftOption(page, "Color", ["Rojo"]);
  await continueCreate(page, 2);

  const target = draftPresentationTarget(page, "Rojo");
  const trigger = target.getByRole("button", { name: "Agregar presentación" });
  const dialog = page.getByRole("dialog", { name: "Agregar presentación para Rojo" });
  await expect(target).toContainText("Sin presentaciones");

  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Empaque")).toBeFocused();
  await dialog.getByLabel("Unidades por presentación").fill("25");
  await page.mouse.click(5, 5);
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Unidades por presentación")).toHaveValue("25");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await expect(target).toContainText("Sin presentaciones");

  await trigger.click();
  await expect(dialog.getByLabel("Empaque")).toHaveValue("closed_packaging");
  await expect(dialog.getByLabel("Unidades por presentación")).toHaveValue("10");
  await expect(dialog.getByRole("checkbox", { name: "Se vende completo" })).not.toBeChecked();
  await dialog.getByLabel("Unidades por presentación").fill("25");
  await dialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(target).toContainText("Sin presentaciones");

  await trigger.click();
  await expect(dialog.getByLabel("Unidades por presentación")).toHaveValue("10");
  await dialog.getByLabel("Unidades por presentación").fill("25");
  await dialog.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(target).toContainText("1 presentación");
  await expect(target.getByText("Empaque cerrado · 25 unidades")).toBeVisible();
  await expect(target.getByText("Se vende completo: No")).toBeVisible();

  await target.getByRole("button", { name: "Quitar presentación" }).click();
  await expect(target).toContainText("Sin presentaciones");
  await expect(target.getByText("Empaque cerrado · 25 unidades")).toHaveCount(0);
});

test("review Edit returns to the corresponding step while preserving local state", async ({ page }) => {
  const api = await openCatalogApi(page, { profile: ADMIN });
  await openCreateStep(page, "Inflador", 2);
  await addDraftOption(page, "Color", ["Rojo"]);
  await continueCreate(page, 3);
  await expect(page.getByRole("progressbar", { name: "Revisión" })).toHaveAttribute(
    "aria-valuenow",
    "5",
  );

  const review = page.locator('[data-slot="product-form"]');
  const section = (name: string) =>
    review.locator("section").filter({ has: page.getByRole("heading", { name }) });

  await section("Datos del producto").getByRole("button", { name: "Editar" }).click();
  await expect(page.getByRole("progressbar", { name: "Datos del producto" })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect(page.getByLabel("Nombre del producto")).toHaveValue("Inflador");
  await continueCreate(page, 4);

  await section("Variantes del producto").getByRole("button", { name: "Editar" }).click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await expect(page.getByRole("group", { name: "Opción Color" })).toBeVisible();
  await continueCreate(page, 3);

  await section("Imágenes del producto").getByRole("button", { name: "Editar" }).click();
  await expect(page.getByRole("progressbar", { name: "Imágenes" })).toHaveAttribute(
    "aria-valuenow",
    "3",
  );
  await continueCreate(page, 2);

  await section("Presentaciones").getByRole("button", { name: "Editar" }).click();
  await expect(page.getByRole("progressbar", { name: "Presentaciones" })).toHaveAttribute(
    "aria-valuenow",
    "4",
  );
  await expect(draftPresentationTarget(page, "Rojo")).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
});

test("resets the creation draft between mounts without persisting it", async ({ page }) => {
  await openCatalogApi(page, { profile: ADMIN });
  await openCreateStep(page, "Borrador temporal", 2);
  await addDraftOption(page, "Color", ["Rojo"]);
  await expect(page.getByRole("button", { name: "Cancelar" })).toHaveCount(0);
  await page.getByRole("button", { name: "Atrás", exact: true }).click();
  await expect(page.getByLabel("Nombre del producto")).toHaveValue("Borrador temporal");
  await page.getByRole("button", { name: "Atrás", exact: true }).click();
  await expect(page).toHaveURL(/\/catalogo$/);

  await page.getByRole("link", { name: "Nuevo producto" }).click();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  await expect(page.getByRole("progressbar", { name: "Datos del producto" })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect(page.getByLabel("Nombre del producto")).toHaveValue("");

  await page.getByLabel("Nombre del producto").fill("Otro borrador");
  await continueCreate(page, 1);
  await expect(page.getByText("Todavía no definiste opciones.")).toBeVisible();
  await expect(page.locator('[data-slot="draft-option"]')).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole("progressbar", { name: "Datos del producto" })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect(page.getByLabel("Nombre del producto")).toHaveValue("");
});

test("omits variants from the create request and review when the draft has none", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });

  await openStepsToPreview(page, "Producto sin variantes");

  await expect(page.getByRole("progressbar", { name: "Revisión" })).toHaveAttribute(
    "aria-valuetext",
    "Paso 05/05",
  );
  const preview = page.getByRole("region", { name: "Variantes del producto" });
  await expect(preview.getByText("Sin variantes")).toBeVisible();
  await expect(page.getByText("Sin imágenes")).toBeVisible();
  await expect(page.getByText("Sin presentaciones para el producto.")).toBeVisible();
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Producto sin variantes" }),
  ).toBeVisible();
  await openDetailTab(page, "Variantes");
  await expect(page.getByText("Este producto todavía no tiene variantes.")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  const posts = createPosts(await api.fetchLog());
  expect(posts).toHaveLength(1);
  expect(posts[0]?.body).toBe(JSON.stringify({ name: "Producto sin variantes" }));
  expect(api.products.find((product) => product.name === "Producto sin variantes")?.variants).toEqual(
    [],
  );
});

test("keeps the review and draft when the final save is invalid or a duplicate variant", async ({
  page,
}) => {
  const api = await openCatalogApi(page, {
    profile: ADMIN,
    failures: {
      createFailures: [400, { status: 409, message: "Catalog variant combination already exists for product" }],
    },
  });

  await openCreateStep(page, "Rechazado", 2);
  await addDraftOption(page, "Color", ["Verde"]);
  await continueCreate(page, 3);
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await expect(
    page.getByRole("alert").filter({ hasText: "Revisá el nombre del producto." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Revisar producto" }),
  ).toBeVisible();
  await expect(page.getByText("Rechazado", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Variantes del producto" }).getByText("Verde"),
  ).toBeVisible();

  await page.getByRole("button", { name: "Guardar producto" }).click();
  await expect(
    page
      .getByRole("alert")
      .filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  expect(createPosts(await api.fetchLog())).toHaveLength(2);

  const review = page.locator('[data-slot="product-form"]');
  await review
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Variantes del producto" }) })
    .getByRole("button", { name: "Editar" })
    .click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  const colorCard = page.getByRole("group", { name: "Opción Color" });
  await colorCard.getByRole("button", { name: "Quitar valor Verde de Color" }).click();
  await colorCard.getByLabel("Valores de Color").fill("Rojo");
  await colorCard.getByLabel("Valores de Color").press("Enter");
  await continueCreate(page, 3);
  await page.getByRole("button", { name: "Guardar producto" }).click();

  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Rechazado" })).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(3);
  const rejected = api.products.find((product) => product.name === "Rechazado");
  expect(rejected?.variants).toHaveLength(1);
  expect(rejected?.variants[0]?.attributes.map((entry) => entry.value)).toEqual(["Rojo"]);
});

test("guards the final save against duplicate submissions while pending", async ({ page }) => {
  test.setTimeout(20_000);
  const api = await openCatalogApi(page, { profile: ADMIN, stallCreate: true });

  await openStepsToPreview(page, "Inflador");

  await page
    .getByRole("button", { name: "Guardar producto" })
    .evaluate((button: HTMLButtonElement) => {
      button.click();
      button.click();
    });

  const saving = page.getByRole("button", { name: "Guardando…" });
  await expect(saving).toBeVisible();
  await expect(saving).toBeDisabled();
  const alert = page
    .getByRole("alert")
    .filter({ hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar." });
  await expect(alert).toBeVisible({ timeout: 8_000 });
  await expect(alert.getByRole("link", { name: "Revisar el catálogo" })).toHaveAttribute(
    "href",
    "/catalogo",
  );
  await expect(page.getByText("No pudimos crear el producto. Intentá nuevamente.")).toHaveCount(0);
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  expect(createPosts(await api.fetchLog())).toHaveLength(1);
});

test("previews product images with keyboard, file and drop input, rejects unsupported types and cleans up URLs", async ({
  page,
}) => {
  await page.addInitScript(() => {
    const revoked: string[] = [];
    const original = URL.revokeObjectURL.bind(URL);
    URL.revokeObjectURL = (url: string) => {
      revoked.push(url);
      original(url);
    };
    (window as unknown as { __revokedImageUrls?: string[] }).__revokedImageUrls = revoked;
  });
  const api = await openCatalogApi(page, { profile: ADMIN });
  await openCreateStep(page, "Globos de látex", 3);

  await expect(
    page.getByRole("heading", { level: 1, name: "Imágenes del producto" }),
  ).toHaveCount(1);
  await expect(
    page.getByText("Agregá una o varias imágenes. La primera será la portada del producto."),
  ).toBeVisible();
  await expect(page.getByText("Vista previa temporal: las imágenes no se guardan.")).toBeVisible();
  await expect(page.getByText("JPG, PNG o WebP")).toBeVisible();

  const selectButton = page.getByRole("button", { name: "Seleccionar imágenes" });
  await expect(selectButton).toBeVisible();
  await selectButton.focus();
  await expect(selectButton).toBeFocused();
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    selectButton.press("Enter"),
  ]);
  await chooser.setFiles(imageFile("globo.png", "image/png"));
  const firstPreview = page.getByRole("img", { name: "Vista previa de globo.png" });
  await expect(firstPreview).toBeVisible();
  const firstSrc = await firstPreview.getAttribute("src");
  expect(firstSrc).toMatch(/^blob:/);
  await expect(page.getByText("Principal")).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page
    .locator('input[type="file"]')
    .setInputFiles([imageFile("confeti.webp", "image/webp")]);
  await expect(page.getByRole("img", { name: "Vista previa de confeti.webp" })).toBeVisible();
  await expect(page.locator('ul[aria-label="Imágenes seleccionadas"] li')).toHaveCount(2);

  await page.locator('[data-slot="catalog-image-dropzone"]').evaluate((zone, payload) => {
    const bytes = Uint8Array.from(atob(payload.base64), (char) => char.charCodeAt(0));
    const transfer = new DataTransfer();
    transfer.items.add(new File([bytes], payload.name, { type: payload.type }));
    zone.dispatchEvent(
      new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
    zone.dispatchEvent(
      new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: transfer }),
    );
  }, { base64: TINY_PNG_BASE64, name: "drop.png", type: "image/png" });
  await expect(page.getByRole("img", { name: "Vista previa de drop.png" })).toBeVisible();
  await expect(page.locator('ul[aria-label="Imágenes seleccionadas"] li')).toHaveCount(3);

  await page.locator('input[type="file"]').setInputFiles(imageFile("malo.gif", "image/gif"));
  await expect(
    page.getByRole("alert").filter({ hasText: "Formato no admitido. Usá JPG, PNG o WebP." }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: "Vista previa de malo.gif" })).toHaveCount(0);
  await expect(page.locator('ul[aria-label="Imágenes seleccionadas"] li')).toHaveCount(3);

  await page.getByRole("button", { name: "Quitar imagen globo.png" }).click();
  await expect(page.getByRole("img", { name: "Vista previa de globo.png" })).toHaveCount(0);
  const revokedAfterRemove = await page.evaluate(
    () => (window as unknown as { __revokedImageUrls?: string[] }).__revokedImageUrls ?? [],
  );
  expect(revokedAfterRemove).toContain(firstSrc);
  const remaining = page.locator('ul[aria-label="Imágenes seleccionadas"] li');
  await expect(remaining.first()).toContainText("Principal");
  await expect(remaining.first().getByRole("img", { name: "Vista previa de confeti.webp" })).toBeVisible();

  const remainingSrcs = await page
    .locator('ul[aria-label="Imágenes seleccionadas"] img')
    .evaluateAll((images) => images.map((image) => image.getAttribute("src") ?? ""));
  await page.getByRole("button", { name: "Atrás", exact: true }).click();
  await page.getByRole("button", { name: "Atrás", exact: true }).click();
  await page.getByRole("button", { name: "Atrás", exact: true }).click();
  await expect(page).toHaveURL(/\/catalogo$/);
  await expect
    .poll(async () =>
      page.evaluate(() => (window as unknown as { __revokedImageUrls?: string[] }).__revokedImageUrls ?? []),
    )
    .toEqual(expect.arrayContaining(remainingSrcs));
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
});

test("adds local presentations per variant, reconciles stale links and confirms discarding extras before create", async ({
  page,
}) => {
  const api = await openCatalogApi(page, { profile: ADMIN });
  await openCreateStep(page, "Globos de látex", 2);
  await addDraftOption(page, "Color", ["Rojo", "Azul"]);
  await continueCreate(page, 1);
  await page.locator('input[type="file"]').setInputFiles(imageFile("portada.png", "image/png"));
  await expect(page.getByRole("img", { name: "Vista previa de portada.png" })).toBeVisible();
  await continueCreate(page, 1);

  await expect(page.getByRole("progressbar", { name: "Presentaciones" })).toHaveAttribute(
    "aria-valuenow",
    "4",
  );
  await expect(
    page.getByRole("heading", { level: 1, name: "Presentaciones" }),
  ).toHaveCount(1);
  await expect(
    page.getByText(
      "Agregá las formas de venta de Globos de látex ahora o más tarde desde el catálogo.",
    ),
  ).toBeVisible();

  const presentations = page.locator('[data-slot="draft-presentations"]');
  const redRow = draftPresentationTarget(page, "Rojo");
  const blueRow = draftPresentationTarget(page, "Azul");
  await expect(presentations.locator('[data-slot="draft-presentation-target"]')).toHaveCount(2);
  await expect(redRow).toContainText("Sin presentaciones");
  await expect(blueRow).toContainText("Sin presentaciones");

  await redRow.getByRole("button", { name: "Agregar presentación" }).click();
  const redDialog = page.getByRole("dialog", { name: "Agregar presentación para Rojo" });
  await expect(redDialog).toBeVisible();
  await expect(redDialog.getByLabel("Empaque")).toHaveValue("closed_packaging");
  await expect(redDialog.getByLabel("Unidades por presentación")).toHaveValue("10");
  await expect(
    redDialog.getByText("Stock inicial: 0. Las entradas se registran en Inventario."),
  ).toBeVisible();
  await redDialog.getByLabel("Unidades por presentación").fill("0");
  await redDialog.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    redDialog.getByText("Ingresá una cantidad de unidades mayor a 0."),
  ).toBeVisible();
  await redDialog.getByLabel("Unidades por presentación").fill("10");
  await redDialog.getByRole("checkbox", { name: "Se vende completo" }).check();
  await redDialog.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(redDialog).toHaveCount(0);
  await expect(redRow.getByText("Empaque cerrado · 10 unidades")).toBeVisible();
  await expect(redRow.getByText("Se vende completo: Sí")).toBeVisible();
  await expect(redRow.getByText("Stock inicial: 0", { exact: true })).toBeVisible();
  await expect(redRow).toContainText("1 presentación");
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await redRow.getByRole("button", { name: "Agregar presentación" }).click();
  const duplicateDialog = page.getByRole("dialog", { name: "Agregar presentación para Rojo" });
  await duplicateDialog.getByRole("checkbox", { name: "Se vende completo" }).check();
  await duplicateDialog.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    duplicateDialog.getByText(
      "Ya existe una presentación con esa combinación para esta variante.",
    ),
  ).toBeVisible();
  await duplicateDialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(duplicateDialog).toHaveCount(0);

  await blueRow.getByRole("button", { name: "Agregar presentación" }).click();
  const blueDialog = page.getByRole("dialog", { name: "Agregar presentación para Azul" });
  await blueDialog.getByLabel("Empaque").selectOption("loose_units");
  await blueDialog.getByLabel("Unidades por presentación").fill("5");
  await blueDialog.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(blueDialog).toHaveCount(0);
  await expect(blueRow.getByText("Unidades sueltas · 5 unidades")).toBeVisible();
  await expect(blueRow.getByText("Se vende completo: No")).toBeVisible();
  await expect(blueRow).toContainText("1 presentación");

  await page.getByRole("button", { name: "Atrás" }).click();
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await page.getByRole("group", { name: "Opción Color" }).getByRole("button", {
    name: "Quitar valor Azul de Color",
  }).click();
  await continueCreate(page, 2);
  await expect(draftPresentationTarget(page, "Azul")).toHaveCount(0);
  await expect(presentations.locator('[data-slot="draft-presentation-target"]')).toHaveCount(1);
  await expect(redRow).toContainText("1 presentación");
  await expect(redRow.getByText("Empaque cerrado · 10 unidades")).toBeVisible();
  await expect(presentations.getByText("Unidades sueltas · 5 unidades")).toHaveCount(0);

  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Revisar producto" }),
  ).toHaveCount(1);
  const review = page.locator('[data-slot="product-form"]');
  await expect(review.getByRole("img", { name: "Vista previa de portada.png" })).toBeVisible();
  await expect(review.getByText(/Empaque cerrado · 10 unidades/)).toBeVisible();
  await expect(review.getByText(/Stock inicial: 0/)).toBeVisible();

  await page.getByRole("button", { name: "Guardar producto" }).click();
  const confirm = page.getByRole("alertdialog");
  await expect(confirm).toBeVisible();
  await expect(confirm).toContainText("Guardar sin imágenes ni presentaciones");
  await expect(confirm).toContainText("no se guardarán");
  expect(createPosts(await api.fetchLog())).toHaveLength(0);
  await confirm.getByRole("button", { name: "Cancelar" }).click();
  await expect(confirm).toHaveCount(0);
  await expect(page).toHaveURL(/\/catalogo\/nuevo$/);
  await expect(review.getByRole("img", { name: "Vista previa de portada.png" })).toBeVisible();
  await expect(review.getByText(/Empaque cerrado · 10 unidades/)).toBeVisible();
  expect(createPosts(await api.fetchLog())).toHaveLength(0);

  await page.getByRole("button", { name: "Guardar producto" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Guardar de todos modos" }).click();
  await expect(page).toHaveURL(/\/catalogo\/product-\d+$/);
  await expect(page.getByRole("heading", { level: 1, name: "Globos de látex" })).toBeVisible();
  const log = await api.fetchLog();
  const posts = createPosts(log);
  expect(posts).toHaveLength(1);
  expect(posts[0]?.body).toBe(
    JSON.stringify({
      name: "Globos de látex",
      variantAttributes: [{ name: "Color" }],
      variants: [{ attributes: [{ attributeName: "Color", value: "Rojo" }] }],
    }),
  );
  expect(
    log.every(
      (entry) =>
        entry.url.includes("/api/auth/") ||
        entry.url.endsWith("/api/staff/me") ||
        entry.url.includes("/api/catalog/"),
    ),
  ).toBe(true);
  expect(log.filter((entry) => entry.method === "POST")).toHaveLength(1);
});

test("supports product-level local presentations and drops them when variants appear", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: ADMIN });
  await openCreateStep(page, "Producto simple", 4);

  const presentations = page.locator('[data-slot="draft-presentations"]');
  const productRow = draftPresentationTarget(page, "Producto");
  await expect(productRow).toBeVisible();
  await expect(productRow).toContainText("Sin presentaciones");
  await productRow.getByRole("button", { name: "Agregar presentación" }).click();
  const productDialog = page.getByRole("dialog", { name: "Agregar presentación para Producto" });
  await productDialog.getByLabel("Unidades por presentación").fill("3");
  await productDialog.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(productDialog).toHaveCount(0);
  await expect(productRow.getByText("Empaque cerrado · 3 unidades")).toBeVisible();
  await expect(productRow).toContainText("1 presentación");

  await page.getByRole("button", { name: "Atrás" }).click();
  await page.getByRole("button", { name: "Atrás" }).click();
  await expect(page.getByRole("progressbar", { name: "Variantes" })).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await addDraftOption(page, "Color", ["Rojo"]);
  await continueCreate(page, 2);
  await expect(draftPresentationTarget(page, "Producto")).toHaveCount(0);
  const variantRow = draftPresentationTarget(page, "Rojo");
  await expect(variantRow).toContainText("Sin presentaciones");
  await expect(presentations.getByText("Empaque cerrado · 3 unidades")).toHaveCount(0);
});

test("keeps presentation targets and the add dialog within mobile and desktop viewports", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: ADMIN });
  await page.setViewportSize({ width: 390, height: 844 });
  await openCreateStep(page, "Responsive", 2);
  await addDraftOption(page, "Color", ["Rojo"]);
  await continueCreate(page, 2);

  const target = draftPresentationTarget(page, "Rojo");
  const trigger = target.getByRole("button", { name: "Agregar presentación" });
  await expect(target).toBeVisible();
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth + 1);
  const mobileTargetBox = (await target.boundingBox())!;
  expect(mobileTargetBox.x).toBeGreaterThanOrEqual(-1);
  expect(mobileTargetBox.x + mobileTargetBox.width).toBeLessThanOrEqual(391);

  await trigger.click();
  const mobileDialog = page.getByRole("dialog", { name: "Agregar presentación para Rojo" });
  await expect(mobileDialog).toBeVisible();
  const mobileDialogBox = (await mobileDialog.boundingBox())!;
  expect(mobileDialogBox.x).toBeGreaterThanOrEqual(-1);
  expect(mobileDialogBox.x + mobileDialogBox.width).toBeLessThanOrEqual(391);
  await mobileDialog.getByRole("button", { name: "Cancelar" }).click();
  await expect(mobileDialog).toHaveCount(0);

  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(target).toBeVisible();
  const desktopTargetBox = (await target.boundingBox())!;
  expect(desktopTargetBox.width).toBeGreaterThan(600);
  const labelBox = (await target.getByRole("heading", { name: "Rojo" }).boundingBox())!;
  const triggerBox = (await trigger.boundingBox())!;
  expect(triggerBox.x).toBeGreaterThan(labelBox.x + labelBox.width);
  expect(Math.abs(triggerBox.y - labelBox.y)).toBeLessThan(12);

  await trigger.click();
  const desktopDialog = page.getByRole("dialog", { name: "Agregar presentación para Rojo" });
  await expect(desktopDialog).toBeVisible();
  const desktopDialogBox = (await desktopDialog.boundingBox())!;
  expect(desktopDialogBox.x).toBeGreaterThanOrEqual(0);
  expect(desktopDialogBox.x + desktopDialogBox.width).toBeLessThanOrEqual(1280);
  await desktopDialog.getByRole("button", { name: "Cancelar" }).click();
});

test("keeps variants and presentations in cards with two-column modal forms and error recovery", async ({
  page,
}) => {
  await openCatalogApi(page, {
    profile: ADMIN,
    failures: { variantFailures: [null, 503], presentationFailures: [503] },
  });

  await page.goto("/catalogo/product-1");
  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);

  await openDetailTab(page, "Variantes");
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const seedRow = variants.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(seedRow).toBeVisible();
  await expect(seedRow.getByRole("button", { name: "Editar variante" })).toBeVisible();
  await expect(seedRow.getByText("Empaque cerrado · 100 unidades")).toHaveCount(0);

  await openDetailTab(page, "Presentaciones");
  const seedPresentationRow = page.getByRole("article").filter({ hasText: "Talla: #5" });
  const seedPresentation = seedPresentationRow
    .locator("li")
    .filter({ hasText: "Empaque cerrado · 100 unidades" });
  await expect(seedPresentation).toBeVisible();
  await expect(seedPresentation.getByText("Se vende completo: No")).toBeVisible();
  await expect(seedPresentation.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(seedPresentation.getByText("Costo: Q 3.00")).toBeVisible();
  await expect(
    seedPresentation.getByRole("button", { name: "Editar presentación" }),
  ).toBeVisible();
  await expect(seedPresentation.getByRole("button", { name: "Editar precios" })).toBeVisible();
  await expect(
    seedPresentation.getByRole("button", { name: "Archivar presentación" }),
  ).toBeVisible();

  await openDetailTab(page, "Variantes");
  await page.getByRole("button", { name: "Agregar variante" }).click();
  const addVariant = page.getByRole("dialog").getByRole("form", { name: "Agregar variante" });
  await expectFieldGrid(addVariant, ["Talla", "Color", "Diseño", "Material"]);
  await addVariant.getByLabel("Talla").fill("#5");
  await addVariant.getByLabel("Color").fill("Rojo");
  await addVariant.getByLabel("Diseño").fill("Liso");
  await addVariant.getByLabel("Material").fill("Látex");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  await expect(
    addVariant
      .getByRole("alert")
      .filter({ hasText: "Ya existe una variante con esa combinación para este producto." }),
  ).toBeVisible();

  await addVariant.getByLabel("Color").fill("Azul");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();
  const uncertainVariant = addVariant.getByRole("alert").filter({
    hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar.",
  });
  await expect(uncertainVariant).toBeVisible();
  await expect(
    uncertainVariant.getByRole("link", { name: "Revisar el catálogo" }),
  ).toHaveAttribute("href", "/catalogo");
  await addVariant.getByRole("button", { name: "Agregar variante" }).click();

  await expect(addVariant.getByRole("alert")).toHaveCount(0);
  const newRow = variants.getByRole("article").filter({ hasText: "Color: Azul" });
  await expect(newRow).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);

  await newRow.getByRole("button", { name: "Editar variante" }).click();
  const editVariant = page.getByRole("dialog").getByRole("form", { name: "Editar variante" });
  await expectFieldGrid(editVariant, ["Talla", "Color", "Diseño", "Material"]);
  await editVariant.getByRole("button", { name: "Cancelar" }).click();

  await openDetailTab(page, "Presentaciones");
  const newPresentationRow = page.getByRole("article").filter({ hasText: "Color: Azul" });
  await newPresentationRow.getByRole("button", { name: "Agregar presentación" }).click();
  const addPresentation = page.getByRole("dialog").getByRole("form", {
    name: /Agregar presentación para variante/,
  });
  await expectFieldGrid(addPresentation, [
    "Tipo de presentación",
    "Unidades por presentación",
  ]);
  await addPresentation.getByLabel("Unidades por presentación").fill("0");
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  await expect(
    addPresentation.getByText("Ingresá una cantidad de unidades mayor a 0."),
  ).toBeVisible();

  await addPresentation.getByLabel("Tipo de presentación").selectOption("loose_units");
  await addPresentation.getByLabel("Unidades por presentación").fill("1");
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();
  const uncertainPresentation = addPresentation.getByRole("alert").filter({
    hasText: "No pudimos confirmar si se guardó; revisá el listado antes de reintentar.",
  });
  await expect(uncertainPresentation).toBeVisible();
  await addPresentation.getByRole("button", { name: "Agregar presentación" }).click();

  await expect(addPresentation.getByRole("alert")).toHaveCount(0);
  const newPresentation = newPresentationRow
    .locator("li")
    .filter({ hasText: "Unidades sueltas · 1 unidades" });
  await expect(newPresentation).toBeVisible();

  await newPresentation.getByRole("button", { name: "Editar presentación" }).click();
  const editPresentation = page.getByRole("dialog").getByRole("form", { name: "Editar presentación" });
  await expectFieldGrid(editPresentation, [
    "Tipo de presentación",
    "Unidades por presentación",
  ]);
  await editPresentation.getByRole("button", { name: "Cancelar" }).click();

  await newPresentation.getByRole("button", { name: "Editar precios" }).click();
  const editPrices = page.getByRole("dialog").getByRole("form", { name: "Editar precios" });
  await expectFieldGrid(editPrices, ["Precio de venta (Q)", "Costo (Q)"]);
  await editPrices.getByRole("button", { name: "Cancelar" }).click();
});

test("shows detail variants read-only for sales without costs, manage actions or a creation stepper", async ({
  page,
}) => {
  await openCatalogApi(page, { profile: SALES });

  await page.goto("/catalogo/product-1");

  await expect(page.getByRole("heading", { level: 1, name: "Globo metálico" })).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByLabel("Nombre del producto")).toBeDisabled();
  await expect(page.getByLabel("Estado")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar producto" })).toHaveCount(0);
  await openDetailTab(page, "Variantes");
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const seedRow = variants.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(seedRow).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
  await openDetailTab(page, "Presentaciones");
  const presentationRow = page.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(presentationRow.getByText("Precio de venta: Q 5.00")).toBeVisible();
  await expect(page.getByText(/Costo/i)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Editar precios" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
});

test("keeps archived variant and presentation states read-only with unarchive actions", async ({
  page,
}) => {
  const products = createSeedCatalog();
  const product = products[0]!;
  const variant = product.variants[0]!;
  variant.presentations[0]!.archivedAt = 1500;
  product.variants.push({
    id: "variant-2",
    productId: "product-1",
    attributes: [
      { attributeId: "attribute-1", value: "M" },
      { attributeId: "attribute-2", value: "Verde" },
    ],
    archivedAt: 1500,
    createdAt: 1400,
    updatedAt: 1400,
    presentations: [],
  });
  await openCatalogApi(page, { profile: ADMIN, products });

  await page.goto("/catalogo/product-1");
  await openDetailTab(page, "Variantes");

  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const archivedVariant = variants.getByRole("article").filter({ hasText: "Color: Verde" });
  await expect(archivedVariant.getByText("Variante archivada")).toBeVisible();
  await expect(
    archivedVariant.getByRole("button", { name: "Desarchivar variante" }),
  ).toBeVisible();
  await expect(
    archivedVariant.getByRole("button", { name: "Editar variante" }),
  ).toHaveCount(0);

  await openDetailTab(page, "Presentaciones");
  const archivedPresentationGroup = page.getByRole("article").filter({ hasText: "Color: Verde" });
  await expect(
    archivedPresentationGroup.getByRole("button", { name: "Agregar presentación" }),
  ).toHaveCount(0);

  const activeVariant = page.getByRole("article").filter({ hasText: "Color: Rojo" });
  const archivedPresentation = activeVariant
    .locator("li")
    .filter({ hasText: "Empaque cerrado · 100 unidades" });
  await expect(archivedPresentation.getByText("Presentación archivada")).toBeVisible();
  await expect(
    archivedPresentation.getByRole("button", { name: "Desarchivar presentación" }),
  ).toBeVisible();
  await expect(
    archivedPresentation.getByRole("button", { name: "Editar presentación" }),
  ).toHaveCount(0);
  await expect(
    archivedPresentation.getByRole("button", { name: "Editar precios" }),
  ).toHaveCount(0);
  await expect(
    activeVariant.getByRole("button", { name: "Agregar presentación" }),
  ).toBeVisible();
});

test("keeps archived product detail read-only without a creation stepper", async ({ page }) => {
  const products = createSeedCatalog();
  const product = products[0]!;
  product.archivedAt = 1500;
  product.variants[0]!.archivedAt = 1500;
  product.variants[0]!.presentations[0]!.archivedAt = 1500;
  await openCatalogApi(page, { profile: ADMIN, products });

  await page.goto("/catalogo/product-1");

  await expect(page.getByText("Este producto está archivado y es de solo lectura.")).toBeVisible();
  await expect(page.getByRole("progressbar")).toHaveCount(0);
  await expect(page.getByLabel("Estado")).toHaveValue("archived");
  await expect(page.getByLabel("Estado")).toBeEnabled();
  await expect(page.getByLabel("Nombre del producto")).toBeDisabled();
  await expect(page.getByRole("button", { name: "Actualizar" })).toHaveCount(0);
  await openDetailTab(page, "Variantes");
  const variants = page.getByRole("region", { name: "Variantes del producto" });
  const seedRow = variants.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(seedRow.getByText("Variante archivada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Agregar variante" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Archivar variante" })).toHaveCount(0);
  await openDetailTab(page, "Presentaciones");
  const presentationRow = page.getByRole("article").filter({ hasText: "Talla: #5" });
  await expect(presentationRow.getByText("Presentación archivada")).toBeVisible();
  await expect(page.getByRole("button", { name: "Archivar presentación" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Agregar presentación" })).toHaveCount(0);
});
