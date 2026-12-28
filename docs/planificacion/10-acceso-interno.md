# Acceso interno del personal

**Estado: base técnica aislada con rutas de invitaciones.** Quedan confirmados los perfiles, la combinación aditiva por persona y la invitación como única vía de acceso interno. La guarda se conecta a la sesión de Better Auth y a la membresía activa y verificada en la base configurada, con perfil propio, baja administrativa básica y rutas de creación y aceptación de invitaciones; el aprovisionamiento operativo de cuentas y las migraciones aplicadas a una base real siguen pendientes. El backend de catálogo, inventario, clientes y pedidos está implementado; las pantallas de pedidos del Manager no están autorizadas. El esquema Drizzle del personal forma parte del único historial de migraciones de `packages/db/src/migrations/`, no aplicado a una base real, y no equivale a protección de producción. Una base SQLite local creada antes sin este historial debe recrearse.

## Decisiones confirmadas

### Perfiles (S2)

| Perfil | Alcance confirmado |
| --- | --- |
| Administración | «Gestiona usuarios, permisos, precios y todas las operaciones internas.» |
| Atención y ventas | «Consulta catálogo y stock, gestiona clientes y pedidos, sin modificar precios ni ver costos.» |
| Preparación y despacho | «Consulta los datos necesarios para preparar, revisar, empacar y despachar pedidos.» |

No hay un perfil de Compras en las opciones confirmadas. Los textos son las respuestas registradas y no amplían permisos por inferencia.

### Reglas de acceso (S1, S3, S4)

| Referencia | Decisión confirmada |
| --- | --- |
| S1 | continua. |
| S3 | Varios perfiles por persona (recomendado). El acceso es aditivo: los perfiles se suman. |
| S4 | Solo por invitación de Administración (recomendado). La invitación define el acceso. Registrarse en la tienda no concede acceso interno. |

### Invitaciones y reactivación (S2, S4, S5)

| Tema | Decisión confirmada |
| --- | --- |
| Vigencia y uso | La invitación vence a las 24 horas y es de uso único. |
| Reactivación | Se reactiva solo con una invitación nueva de Administración, aceptada por la misma cuenta después de la desactivación y distinta de la invitación anterior, incluso para la cuenta de Administración original. |
| Primer arranque | El primer alta de Administración exige una cuenta verificada, ocurre una sola vez y conserva un registro histórico inmutable aparte. |
| Verificación local | El entorno local usa un buzón de verificación de desarrollo. |

## Base técnica

| Tema | Decisión técnica |
| --- | --- |
| Guarda | Inyectable; resuelve la sesión de Better Auth y consulta en la base la membresía activa y verificada del personal. Falla cerrada ante errores de consulta, membresía ausente, inactiva o no verificada. |
| Respuestas | 401 sin sesión válida; 403 cuando la sesión no tiene acceso vigente o le falta el permiso requerido. |
| Rutas internas | `GET /api/staff/me` devuelve el perfil propio con perfiles y capacidades; `POST /api/staff/members/{userId}/deactivate` requiere `staff:manage` y registra la baja en auditoría. `POST /api/staff/invitations` requiere `staff:manage`, toma el actor de la sesión y devuelve 201 con el enlace de aceptación y el token solo en el fragmento; `POST /api/staff/invitations/accept` requiere sesión sin membresía previa, valida el token de 43 caracteres base64url y devuelve 200 con `{ accepted: true }` exactamente. |
| Capacidades de catálogo e inventario | `catalog:read` y `stock:read` habilitan lectura a Administración y Atención y ventas; `catalog:manage` y `stock:manage` se otorgan solo a Administración. `costs:read` distingue la proyección con costo de la proyección de ventas sin costo. Preparación y despacho no puede consultar ni modificar catálogo ni inventario. |
| Rutas de catálogo | `GET /api/catalog/products` y `GET /api/catalog/products/{productId}` requieren `catalog:read`; todas las mutaciones requieren `catalog:manage`, incluidas `POST /api/catalog/products`, `PATCH /api/catalog/products/{productId}`, las rutas de archivo y desarchivo, `POST /api/catalog/products/{productId}/variants`, `PATCH /api/catalog/variants/{variantId}`, `POST /api/catalog/products/{productId}/variant-attributes`, `PATCH` y `DELETE /api/catalog/products/{productId}/variant-attributes/{attributeId}`, `POST /api/catalog/variants/{variantId}/presentations`, `PATCH /api/catalog/presentations/{presentationId}`, `PATCH /api/catalog/presentations/{presentationId}/prices` y las rutas de archivo y desarchivo de presentaciones. Las respuestas siguen la proyección de administración con costo si la persona tiene `costs:read` o la de ventas sin costo en caso contrario; ambas exponen `variantAttributes` ordenados en el producto y los valores de atributos de cada variante de forma dinámica. El modelo flexible por producto está confirmado en [P114](07-historial-preguntas.md#p114). |
| Rutas de inventario | `GET /api/inventory/presentations`, `GET /api/inventory/presentations/{presentationId}/stock` y `GET /api/inventory/presentations/{presentationId}/movements` requieren `stock:read`; el listado y el stock devuelven existencia, reservado y disponible con metadatos de presentación sin costo, incluidos los atributos de variante dinámicos ordenados (`{ name, value }`), y el historial omite datos personales del personal y expone `openingId` nullable. La búsqueda del listado se hace por nombre del producto o valores de atributos de la misma variante sin distinguir mayúsculas ni acentos. `POST /api/inventory/presentations/{presentationId}/movements` requiere `stock:manage` para recepción, ajuste con motivo obligatorio, reserva o liberación. `POST /api/inventory/presentations/{presentationId}/openings` requiere `stock:manage` para abrir paquetes con cuerpo `{ targetPresentationId, quantity }` y cabecera `Idempotency-Key` UUID; el actor se toma de la sesión y nunca del cuerpo, y los errores se mapean a 400, 404 o 409 según el contrato de inventario. Los supuestos técnicos D1-D5 sobre la apertura son supuestos técnicos, no reglas de negocio confirmadas. |
| Capacidades de clientes | `customers:manage` se otorga solo a Administración y Atención y ventas; Preparación y despacho no puede consultar ni modificar clientes. Todas las rutas de clientes exigen esa capacidad. |
| Rutas de clientes | `GET /api/customers`, `GET /api/customers/{customerId}`, `POST /api/customers`, `PATCH /api/customers/{customerId}`, `POST /api/customers/{customerId}/archive`, `POST /api/customers/{customerId}/unarchive`, `POST /api/customers/{customerId}/addresses`, `PATCH /api/customers/{customerId}/addresses/{addressId}`, `POST /api/customers/{customerId}/addresses/{addressId}/archive` y `POST /api/customers/{customerId}/addresses/{addressId}/unarchive` requieren `customers:manage`; las rutas de dirección verifican que la dirección pertenezca al cliente de la ruta. Las respuestas de error no incluyen datos del cliente y las listas están acotadas. |
| Capacidades de pedidos | `orders:manage` se otorga a Administración y Atención y ventas; `orders:administer` solo a Administración. Preparación y despacho no tiene ninguna capacidad de pedidos por ahora. |
| Rutas de pedidos | `GET /api/orders` (filtro `status`, `limit` y `after`), `POST /api/orders`, `GET /api/orders/{orderId}`, `POST /api/orders/{orderId}/payment-review` y `POST /api/orders/{orderId}/cancellation` requieren `orders:manage`; cancelar en revisión o confirmado exige además `orders:administer`. `POST /api/orders/{orderId}/payment-approval`, `POST /api/orders/{orderId}/payment-rejection` y `GET` y `PUT /api/orders/settings` requieren `orders:administer`. Los errores no incluyen datos del cliente, los eventos omiten la identidad del actor y el actor sale de la sesión. |
| Aprovisionamiento | Creación de invitaciones vía API y aceptación por la cuenta verificada correspondiente; sin creación directa de usuarios, envío de correo real ni provisión de cuentas fuera de la invitación. |
| Persistencia | Esquema Drizzle del personal en `packages/db/src/staff/schema.ts` y disparadores en `packages/db/src/migrations/0001_staff_triggers.sql`, generados con `drizzle-kit generate --custom`; comparte el único historial de migraciones de `packages/db/src/migrations/` con catálogo, inventario, clientes y pedidos; las funciones de dominio reciben la base Drizzle y escriben por `withStaffWriteTransaction` sobre `withWriteTransaction` de `packages/db/src/database.ts`; ninguna migración aplicada a una base real. |
| Esquema | `staff_bootstrap_history`, `staff_invitation` y `staff_invitation_role`, `staff_membership` y `staff_membership_role`, `staff_audit_event`; referencias restrictivas, digest único, roles normalizados, bootstrap verificado, reactivación con invitación distinta aceptada tras la baja y auditoría sin tokens. |

La guarda y las rutas internas anteriores están conectadas a la sesión y a la base configurada, incluidas las invitaciones. `MANAGER_ORIGIN` es obligatoria al iniciar el servidor y se valida como origen `http` o `https` exacto, sin credenciales, ruta distinta de `/`, consulta ni fragmento; define el origen del Manager usado en los enlaces de invitación, se suma a `CORS_ORIGIN` como conjunto exacto permitido en CORS con credenciales y se agrega a `trustedOrigins` de Better Auth. El servidor falla al iniciar si `MANAGER_ORIGIN` falta o es inválida, sin usar `CORS_ORIGIN` como reemplazo. El aprovisionamiento operativo completo sigue pendiente y este límite no demuestra ni promete protección de producción.

### Acceso del Manager

| Tema | Comportamiento |
| --- | --- |
| Inicio de sesión | `/login` solicita correo y contraseña a Better Auth con `POST /api/auth/sign-in/email` y credenciales incluidas; una cuenta con correo sin verificar no ingresa y su sesión se cierra. |
| Cierre de sesión | El botón «Cerrar sesión» solicita `POST /api/auth/sign-out` con credenciales incluidas y vuelve a `/login`. |
| Guarda de rutas | Las pantallas del Manager comprueban la sesión de Better Auth; sin sesión o con correo sin verificar redirigen a `/login`. Con sesión verificada consultan `GET /api/staff/me` y, sin membresía activa, redirigen a `/sin-acceso`. |
| Sin acceso | `/sin-acceso` muestra un mensaje claro sin detallar rutas ni contenidos internos y ofrece cerrar la sesión. |
| Mi perfil | `/perfil` es una pantalla protegida por la guarda que muestra los datos propios de la sesión y los perfiles asignados devueltos por `GET /api/staff/me`, sin contenido interno antes de resolver la guarda y falla cerrada ante errores; el inicio enlaza a ella y mantiene disponible el cierre de sesión. |
| Invitaciones | `/invitations/accept` sigue disponible para cuentas invitadas que todavía no tienen membresía y conserva su comprobación de sesión y correo verificado. |

## Preguntas pendientes

| Tema | Decisión que falta |
| --- | --- |
| Primer acceso | **Parcial:** el primer alta local es única, conserva historial inmutable y usa un buzón de verificación local de desarrollo; falta detallar el procedimiento operativo. |
| Pagos | **Parcial:** la validación de pagos de pedidos manuales quedó decidida solo para Administración: revisa la cuenta bancaria y aprueba o rechaza, mientras Ventas registra el pedido y lo marca en revisión. Faltan el almacenamiento del comprobante y el circuito de los pagos en línea próximos; ver [Del pedido al despacho](03-pedidos.md). |
| Permisos detallados | Matriz de operaciones por perfil, incluida la asignación de compras sin perfil propio, más allá de las descripciones confirmadas. |
| Ciclo de vida | **Parcial:** vigencia de 24 horas, uso único y reactivación solo por invitación nueva confirmados; revocación, reenvío, cambio o baja de perfiles y operación de auditoría quedan pendientes. |
| Identidad | **Parcial:** el inicio de sesión del Manager usa correo y contraseña con Better Auth y exige correo verificado; la recuperación de acceso y el resto de identidad siguen pendientes. |

## Límites y exclusiones

- No se implementan módulos comerciales fuera de catálogo, inventario, clientes y pedidos (backend) ni pantallas del Manager fuera de catálogo, inventario y clientes; las pantallas de pedidos no están autorizadas. Tampoco reglas de negocio fuera del alcance autorizado y del acceso técnico del personal.
- No se implementan envío real de correos, revocación, reenvío ni aprovisionamiento operativo de cuentas; el historial de migraciones de desarrollo no se aplica a una base real.
- Las reglas de invitación y el historial inmutable del primer alta están modelados y las invitaciones tienen rutas locales, pero el procedimiento operativo completo sigue pendiente.
- No se afirma que el control esté desplegado ni que cubra todas las rutas o datos de producción.

## Referencias

- [Plan por etapas](05-plan.md)
- [Arquitectura de referencia](04-arquitectura.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
