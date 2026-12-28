# mrconfetti-core

This file provides context about the project for AI assistants.

Para consultar el alcance y las reglas del negocio, empezá por el [índice de planificación](docs/planificacion/README.md). Distinguí las decisiones confirmadas de las propuestas y preguntas pendientes.

Las reglas detalladas están en [Reglas de desarrollo](docs/planificacion/08-desarrollo.md). La preparación técnica no autoriza por sí sola implementar módulos comerciales; solo los módulos autorizados expresamente.

## Camino rápido

1. Leé el [índice de planificación](docs/planificacion/README.md) antes de proponer cambios de negocio.
2. Distinguí lo **confirmado** de lo **propuesto** y lo **pendiente**; no deduzcas decisiones desde el código existente.
3. La preparación técnica está autorizada. Los módulos comerciales quedan limitados a catálogo, inventario, clientes y pedidos (backend) por autorización expresa; cotizaciones, compras, precios, ventas y las pantallas de pedidos del Manager siguen pendientes. Para perfiles e invitaciones del personal, revisá [Acceso interno](docs/planificacion/10-acceso-interno.md).

## Reglas confirmadas para el desarrollo

| Tema | Regla acordada |
| --- | --- |
| Idioma | Documentación en español; código en inglés. |
| Arquitectura | Arquitectura limpia, bien estructurada y sin antipatrones. |
| Comentarios | Sin comentarios de ningún tipo en el código. |
| Pruebas | Unitarias, de integración y end-to-end, en un proyecto dedicado solo a pruebas. |
| UI y end-to-end | Playwright para pruebas de interfaz y de extremo a extremo. |
| Cantidad de pruebas | Sin cuota fija de 1000 pruebas: se recorta de forma continua para conservar solo las vitales y equilibradas (ver [P101](docs/planificacion/07-historial-preguntas.md#p101)). |
| Calidad | Se valida con linter; las reglas de calidad se agregan al linter en lugar de crear skills. |
| Acceso a datos | Drizzle es obligatorio para todo acceso a datos: tablas en el `schema.ts` de cada módulo, consultas con el generador de Drizzle, fragmentos `sql` solo para expresiones que el generador no puede expresar, sin consultas SQL escritas a mano ni consultas directas a `@libsql/client` (ver [P109](docs/planificacion/07-historial-preguntas.md#p109)). |
| Flujo de trabajo | Cada agente o tarea usa su propio worktree, hace commit y sube un PR para aprobación, desde el inicio del desarrollo (ver [P103](docs/planificacion/07-historial-preguntas.md#p103)). |
| Etapa actual | Preparación del entorno con autorización comercial parcial: el usuario autorizó el desarrollo comercial para catálogo e inventario (backend), clientes (backend) y pedidos manuales con reserva (backend) ([P110](docs/planificacion/07-historial-preguntas.md#p110)); cotizaciones, compras, precios, ventas, el despliegue, las migraciones de base real y las pantallas de pedidos del Manager siguen pendientes. La restricción de [P102](docs/planificacion/07-historial-preguntas.md#p102) corresponde al descubrimiento anterior. |

## Arquitectura actual y extensión

| Área | Convención actual |
| --- | --- |
| Contratos API | Esquemas Zod y definiciones planas (`healthRoute`, `privateRoute`) en `packages/api/src/contracts`; documento compartido en `packages/api/src/document.ts` y `packages/api/src/openapi.json`. |
| Servidor | `createApp` en `apps/server/src/app.ts` compone CORS, auth `/api/auth/*`, raíz `/` y módulos; `index.ts` inyecta entorno y Better Auth. |
| Módulos | En `apps/server/src/modules/<módulo>/index.ts` (incluido `modules/orders`), importar el contrato de `@mrconfetti-core/api`, envolverlo con `createRoute` y registrarlo con `app.openapi`, sin duplicar definiciones inline. El módulo de catálogo expone las rutas de atributos de variante `POST /api/catalog/products/{productId}/variant-attributes`, `PATCH` y `DELETE /api/catalog/products/{productId}/variant-attributes/{attributeId}` bajo `catalog:manage`; las lecturas de catálogo e inventario usan las proyecciones existentes con atributos dinámicos. |
| Documentación HTTP | `/openapi.json` sirve `createOpenApiDocument()` y `/docs` usa Scalar; mantener la paridad con el contrato compartido. |
| Pruebas | Vitest en `apps/tests/unit` (contratos) y `apps/tests/integration` (app HTTP); Playwright en `apps/tests/e2e`. |
| Persistencia | Convenciones de valores y reglas de integridad documentadas en [Persistencia](docs/planificacion/09-persistencia.md); cada módulo define sus tablas en su `schema.ts` dentro de `packages/db/src/` (`staff/`, `catalog/`, `inventory/`, `customers/`, `orders/`, `schema/`) y comparten un único historial generado con `drizzle-kit` en `packages/db/src/migrations/` (`0000_init.sql`, `0001_staff_triggers.sql` con `drizzle-kit generate --custom`, `0002_orders.sql` y `0003_flexible_variant_attributes.sql`), sin aplicar a una base real; una base local creada antes sin ese historial debe recrearse, si le falta `0002_orders.sql` las rutas de pedidos fallan y el barrido de vencimientos registra un fallo cada minuto, y si le falta `0003_flexible_variant_attributes.sql` conserva el modelo fijo de variantes. En catálogo, `catalog_variant_attribute` define atributos ordenados por producto y `catalog_variant_attribute_value` guarda un valor de texto libre opcional por variante y atributo; `catalog_variant.combination_key` mantiene la combinación única por producto sin columnas fijas ([P114](docs/planificacion/07-historial-preguntas.md#p114)). Las funciones de dominio reciben la base Drizzle; las escrituras pasan por `withWriteTransaction` de `packages/db/src/database.ts`; las lecturas consistentes usan `db.batch` y nunca `db.transaction`, que toma el bloqueo de escritura; los fragmentos `sql` solo se usan donde el generador no alcanza. Oxlint rechaza importar `@libsql/client` o `libsql` fuera de `packages/db/src/index.ts`, `packages/db/src/database.ts`, `packages/db/src/staff/bootstrap.ts` y los ayudantes de prueba de `apps/tests/integration/helpers/`, y rechaza `sql.raw` y `$client` fuera de `packages/db/src/database.ts`. |
| Acceso Manager | `apps/manager` inicia sesión en `/login` contra Better Auth con correo y contraseña verificados y credenciales incluidas; las rutas protegidas comprueban sesión y membresía activa con `GET /api/staff/me`, redirigen sin acceso a `/sin-acceso` y conservan `/invitations/accept` disponible para invitados. |
| Pantallas del Manager | `apps/manager/src/routes/_manager.tsx` es el shell autenticado con navegación derivada de las capacidades de `GET /api/staff/me`; expone `/catalogo`, `/inventario` y `/clientes` consumiendo los contratos de `@mrconfetti-core/api` como dependencia workspace. Convenciones: solicitudes con `openTimedRequest` de `src/lib/server-api.ts` (límite de 5 s con credenciales incluidas), 401 → `/login`, 403 como denegación, fallos transitorios reintentables, resultado incierto para `POST` no idempotentes, clave de idempotencia por intención en movimientos de stock y recargas ordenadas por generación. `/catalogo` edita el nombre del producto, administra en modales los atributos de variante ordenados (alta, renombrado y eliminación con confirmación, con rechazo si el atributo tiene valores), edita los valores de cada variante en un modal dinámico (un campo opcional por atributo; vacío limpia el valor) y edita empaque/unidades/venta completa de presentación; archiva y desarchiva con confirmación (lo archivado es de solo lectura, oculta las acciones de atributos y las acciones de archivo de hijos se ocultan bajo un ancestro archivado) y busca al escribir por nombre de producto o valor de atributo sin distinguir mayúsculas ni acentos. Las mutaciones de catálogo requieren `catalog:manage` y las lecturas `catalog:read`. Las lecturas del listado y del detalle usan TanStack Query (`catalog-queries.ts`, `catalog-query-provider.tsx`) y todas las escrituras usan hooks `useMutation` (`catalog-mutations.ts`, `use-catalog-mutations.ts`) sobre `catalog-api.ts`, con errores tipados (`CatalogMutationError`/`CatalogFailure`), sin reintentos automáticos ni repetición offline, conservando las recargas `onChanged` y los estados `onNotFound`. «Mostrar archivados» se aplica de inmediato. El listado muestra «Nuevo producto» a la derecha de la búsqueda, «Mostrar archivados» como control secundario junto a ella, encabezado tenue con etiquetas semibold, columna Producto de media tabla en escritorio, contadores y estado centrados, y el estado vacío como fila del marco. Debajo del marco, fuera de su borde, la paginación usa botones de flecha con «Anterior» y «Siguiente» a la izquierda y «Productos por página» con 10, 20 o 50 opciones a la derecha; ambos extremos usan cursores, sin suponer un total, y cambiar el filtro o el tamaño vuelve a la primera página. El alta usa `Stepper` a ancho completo con cinco pasos (Datos del producto, Variantes, Imágenes, Presentaciones y Revisión), formulario centrado de 810 px y acciones compartidas sin tarjeta (`CatalogCreateActions`). El paso de variantes usa el modelo `catalog-draft-options.ts` y `TagInput` para definir opciones con chips de valores, genera combinaciones cartesianas (hasta 500) en una `DataTable` de columnas dinámicas y permite quitar combinaciones, opciones y valores; no ofrece variantes adicionales manuales y el alta guarda solo las combinaciones generadas restantes. Los resúmenes de las variantes guardadas usan «Nombre: valor» o «Variante sin atributos». El paso de imágenes usa el componente reutilizable `catalog-product-images.tsx` con selección por teclado o archivo y arrastre de JPG, PNG y WebP, vista previa temporal con la primera como portada, quita y liberación de URL de objeto; no se suben archivos. El paso de presentaciones muestra filas compactas por variante o por producto con su contador, la lista de presentaciones locales con «Quitar presentación» y un botón «Agregar presentación» que abre un modal `FormModal` identificado con el destino (`Agregar presentación para …`) con empaque, unidades, venta completa, stock inicial cero, validación y duplicados; al cancelar o cerrar se descarta el borrador y se reinicia al reabrir. No inventa variantes en la API y las presentaciones vinculadas a combinaciones eliminadas se descartan al cambiar las opciones. Revisión muestra secciones con «Editar» que vuelven al paso correspondiente. El borrador del alta vive en un store Zustand aislado por montaje (`catalog-draft-store.ts`, proveído por `catalog-draft-store-context.tsx`) con validación Zod: avanzar, retroceder y cancelar no escriben datos. Los formularios del detalle (nombre, atributos, variantes, presentaciones y precios) y las entradas de los modales del alta y del detalle usan stores Zustand aislados por formulario (`catalog-form-store.ts`, `use-catalog-form-store.ts`) que se reinician y limpian al desmontar; las banderas efímeras de UI (modales abiertos, pestañas, confirmaciones) pueden permanecer en React. Solo «Guardar producto» envía el nombre, los atributos de variante opcionales y las combinaciones generadas no excluidas en una única solicitud de creación atómica; si hay imágenes o presentaciones locales pide confirmación antes de descartarlas y conserva los guardias de permisos, errores y resultado incierto. En el detalle de productos guardados, `/catalogo/$productId` usa pestañas accesibles de ancho completo (`General`, `Variantes`, `Imágenes` y `Presentaciones`) con contenido centrado: `General` ocupa 810 px con la edición real del nombre, acciones «Cancelar» y «Guardar cambios», y el selector «Estado» (`Activo`/`Archivado`) que reutiliza la confirmación de archivo y exige guardar el nombre pendiente antes de cambiar el estado; el producto archivado queda de solo lectura salvo desarchivar. `Variantes` administra los atributos de variante con modales de alta, renombrado y eliminación y las variantes individuales; `Presentaciones` agrupa las presentaciones por variante con precios, edición, archivo y errores; `Imágenes` reutiliza la vista previa temporal de `catalog-product-images.tsx` en un store Zustand aislado del detalle, conserva las imágenes al cambiar de pestaña durante el mismo detalle, libera las URL al salir y no guarda ni llama a la API. Las altas, ediciones dinámicas de variante, precios y confirmaciones de archivo se abren en modales con `FormModal`, `ConfirmModal` y `ModalTrigger` de `src/components/ui/modal.tsx`. Un clic fuera no cierra un formulario, un envío en curso bloquea el cierre y cerrar tras un resultado incierto recarga el producto. Los formularios de catálogo usan una columna en teléfono y dos desde 640 px, con las piezas de `src/components/ui/field.tsx`; el alta usa acciones compartidas sin tarjeta. El listado y las variantes del alta usan `DataTable` con `variant="framed"`; el listado conserva la paginación en su `footer` con clases locales que la muestran fuera del borde; `/inventario` lista presentaciones con stock y metadatos desde `/api/inventory/presentations` con búsqueda «Buscar producto o atributo», «Mostrar archivados» y «Cargar más», guarda la búsqueda y los archivados en la URL (`q`, `archivados`), arma la etiqueta de variante con los atributos dinámicos en su orden («Nombre: valor · …» o «Variante sin atributos»), muestra «Producto» y «Disponible» con su unidad en cualquier ancho y revela el resto de columnas por ancho de contenedor, muestra el historial de movimientos con «Cargar más», mantiene legibles las archivadas sin formulario de movimientos y muestra el rechazo por presentación archivada sin reintento; el inventario exige `stock:read` y `stock:manage` según corresponda; `/clientes` archiva y desarchiva clientes y direcciones con confirmación, deja el cliente archivado de solo lectura salvo «Desarchivar cliente» y oculta la edición, el alta y el archivo o desarchivo de sus direcciones. Los mocks y ayudantes de Playwright viven en `apps/tests/e2e/helpers` (`catalog-mock.ts`, `catalog-create-helpers.ts`, `inventory-mock.ts`, `customers-mock.ts`). Las pantallas de pedidos no están autorizadas; el backend de pedidos existe sin interfaz en el Manager. |
| Estado y datos del Manager | `apps/manager` declara sus propias versiones de `zustand` (5.1.1) y `@tanstack/react-query` (5.109.0); `apps/web` mantiene declaraciones independientes de ambas librerías y cada app conserva su propio estado sin compartir paquetes de estado ni UI. En el Manager, `zustand` maneja el borrador del alta (`catalog-draft-store.ts` y `catalog-draft-store-context.tsx`) y el estado de los formularios del catálogo con stores aislados por formulario o montaje y reinicio y limpieza al desmontar (`catalog-form-store.ts` y `use-catalog-form-store.ts`); `@tanstack/react-query` maneja las lecturas del listado y del detalle (`catalog-queries.ts` y `catalog-query-provider.tsx`) y las mutaciones del catálogo mediante hooks `useMutation` (`catalog-mutations.ts` y `use-catalog-mutations.ts`), sin reintentos automáticos ni repetición offline. |
| Alcance | Código en inglés y sin comentarios; documentación en español. Están autorizados como módulos comerciales catálogo, inventario, clientes y pedidos (backend), además de las pantallas del Manager para catálogo, inventario y clientes sobre las APIs existentes; el resto requiere autorización, incluidas las pantallas de pedidos. |

## Manager y prompt de shadcn

`apps/manager` usa TanStack Start con Vite, igual que la tienda; no se usa Next.js en el proyecto ([P111](docs/planificacion/07-historial-preguntas.md#p111)). Conserva el preset shadcn `bbY9zaS` del [prompt original](docs/planificacion/08-desarrollo.md#prompt-del-manager). No reinicialices el proyecto. Las rutas viven en `apps/manager/src/routes`, `routeTree.gen.ts` se genera solo y la URL del servidor se configura con `VITE_SERVER_URL`.

El Manager y la tienda tienen sistemas de diseño independientes: cada app define sus propios tokens y componentes (`apps/manager/src/index.css` y `apps/manager/src/components`; `apps/web/src/index.css` y `apps/web/src/components`). No compartas estilos, componentes ni paquetes de UI entre ambas.

El Manager usa `apps/manager/public/logo-variante-1.png` para la marca MrConfetti y `apps/manager/public/favicon.ico` para la pestaña. El menú lateral usa una superficie blanca (`#ffffff`; oscuro `#121215`), la misma de la barra superior y del contenido, relleno horizontal compacto de 10 px, filas de 36 px con iconos de Lucide de 16 px, 10 px de relleno horizontal y separación de 2 px entre opciones; muestra el logo a 24 px con esquinas de 5 px y el nombre a 16 px con peso medio y 10 px de separación; la cabecera deja 20 px de aire arriba y 28 px antes de la primera etiqueta de navegación. La opción seleccionada usa fondo gris neutro (`#e8ecf0`; oscuro `#31363f`) con tinta plena y peso mayor, sin violeta ni sombra, y conserva ese fondo al pasar el cursor; las demás opciones aclaran apenas el fondo al pasar el cursor (`#eff2f5`; oscuro `#262b33`) con la misma tinta. Al pie, una única fila blanca con borde sutil y esquinas suaves muestra un avatar circular con iniciales sobre el color primario, el nombre visible truncado (o «Mi perfil» si no hay nombre de sesión) y puntos verticales; ese botón accesible abre un popover anclado arriba con el enlace «Mi perfil» con sus roles y estado activo, y «Cerrar sesión». El popover se cierra con Escape devolviendo el foco al botón y funciona también dentro del diálogo móvil, sin nuevas solicitudes ni cambios de autenticación. En desarrollo (`import.meta.env.DEV`) el menú agrupa los enlaces reales filtrados por capacidades en Productos, Comercial, Abastecimiento y Administración y suma filas deshabilitadas de vista previa (Precios, Cotizaciones, Pedidos, Ventas, Compras, Proveedores, Personal, Reportes y Configuración) sin rutas ni interacción; producción conserva el grupo único «Menú principal» y, si el perfil no tiene capacidades, la navegación no se muestra. El cuerpo central de la navegación se desplaza verticalmente para que el encabezado y el pie sigan accesibles en pantallas bajas. Se conservan el plegado en escritorio, el diálogo móvil y la preferencia de movimiento reducido. Cada página del Manager declara en `PageHeader` su ruta de navegación, un título y una descripción breve. En las páginas autenticadas la ruta aparece en la barra superior de 48 px, con iconos de sección, separador `/` y una sola línea truncada; `PageHeader` la envía allí con `BreadcrumbPlacement`. En las páginas públicas queda sobre el título. Todas las páginas autenticadas se muestran dentro de `PageContainer`, que `ManagerShell` aplica una sola vez, y su contenido ocupa el 100 % de ese contenedor: no agregues `max-w-*` propios a las páginas, salvo los formularios de catálogo, que se centran (`max-w-2xl` en el alta y `max-w-4xl` en el detalle). En el alta de producto, los atributos de variante se definen en el borrador y las variantes se crean y editan en un modal con campos dinámicos; en el detalle, los atributos se gestionan en modales. En las pruebas, distinguí la navegación principal de la ruta de navegación por su nombre accesible. En escritorio se puede ocultar y volver a mostrar con una transición que respeta la preferencia de movimiento reducido; en móvil se abre como diálogo. Los enlaces de módulos dependen de las capacidades del perfil.

El Manager ofrece tema claro, oscuro y del sistema con `next-themes`; la elección se guarda en `localStorage` de cada navegador y se cambia desde el selector «Tema» de la barra superior o con la tecla `D`. Los colores nuevos se agregan como tokens en `:root` y `.dark`, nunca como colores fijos en los componentes. Los listados usan `DataTable` y `StatusBadge`. Clientes e inventario usan `ListFilters`; catálogo aplica los filtros sin botones de búsqueda ni de limpieza. La búsqueda de catálogo e inventario usa el texto de ayuda «Buscar producto o atributo». Cada ruta define su título con `pageTitle` de `src/lib/page-title.ts`. El foco usa `ring-ring` o `ring-sidebar-ring` sin transparencia en los controles sin borde propio, y los bordes de campo usan `--input`; ambos deben mantener contraste 3:1.

## Puntos pendientes

| Punto | Estado |
| --- | --- |
| Continuación de «no puedes …» | **Pendiente:** la respuesta original quedó truncada; no se deduce ni se completa. |
| Módulos comerciales | **Parcial:** el usuario autorizó catálogo e inventario (backend) en [P104](docs/planificacion/07-historial-preguntas.md#p104), clientes (backend) en [P105](docs/planificacion/07-historial-preguntas.md#p105) y pedidos manuales con reserva (backend) en [P110](docs/planificacion/07-historial-preguntas.md#p110). Cotizaciones, compras, precios, ventas, el despliegue, las migraciones de base real y las pantallas de pedidos del Manager siguen pendientes de autorización. |
| Funcionalidades del Manager | **Parcial:** perfiles e invitación del personal confirmados en [Acceso interno](docs/planificacion/10-acceso-interno.md), incluidos vigencia de 24 horas, uso único, reactivación con invitación nueva e historial inmutable del primer alta. Falta la matriz detallada de permisos, la operación de invitaciones y cuentas y el aprovisionamiento cableado; la validación de pagos de pedidos manuales quedó decidida para Administración ([P110](docs/planificacion/07-historial-preguntas.md#p110)). El desarrollo comercial sigue autorizado para catálogo, inventario, clientes y pedidos (backend); las pantallas de pedidos no están autorizadas. |

## Project Overview

- **Ecosystem**: Typescript

## Tech Stack

- **Runtime**: bun
- **Package Manager**: bun

### Frontend

- Framework: tanstack-start
- CSS: tailwind
- UI Library: shadcn-ui

### Backend

- Framework: hono
- API: openapi
- Validation: zod

### Database

- Database: sqlite
- ORM: drizzle

### Authentication

- Provider: better-auth

### Additional Features

- Testing: vitest

## Project Structure

```
mrconfetti-core/
├── apps/
│   ├── manager/     # Manager con TanStack Start + shadcn/ui
│   ├── server/      # API Hono modular
│   ├── tests/       # Vitest + Playwright
│   └── web/         # Tienda con TanStack Start
└── packages/
    ├── api/         # Contratos Zod y documento OpenAPI
    ├── auth/        # Better Auth
    ├── config/      # Configuración TypeScript compartida
    ├── db/          # Esquema Drizzle + SQLite
    └── env/         # Validación de entorno
```

La arquitectura y las reglas de extensión están en [Arquitectura](docs/planificacion/04-arquitectura.md).

## Common Commands

- `bun install` - Install dependencies
- `bun run dev:manager` - Manager (port 3002)
- `bun run dev:admin` - Entorno local aislado con administrador en `local-admin.db` (server 3100, web 3101, manager 3102)
- `bun run db:admin:reset` - Recrea `local-admin.db` con la cuenta administradora
- `bun run lint` - Oxlint
- `bun run test:e2e` - Playwright (Chromium)
- `bun dev` - Start development server
- `bun build` - Build for production
- `bun run test` - Run Vitest suites
- `bun db:push` - Push database schema
- `bun db:studio` - Open database UI

## Better Fullstack project context

`bts.jsonc` is the authority for the current Stack Graph. Its `stackParts` array owns role selection and `ownerPartId` bindings. Top-level option fields are a compatibility projection and must not become a second mutation path.

### Stack Parts, ownership, and evidence

- `backend.api:typescript:openapi`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend.auth:typescript:better-auth`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend.orm:typescript:drizzle`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend.runtime:typescript:bun`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend.search:typescript:typesense`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend.testing:typescript:vitest`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend.validation:typescript:zod`. It belongs to `backend:typescript:hono`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `backend:typescript:hono`. Its generated target is `apps/server`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `database:universal:sqlite`. Its generated target is `packages/db`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `frontend.css:typescript:tailwind`. It belongs to `frontend:typescript:tanstack-start`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `frontend.forms:typescript:react-hook-form`. It belongs to `frontend:typescript:tanstack-start`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `frontend.ui:typescript:shadcn-ui`. It belongs to `frontend:typescript:tanstack-start`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `frontend:typescript:tanstack-start`. Its generated target is `apps/web`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.
- `workspaceRunner:universal:turborepo`. Evidence is `listed` with `unverified` freshness. Verification maintainer: @Marve10s.

### Installed-version authority

Use `bts.jsonc` for the generator and schema version. Use local package manifests and lockfiles for installed dependency versions. Do not assume that documentation for a newer Better Fullstack release matches this project.

### Compatibility and lifecycle safety

Run `create-better-fullstack context --json` for bounded roles, capabilities, evidence, compatibility issues, and safe next actions. Run `create-better-fullstack doctor --json` before repairing graph drift. Existing-project writes must start with a plan and use the exact review token. Use `create-better-fullstack recipes check --json` before editing recipe-owned paths or managed regions, and use recipe history plus project recovery commands to undo a reviewed operation.

User code outside an explicit Better Fullstack managed region is not generator-owned. Missing or changed managed-region hashes stop recipe planning for manual review.

<!-- <better-fullstack:recipes sha256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855> -->

<!-- </better-fullstack:recipes> -->

## Maintenance

Keep AGENTS.md updated when:

- Adding/removing dependencies
- Changing project structure
- Adding new features or services
- Modifying build/dev workflows

AI assistants should suggest updates to this file when they notice relevant changes.
