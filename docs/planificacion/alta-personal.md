# Alta local del primer administrador y ciclo de vida del personal

**Estado: base técnica local, sin datos reales.** El primer administrador verificado se crea una sola vez con un comando local de Bun sobre un archivo SQLite de desarrollo existente. La API transaccional de `packages/db/src/staff/lifecycle.ts` resuelve la consulta de personal activo verificado y la baja administrativa con auditoría atómica. No hay endpoint público, no se editan perfiles ni se reactiva directamente: los cambios de perfiles y la reactivación pasan por una invitación nueva de T4. Esta base no demuestra ni reemplaza protección de producción. Ninguna migración se aplicó a una base real.

## Camino rápido

1. Usá solo un archivo SQLite local sintético y descartable, ya existente, creado con el historial de migraciones de `packages/db/src/migrations/`, que incluye las tablas `user` y `staff_*`. Una base local creada antes sin este historial debe recrearse.
2. Elegí el ID exacto de una cuenta con `email_verified = 1`; el comando no busca por correo ni normaliza el ID.
3. Consultá la ayuda: `bun run packages/db/src/staff/bootstrap.ts --help`.
4. Ejecutá el alta única con ruta y usuario explícitos: `bun run packages/db/src/staff/bootstrap.ts --db <archivo-sqlite-local-existente> --user-id <id-exacto-verificado>`.
5. Verificá el resultado y no repitas el comando: si el historial de primer alta ya existe, falla cerrado con `ALREADY_BOOTSTRAPPED`.

## Detalles

| Tema | Decisión técnica |
| --- | --- |
| Comando local | `runStaffBootstrapCli` es una CLI local de Bun sin endpoint público. Exige `--db` y `--user-id`, sin valores por defecto ni lecturas de entorno; `--help` o `-h` muestra el uso. |
| Base permitida | Solo acepta una ruta de archivo regular existente y con cabecera SQLite; rechaza URLs, esquemas remotos, `:memory:`, rutas de red, directorios, enlaces simbólicos, archivos inexistentes y archivos no SQLite. |
| Cuenta única | La cuenta debe existir por ID exacto y tener el correo verificado. El alta inserta historial inmutable, membresía activa con procedencia `bootstrap`, rol `administration` y auditoría `staff.bootstrap` en una sola transacción. |
| Datos reales | El comando y las pruebas usan solo archivos sintéticos descartables; nunca deben ejecutarse contra datos reales o de producción. |
| Consulta | `getActiveVerifiedStaff(db, userId)` devuelve `null` si el ID está vacío, el usuario no está verificado, la membresía no está activa o no hay roles válidos. Si corresponde, devuelve roles ordenados, `provenance` e `invitationId` para T5. |
| Baja administrativa | `deactivateStaffMember(db, input)` exige un actor con membresía activa, correo verificado y rol `administration`. Falla con `TARGET_NOT_FOUND` o `TARGET_NOT_ACTIVE` si el objetivo no existe o ya está inactivo; conserva procedencia, invitación y roles, y registra `staff.deactivated` en la misma transacción. |
| Último administrador | Si el objetivo es un administrador activo verificado y no queda otro distinto, falla con `LAST_VERIFIED_ADMINISTRATOR` sin cambios ni auditoría. Un administrador no verificado no cuenta como respaldo verificado ni bloquea una baja segura. |
| Perfiles y reactivación (S7) | Esta API no modifica roles ni reactiva membresías. Cambiar perfiles o reactivar una cuenta requiere una invitación nueva aceptada por la misma cuenta; el flujo corresponde a T4 y el esquema ya lo exige. |
| Auditoría | Cada alta o baja inserta un evento sin tokens, secretos, contraseñas ni datos crudos; si la auditoría falla, se revierte toda la operación. |
| Transacción y T4 | `withStaffWriteTransaction(db, work)` delega en `withWriteTransaction` de `packages/db/src/database.ts`: usa una transacción de escritura de Drizzle, rechaza bases que no sean un archivo local antes de emitir sentencias, verifica `PRAGMA foreign_keys = 1` sin cambiar su valor, revierte si una escritura falla y mapea conflictos de bloqueo o solapamiento al mismo cliente a `CONCURRENCY_CONFLICT`. T4 reutiliza este helper para invitaciones y membresías aceptadas. |
| Errores estables | `StaffLifecycleError` expone solo `code` y mensaje genérico: `INVALID_INPUT`, `INVALID_DATABASE_PATH`, `USER_NOT_FOUND`, `USER_NOT_VERIFIED`, `ALREADY_BOOTSTRAPPED`, `ACTOR_NOT_AUTHORIZED`, `TARGET_NOT_FOUND`, `TARGET_NOT_ACTIVE`, `LAST_VERIFIED_ADMINISTRATOR`, `FOREIGN_KEYS_DISABLED`, `CONCURRENCY_CONFLICT` y `PERSISTENCE_FAILED`. |
| Esquema | El esquema del personal vive en `packages/db/src/staff/schema.ts` y sus disparadores en `packages/db/src/migrations/0001_staff_triggers.sql`, generada con `drizzle-kit generate --custom`; las reglas de invitación y reactivación siguen en los disparadores existentes. |

## Verificación local

Las pruebas de `apps/tests/integration/staff-lifecycle.test.ts` y `apps/tests/integration/staff-bootstrap-cli.test.ts` usan archivos libSQL descartables con datos sintéticos y cubren alta única, cuenta no verificada, ID no exacto, consulta activa verificada, baja administrativa, último administrador, auditoría revertida, claves foráneas, bloqueo, aislamiento de transacciones, rechazo de bases no locales y CLI local.

- [ ] El archivo usado por el CLI es local, existente, sintético y descartable.
- [ ] El ID elegido es exacto y pertenece a una cuenta verificada.
- [ ] No se ejecutó contra datos reales ni se expuso un endpoint.
- [ ] Se consultaron la ayuda del CLI y los códigos de error antes de operar.
- [ ] El archivo sintético quedó fuera de uso al terminar.

## Referencias

- [Acceso interno del personal](10-acceso-interno.md)
- [Persistencia: modelo y convenciones](09-persistencia.md)
- [Buzón local de verificación](buzon-local.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
