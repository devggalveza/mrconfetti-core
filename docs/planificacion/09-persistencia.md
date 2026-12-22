# Persistencia: modelo y convenciones

**Estado: preparación técnica.** Ya están definidas y probadas las convenciones de valores y las reglas técnicas de integridad en SQLite. El acceso interno del personal, el catálogo, el inventario y los clientes suman esquemas Drizzle y migraciones SQL de desarrollo aislados en `packages/db/src/staff/`, `packages/db/src/catalog/`, `packages/db/src/inventory/` y `packages/db/src/customers/`, sin historial de migraciones aplicado, ni base de datos real. Pedidos, compras, precios y ventas siguen sin tablas. Este documento describe lo implementado; no es una política de negocio.

## Camino rápido

1. Importá los esquemas de valores desde `@mrconfetti-core/db/conventions`.
2. Usá `@mrconfetti-core/db` solo si el entorno está configurado; importarlo valida `DATABASE_URL` y el resto del entorno del servidor.
3. Para los esquemas Drizzle existentes importá los archivos concretos (`@mrconfetti-core/db/schema/task`, `@mrconfetti-core/db/schema/auth`), el esquema aislado del personal desde `@mrconfetti-core/db/staff/schema`, el del catálogo desde `@mrconfetti-core/db/catalog/schema`, el del inventario desde `@mrconfetti-core/db/inventory/schema` y el de clientes desde `@mrconfetti-core/db/customers/schema`.
4. Comprobá el comportamiento con las pruebas de `apps/tests` (ver [Pruebas que sostienen estas reglas](#pruebas-que-sostienen-estas-reglas)).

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
| `@mrconfetti-core/db` | `packages/db/src/index.ts` | `db`, cliente Drizzle con libsql y esquema |
| `@mrconfetti-core/db/conventions` | `packages/db/src/conventions.ts` | `OpaqueIdSchema`, `CentavosSchema`, `UtcEpochMsSchema`, `CalendarDateSchema`, `decimalStringToCentavos` |
| `@mrconfetti-core/db/tasks` | `packages/db/src/tasks.ts` | `Task`, `listTasks`, `createTask`, `setTaskCompleted`, `deleteTask` |
| `@mrconfetti-core/db/schema/task` | `packages/db/src/schema/task.ts` | `task` |
| `@mrconfetti-core/db/schema/auth` | `packages/db/src/schema/auth.ts` | `user`, `session`, `account`, `verification` y sus relaciones |
| `@mrconfetti-core/db/staff/schema` | `packages/db/src/staff/schema.ts` | Tablas Drizzle aisladas del personal que referencian `user` |
| `@mrconfetti-core/db/catalog/schema` | `packages/db/src/catalog/schema.ts` | Tablas Drizzle aisladas del catálogo |
| `@mrconfetti-core/db/catalog/catalog` | `packages/db/src/catalog/catalog.ts` | Funciones de dominio del catálogo con cliente libsql explícito |
| `@mrconfetti-core/db/inventory/schema` | `packages/db/src/inventory/schema.ts` | Tablas Drizzle aisladas del inventario |
| `@mrconfetti-core/db/inventory/inventory` | `packages/db/src/inventory/inventory.ts` | Funciones de dominio del inventario con cliente libsql explícito |
| `@mrconfetti-core/db/customers/schema` | `packages/db/src/customers/schema.ts` | Tablas Drizzle aisladas de clientes |
| `@mrconfetti-core/db/customers/customers` | `packages/db/src/customers/customers.ts` | Funciones de dominio de clientes con cliente libsql explícito |

El índice `packages/db/src/schema/index.ts` existe pero no es un subpath público: `@mrconfetti-core/db/schema` no resuelve. Importá los archivos concretos. Las pruebas de `apps/tests` importan el módulo de convenciones por ruta relativa (`../../../packages/db/src/conventions`) porque ese proyecto no depende de `@mrconfetti-core/db`.

## Esquema aislado del personal (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/staff/001-staff.sql` | Migración SQL aditiva e idempotente para SQLite/libSQL de desarrollo; no es historial Drizzle ni se aplicó a una base real. |
| `packages/db/src/staff/schema.ts` | Esquema Drizzle tipado de las tablas nuevas; referencia `user` existente y no modifica `auth` ni `task`. |

Tablas: `staff_bootstrap_history` (registro único e inmutable del primer alta, que exige cuenta verificada), `staff_invitation` y `staff_invitation_role`, `staff_membership` y `staff_membership_role`, `staff_audit_event`. Las referencias usan `ON DELETE RESTRICT`; las invitaciones vencen a las 24 horas, guardan solo el digest único y se aceptan con el correo verificado de destino. Reactivar un acceso inactivo exige atómicamente una invitación distinta aceptada después de la desactivación; no se permite cambiar procedencia ni invitación mientras sigue inactivo. El detalle de acceso está en [Acceso interno](10-acceso-interno.md).

## Esquema aislado del catálogo (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/catalog/001-catalog.sql` | Migración SQL aditiva e idempotente para SQLite/libSQL de desarrollo; no es historial Drizzle ni se aplicó a una base real. |
| `packages/db/src/catalog/002-catalog-archive.sql` | Migración SQL aditiva e idempotente que agrega `archived_at` nullable con `CHECK` a producto, variante y presentación; se aplica después de `001-catalog.sql` y tampoco se aplicó a una base real. |
| `packages/db/src/catalog/schema.ts` | Esquema Drizzle tipado de las tablas del catálogo. |
| `packages/db/src/catalog/catalog.ts` | Operaciones de dominio con validación Zod, transacciones explícitas, `PRAGMA foreign_keys` y códigos de error tipados. |

Tablas: `catalog_product` (nombre descriptivo), `catalog_variant` (tamaño, color, diseño y material opcionales, con combinación única por producto) y `catalog_presentation` (empaque cerrado o unidades sueltas, unidades por presentación positivas y marca de venta solo completa). Las referencias usan `ON DELETE RESTRICT`. Guarda precio de venta y costo en centavos como datos, sin fórmulas, redondeo, promociones ni flete; las lecturas de venta excluyen el costo y las de administración lo incluyen. `archived_at` es la marca propia nullable de cada registro (milisegundos UTC); el archivo efectivo de una variante o presentación es su marca propia o la de cualquier ancestro. El archivo del catálogo es reversible (desarchivar limpia solo la marca propia) y no borra datos; editar, cambiar precios, crear hijos o registrar movimientos de stock sobre un registro efectivamente archivado se rechaza, mientras las lecturas de stock siguen disponibles. No implementa formato de código interno, kits, apertura de bolsas, ubicaciones ni conteos. La política general de borrado lógico, retención o histórico para el resto de los datos comerciales sigue pendiente.

## Esquema aislado del inventario (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/inventory/001-inventory.sql` | Migración SQL aditiva e idempotente para SQLite/libSQL de desarrollo; no es historial Drizzle ni se aplicó a una base real. |
| `packages/db/src/inventory/002-movement-idempotency.sql` | Migración SQL aditiva e idempotente para la clave de idempotencia de movimientos; se aplica después de `001-inventory.sql`. |
| `packages/db/src/inventory/schema.ts` | Esquema Drizzle tipado de las tablas del inventario. |
| `packages/db/src/inventory/inventory.ts` | Operaciones de dominio con validación Zod, transacciones explícitas, `PRAGMA foreign_keys` y códigos de error tipados. |

Tablas: `inventory_stock_movement` (libro de movimientos de solo agregado con recepción, ajuste direccional con motivo obligatorio, reserva y liberación de reserva; una sola bodega) y `inventory_movement_idempotency` (clave UUID única global asociada uno a uno con un movimiento). La clave se inserta en la misma transacción que el movimiento y la referencia usa `ON DELETE RESTRICT`; el libro no admite actualizaciones ni borrados desde el dominio. La validación de existencias impide reservar más que lo disponible, liberar más que lo reservado y ajustar por debajo de lo reservado. No implementa vencimiento de reservas, disparadores de la tienda en línea, apertura de bolsas, kits, ubicaciones ni conteos.

## Esquema aislado de clientes (desarrollo)

| Archivo | Rol |
| --- | --- |
| `packages/db/src/customers/001-customers.sql` | Migración SQL aditiva e idempotente para SQLite/libSQL de desarrollo; no es historial Drizzle ni se aplicó a una base real. |
| `packages/db/src/customers/schema.ts` | Esquema Drizzle tipado de las tablas de clientes. |
| `packages/db/src/customers/customers.ts` | Operaciones de dominio con validación Zod, transacciones explícitas, `PRAGMA foreign_keys` y códigos de error tipados. |

Tablas: `customer` (tipo `individual` o `business`, nombre, teléfono opcional, identificación fiscal y archivo lógico) y `customer_delivery_address` (varias direcciones de entrega por cliente, con `departamento` y `municipio` como texto libre). La identificación fiscal es un NIT en texto recortado o `consumidor_final` sin NIT; no se valida el dígito verificador ni se impone unicidad sobre nombre, teléfono o NIT. Las referencias usan `ON DELETE RESTRICT`. Los clientes y direcciones se archivan con marca de tiempo en lugar de borrarse; el archivo es reversible —desarchivar limpia solo la marca propia ([P108](07-historial-preguntas.md#p108))— y es una decisión técnica, no una política de retención confirmada. Actualizar un cliente archivado, agregar o actualizar direcciones de un cliente archivado y desarchivar una dirección de un cliente archivado se rechazan con 409; archivar una dirección de un cliente archivado sigue permitido como limpieza idempotente. Las listas se limitan a un máximo de 100 filas y se ordenan por creación e identificador. No hay vínculo con cuentas de la tienda ni con `user`. Los datos obligatorios y la asociación de direcciones a invitados siguen pendientes.

## Mapeo a SQLite (estado actual)

| Concepto | Columna SQLite | Uso en los esquemas actuales |
| --- | --- | --- |
| Identificador opaco | `text` | `user.id`, `session.id`, `account.id`, `verification.id` (definidos por Better Auth) |
| Booleano | `integer` 0/1 | `task.completed` con `mode: "boolean"` |
| Fecha y hora | `integer` con milisegundos | `mode: "timestamp_ms"`, valor por defecto `cast(unixepoch('subsecond') * 1000 as integer)` |
| Número autoincremental | `integer primary key` | `task.id` |
| Referencia | clave foránea | `session.userId`, `account.userId` y `task.userId` con `onDelete: "cascade"` |
| Unicidad | restricción `unique` | `user.email`, `session.token`, `task` no tiene columnas únicas |

Los esquemas existentes son los de Better Auth y la tabla técnica `task`; los esquemas aislados del personal y del catálogo agregan tablas de desarrollo, el primero referenciando `user` y el segundo sin referencias a `auth`. La convención de identificador opaco no se aplica todavía a `user.id` ni a `task.id`. El cliente `db` de `packages/db/src/index.ts` tampoco configura `PRAGMA foreign_keys`; verificarlo al habilitar la base real.

## Restricciones de integridad y transacciones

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
| Producción | El ejemplo aislado en `:memory:` no demuestra el comportamiento del cliente libsql/Turso ni de una base real. |
| Migraciones | No hay historial de migraciones aplicado ni se ejecutaron `db:generate`, `db:push` o `db:migrate`. Existen migraciones SQL de desarrollo aisladas del personal en `packages/db/src/staff/001-staff.sql`, del catálogo en `packages/db/src/catalog/001-catalog.sql` y `packages/db/src/catalog/002-catalog-archive.sql`, del inventario en `packages/db/src/inventory/001-inventory.sql` y `packages/db/src/inventory/002-movement-idempotency.sql`, y de clientes en `packages/db/src/customers/001-customers.sql`, no aplicadas a una base real. |
| Políticas comerciales | La persistencia de catálogo, inventario y clientes está implementada como desarrollo aislado; pedidos, compras, precios y ventas siguen pendientes; estas convenciones no fijan reglas de negocio. |
| Redondeo | **Pendiente.** `decimalStringToCentavos` no redondea: rechaza más de dos decimales. Las fórmulas y el redondeo de precios siguen abiertos ([Compras y precios](06-compras-precios.md)). |
| Zona horaria | **Pendiente.** Se guardan instantes UTC y fechas de calendario sin zona; no hay regla confirmada sobre la zona horaria de negocio (vencimientos, cortes diarios ni reservas). |
| Reglas de borrado | **Pendiente en general.** El catálogo y los clientes y direcciones tienen archivo reversible que no borra datos ([P107](07-historial-preguntas.md#p107), [P108](07-historial-preguntas.md#p108)); no hay política confirmada de borrado lógico, retención o histórico para el resto de los datos comerciales. `ON DELETE RESTRICT` es solo el comportamiento del ejemplo aislado. |

## Pruebas que sostienen estas reglas

| Archivo | Cubre |
| --- | --- |
| `apps/tests/unit/persistence-conventions.test.ts` | Identificadores, centavos, conversión decimal, epoch en milisegundos y fechas de calendario, con casos válidos e inválidos |
| `apps/tests/integration/persistence-integrity.test.ts` | Claves foráneas explícitas, hijos huérfanos, `RESTRICT`, `unique`, `check`, reversión y confirmación de transacciones en SQLite `:memory:` |
| `apps/tests/integration/staff-schema.test.ts` | Migración aislada del personal: preservación, paridad Drizzle/SQL, historial bootstrap inmutable con cuenta verificada, invitaciones de 24 horas, reactivación con invitación nueva aceptada tras la baja, roles y auditoría sin tokens en SQLite `:memory:` |
| `apps/tests/integration/catalog-schema.test.ts` | Migración aislada del catálogo: preservación, paridad Drizzle/SQL de `001-catalog.sql` y `002-catalog-archive.sql`, restricciones `check`, combinación única de variantes y claves foráneas `RESTRICT` en SQLite `:memory:` |
| `apps/tests/integration/catalog-products.test.ts` | Dominio del catálogo sobre SQLite temporal: productos, variantes, presentaciones, precio y costo, proyecciones sin costo para ventas, validación Zod y duplicados |
| `apps/tests/integration/catalog-archive.test.ts` | API de archivo y desarchivo del catálogo sobre SQLite temporal: marca propia frente a archivo efectivo, ocultamiento por defecto y rechazos 409 de edición, precios y altas hijas sobre registros archivados |
| `apps/tests/integration/inventory-schema.test.ts` | Migración aislada del inventario: preservación, paridad Drizzle/SQL, restricciones `check`, clave de idempotencia única y claves foráneas `RESTRICT` en SQLite `:memory:` |
| `apps/tests/integration/inventory-movements.test.ts` | Dominio del inventario sobre SQLite temporal: libro de movimientos, existencias derivadas, invariantes, idempotencia por clave y reintentos concurrentes |
| `apps/tests/integration/customers-schema.test.ts` | Migración aislada de clientes: preservación, paridad Drizzle/SQL, `check`, reglas de NIT o consumidor final, referencias `RESTRICT` y ausencia de unicidad no confirmada en SQLite `:memory:` |
| `apps/tests/integration/customers-records.test.ts` | Dominio de clientes sobre SQLite temporal: personas y empresas, consumidor final y NIT, varias direcciones, archivo reversible, rechazo de ediciones y desarchivos sobre clientes archivados, búsqueda acotada por nombre, teléfono o NIT, validación Zod y límites |

Se ejecutan con `bun run --cwd apps/tests test` (Vitest).

## Referencias

- [Arquitectura de referencia](04-arquitectura.md)
- [Compras y precios](06-compras-precios.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
