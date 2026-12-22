# Invitaciones del personal (S2, S5, S6, S7)

**Estado: base técnica local con rutas HTTP y página conectada, sin datos reales.** El servicio de invitaciones vive en `packages/db/src/staff/invitations.ts` sobre el esquema existente (`packages/db/src/staff/schema.ts` y el historial de migraciones en `packages/db/src/migrations/`) y reutiliza la transacción de escritura y la guarda de archivo local de `lifecycle.ts`. Las rutas `POST /api/staff/invitations` y `POST /api/staff/invitations/accept` viven en `apps/server/src/modules/staff/index.ts` y la página mínima del Manager consume la aceptación real. No hay envío de correo real ni cambios de esquema o del contrato de ciclo de vida. Ninguna migración se aplicó a una base real; una base local creada antes sin este historial debe recrearse.

## Camino rápido

1. Creá una invitación con `createStaffInvitation(client, { actorUserId, email, roles, now })` o con `POST /api/staff/invitations` usando una sesión con membresía activa, correo verificado y rol `administration`.
2. Entregá el enlace con el token devuelto por un canal privado; el token se muestra una sola vez en el fragmento `#token=` y no se guarda en claro.
3. La persona iniciá sesión con una cuenta existente y verificada cuyo correo coincida con el destino y acepta con `acceptStaffInvitation(client, { token, userId, now })` o con `POST /api/staff/invitations/accept`.
4. Verificá el resultado con `getActiveVerifiedStaff(client, userId)` y consultá la auditoría local.

## Detalles

| Tema | Decisión técnica |
| --- | --- |
| Creación | `createStaffInvitation` exige un actor activo, verificado y con rol `administration`; correo normalizado a minúsculas y sin espacios; entre una y tres funciones válidas sin repetir; y un instante entero no negativo. |
| Token | Se generan 32 bytes aleatorios con `node:crypto` y se devuelve una sola vez como token base64url de 43 caracteres. Solo se persiste el digest SHA-256 en hexadecimal en `staff_invitation.token_digest`. |
| Vigencia | `expiresAt` se fija en `createdAt + 86_400_000` milisegundos. La aceptación se rechaza si `now >= expiresAt`; un instante anterior al vencimiento por un milisegundo todavía se acepta. |
| Aceptación | `acceptStaffInvitation` busca por digest, rechaza invitaciones desconocidas, vencidas, ya decididas o revocadas, exige una cuenta existente con correo verificado equivalente sin distinguir mayúsculas ni espacios y crea la membresía activa con exactamente los roles invitados. |
| Reactivación | Si la membresía está inactiva, solo se reactiva cuando la invitación fue creada estrictamente después de la baja registrada en `updated_at`; los roles se reemplazan por el conjunto exacto de la invitación nueva; el servicio relee los roles guardados y revierte con `PERSISTENCE_FAILED` si no coinciden exactamente. Si la membresía ya está activa, la invitación no se aplica ni se consume. |
| Uso único | La actualización de aceptación exige que la invitación siga pendiente dentro de la misma transacción de escritura, de modo que dos aceptaciones concurrentes producen una sola membresía. |
| Auditoría | La creación registra `staff.invitation.created` y la aceptación registra `staff.invitation.accepted` en la misma transacción, sin tokens, digests ni secretos en los detalles. |
| Errores | `StaffInvitationError` extiende `StaffLifecycleError` y conserva los códigos existentes (`INVALID_INPUT`, `ACTOR_NOT_AUTHORIZED`, `USER_NOT_FOUND`, `USER_NOT_VERIFIED`, `FOREIGN_KEYS_DISABLED`, `CONCURRENCY_CONFLICT`, `PERSISTENCE_FAILED`) y agrega solo `INVITATION_NOT_FOUND`, `INVITATION_EXPIRED`, `INVITATION_ALREADY_USED`, `EMAIL_MISMATCH` e `INVITATION_NOT_APPLICABLE`. |
| Revocación | No se implementa todavía: la operación de revocación permanece pendiente en [Acceso interno](10-acceso-interno.md) y el servicio solo rechaza invitaciones con `revoked_at` presente. |
| Seguridad | El token crudo nunca se guarda, registra ni devuelve en errores; el actor de creación siempre sale de la sesión y se ignora cualquier identidad del cuerpo. Los mensajes son genéricos y los códigos permitidos no exponen más allá de la existencia lógica de la invitación. El cliente solo puede ser un archivo SQLite local y se verifican claves foráneas antes de escribir. |
| Rutas HTTP | `POST /api/staff/invitations` exige sesión y `staff:manage`, acepta `{ email, roles }` y devuelve 201 con `{ invitationId, expiresAt, acceptanceLink }`; el enlace es `<origen del Manager>/invitations/accept#token=<token>` y el token solo aparece en el fragmento. `POST /api/staff/invitations/accept` exige sesión pero no membresía de personal, valida `{ token }` como base64url de 43 caracteres y devuelve 200 `{ accepted: true }` exactamente; el usuario sale de la sesión. |
| Errores HTTP | 400 para entradas inválidas antes de tocar la base; 401 sin sesión; 403 para permisos, correo distinto o cuenta no verificada; 409 para conflictos de estado; 410 compartido para token desconocido, vencido o ya usado; 500 genérico sin detalles internos. |
| Origen del Manager | `MANAGER_ORIGIN` es obligatoria al iniciar el servidor y se valida como origen `http` o `https` exacto, sin credenciales, ruta distinta de `/`, consulta ni fragmento; si falta o es inválida el inicio falla. Define el origen usado en el enlace de aceptación, se suma a `CORS_ORIGIN` como conjunto exacto permitido en CORS con credenciales y se agrega a `trustedOrigins` de Better Auth. `createApp` mantiene `managerOrigin` inyectable para pruebas y lo valida con la misma regla; si se omite en una aplicación inyectada usa `corsOrigin`. |
| Página del Manager | La página de aceptación usa la API real con credenciales; mapea 401 al estado de inicio de sesión, 429 y 5xx a servicio no disponible, y otros rechazos a invitación no aceptada, sin mostrar detalles privados. |
| Límites | Sin envío de correo real, revocación, reenvío, operación sobre datos reales, migraciones aplicadas a una base real ni cambios de esquema o del contrato de `lifecycle.ts`. |

## Verificación local

- `bun run --cwd apps/tests test integration/staff-invitations.test.ts` cubre creación, 24 horas exactas, uso único, doble aceptación concurrente, cuenta no verificada, correo distinto, actor no administrador, reactivación con invitación nueva frente a una anterior, roles exactos, ausencia del token crudo en la base y entradas rechazadas sin cambios.
- `bun run --cwd apps/tests test integration/staff-invitation-api.test.ts integration/staff-api.test.ts integration/server-app.test.ts integration/staff-invitations.test.ts integration/server-origins.test.ts` cubre las rutas HTTP con dependencias inyectadas y SQLite temporal, el enlace con token solo en el fragmento, digest persistido, 401/403/400/410/500, aceptación única, vencimiento por reloj, correo distinto, actor ignorado en el cuerpo, la política exacta de orígenes en CORS con credenciales, el rechazo de `MANAGER_ORIGIN` inválida y los orígenes confiables de Better Auth.
- `bun run --cwd packages/api openapi:verify`, `bun run --cwd apps/tests test:e2e -- accept-invitation.spec.ts`, `bun run --cwd apps/server check-types`, `bun run --cwd packages/api check-types`, `bun run --cwd apps/tests check-types`, `bun run --cwd apps/manager check-types`, `bun run lint` y `git diff --check`.

## Referencias

- [Acceso interno del personal](10-acceso-interno.md)
- [Alta local y ciclo de vida del personal](alta-personal.md)
- [Persistencia: modelo y convenciones](09-persistencia.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
