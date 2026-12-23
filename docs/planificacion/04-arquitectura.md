# Arquitectura de referencia

**Estado actual: preparación técnica con catálogo, inventario y clientes (backend) autorizados.** El repositorio ya tiene una base modular, contratos API compartidos y pruebas; pedidos, cotizaciones, compras, precios, ventas, el despliegue y las migraciones de base real no están autorizados.

## Estructura actual

| Área | Ubicación | Responsabilidad actual |
| --- | --- | --- |
| Contratos API | `packages/api/src` | Esquemas Zod, contratos planos de sistema, privado, personal, catálogo, inventario y clientes, y documento OpenAPI compartido (`createOpenApiDocument`, `openApiDocument`). |
| Servidor | `apps/server/src` | `app.ts` compone CORS, auth en `/api/auth/*`, módulos y raíz `/`; `index.ts` cablea entorno y Better Auth. `modules/system` expone `/health`, `/openapi.json` y `/docs`; `modules/private` expone `/private` con sesión; `modules/staff` expone la API interna; `modules/catalog` expone la API de catálogo, `modules/inventory` la de inventario y `modules/customers` la de clientes, todas con la guarda del personal. |
| Pruebas | `apps/tests` | Vitest en `unit` (contratos) e `integration` (app HTTP); Playwright en `e2e`. |
| Frontends | `apps/web`, `apps/manager` | Tienda en TanStack Start (`web`) y Manager en Next.js con shadcn/ui (`manager`), con pantallas de catálogo, inventario y clientes sobre las APIs existentes. |
| Paquetes de soporte | `packages/auth`, `packages/db`, `packages/env` | Better Auth, Drizzle con SQLite y validación de entorno. |

El stack y la evidencia de sus partes se consultan en [bts.jsonc](../../bts.jsonc); las versiones instaladas, en los manifiestos y `bun.lock`.

## Convenciones de extensión

- **Contrato primero:** definir esquemas Zod y la definición plana de ruta en `packages/api/src/contracts`; exportarla desde `packages/api/src/index.ts`. Si cambia el documento público, actualizar `document.ts` y `packages/api/src/openapi.json`.
- **Rutas del servidor:** en `apps/server/src/modules/<módulo>/index.ts`, importar el contrato desde `@mrconfetti-core/api`, envolverlo con `createRoute` de `@hono/zod-openapi` y registrarlo con `app.openapi` sin duplicar definiciones inline.
- **Dependencias y auth:** inyectar CORS y auth mediante `createApp`; conservar el montaje `/api/auth/*` y el reenvío de cabeceras. Las respuestas deben conservar status y cuerpo declarados por el contrato.
- **Documentación pública:** `/openapi.json` sirve el documento compartido y `/docs` la referencia Scalar. No separar la definición pública del contrato.
- **Código y pruebas:** código en inglés y sin comentarios; documentación en español. Agregar pruebas unitarias o de integración en `apps/tests`; validar con `bun run test`, `bun run --cwd apps/tests test`, typechecks por paquete y `bun run lint`.
- **Acceso a datos:** Drizzle es obligatorio para todo acceso a datos. Las funciones de dominio reciben la base Drizzle (`Database` de `packages/db/src/database.ts`); las escrituras pasan por `withWriteTransaction` de ese archivo; las lecturas consistentes usan `db.batch` y nunca `db.transaction`, que toma el bloqueo de escritura; los fragmentos `sql` se usan solo donde el generador no alcanza. Las migraciones se generan con `drizzle-kit generate` (los triggers con `--custom`) en un único historial; ninguna se aplica a una base real y una base local creada antes del historial debe recrearse. Oxlint rechaza importar `@libsql/client` o `libsql` fuera de los archivos exentos y rechaza `sql.raw` y `$client` fuera de `packages/db/src/database.ts` (ver [Reglas de desarrollo](08-desarrollo.md#acceso-a-datos-con-drizzle)).

## Catálogo (backend)

Rutas bajo `/api/catalog` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/catalog.ts`.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/catalog/products` | Listar catálogo con búsqueda y paginación opcionales | `catalog:read` |
| `GET /api/catalog/products/{productId}` | Consultar producto | `catalog:read` |
| `POST /api/catalog/products` | Crear producto | `catalog:manage` |
| `PATCH /api/catalog/products/{productId}` | Actualizar nombre del producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/archive` | Archivar producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/unarchive` | Desarchivar producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/variants` | Agregar variante | `catalog:manage` |
| `PATCH /api/catalog/variants/{variantId}` | Actualizar atributos de la variante | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/archive` | Archivar variante | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/unarchive` | Desarchivar variante | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/presentations` | Agregar presentación | `catalog:manage` |
| `PATCH /api/catalog/presentations/{presentationId}` | Actualizar empaque, unidades por presentación y venta solo completa | `catalog:manage` |
| `POST /api/catalog/presentations/{presentationId}/archive` | Archivar presentación | `catalog:manage` |
| `POST /api/catalog/presentations/{presentationId}/unarchive` | Desarchivar presentación | `catalog:manage` |
| `PATCH /api/catalog/presentations/{presentationId}/prices` | Actualizar precio de venta y costo | `catalog:manage` |

`GET /api/catalog/products` acepta parámetros opcionales: `query` (búsqueda sin distinguir mayúsculas sobre el nombre del producto, máximo 100 caracteres, sin ignorar acentos), `includeArchived` (`true` o `false`, por defecto `false`), `limit` (1 a 100; ausente no acota) y `after` (identificador de producto anterior en el orden de creación e identificador; desconocido o inválido devuelve 400). Sin parámetros responde como antes: la lista completa sin paginar y sin registros archivados. Cuando `limit` está ausente, la búsqueda devuelve todas las coincidencias, en el mismo orden y forma, sin fallar por el límite de variables de SQLite/libSQL y manteniendo la lectura en una instantánea consistente. Si la lectura no se estabiliza tras tres reintentos devuelve 409 «Conflict» en lugar de una página corta. Las rutas `PATCH` actualizan el nombre del producto, los atributos de la variante (`null` limpia un atributo) o el tipo de empaque, las unidades por presentación y la marca de venta solo completa; cambiar empaque o unidades de una presentación con movimientos de stock se rechaza con 409 («Catalog presentation with stock movements cannot change packaging or units»).

`archivedAt` es la marca propia de cada registro (nullable); el archivo efectivo es la marca propia o la de cualquier ancestro. La lista por defecto oculta productos archivados y variantes o presentaciones efectivamente archivadas, mientras el detalle devuelve el árbol completo. Editar, cambiar precios o crear hijos bajo un registro archivado se rechaza con 409; los movimientos nuevos sobre presentaciones efectivamente archivadas se rechazan con 409 y las lecturas de stock siguen disponibles. Archivar registra la marca propia (es no-op si ya está puesta, incluso bajo un ancestro archivado) y desarchivar limpia solo la marca propia, sin borrar datos.

Las lecturas devuelven la proyección de administración con costo cuando la persona tiene `costs:read` y la proyección de ventas sin el campo de costo en caso contrario. La persistencia de desarrollo del catálogo vive en `packages/db/src/catalog/` y forma parte del historial de migraciones de `packages/db/src/migrations/`; no se aplicó a una base real y una base local creada antes sin ese historial debe recrearse.

## Inventario (backend)

Rutas bajo `/api/inventory` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/inventory.ts`.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/inventory/presentations` | Listar presentaciones con su stock y metadatos, con búsqueda y paginación opcionales | `stock:read` |
| `GET /api/inventory/presentations/{presentationId}/stock` | Consultar existencia, reservado y disponible de una presentación con sus metadatos | `stock:read` |
| `GET /api/inventory/presentations/{presentationId}/movements` | Consultar el historial de movimientos de una presentación, del más reciente al más antiguo | `stock:read` |
| `POST /api/inventory/presentations/{presentationId}/movements` | Registrar recepción, ajuste con motivo obligatorio, reserva o liberación de reserva | `stock:manage` |

`GET /api/inventory/presentations` acepta parámetros opcionales: `query` (búsqueda sin distinguir mayúsculas sobre el nombre del producto, máximo 100 caracteres), `includeArchived` (`true` o `false`, por defecto `false`), `limit` (1 a 100, por defecto 50) y `after` (identificador de presentación anterior en el orden de creación e identificador; desconocido o inválido devuelve 400). La lista devuelve por presentación su stock y los metadatos de producto, variante y presentación con las marcas propias de archivo; por defecto oculta las presentaciones efectivamente archivadas. Si la lectura con búsqueda no se estabiliza tras tres reintentos devuelve 409 «Conflict». `GET /api/inventory/presentations/{presentationId}/stock` devuelve la misma forma de fila. `GET /api/inventory/presentations/{presentationId}/movements` acepta `limit` (1 a 100, por defecto 50) y `after` (identificador de movimiento anterior en orden del más reciente al más antiguo; inválido o ajeno devuelve 400), y devuelve los movimientos de todos los tipos registrados con `{ id, presentationId, kind, direction, quantity, reason, createdAt }` sin el actor ni la clave de idempotencia. La presentación inexistente devuelve 404. El listado, el stock y el historial exigen solo `stock:read`, no exponen costo y el historial no incluye datos personales del personal; las lecturas de stock y el historial siguen disponibles para presentaciones archivadas.

Las respuestas de stock no incluyen costo. El actor del movimiento se toma de la sesión autenticada y nunca del cuerpo de la solicitud. El registro de movimientos exige la cabecera `Idempotency-Key` con un UUID canónico; la clave es global, se guarda junto con el movimiento en la misma transacción y permite reintentos seguros: la misma clave con el mismo cuerpo devuelve el movimiento original con estado 201 sin crear filas ni alterar existencias, y la misma clave con otro cuerpo devuelve 409 sin cambios. La cabecera ausente o inválida devuelve 400. Los fallos de validación de esquema en las rutas de inventario devuelven la forma `InventoryErrorResponse` (`{ message }`). Los errores de inventario se mapean a 400 por entrada inválida, 404 por presentación inexistente y 409 cuando la operación contradice las existencias, reservas vigentes o la clave de idempotencia reutilizada con otro cuerpo. El libro de movimientos es de solo agregado, con una sola bodega; no se implementan vencimiento de reservas, disparadores de la tienda en línea, apertura de bolsas, kits, ubicaciones ni conteos. La persistencia de desarrollo del inventario vive en `packages/db/src/inventory/` y forma parte del historial de migraciones de `packages/db/src/migrations/`; no se aplicó a una base real y una base local creada antes sin ese historial debe recrearse. La corrección de la forma de error de validación quedó acotada a inventario; catálogo y personal conservan la respuesta predeterminada de validación como pendiente.

## Clientes (backend)

Rutas bajo `/api/customers` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/customers.ts`. Todas las rutas exigen `customers:manage`. Los datos personales de clientes no aparecen en los errores y las listas se limitan a 100 filas.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/customers` | Listar y buscar clientes por nombre, teléfono o NIT, con límite acotado | `customers:manage` |
| `POST /api/customers` | Crear cliente individual o empresarial con NIT o consumidor final | `customers:manage` |
| `GET /api/customers/{customerId}` | Consultar cliente con sus direcciones de entrega | `customers:manage` |
| `PATCH /api/customers/{customerId}` | Actualizar parcialmente los datos del cliente | `customers:manage` |
| `POST /api/customers/{customerId}/archive` | Archivar cliente sin borrado físico | `customers:manage` |
| `POST /api/customers/{customerId}/unarchive` | Desarchivar cliente sin borrado físico | `customers:manage` |
| `POST /api/customers/{customerId}/addresses` | Agregar dirección de entrega | `customers:manage` |
| `PATCH /api/customers/{customerId}/addresses/{addressId}` | Actualizar parcialmente una dirección de entrega | `customers:manage` |
| `POST /api/customers/{customerId}/addresses/{addressId}/archive` | Archivar dirección de entrega sin borrado físico | `customers:manage` |
| `POST /api/customers/{customerId}/addresses/{addressId}/unarchive` | Desarchivar dirección de entrega sin borrado físico | `customers:manage` |

Los errores se mapean a 400 por entrada inválida, 404 por cliente o dirección inexistente y 409 por conflicto de escritura. Las operaciones sobre direcciones exigen que la dirección pertenezca al cliente indicado en la ruta y responden 404 sin distinguir una dirección ajena de una inexistente. El `PATCH` de un cliente archivado se rechaza con 409 y mensaje estático `Customer is archived` sin modificar datos. Agregar o actualizar una dirección de un cliente archivado y desarchivar una dirección de un cliente archivado se rechazan con 409 sin modificar datos; archivar una dirección de un cliente archivado sigue permitido como limpieza idempotente. Desarchivar un cliente o una dirección limpia solo la marca propia, sin borrar datos, y es no-op si el registro ya está activo; desarchivar un cliente no desarchiva sus direcciones. La persistencia de desarrollo de clientes vive en `packages/db/src/customers/`, forma parte del historial de migraciones de `packages/db/src/migrations/` y no se aplicó a una base real; una base local creada antes sin ese historial debe recrearse y no hay vínculo con cuentas de la tienda ni endpoints públicos.

## Manager (front-end)

`apps/manager/app/(manager)` es el shell autenticado del Manager; su navegación se deriva de las capacidades devueltas por `GET /api/staff/me`. Las pantallas son `/catalogo`, `/inventario` y `/clientes`, y consumen los contratos compartidos de `@mrconfetti-core/api` como dependencia workspace.

Convenciones de las pantallas:

- Todas las solicitudes usan `openTimedRequest` de `apps/manager/lib/server-api.ts`, con límite de 5 s y credenciales incluidas; las lecturas y mutaciones tienen clientes tipados por dominio sobre `@mrconfetti-core/api`.
- Un 401 redirige a `/login`; un 403 se muestra como denegación; los fallos transitorios son reintentables.
- Un resultado incierto (`unavailable`, timeout o cuerpo estancado) en un `POST` no idempotente se avisa como tal sin ofrecer un reintento seguro; los movimientos de stock envían una clave de idempotencia UUID por intención, conservada entre reintentos del mismo intento y regenerada tras éxito, conflicto de clave o edición.
- Las recargas se ordenan por generación para que respuestas viejas no pisen la instantánea más reciente.
- En `/catalogo` se edita el nombre del producto, los atributos de la variante y el empaque, las unidades y la venta solo completa de la presentación; se archiva y desarchiva con confirmación; lo archivado es de solo lectura y las acciones de archivo de hijos se ocultan mientras un ancestro está archivado; el listado ofrece búsqueda, «Mostrar archivados» y «Cargar más». En `/inventario` el listado usa `GET /api/inventory/presentations` con búsqueda, «Mostrar archivados» y «Cargar más»; el detalle toma los metadatos de la presentación de la lectura de stock, muestra el historial de movimientos con «Cargar más» y resuelve el costo desde catálogo solo si el perfil tiene `costs:read` y `catalog:read`. Las presentaciones archivadas se marcan como «Archivado», siguen legibles con su historial y ocultan el formulario de movimientos; un movimiento rechazado por presentación archivada muestra su mensaje propio sin ofrecer reintento. En `/clientes` se archiva y desarchiva cliente y direcciones con confirmación; un cliente archivado queda de solo lectura salvo «Desarchivar cliente» y oculta la edición, el alta y el archivo o desarchivo de sus direcciones; una dirección archivada se muestra como «Dirección archivada», oculta edición y archivo y ofrece «Desarchivar dirección».
- Las pruebas e2e usan los mocks de APIs en `apps/tests/e2e/helpers` (`catalog-mock.ts`, `inventory-mock.ts`, `customers-mock.ts`).

### Huecos de la API detectados

Pendientes de decisión; no son reglas de negocio ni autorizan cambios de contrato. Los huecos de edición, archivo, paginación y búsqueda sin `limit` de catálogo, de listado e historial de inventario, y de desarchivo y edición de clientes archivados quedaron cerrados en las rutas descritas arriba.

- Los errores devuelven sólo `{ message }`, sin código legible por máquina ni detalle por campo; la copia específica de algunos conflictos se apoya en mensajes documentados del servidor.
- Los `POST` de alta de catálogo, cliente y dirección no aceptan clave de idempotencia.
- El contrato de inventario conserva los tipos `reservation` y `reservation_release`, pero el Manager sólo ofrece recepción y ajuste porque las reservas pertenecen a pedidos, aún sin autorizar.
- Los datos de departamento y municipio son texto libre y no hay vínculo entre cuentas de la tienda y clientes (decisiones pendientes).

## Decisiones de negocio pendientes

- **Módulos comerciales:** catálogo, inventario y clientes (backend) están autorizados e implementados; pedidos, cotizaciones, compras, precios y ventas quedan pendientes de autorización. La base técnica del acceso del personal se rige por [Acceso interno](10-acceso-interno.md) y no autoriza el resto de módulos comerciales ni migraciones de base real. No implementar lógica comercial a partir de ejemplos o del boceto.
- **Alcance del Manager:** perfiles e invitación del personal confirmados en [Acceso interno](10-acceso-interno.md); faltan la matriz detallada de permisos, la validación de pagos por rol, el ciclo de vida de invitaciones y la creación de la primera cuenta de Administración.
- **Operación y datos:** validar reglas de stock por canal, uso de SQLite en producción, búsqueda, almacenamiento de imágenes e integraciones según necesidades comprobadas.

Las reglas de desarrollo acordadas están en [Reglas de desarrollo](08-desarrollo.md).

[Volver al índice](README.md)
