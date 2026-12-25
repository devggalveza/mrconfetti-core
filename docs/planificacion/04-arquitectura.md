# Arquitectura de referencia

**Estado actual: preparación técnica con catálogo, inventario, clientes y pedidos (backend) autorizados.** El repositorio ya tiene una base modular, contratos API compartidos y pruebas; cotizaciones, compras, precios, ventas, el despliegue, las migraciones de base real y las pantallas del Manager para pedidos no están autorizados.

## Estructura actual

| Área | Ubicación | Responsabilidad actual |
| --- | --- | --- |
| Contratos API | `packages/api/src` | Esquemas Zod, contratos planos de sistema, privado, personal, catálogo, inventario, clientes y pedidos, y documento OpenAPI compartido (`createOpenApiDocument`, `openApiDocument`). |
| Servidor | `apps/server/src` | `app.ts` compone CORS, auth en `/api/auth/*`, módulos y raíz `/`; `index.ts` cablea entorno, Better Auth y el barrido de vencimientos de pedidos al iniciar. `modules/system` expone `/health`, `/openapi.json` y `/docs`; `modules/private` expone `/private` con sesión; `modules/staff` expone la API interna; `modules/catalog` expone la API de catálogo, `modules/inventory` la de inventario, `modules/customers` la de clientes y `modules/orders` la de pedidos, todas con la guarda del personal. |
| Pruebas | `apps/tests` | Vitest en `unit` (contratos) e `integration` (app HTTP); Playwright en `e2e`. |
| Frontends | `apps/web`, `apps/manager` | Tienda en TanStack Start (`web`) y Manager en TanStack Start con shadcn/ui (`manager`), con pantallas de catálogo, inventario y clientes sobre las APIs existentes. |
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
| `POST /api/catalog/products` | Crear producto con atributos de variante y variantes opcionales en una sola transacción | `catalog:manage` |
| `PATCH /api/catalog/products/{productId}` | Actualizar nombre del producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/archive` | Archivar producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/unarchive` | Desarchivar producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/variants` | Agregar variante con valores opcionales por atributo | `catalog:manage` |
| `PATCH /api/catalog/variants/{variantId}` | Actualizar valores de atributos de la variante (`null` limpia un valor) | `catalog:manage` |
| `POST /api/catalog/products/{productId}/variant-attributes` | Agregar atributo de variante al producto | `catalog:manage` |
| `PATCH /api/catalog/products/{productId}/variant-attributes/{attributeId}` | Renombrar atributo de variante | `catalog:manage` |
| `DELETE /api/catalog/products/{productId}/variant-attributes/{attributeId}` | Eliminar atributo de variante sin valores | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/archive` | Archivar variante | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/unarchive` | Desarchivar variante | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/presentations` | Agregar presentación | `catalog:manage` |
| `PATCH /api/catalog/presentations/{presentationId}` | Actualizar empaque, unidades por presentación y venta solo completa | `catalog:manage` |
| `POST /api/catalog/presentations/{presentationId}/archive` | Archivar presentación | `catalog:manage` |
| `POST /api/catalog/presentations/{presentationId}/unarchive` | Desarchivar presentación | `catalog:manage` |
| `PATCH /api/catalog/presentations/{presentationId}/prices` | Actualizar precio de venta y costo | `catalog:manage` |

`GET /api/catalog/products` acepta parámetros opcionales: `query` (búsqueda sin distinguir mayúsculas ni acentos; cada palabra debe aparecer en el nombre del producto o en los valores de atributos de una misma variante, en cualquier orden, máximo 100 caracteres; las variantes archivadas solo cuentan con `includeArchived`; ver [P114](07-historial-preguntas.md#p114)), `includeArchived` (`true` o `false`, por defecto `false`), `limit` (1 a 100; ausente no acota) y `after` (identificador de producto anterior en el orden de creación e identificador; desconocido o inválido devuelve 400). Sin parámetros responde como antes: la lista completa sin paginar y sin registros archivados. Cuando `limit` está ausente, la búsqueda devuelve todas las coincidencias, en el mismo orden y forma, sin fallar por el límite de variables de SQLite/libSQL y manteniendo la lectura en una instantánea consistente. Si la lectura no se estabiliza tras tres reintentos devuelve 409 «Conflict» en lugar de una página corta. Las respuestas de producto y variante son dinámicas: el producto expone `variantAttributes` en orden (`{ id, name }`) y cada variante expone `attributes` en el orden de los atributos del producto, solo con los valores presentes (`{ attributeId, name, value }`); un atributo sin valor no aparece en la variante. Las presentaciones conservan su forma. Las rutas `PATCH` actualizan el nombre del producto, los valores de atributos de la variante por identificador de atributo (`null` limpia un valor; la lista debe tener al menos un elemento y no repetir atributos) o el tipo de empaque, las unidades por presentación y la marca de venta solo completa; cambiar empaque o unidades de una presentación con movimientos de stock se rechaza con 409 («Catalog presentation with stock movements cannot change packaging or units»).

`POST`, `PATCH` y `DELETE /api/catalog/products/{productId}/variant-attributes` administran los atributos del producto. El alta agrega al final un atributo con `{ name }`, el `PATCH` lo renombra con `{ name }` y el `DELETE` elimina un atributo sin valores. Los nombres y valores se recortan y no admiten vacíos (400); los nombres de atributo son únicos por producto sin distinguir mayúsculas ni acentos (409 «Catalog variant attribute name already exists for product»); un atributo inexistente o de otro producto devuelve 404 («Catalog variant attribute not found»); eliminar un atributo que tiene valores en variantes se rechaza con 409 («Catalog variant attribute with values cannot be deleted»); administrar atributos de un producto archivado se rechaza con 409.

`POST /api/catalog/products` acepta `{ name, variantAttributes?, variants? }`. `variantAttributes` es una lista ordenada de `{ name }` y las variantes son opcionales; cada variante acepta `attributes?: [{ attributeName, value }]`, donde `attributeName` se resuelve contra los atributos definidos del producto sin distinguir mayúsculas ni acentos. Cada variante puede omitir valores y una variante sin atributos o sin `attributes` se guarda sin valores. Los nombres y valores se recortan y los vacíos se rechazan con 400. El producto y todas sus variantes se guardan en una única transacción de escritura: si se repite un nombre de atributo (409 «Catalog variant attribute name already exists for product»), una variante referencia un atributo no definido (404 «Catalog variant attribute not found») o repite un atributo (400), o dos variantes repiten la combinación completa de valores (409 «Catalog variant combination already exists for product»), se revierte todo, sin dejar producto ni variantes parciales. La respuesta 201 mantiene la forma del producto con `variantAttributes` y las variantes creadas con sus `attributes` y `presentations: []`; las presentaciones se agregan después en el detalle.

`POST /api/catalog/products/{productId}/variants` acepta `{ attributes? }` con `{ attributeId, value }` y `PATCH /api/catalog/variants/{variantId}` acepta `{ attributes }` con al menos un elemento y `{ attributeId, value | null }`, donde `null` borra el valor guardado. Los atributos deben pertenecer al mismo producto (404 si no existe o es ajeno), no se repiten en la lista (400) y la combinación completa resultante sigue siendo única por producto (409 «Catalog variant combination already exists for product»).

`archivedAt` es la marca propia de cada registro (nullable); el archivo efectivo es la marca propia o la de cualquier ancestro. La lista por defecto oculta productos archivados y variantes o presentaciones efectivamente archivadas, mientras el detalle devuelve el árbol completo. Editar, cambiar precios, administrar atributos o crear hijos bajo un registro archivado se rechaza con 409; los movimientos nuevos sobre presentaciones efectivamente archivadas se rechazan con 409 y las lecturas de stock siguen disponibles. Archivar registra la marca propia (es no-op si ya está puesta, incluso bajo un ancestro archivado) y desarchivar limpia solo la marca propia, sin borrar datos.

Las lecturas devuelven la proyección de administración con costo cuando la persona tiene `costs:read` y la proyección de ventas sin el campo de costo en caso contrario. La persistencia de desarrollo del catálogo vive en `packages/db/src/catalog/` y forma parte del historial de migraciones de `packages/db/src/migrations/`; no se aplicó a una base real y una base local creada antes sin ese historial debe recrearse.

## Inventario (backend)

Rutas bajo `/api/inventory` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/inventory.ts`.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/inventory/presentations` | Listar presentaciones con su stock y metadatos, con búsqueda y paginación opcionales | `stock:read` |
| `GET /api/inventory/presentations/{presentationId}/stock` | Consultar existencia, reservado y disponible de una presentación con sus metadatos | `stock:read` |
| `GET /api/inventory/presentations/{presentationId}/movements` | Consultar el historial de movimientos de una presentación, del más reciente al más antiguo | `stock:read` |
| `POST /api/inventory/presentations/{presentationId}/movements` | Registrar recepción, ajuste con motivo obligatorio, reserva o liberación de reserva | `stock:manage` |

`GET /api/inventory/presentations` acepta parámetros opcionales: `query` (búsqueda sin distinguir mayúsculas ni acentos; cada palabra debe aparecer en el nombre del producto o en los valores de atributos de la misma variante, en cualquier orden, máximo 100 caracteres; ver [P114](07-historial-preguntas.md#p114)), `includeArchived` (`true` o `false`, por defecto `false`), `limit` (1 a 100, por defecto 50) y `after` (identificador de presentación anterior en el orden de creación e identificador; desconocido o inválido devuelve 400). La lista devuelve por presentación su stock y los metadatos de producto, variante y presentación con las marcas propias de archivo, y la variante expone `variantAttributes` como lista ordenada de `{ name, value }` con los atributos dinámicos del producto; por defecto oculta las presentaciones efectivamente archivadas. Si la lectura con búsqueda no se estabiliza tras tres reintentos devuelve 409 «Conflict». `GET /api/inventory/presentations/{presentationId}/stock` devuelve la misma forma de fila. `GET /api/inventory/presentations/{presentationId}/movements` acepta `limit` (1 a 100, por defecto 50) y `after` (identificador de movimiento anterior en orden del más reciente al más antiguo; inválido o ajeno devuelve 400), y devuelve los movimientos de todos los tipos registrados con `{ id, presentationId, kind, direction, quantity, reason, createdAt }` sin el actor ni la clave de idempotencia. La presentación inexistente devuelve 404. El listado, el stock y el historial exigen solo `stock:read`, no exponen costo y el historial no incluye datos personales del personal; las lecturas de stock y el historial siguen disponibles para presentaciones archivadas.

Las respuestas de stock no incluyen costo. El actor del movimiento se toma de la sesión autenticada y nunca del cuerpo de la solicitud. El registro de movimientos exige la cabecera `Idempotency-Key` con un UUID canónico; la clave es global, se guarda junto con el movimiento en la misma transacción y permite reintentos seguros: la misma clave con el mismo cuerpo devuelve el movimiento original con estado 201 sin crear filas ni alterar existencias, y la misma clave con otro cuerpo devuelve 409 sin cambios. La cabecera ausente o inválida devuelve 400. Los fallos de validación de esquema en las rutas de inventario devuelven la forma `InventoryErrorResponse` (`{ message }`). Los errores de inventario se mapean a 400 por entrada inválida, 404 por presentación inexistente y 409 cuando la operación contradice las existencias, reservas vigentes o la clave de idempotencia reutilizada con otro cuerpo. El libro de movimientos es de solo agregado, con una sola bodega; los movimientos creados por un pedido llevan el `order_id` del pedido y los manuales lo dejan nulo, y la liberación manual sólo puede liberar reservas manuales, nunca reservas de pedidos (responde `RELEASE_EXCEEDS_RESERVED`). El vencimiento automático de reservas de pedidos vive en [Pedidos](#pedidos-backend); el inventario no lo implementa por sí mismo y no implementa disparadores de la tienda en línea, apertura de bolsas, kits, ubicaciones ni conteos. La persistencia de desarrollo del inventario vive en `packages/db/src/inventory/` y forma parte del historial de migraciones de `packages/db/src/migrations/`; no se aplicó a una base real y una base local creada antes sin ese historial debe recrearse. La corrección de la forma de error de validación quedó acotada a inventario; catálogo y personal conservan la respuesta predeterminada de validación como pendiente.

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

## Pedidos (backend)

Rutas bajo `/api/orders` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/orders.ts`, que mantienen paridad con `packages/api/src/document.ts` y `packages/api/src/openapi.json`. El módulo `apps/server/src/modules/orders/index.ts` registra las rutas con `createRoute` y `app.openapi`. Las reglas de negocio y los supuestos técnicos están en [Del pedido al despacho](03-pedidos.md#pedidos-manuales-implementado).

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/orders` | Listar pedidos del más reciente al más antiguo con filtro `status`, `limit` (1 a 100, por defecto 50) y `after`; `status=confirmed` responde qué está pendiente de preparar | `orders:manage` |
| `POST /api/orders` | Crear pedido manual y reservar stock con cabecera `Idempotency-Key` UUID | `orders:manage` |
| `GET /api/orders/{orderId}` | Consultar pedido con líneas e historial de eventos | `orders:manage` |
| `POST /api/orders/{orderId}/payment-review` | Marcar el pago en revisión y detener el plazo | `orders:manage` |
| `POST /api/orders/{orderId}/payment-approval` | Aprobar el pago | `orders:administer` |
| `POST /api/orders/{orderId}/payment-rejection` | Rechazar el pago con motivo | `orders:administer` |
| `POST /api/orders/{orderId}/cancellation` | Cancelar con motivo; en revisión o confirmado exige `orders:administer` | `orders:manage` |
| `GET /api/orders/settings` | Leer el plazo de reserva en horas | `orders:administer` |
| `PUT /api/orders/settings` | Cambiar el plazo de reserva (entero de 1 a 720) | `orders:administer` |

`orders:manage` se otorga a Administración y Atención y ventas; `orders:administer`, solo a Administración. Preparación y despacho no tiene ninguna capacidad de pedidos por ahora. Sin sesión responden 401; sin capacidad, 403. El actor de cada transición sale de la sesión y nunca del cuerpo, y las respuestas de eventos no exponen su identidad.

La creación y cada transición corren en una transacción de escritura con serialización; dos altas simultáneas por las últimas unidades o dos transiciones simultáneas de un pedido resuelven una sola, y una transición no permitida por el estado actual devuelve 409 sin cambios. La creación reserva todas las líneas o ninguna mediante el libro de inventario con el `order_id` del pedido; el vencimiento y la cancelación liberan exactamente esa reserva aunque la presentación se haya archivado después. La liberación manual de inventario queda acotada a las reservas manuales (`order_id` nulo) y nunca libera stock de un pedido; las respuestas públicas de movimientos no cambian. Los errores se mapean a 400 por entrada inválida, 404 por pedido, presentación, cliente o dirección inexistente, 409 por estado, stock, archivo o idempotencia en conflicto y 500 por fallo de persistencia, siempre sin datos del cliente.

El vencimiento de pedidos a los que se les pasó el plazo (`now >= expiresAt`) se resuelve con el barrido `expireOverdueOrders` cada 60 segundos desde `apps/server/src/lib/order-expiry.ts` y también dentro de la creación antes de calcular la disponibilidad de las presentaciones pedidas (sólo vence pedidos vencidos que retienen esas presentaciones). El temporizador arranca al iniciar el servidor, no se solapa si un barrido sigue en curso, reemplaza una instancia anterior para no apilarse y registra fallos sin datos del cliente; un pedido que falla no detiene al resto. Barrer dos veces no libera dos veces. Hasta el barrido, un pedido vencido ya rechaza el pago en revisión y la cancelación como vencido. Las tablas y la migración `0002_orders.sql` se detallan en [Persistencia](09-persistencia.md#esquema-de-pedidos-desarrollo); una base local sin esa migración hace fallar las rutas de pedidos y registra un fallo de barrido cada minuto. No hay pantallas del Manager para pedidos ni pedidos web.

## Manager (front-end)

`apps/manager/src/routes/_manager.tsx` es el shell autenticado del Manager; su navegación se deriva de las capacidades devueltas por `GET /api/staff/me`. Las pantallas son `/catalogo`, `/inventario` y `/clientes`, y consumen los contratos compartidos de `@mrconfetti-core/api` como dependencia workspace. El backend de pedidos existe sin interfaz en el Manager: las pantallas de pedidos no están autorizadas.

Convenciones de las pantallas:

- Todas las solicitudes usan `openTimedRequest` de `apps/manager/src/lib/server-api.ts`, con límite de 5 s y credenciales incluidas; las lecturas y mutaciones tienen clientes tipados por dominio sobre `@mrconfetti-core/api`.
- Un 401 redirige a `/login`; un 403 se muestra como denegación; los fallos transitorios son reintentables.
- Un resultado incierto (`unavailable`, timeout o cuerpo estancado) en un `POST` no idempotente se avisa como tal sin ofrecer un reintento seguro; los movimientos de stock envían una clave de idempotencia UUID por intención, conservada entre reintentos del mismo intento y regenerada tras éxito, conflicto de clave o edición.
- Las recargas se ordenan por generación para que respuestas viejas no pisen la instantánea más reciente.
- En `/catalogo` el alta define en el borrador los atributos de variante ordenados (alta y renombrado en modales y quita desde la fila) y arma las variantes en modales con un campo opcional por atributo; «Guardar» envía el nombre, los atributos de variante y las variantes opcionales en una única solicitud de creación atómica. En el detalle se edita el nombre del producto, se administran los atributos del producto en modales (alta, renombrado y eliminación con confirmación; la eliminación se rechaza si el atributo tiene valores), se editan los valores de cada variante en un modal dinámico (vacío limpia el valor) y se edita el empaque, las unidades y la venta solo completa de la presentación; las tarjetas y la vista previa resumen los atributos como «Nombre: valor» o «Variante sin atributos». Se archiva y desarchiva con confirmación; lo archivado es de solo lectura, oculta las acciones de atributos y las acciones de archivo de hijos se ocultan mientras un ancestro está archivado; las mutaciones requieren `catalog:manage` y las lecturas `catalog:read`. El listado ofrece búsqueda por nombre del producto o valor de atributo sin distinguir mayúsculas ni acentos («Buscar producto o atributo» en catálogo e inventario), «Mostrar archivados» y «Cargar más». En `/inventario` el listado usa `GET /api/inventory/presentations` con búsqueda, «Mostrar archivados» y «Cargar más»; las etiquetas de variante se arman con los atributos dinámicos en su orden («Nombre: valor · …» o «Variante sin atributos»); «Producto» y «Disponible» se ven juntos en cualquier ancho y las demás columnas aparecen cuando la tarjeta alcanza 896px; «Disponible» indica paquetes o unidades; la búsqueda y «Mostrar archivados» viven en la URL (`q`, `archivados`) y se conservan al volver del detalle; una sola línea de estado anuncia la carga, el conteo o la falta de resultados; el detalle toma los metadatos de la presentación de la lectura de stock, muestra el historial de movimientos con «Cargar más» y resuelve el costo desde catálogo solo si el perfil tiene `costs:read` y `catalog:read`. Las presentaciones archivadas se marcan como «Archivado», siguen legibles con su historial y ocultan el formulario de movimientos; un movimiento rechazado por presentación archivada muestra su mensaje propio sin ofrecer reintento. En `/clientes` se archiva y desarchiva cliente y direcciones con confirmación; un cliente archivado queda de solo lectura salvo «Desarchivar cliente» y oculta la edición, el alta y el archivo o desarchivo de sus direcciones; una dirección archivada se muestra como «Dirección archivada», oculta edición y archivo y ofrece «Desarchivar dirección».
- Las pruebas e2e usan los mocks de APIs en `apps/tests/e2e/helpers` (`catalog-mock.ts`, `inventory-mock.ts`, `customers-mock.ts`).

### Huecos de la API detectados

Pendientes de decisión; no son reglas de negocio ni autorizan cambios de contrato. Los huecos de edición, archivo, paginación y búsqueda sin `limit` de catálogo, de listado e historial de inventario, y de desarchivo y edición de clientes archivados quedaron cerrados en las rutas descritas arriba.

- Los errores devuelven sólo `{ message }`, sin código legible por máquina ni detalle por campo; la copia específica de algunos conflictos se apoya en mensajes documentados del servidor.
- Los `POST` de alta de catálogo, cliente y dirección no aceptan clave de idempotencia.
- El contrato de inventario conserva los tipos `reservation` y `reservation_release`, pero el Manager sólo ofrece recepción y ajuste; las reservas pertenecen a pedidos manuales, ya implementados en el backend, y las pantallas de pedidos del Manager no están autorizadas.
- Los datos de departamento y municipio son texto libre y no hay vínculo entre cuentas de la tienda y clientes (decisiones pendientes).

## Decisiones de negocio pendientes

- **Módulos comerciales:** catálogo, inventario, clientes y pedidos (backend) están autorizados e implementados; cotizaciones, compras, precios, ventas, el despliegue, las migraciones de base real y las pantallas del Manager para pedidos quedan pendientes de autorización. La base técnica del acceso del personal se rige por [Acceso interno](10-acceso-interno.md) y no autoriza el resto de módulos comerciales ni migraciones de base real. No implementar lógica comercial a partir de ejemplos o del boceto.
- **Alcance del Manager:** perfiles e invitación del personal confirmados en [Acceso interno](10-acceso-interno.md); faltan la matriz detallada de permisos, la operación de invitaciones y cuentas y el aprovisionamiento cableado. La validación de pagos de pedidos manuales quedó decidida solo para Administración y las pantallas de pedidos no están autorizadas.
- **Operación y datos:** validar reglas de stock por canal, uso de SQLite en producción, búsqueda, almacenamiento de imágenes e integraciones según necesidades comprobadas.

Las reglas de desarrollo acordadas están en [Reglas de desarrollo](08-desarrollo.md).

[Volver al índice](README.md)
