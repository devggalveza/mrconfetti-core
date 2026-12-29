# Persistencia: modelo y convenciones

**Estado: preparación técnica.** Ya están definidas y probadas las convenciones de valores y las reglas técnicas de integridad en SQLite. El acceso interno del personal, el catálogo, el inventario, los clientes y los pedidos usan Drizzle y comparten un único historial de migraciones generado con `drizzle-kit` en `packages/db/src/migrations/` (`0000_init.sql`, `0001_staff_triggers.sql`, `0002_orders.sql`, `0003_flexible_variant_attributes.sql` y `0004_inventory_package_opening.sql`), sin haberse aplicado a una base real. Una base SQLite local creada antes con los archivos SQL por módulo no tiene este historial y debe recrearse; una base local sin la migración `0002_orders.sql` hace fallar las rutas de pedidos y, con el servidor iniciado, el barrido de vencimientos registra un fallo cada minuto; una base local sin `0003_flexible_variant_attributes.sql` conserva las columnas fijas de variante y no tiene el modelo flexible, y una base local sin `0004_inventory_package_opening.sql` no tiene la tabla de aperturas y hace fallar la ruta de apertura, por lo que debe recrearse. Compras, precios y ventas siguen sin tablas. Este documento describe lo implementado; no es una política de negocio.

## Camino rápido

1. Importá los esquemas de valores desde `@mrconfetti-core/db/conventions`.
2. Usá `@mrconfetti-core/db` solo si el entorno está configurado; importarlo valida `DATABASE_URL` y el resto del entorno del servidor.
3. Para los esquemas Drizzle existentes importá los archivos concretos (`@mrconfetti-core/db/schema/task`, `@mrconfetti-core/db/schema/auth`), el esquema del personal desde `@mrconfetti-core/db/staff/schema`, el del catálogo desde `@mrconfetti-core/db/catalog/schema`, el del inventario desde `@mrconfetti-core/db/inventory/schema`, el de clientes desde `@mrconfetti-core/db/customers/schema` y el de pedidos desde `@mrconfetti-core/db/orders/schema`.
4. El historial de migraciones vive en `packages/db/src/migrations/` y `packages/db/drizzle.config.ts` incluye todos los archivos de esquema. Generá cambios con `bun run --cwd packages/db db:generate`; los triggers, que Drizzle no modela, van en una migración personalizada con `bun run --cwd packages/db db:generate --custom --name=<nombre>`. No apliques migraciones a una base real y recreá cualquier base SQLite local creada antes de este historial.
5. Las funciones de dominio reciben la base Drizzle (`Database` de `packages/db/src/database.ts`), escriben con `withWriteTransaction` de ese archivo y leen instantáneas consistentes con `db.batch`, nunca con `db.transaction`.
6. Comprobá el comportamiento con las pruebas de `apps/tests` (ver [Pruebas que sostienen estas reglas](#pruebas-que-sostienen-estas-reglas)).

## Convenciones de valores (implementadas)

| Concepto | Convención | Símbolo | Rechaza |
| --- | --- | --- | --- |
| Identificador | UUID canónico en texto | `OpaqueIdSchema` | Códigos legibles (`SKU-0001`, `prod_123`), UUID con espacios o sin guiones |
| Dinero | Centavos como entero seguro con signo (±`Number.MAX_SAFE_INTEGER`) | `CentavosSchema` | Fracciones, `NaN`, `Infinity`, textos y valores fuera de rango |
| Conversión decimal | Texto decimal exacto a centavos, sin redondeo | `decimalStringToCentavos` | Más de dos decimales, formatos inválidos (`,` `1e2`, `+`/`-` solos) y desbordes |
| Fecha y hora | Milisegundos UTC desde la época, entero seguro dentro de ±`8_640_000_000_000_000` | `UtcEpochMsSchema` | Fracciones, textos y valores fuera de rango |
| Fecha de calendario | Texto `YYYY-MM-DD` con día real del calendario | `CalendarDateSchema` | Fechas imposibles, bisiestos inválidos, horas o formatos abreviados |

```ts
import {
  CalendarDateSchema,
  CentavosSchema,
  decimalStringToCentavos,
  OpaqueIdSchema,
  UtcEpochMsSchema,
} from "@mrconfetti-core/db/conventions";

OpaqueIdSchema.parse("550e8400-e29b-41d4-a716-446655440000");
CentavosSchema.parse(12345);
decimalStringToCentavos("123.45");
UtcEpochMsSchema.parse(1_700_000_000_000);
CalendarDateSchema.parse("2024-02-29");
```

`decimalStringToCentavos` acepta hasta dos decimales y lanza error ante entradas inválidas o fuera del rango seguro. La moneda confirmada por el negocio es el quetzal ([Compras y precios](06-compras-precios.md)); las convenciones no guardan un código de moneda.

## Imports públicos actuales

| Import | Archivo | Exporta |
| --- | --- | --- |
| `@mrconfetti-core/db` | `packages/db/src/index.ts` | `db`, base Drizzle sobre libSQL con el esquema |
| `@mrconfetti-core/db/database` | `packages/db/src/database.ts` | `Database`, `DatabaseTransaction`, `withWriteTransaction`, `ensureLocalDatabase`, `unwrapDatabaseError`, `databaseErrorText`, `isDatabaseConcurrencyConflict` y tipos de opciones |
| `@mrconfetti-core/db/conventions` | `packages/db/src/conventions.ts` | `OpaqueIdSchema`, `CentavosSchema`, `UtcEpochMsSchema`, `CalendarDateSchema`, `decimalStringToCentavos` |
| `@mrconfetti-core/db/tasks` | `packages/db/src/tasks.ts` | `Task`, `listTasks`, `createTask`, `setTaskCompleted`, `deleteTask` |
| `@mrconfetti-core/db/schema/task` | `packages/db/src/schema/task.ts` | `task` |
| `@mrconfetti-core/db/schema/auth` | `packages/db/src/schema/auth.ts` | `user`, `session`, `account`, `verification` y sus relaciones |
| `@mrconfetti-core/db/staff/schema` | `packages/db/src/staff/schema.ts` | Tablas Drizzle del personal que referencian `user` |
| `@mrconfetti-core/db/staff/lifecycle` | `packages/db/src/staff/lifecycle.ts` | `StaffLifecycleError`, `isStaffLifecycleError`, `bootstrapFirstAdministrator`, `getActiveVerifiedStaff`, `deactivateStaffMember`, `withStaffWriteTransaction` y constantes y tipos de roles y errores |
| `@mrconfetti-core/db/staff/invitations` | `packages/db/src/staff/invitations.ts` | `StaffInvitationError`, `isStaffInvitationError`, `createStaffInvitation`, `acceptStaffInvitation` y tipos de entrada y salida |
| `@mrconfetti-core/db/catalog/schema` | `packages/db/src/catalog/schema.ts` | Tablas Drizzle del catálogo |
| `@mrconfetti-core/db/catalog/catalog` | `packages/db/src/catalog/catalog.ts` | Funciones de dominio del catálogo que reciben la base Drizzle y usan `withWriteTransaction` |
| `@mrconfetti-core/db/inventory/schema` | `packages/db/src/inventory/schema.ts` | Tablas Drizzle del inventario |
| `@mrconfetti-core/db/inventory/inventory` | `packages/db/src/inventory/inventory.ts` | Funciones de dominio del inventario que reciben la base Drizzle y usan `withWriteTransaction` |
| `@mrconfetti-core/db/customers/schema` | `packages/db/src/customers/schema.ts` | Tablas Drizzle de clientes |
| `@mrconfetti-core/db/customers/customers` | `packages/db/src/customers/customers.ts` | Funciones de dominio de clientes que reciben la base Drizzle y usan `withWriteTransaction` |
| `@mrconfetti-core/db/orders/schema` | `packages/db/src/orders/schema.ts` | Tablas Drizzle de pedidos |
| `@mrconfetti-core/db/orders/orders` | `packages/db/src/orders/orders.ts` | Funciones de dominio de pedidos que reciben la base Drizzle y usan `withWriteTransaction`, más `OrderError` e `isOrderError` |

El índice `packages/db/src/schema/index.ts` existe pero no es un subpath público: `@mrconfetti-core/db/schema` no resuelve. Importá los archivos concretos. Las pruebas de `apps/tests` importan el módulo de convenciones por ruta relativa (`../../../packages/db/src/conventions`) porque ese proyecto no depende de `@mrconfetti-core/db`.

## Esquema del personal (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/migrations/0000_init.sql` | Migración inicial generada por `drizzle-kit generate` desde todos los esquemas (`auth`, `task`, `catalog`, `inventory`, `customers`, `staff`); crea tablas, restricciones e índices; no se aplicó a una base real. |
| `packages/db/src/migrations/0001_staff_triggers.sql` | Migración personalizada generada con `drizzle-kit generate --custom` que agrega los disparadores del personal con sus cuerpos copiados sin cambios; tampoco se aplicó a una base real. |
| `packages/db/src/staff/schema.ts` | Esquema Drizzle tipado de las tablas nuevas; referencia `user` existente y no modifica `auth` ni `task`. |

Tablas: `staff_bootstrap_history` (registro único e inmutable del primer alta, que exige cuenta verificada), `staff_invitation` y `staff_invitation_role`, `staff_membership` y `staff_membership_role`, `staff_audit_event`. Las referencias usan `ON DELETE RESTRICT`; las invitaciones vencen a las 24 horas, guardan solo el digest único y se aceptan con el correo verificado de destino. Reactivar un acceso inactivo exige atómicamente una invitación distinta aceptada después de la desactivación; no se permite cambiar procedencia ni invitación mientras sigue inactivo. El detalle de acceso está en [Acceso interno](10-acceso-interno.md).

## Esquema del catálogo (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/migrations/0000_init.sql` | Incluye las tablas, restricciones e índices del catálogo, con `archived_at` nullable y su `CHECK` en producto, variante y presentación; no se aplicó a una base real. |
| `packages/db/src/migrations/0003_flexible_variant_attributes.sql` | Migración del historial que crea `catalog_variant_attribute` y `catalog_variant_attribute_value`, recrea `catalog_variant` con `combination_key` y sin las columnas fijas `size`, `color`, `design` ni `material`, migra esos cuatro campos a atributos `Talla`, `Color`, `Diseño` y `Material` por producto con sus valores y conserva identificadores, claves foráneas, timestamps y marcas de archivo; tampoco se aplicó a una base real. |
| `packages/db/src/catalog/schema.ts` | Esquema Drizzle tipado de las tablas del catálogo. |
| `packages/db/src/catalog/catalog.ts` | Operaciones de dominio con validación Zod sobre Drizzle, escrituras por `withWriteTransaction` y lecturas consistentes con `db.batch`. |

Tablas: `catalog_product` (nombre descriptivo), `catalog_variant_attribute` (definición ordenada por producto con `position` y `normalized_name` único por producto; el nombre se recorta y los vacíos se rechazan), `catalog_variant_attribute_value` (una fila por variante y atributo con valor de texto libre recortado y no vacío; la ausencia de fila representa un atributo sin valor), `catalog_variant` (sin columnas fijas de variante; `combination_key` es un arreglo JSON canónico de pares `[attributeId, value]` único por producto) y `catalog_presentation` (empaque cerrado o unidades sueltas, unidades por presentación positivas y marca de venta solo completa). Los nombres de atributo son únicos por producto sin distinguir mayúsculas ni acentos; eliminar un atributo con valores se rechaza en el dominio y las referencias usan `ON DELETE RESTRICT`. Guarda precio de venta y costo en centavos como datos, sin fórmulas, redondeo, promociones ni flete; las lecturas de venta excluyen el costo y las de administración lo incluyen. `archived_at` es la marca propia nullable de cada registro (milisegundos UTC); el archivo efectivo de una variante o presentación es su marca propia o la de cualquier ancestro. El archivo del catálogo es reversible (desarchivar limpia solo la marca propia) y no borra datos; editar, cambiar precios, crear hijos o registrar movimientos de stock sobre un registro efectivamente archivado se rechaza, mientras las lecturas de stock siguen disponibles. No implementa formato de código interno, kits, ubicaciones ni conteos. La política general de borrado lógico, retención o histórico para el resto de los datos comerciales sigue pendiente.

## Esquema del inventario (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/migrations/0000_init.sql` | Incluye las tablas, restricciones e índices del inventario, con la clave de idempotencia única y las referencias restrictivas al catálogo y a los movimientos; no se aplicó a una base real. |
| `packages/db/src/migrations/0004_inventory_package_opening.sql` | Migración aditiva generada con `drizzle-kit generate` que crea `inventory_package_opening` con referencias restrictivas a `inventory_stock_movement`, unicidad por movimiento de origen y destino y `created_at`; no recrea el libro ni sus `CHECK` y no se aplicó a una base real. |
| `packages/db/src/inventory/schema.ts` | Esquema Drizzle tipado de las tablas del inventario. |
| `packages/db/src/inventory/inventory.ts` | Operaciones de dominio con validación Zod sobre Drizzle, escrituras por `withWriteTransaction` y lecturas consistentes con `db.batch`. |

Tablas: `inventory_stock_movement` (libro de movimientos de solo agregado con recepción, ajuste direccional con motivo obligatorio, reserva y liberación de reserva; una sola bodega), `inventory_movement_idempotency` (clave UUID única global asociada uno a uno con un movimiento) e `inventory_package_opening` (enlace de los dos movimientos de una apertura: `source_movement_id` y `target_movement_id` únicos con referencia restrictiva a `inventory_stock_movement`, y `created_at`). La clave se inserta en la misma transacción que el movimiento y la referencia usa `ON DELETE RESTRICT`; el libro no admite actualizaciones ni borrados desde el dominio. La validación de existencias impide reservar más que lo disponible, liberar más que lo reservado y ajustar por debajo de lo reservado; el alta y las transiciones de pedidos usan esos helpers dentro de su transacción. La migración `0002_orders.sql` agrega `order_id` nullable a `inventory_stock_movement` con referencia restrictiva a `sales_order` y su índice; la liberación manual está acotada a reservas manuales (`order_id` nulo) y los movimientos de pedidos se liberan sólo por su pedido. La migración `0004_inventory_package_opening.sql` es aditiva y no recrea `inventory_stock_movement` ni sus `CHECK`; la apertura de bolsas escribe en una sola transacción un ajuste de disminución en el origen y otro de aumento en el destino, ambos con motivo «Apertura de empaque», el actor de la sesión y el mismo instante que la fila de apertura, y guarda la clave de idempotencia contra el movimiento de origen. Los supuestos técnicos D1-D5 sobre origen, destino, cantidades, tabla e historial (`openingId` nullable en las entradas del historial) son supuestos técnicos, no reglas de negocio confirmadas ([P115](07-historial-preguntas.md#p115)). No implementa por sí mismo vencimiento de reservas (lo maneja el dominio de pedidos para pedidos manuales), disparadores de la tienda en línea, apertura automática, reempaque (incluidos los paquetes de 10), kits, ubicaciones ni conteos.

## Esquema de clientes (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/migrations/0000_init.sql` | Incluye las tablas, restricciones e índices de clientes, con archivo lógico reversible y referencias restrictivas; no se aplicó a una base real. |
| `packages/db/src/customers/schema.ts` | Esquema Drizzle tipado de las tablas de clientes. |
| `packages/db/src/customers/customers.ts` | Operaciones de dominio con validación Zod sobre Drizzle, escrituras por `withWriteTransaction` y lecturas consistentes con `db.batch`. |

Tablas: `customer` (tipo `individual` o `business`, nombre, teléfono opcional, identificación fiscal y archivo lógico) y `customer_delivery_address` (varias direcciones de entrega por cliente, con `departamento` y `municipio` como texto libre). La identificación fiscal es un NIT en texto recortado o `consumidor_final` sin NIT; no se valida el dígito verificador ni se impone unicidad sobre nombre, teléfono o NIT. Las referencias usan `ON DELETE RESTRICT`. Los clientes y direcciones se archivan con marca de tiempo en lugar de borrarse; el archivo es reversible —desarchivar limpia solo la marca propia ([P108](07-historial-preguntas.md#p108))— y es una decisión técnica, no una política de retención confirmada. Actualizar un cliente archivado, agregar o actualizar direcciones de un cliente archivado y desarchivar una dirección de un cliente archivado se rechazan con 409; archivar una dirección de un cliente archivado sigue permitido como limpieza idempotente. Las listas se limitan a un máximo de 100 filas y se ordenan por creación e identificador. No hay vínculo con cuentas de la tienda ni con `user`. Los datos obligatorios y la asociación de direcciones a invitados en la tienda en línea siguen pendientes; en pedidos manuales el invitado no crea fila de cliente.

## Esquema de pedidos (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/migrations/0002_orders.sql` | Migración generada con `drizzle-kit generate`, aditiva sobre `0000_init.sql` y `0001_staff_triggers.sql`: crea las tablas de pedidos y agrega `order_id` nullable con referencia restrictiva a `sales_order` y su índice a `inventory_stock_movement`; no se aplicó a una base real. |
| `packages/db/src/orders/schema.ts` | Esquema Drizzle tipado de las tablas de pedidos. |
| `packages/db/src/orders/orders.ts` | Funciones de dominio con validación Zod sobre Drizzle, escrituras por `withWriteTransaction` con serialización `queue` y lecturas consistentes con `db.batch`. |

Tablas: `order_settings` (fila única con el plazo de reserva en horas, entero de 1 a 720; su ausencia equivale a 24 horas por defecto), `sales_order` (estado, cliente registrado o invitado con nombre, teléfono, identificación fiscal y dirección copiados, total en centavos y plazo o tiempo restante según el estado), `sales_order_line` (presentación, posición, cantidad, precio unitario y total por línea leídos del catálogo al crear), `sales_order_event` (historial inmutable de transiciones con posición única por pedido, estado origen y destino, actor nullable, motivo e instante) y `sales_order_idempotency` (clave UUID global única asociada uno a uno con un pedido). Los checks atan vencimiento y tiempo restante al estado del pedido y validan montos enteros seguros; las referencias usan `ON DELETE RESTRICT`, incluido `order_id` en `inventory_stock_movement`. Los eventos de un pedido se agregan con `appendOrderEvent` en su siguiente posición, y las transiciones y el vencimiento se escriben con `applyOrderTransitionInTransaction`; el vencimiento automático recorre lotes en `expireOverdueOrders` y cada pedido corre en su propia transacción para que un fallo no detenga al resto.

Los movimientos creados por un pedido llevan el `order_id` del pedido al reservar y al liberar; los movimientos manuales lo dejan nulo. La liberación manual sólo puede liberar reservas manuales (`order_id` nulo) y responde `RELEASE_EXCEEDS_RESERVED` si intenta tocar unidades reservadas por un pedido; la liberación del pedido libera exactamente su reserva aunque la presentación se haya archivado después. Las respuestas públicas de stock y movimientos no cambian y no exponen `order_id`. El vencimiento se dispara cada 60 segundos desde el temporizador del servidor y también dentro de la creación de pedidos antes de calcular la disponibilidad de las presentaciones pedidas (sólo vence pedidos vencidos que retienen esas presentaciones); barrer dos veces no libera dos veces. La creación y las transiciones se serializan para que dos altas simultáneas por las últimas unidades resuelvan una sola. Cuando dos transiciones del mismo pedido se solapan, solo la primera aplicada tiene éxito y la otra responde 409 aunque fuera válida desde el estado nuevo; por ejemplo, una aprobación que se solapa con una cancelación de Administración. No implementa pedidos web, disparadores de la tienda en línea, pagos en línea, envíos, guías, cotizaciones, cola de preparación ni pantallas del Manager para pedidos.

## Mapeo a SQLite (estado actual)

| Concepto | Columna SQLite | Uso en los esquemas actuales |
| --- | --- | --- |
| Identificador opaco | `text` | `user.id`, `session.id`, `account.id`, `verification.id` (definidos por Better Auth) |
| Booleano | `integer` 0/1 | `task.completed` con `mode: "boolean"` |
| Fecha y hora | `integer` con milisegundos | `mode: "timestamp_ms"`, valor por defecto `cast(unixepoch('subsecond') * 1000 as integer)` |
| Número autoincremental | `integer primary key` | `task.id` |
| Referencia | clave foránea | `session.userId`, `account.userId` y `task.userId` con `onDelete: "cascade"` |
| Unicidad | restricción `unique` | `user.email`, `session.token`, `task` no tiene columnas únicas |

Los esquemas existentes son los de Better Auth y la tabla técnica `task`; los esquemas del personal, catálogo, inventario, clientes y pedidos agregan tablas de desarrollo, y solo el del personal referencia `user`. La convención de identificador opaco no se aplica todavía a `user.id` ni a `task.id`. La base `db` de `packages/db/src/index.ts` no configura `PRAGMA foreign_keys`; las escrituras de dominio verifican que esté activo antes de escribir y conviene revisarlo al habilitar la base real.

## Restricciones de integridad y transacciones

Convención implementada en `packages/db/src/database.ts`: las funciones de dominio reciben una `Database` de Drizzle; las escrituras pasan por `withWriteTransaction`, que exige una base local (`file`), verifica `PRAGMA foreign_keys = 1` dentro de la transacción, revierte si una escritura falla, controla la serialización (`reject` por defecto y `queue` en inventario) y mapea conflictos de concurrencia. Las lecturas que necesitan una instantánea consistente usan `db.batch` y nunca `db.transaction`, porque la transacción toma el bloqueo de escritura. Los fragmentos `sql` se usan solo para expresiones que el generador de Drizzle no puede expresar, como `json_each` o `PRAGMA`. El linter rechaza las importaciones de `@libsql/client` y `libsql` fuera de los archivos exentos (ver [Reglas de desarrollo](08-desarrollo.md#acceso-a-datos-con-drizzle)).

Comportamiento comprobado en SQLite aislado: las claves foráneas se activan por conexión con `PRAGMA foreign_keys = ON`, rechazan hijos huérfanos, `ON DELETE RESTRICT` bloquea el borrado de un padre referenciado, las restricciones `unique` y `check` rechazan filas inválidas y una transacción revierte todas las escrituras si una falla (`BEGIN` / `COMMIT` / `ROLLBACK`).

Ejemplo aislado con `node:sqlite` en `:memory:`. No es la conexión de la aplicación ni una prueba de producción:

```ts
import { DatabaseSync } from "node:sqlite";

const sqlite = new DatabaseSync(":memory:");
sqlite.exec("PRAGMA foreign_keys = ON");
sqlite.exec(`
  CREATE TABLE parent (id INTEGER PRIMARY KEY, code TEXT NOT NULL UNIQUE);
  CREATE TABLE child (
    id INTEGER PRIMARY KEY,
    parent_id INTEGER NOT NULL REFERENCES parent(id) ON DELETE RESTRICT
  );
`);
sqlite.exec("BEGIN");
try {
  sqlite.prepare("INSERT INTO parent (id, code) VALUES (?, ?)").run(1, "alpha");
  sqlite.prepare("INSERT INTO child (id, parent_id) VALUES (?, ?)").run(10, 1);
  sqlite.exec("COMMIT");
} catch (error) {
  sqlite.exec("ROLLBACK");
  throw error;
}
sqlite.close();
```

Reglas técnicas acordadas en el ejemplo:

- Una operación que escribe varias filas relacionadas corre dentro de una transacción explícita y revierte completa si una escritura falla.
- Las referencias entre tablas se declaran con clave foránea; el borrado en cascada solo existe hoy en las tablas de sesión, cuenta y tarea respecto de `user`.
- Cada conexión debe activar `PRAGMA foreign_keys = ON`; sin eso SQLite no aplica las claves foráneas.

## Límites y pendientes

| Tema | Estado |
| --- | --- |
| Producción | El ejemplo aislado en `:memory:` no demuestra el comportamiento de libSQL/Turso ni de una base real. |
| Migraciones | Existe un único historial generado con `drizzle-kit` en `packages/db/src/migrations/`: `0000_init.sql` cubre todos los esquemas, `0001_staff_triggers.sql` agrega los disparadores del personal, `0002_orders.sql` agrega las tablas de pedidos y `order_id` en `inventory_stock_movement`, `0003_flexible_variant_attributes.sql` crea los atributos y valores flexibles de variante, recrea `catalog_variant` con `combination_key` y migra los cuatro campos fijos con sus identificadores, claves foráneas, timestamps y marcas de archivo, y `0004_inventory_package_opening.sql` crea la tabla aditiva `inventory_package_opening` con referencias restrictivas a `inventory_stock_movement` y unicidad por movimiento de origen y destino, sin recrear el libro ni sus `CHECK`. Los cambios de esquema se generan con `bun run --cwd packages/db db:generate` y los triggers con `--custom`. No se aplicó ninguna migración a una base real ni se ejecutaron `db:push` o `db:migrate` contra una base configurada; solo se generó el historial y se migraron bases SQLite temporales en pruebas. Una base local creada antes sin este historial debe recrearse; si le falta `0002_orders.sql`, las rutas de pedidos fallan y el barrido de vencimientos registra un fallo cada minuto; si le falta `0003_flexible_variant_attributes.sql`, conserva el modelo fijo de variantes; si le falta `0004_inventory_package_opening.sql`, no tiene la tabla de aperturas y falla la ruta de apertura. |
| Políticas comerciales | La persistencia de catálogo, inventario, clientes y pedidos está implementada sobre Drizzle y el historial de migraciones de desarrollo; compras, precios y ventas siguen pendientes; estas convenciones no fijan reglas de negocio. |
| Concurrencia de archivo local | **Límite preexistente de `@libsql/client` 0.18.0 / `libsql` 0.5.29, no introducido por pedidos:** con dos o más clientes sobre un mismo archivo SQLite, un `BEGIN IMMEDIATE` fallido deja una sentencia sin finalizar hasta la recolección de basura y puede bloquear confirmaciones posteriores; en Bun la demora observada fue de aproximadamente 0,3 a 1,5 s. Se reproduce en `bd00c33` sin pedidos y tanto en Node como en Bun. Con un solo cliente, como corre el servidor, no se observaron fallos en 5 rondas de 430 operaciones solapadas. No se corrigió en este trabajo; afectaría a cualquier despliegue con más de un proceso o cliente escribiendo sobre el mismo archivo y debe resolverse antes de ejecutar uno. |
| Redondeo | **Pendiente.** `decimalStringToCentavos` no redondea: rechaza más de dos decimales. Las fórmulas y el redondeo de precios siguen abiertos ([Compras y precios](06-compras-precios.md)). |
| Zona horaria | **Pendiente.** Se guardan instantes UTC y fechas de calendario sin zona; el vencimiento de pedidos usa milisegundos UTC; no hay regla confirmada sobre la zona horaria de negocio (cortes diarios, horarios de atención ni plazos en calendario). |
| Reglas de borrado | **Pendiente en general.** El catálogo y los clientes y direcciones tienen archivo reversible que no borra datos ([P107](07-historial-preguntas.md#p107), [P108](07-historial-preguntas.md#p108)); no hay política confirmada de borrado lógico, retención o histórico para el resto de los datos comerciales. Los esquemas Drizzle declaran `ON DELETE RESTRICT` en las referencias entre tablas de dominio. |

## Pruebas que sostienen estas reglas

| Archivo | Cubre |
| --- | --- |
| `apps/tests/unit/persistence-conventions.test.ts` | Identificadores, centavos, conversión decimal, epoch en milisegundos y fechas de calendario, con casos válidos e inválidos |
| `apps/tests/integration/persistence-integrity.test.ts` | Claves foráneas explícitas, hijos huérfanos, `RESTRICT`, `unique`, `check`, reversión y confirmación de transacciones en SQLite `:memory:` |
| `apps/tests/integration/drizzle-migrations.test.ts` | Historial Drizzle en SQLite temporal: migración de base vacía desde `packages/db/src/migrations/`, segunda aplicación sin cambios, tablas (incluida `inventory_package_opening`), índices (incluidos los de atributos de variante) y disparadores del personal |
| `apps/tests/integration/staff-schema.test.ts` | Historial Drizzle del personal en SQLite temporal: restricciones, historial bootstrap inmutable con cuenta verificada, invitaciones de 24 horas, reactivación con invitación nueva aceptada tras la baja, roles y auditoría sin tokens |
| `apps/tests/integration/catalog-schema.test.ts` | Restricciones del catálogo en SQLite temporal: `check` de atributos y valores, unicidad de nombre de atributo por producto y de combinación de variante, claves foráneas `RESTRICT`, marcas de archivo y paridad/backfill de la migración `0003_flexible_variant_attributes.sql` desde el modelo fijo |
| `apps/tests/integration/catalog-products.test.ts` | Dominio del catálogo sobre SQLite temporal: productos, atributos flexibles, variantes, presentaciones, precio y costo, proyecciones sin costo para ventas, validación Zod y duplicados |
| `apps/tests/integration/catalog-attributes.test.ts` | Dominio de atributos flexibles: atributos ordenados por producto, alta, renombrado y eliminación con rechazo por valores, valores opcionales y limpieza con `null`, combinación única, guardas de archivo y búsqueda por nombre o valores de la misma variante |
| `apps/tests/integration/catalog-archive.test.ts` | API de archivo y desarchivo del catálogo sobre SQLite temporal: marca propia frente a archivo efectivo, ocultamiento por defecto y rechazos 409 de edición, precios, atributos y altas hijas sobre registros archivados |
| `apps/tests/integration/inventory-schema.test.ts` | Restricciones del inventario en SQLite temporal: `check`, clave de idempotencia única y claves foráneas `RESTRICT` |
| `apps/tests/integration/inventory-movements.test.ts` | Dominio del inventario sobre SQLite temporal: libro de movimientos, existencias derivadas, invariantes, idempotencia por clave y reintentos concurrentes |
| `apps/tests/integration/inventory-openings.test.ts` | Apertura de bolsas sobre SQLite temporal y API: ejemplo de dos bolsas con `openingId` compartido en ambos historiales, orígenes y destinos inválidos, archivo, reservas, reintentos idempotentes y conflictos cruzados con movimientos, concurrencia por la última bolsa y validación de ruta |
| `apps/tests/integration/inventory-history.test.ts` | Historial de movimientos por API: campos públicos con `openingId` nullable, paginación estable, lectura de archivados y ausencia de datos del personal o de idempotencia |
| `apps/tests/integration/inventory-attributes.test.ts` | Inventario con atributos de variante dinámicos: proyección ordenada por presentación y variante, y búsqueda sin distinguir mayúsculas ni acentos por nombre del producto o valores de atributos de la misma variante |
| `apps/tests/integration/customers-schema.test.ts` | Restricciones de clientes en SQLite temporal: `check`, reglas de NIT o consumidor final, referencias `RESTRICT` y ausencia de unicidad no confirmada |
| `apps/tests/integration/customers-records.test.ts` | Dominio de clientes sobre SQLite temporal: personas y empresas, consumidor final y NIT, varias direcciones, archivo reversible, rechazo de ediciones y desarchivos sobre clientes archivados, búsqueda acotada por nombre, teléfono o NIT, validación Zod y límites |
| `apps/tests/unit/catalog-contract.test.ts` | Contratos de catálogo: atributos de variante flexibles, creación atómica, rutas de atributos, validación y paridad del documento OpenAPI compartido |
| `apps/tests/unit/inventory-contract.test.ts` | Contratos de inventario: respuesta de stock con atributos dinámicos, apertura de bolsas, `openingId` en el historial y paridad del documento OpenAPI compartido |
| `apps/tests/unit/orders-contract.test.ts` | Contratos de pedidos: cuerpo, motivos, ajustes, consulta de listado, clave de idempotencia, capacidades y paridad del documento OpenAPI compartido |
| `apps/tests/integration/orders-schema.test.ts` | Restricciones de pedidos en SQLite temporal: checks por estado, líneas, eventos, idempotencia, ajustes y referencias restrictivas |
| `apps/tests/integration/orders-create.test.ts` | Dominio de alta sobre SQLite temporal: cliente registrado e invitado, precio de catálogo, reserva, eventos, idempotencia, concurrencia por las últimas unidades, plazo por defecto y cambios solo para pedidos nuevos, listado con filtros y cursor, y orden de eventos |
| `apps/tests/integration/orders-transitions.test.ts` | Dominio de transiciones: vencimiento exacto, rechazo de transiciones vencidas, barrido doble sin doble liberación, pausa y reanudación en revisión, confirmación con reserva, cancelación por estado y permiso, liberación con presentación archivada, barrido tolerante a fallos y concurrencia en transiciones |
| `apps/tests/integration/orders-api.test.ts` | Rutas de pedidos: 401 y 403, límites por perfil, alta idempotente, ciclo completo con stock, filtros, listado, ajustes y mapeo de errores sin datos del cliente |
| `apps/tests/integration/orders-timer.test.ts` | Temporizador de barrido: arranque, cada 60 s, sin solapamiento, tolerancia a fallos sin datos del cliente, reemplazo de temporizador y no iniciar desde `createApp` |
| `apps/tests/integration/inventory-orders-link.test.ts` | Vínculo pedidos-inventario: liberación manual acotada a reservas manuales (`RELEASE_EXCEEDS_RESERVED`), `order_id` en movimientos de pedido y respuestas manuales sin `orderId` |

Las pruebas construyen sus bases SQLite temporales con el migrador de Drizzle a partir de `packages/db/src/migrations/`, sin leer archivos `.sql` por módulo ni repetir DDL. La prueba de paridad del catálogo migra una base temporal hasta `0002_orders.sql`, inserta el modelo fijo, aplica `0003_flexible_variant_attributes.sql` y compara el esquema resultante con una base nueva. Los ayudantes de pedidos viven en `apps/tests/integration/helpers/orders.ts` y `apps/tests/integration/helpers/orders-app.ts`.

Se ejecutan con `bun run --cwd apps/tests test` (Vitest).

## Referencias

- [Arquitectura de referencia](04-arquitectura.md)
- [Compras y precios](06-compras-precios.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
