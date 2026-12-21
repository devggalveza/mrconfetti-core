# Arquitectura de referencia

**Estado actual: preparación técnica con catálogo, inventario y clientes (backend) autorizados.** El repositorio ya tiene una base modular, contratos API compartidos y pruebas; pedidos, cotizaciones, compras, precios, ventas, el despliegue y las migraciones de base real no están autorizados.

## Estructura actual

| Área | Ubicación | Responsabilidad actual |
| --- | --- | --- |
| Contratos API | `packages/api/src` | Esquemas Zod, contratos planos de sistema, privado, personal, catálogo, inventario y clientes, y documento OpenAPI compartido (`createOpenApiDocument`, `openApiDocument`). |
| Servidor | `apps/server/src` | `app.ts` compone CORS, auth en `/api/auth/*`, módulos y raíz `/`; `index.ts` cablea entorno y Better Auth. `modules/system` expone `/health`, `/openapi.json` y `/docs`; `modules/private` expone `/private` con sesión; `modules/staff` expone la API interna; `modules/catalog` expone la API de catálogo, `modules/inventory` la de inventario y `modules/customers` la de clientes, todas con la guarda del personal. |
| Pruebas | `apps/tests` | Vitest en `unit` (contratos) e `integration` (app HTTP); Playwright en `e2e`. |
| Frontends | `apps/web`, `apps/manager` | Tienda en TanStack Start (`web`) y Manager en Next.js con shadcn/ui (`manager`). Sin lógica comercial nueva. |
| Paquetes de soporte | `packages/auth`, `packages/db`, `packages/env` | Better Auth, Drizzle con SQLite y validación de entorno. |

El stack y la evidencia de sus partes se consultan en [bts.jsonc](../../bts.jsonc); las versiones instaladas, en los manifiestos y `bun.lock`.

## Convenciones de extensión

- **Contrato primero:** definir esquemas Zod y la definición plana de ruta en `packages/api/src/contracts`; exportarla desde `packages/api/src/index.ts`. Si cambia el documento público, actualizar `document.ts` y `packages/api/src/openapi.json`.
- **Rutas del servidor:** en `apps/server/src/modules/<módulo>/index.ts`, importar el contrato desde `@mrconfetti-core/api`, envolverlo con `createRoute` de `@hono/zod-openapi` y registrarlo con `app.openapi` sin duplicar definiciones inline.
- **Dependencias y auth:** inyectar CORS y auth mediante `createApp`; conservar el montaje `/api/auth/*` y el reenvío de cabeceras. Las respuestas deben conservar status y cuerpo declarados por el contrato.
- **Documentación pública:** `/openapi.json` sirve el documento compartido y `/docs` la referencia Scalar. No separar la definición pública del contrato.
- **Código y pruebas:** código en inglés y sin comentarios; documentación en español. Agregar pruebas unitarias o de integración en `apps/tests`; validar con `bun run test`, `bun run --cwd apps/tests test`, typechecks por paquete y `bun run lint`.

## Catálogo (backend)

Rutas bajo `/api/catalog` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/catalog.ts`.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/catalog/products` | Listar catálogo | `catalog:read` |
| `GET /api/catalog/products/{productId}` | Consultar producto | `catalog:read` |
| `POST /api/catalog/products` | Crear producto | `catalog:manage` |
| `POST /api/catalog/products/{productId}/variants` | Agregar variante | `catalog:manage` |
| `POST /api/catalog/variants/{variantId}/presentations` | Agregar presentación | `catalog:manage` |
| `PATCH /api/catalog/presentations/{presentationId}/prices` | Actualizar precio de venta y costo | `catalog:manage` |

Las lecturas devuelven la proyección de administración con costo cuando la persona tiene `costs:read` y la proyección de ventas sin el campo de costo en caso contrario. La persistencia de desarrollo del catálogo vive aislada en `packages/db/src/catalog/` y no se aplica a una base real.

## Inventario (backend)

Rutas bajo `/api/inventory` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/inventory.ts`.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/inventory/presentations/{presentationId}/stock` | Consultar existencia, reservado y disponible de una presentación | `stock:read` |
| `POST /api/inventory/presentations/{presentationId}/movements` | Registrar recepción, ajuste con motivo obligatorio, reserva o liberación de reserva | `stock:manage` |

Las respuestas de stock no incluyen costo. El actor del movimiento se toma de la sesión autenticada y nunca del cuerpo de la solicitud. El registro de movimientos exige la cabecera `Idempotency-Key` con un UUID canónico; la clave es global, se guarda junto con el movimiento en la misma transacción y permite reintentos seguros: la misma clave con el mismo cuerpo devuelve el movimiento original con estado 201 sin crear filas ni alterar existencias, y la misma clave con otro cuerpo devuelve 409 sin cambios. La cabecera ausente o inválida devuelve 400. Los fallos de validación de esquema en las rutas de inventario devuelven la forma `InventoryErrorResponse` (`{ message }`). Los errores de inventario se mapean a 400 por entrada inválida, 404 por presentación inexistente y 409 cuando la operación contradice las existencias, reservas vigentes o la clave de idempotencia reutilizada con otro cuerpo. El libro de movimientos es de solo agregado, con una sola bodega; no se implementan vencimiento de reservas, disparadores de la tienda en línea, apertura de bolsas, kits, ubicaciones ni conteos. La persistencia de desarrollo del inventario vive aislada en `packages/db/src/inventory/` y no se aplica a una base real. La corrección de la forma de error de validación quedó acotada a inventario; catálogo y personal conservan la respuesta predeterminada de validación como pendiente.

## Clientes (backend)

Rutas bajo `/api/customers` con sesión y guarda del personal; las respuestas y errores se rigen por los contratos de `packages/api/src/contracts/customers.ts`. Todas las rutas exigen `customers:manage`. Los datos personales de clientes no aparecen en los errores y las listas se limitan a 100 filas.

| Ruta | Operación | Permiso |
| --- | --- | --- |
| `GET /api/customers` | Listar y buscar clientes por nombre, teléfono o NIT, con límite acotado | `customers:manage` |
| `POST /api/customers` | Crear cliente individual o empresarial con NIT o consumidor final | `customers:manage` |
| `GET /api/customers/{customerId}` | Consultar cliente con sus direcciones de entrega | `customers:manage` |
| `PATCH /api/customers/{customerId}` | Actualizar parcialmente los datos del cliente | `customers:manage` |
| `POST /api/customers/{customerId}/archive` | Archivar cliente sin borrado físico | `customers:manage` |
| `POST /api/customers/{customerId}/addresses` | Agregar dirección de entrega | `customers:manage` |
| `PATCH /api/customers/{customerId}/addresses/{addressId}` | Actualizar parcialmente una dirección de entrega | `customers:manage` |
| `POST /api/customers/{customerId}/addresses/{addressId}/archive` | Archivar dirección de entrega sin borrado físico | `customers:manage` |

Los errores se mapean a 400 por entrada inválida, 404 por cliente o dirección inexistente y 409 por conflicto de escritura. Las operaciones sobre direcciones exigen que la dirección pertenezca al cliente indicado en la ruta y responden 404 sin distinguir una dirección ajena de una inexistente. Agregar o actualizar una dirección de un cliente archivado se rechaza con 409 y mensaje estático sin modificar datos; archivar una dirección de un cliente archivado sigue permitido como limpieza idempotente. La persistencia de desarrollo de clientes vive aislada en `packages/db/src/customers/` y no se aplica a una base real; no hay vínculo con cuentas de la tienda ni endpoints públicos.

## Decisiones de negocio pendientes

- **Módulos comerciales:** catálogo, inventario y clientes (backend) están autorizados e implementados; pedidos, cotizaciones, compras, precios y ventas quedan pendientes de autorización. La base técnica aislada del acceso del personal se rige por [Acceso interno](10-acceso-interno.md) y no autoriza el resto de módulos comerciales ni migraciones. No implementar lógica comercial a partir de ejemplos o del boceto.
- **Alcance del Manager:** perfiles e invitación del personal confirmados en [Acceso interno](10-acceso-interno.md); faltan la matriz detallada de permisos, la validación de pagos por rol, el ciclo de vida de invitaciones y la creación de la primera cuenta de Administración.
- **Operación y datos:** validar reglas de stock por canal, uso de SQLite en producción, búsqueda, almacenamiento de imágenes e integraciones según necesidades comprobadas.

Las reglas de desarrollo acordadas están en [Reglas de desarrollo](08-desarrollo.md).

[Volver al índice](README.md)
