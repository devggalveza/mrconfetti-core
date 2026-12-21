# Feature: Customers backend

Branch: `feat/customers` · Base: `3f6acdb` · Status: proposed, docs recorded (T1)
Scope: clientes (backend) only; pedidos, cotizaciones, compras, precios, ventas, deployment and real migrations remain unauthorized.

## Specs

- **S1 — Authorization (user, verbatim).** «ya quedo mergeado, cotinua, y te autorizo el modulo comercial». Approves the recommendation to continue with «Clientes» as the next commercial module because «casi todas sus reglas ya están confirmadas (cliente opcional, NIT o consumidor final, varias direcciones, compras empresariales)». Only clientes (backend) are authorized; pedidos, cotizaciones, compras, precios, ventas, el despliegue y las migraciones de base real remain unauthorized.
- **S2 — Customer data and tax id.** `docs/planificacion/03-pedidos.md:11`: «Se solicitan nombre, teléfono, ubicación y NIT (Número de Identificación Tributaria). Se puede comprar como consumidor final sin proporcionar NIT. Se admiten varias direcciones de entrega. Falta definir cuáles son los datos obligatorios.»
- **S3 — Customers are not always registered.** `docs/planificacion/03-pedidos.md:23`: «No todos los clientes quedan registrados para futuras compras.»
- **S4 — Consumidor final.** `docs/planificacion/03-pedidos.md:24`: «Se permite comprar como consumidor final.»
- **S5 — Multiple delivery addresses.** `docs/planificacion/03-pedidos.md:25`: «Un cliente puede tener varias direcciones de entrega.»
- **S6 — Business purchases.** `docs/planificacion/03-pedidos.md:26`: «Existen compras empresariales, aunque no son muy frecuentes.»
- **S7 — Store purchase without account.** `docs/planificacion/03-pedidos.md:27`: «Se puede comprar desde la tienda en línea sin crear una cuenta.»
- **S8 — Plan summary.** `docs/planificacion/05-plan.md:13`: «No todos los clientes se registran; el NIT puede ser consumidor final; se admiten varias direcciones de entrega; existen compras empresariales; se puede comprar en la tienda en línea sin crear cuenta.»
- **S9 — Business customers and quotes (context only; quotes remain unauthorized).** `docs/planificacion/03-pedidos.md:13`: «Dos formas: con cotización (clientes empresariales que la solicitan) y sin cotización (cuando el cliente quiere comprar de una vez). Se generan en PDF con logotipo y fecha de vencimiento; no reservan stock. Ver [Cotizaciones](#cotizaciones).»
- **S10 — Staff profiles that touch customers.** `docs/planificacion/05-plan.md:19` / `docs/planificacion/10-acceso-interno.md:11-13`: Administración: «Gestiona usuarios, permisos, precios y todas las operaciones internas.» · Atención y ventas: «Consulta catálogo y stock, gestiona clientes y pedidos, sin modificar precios ni ver costos.» · Preparación y despacho: «Consulta los datos necesarios para preparar, revisar, empacar y despachar pedidos.» No hay perfil de Compras (`10-acceso-interno.md:15`).
- **S11 — Existing capability `customers:manage`.** `apps/server/src/lib/staff-authorization.ts:18,36,44`: `customers:manage` is declared in `STAFF_CAPABILITIES` and granted in `STAFF_PERMISSION_MATRIX` to `administration` and `sales` only; `fulfillment` does not hold it.
- **S12 — Store registration is not internal access.** `docs/planificacion/10-acceso-interno.md:23`: «Solo por invitación de Administración (recomendado). La invitación define el acceso. Registrarse en la tienda no concede acceso interno.»
- **S13 — Pending, not implemented.** Implementation must not invent these rules:
  - `docs/planificacion/03-pedidos.md:11`: «Falta definir cuáles son los datos obligatorios.»
  - `docs/planificacion/03-pedidos.md:29`: «**Pendiente:** qué datos son obligatorios en cada caso, cuándo se registra un cliente y cuándo se atiende como invitado, y cómo se asocian las direcciones a un cliente registrado o a un invitado.»
  - `docs/planificacion/03-pedidos.md:178`: «| Clientes y datos | Campos obligatorios; cuándo se registra un cliente y cuándo se atiende como invitado; manejo de direcciones. |»
  - `docs/planificacion/05-plan.md:32`: «Faltan: matriz detallada de permisos, validación de pagos por rol, creación de la primera cuenta de Administración, ciclo de vida de invitaciones y cuentas, auditoría, reportes, Excel, app móvil, destinatarios y plantillas de notificaciones y confirmaciones.»
  - `docs/planificacion/03-pedidos.md:165-166`: «Desean enviar confirmaciones automáticas por WhatsApp y también correos electrónicos.» · «No quieren que el cliente consulte el estado de su pedido desde la página.»
  - `docs/planificacion/03-pedidos.md:171`: «**Pendiente:** qué documentos se imprimen exactamente, con qué contenido y formato, y cuándo se emiten; cómo se confirman por WhatsApp y correo (plantillas, disparadores y remitente); a qué roles y por qué canal se notifica al personal; y si la factura seguirá siendo manual o se integrará más adelante.»
  - `docs/planificacion/09-persistencia.md:128`: «No hay historial de migraciones aplicado ni se ejecutaron `db:generate`, `db:push` o `db:migrate`. Existen migraciones SQL de desarrollo aisladas del personal en `packages/db/src/staff/001-staff.sql` y del catálogo en `packages/db/src/catalog/001-catalog.sql`, no aplicadas a una base real.»
  - `docs/planificacion/09-persistencia.md:129`: «La persistencia del catálogo está implementada como desarrollo aislado (sin HTTP ni inventario). Inventario, pedidos, compras, precios, clientes y ventas siguen pendientes; estas convenciones no fijan reglas de negocio.»
  - `docs/planificacion/09-persistencia.md:132`: «**Pendiente.** No hay política confirmada de borrado lógico, retención o histórico para datos comerciales. `ON DELETE RESTRICT` es solo el comportamiento del ejemplo aislado.»
  - No confirmed rule links a tienda account to a customer record: `docs/planificacion/03-pedidos.md:27` allows buying without an account and `docs/planificacion/03-pedidos.md:29` leaves how addresses associate to a registered customer or guest pending. Store-account linkage is not implemented.

### Technical decisions (agent-owned, not user-confirmed)

- Customers and delivery addresses are persisted like `packages/db/src/catalog`: Drizzle schema, additive idempotent development SQL (`001-customers.sql`), and a domain module using an explicit libsql client with Zod validation. Development SQL stays isolated in `packages/db/src/customers`; no real-database migrations and no deployment.
- A customer has a type: `individual` or `business`.
- Tax id is either a NIT value or `consumidor final`; a NIT is not required for `consumidor final`.
- A customer can have multiple delivery addresses. Guatemala departamento and municipio are stored as free text unless a confirmed list exists; planning has no confirmed list.
- No hard delete: customers are archived, consistent with the pending deletion policy in `docs/planificacion/09-persistencia.md`. Archiving is a technical choice, not a confirmed business retention rule.
- No link to Better Auth store accounts yet; no customer-to-`user` foreign key until the relationship is confirmed.
- PII exposure is limited to holders of `customers:manage`. No public or store endpoints are added in this authorization.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S13 | `odd/tasks/customers.md`, `docs/planificacion/README.md`, `docs/planificacion/05-plan.md`, `docs/planificacion/07-historial-preguntas.md`, `AGENTS.md` | — |
| C1 | S2, S3, S4, S5, S6, S7, S8, S11, S12, S13 | `packages/db/src/customers/**` (`schema.ts`, `001-customers.sql`, domain module), `apps/tests/integration/customers-*.test.ts` + `helpers/customers.ts` — customers (individual/business), tax id NIT or consumidor final, multiple delivery addresses, archive without hard delete, no store-account link. Depends: none | — |
| C2 | S1-S13 | `packages/api` contracts/document/openapi.json, `apps/server/src/modules/customers`, app wiring, capability enforcement with existing `customers:manage`, unit + integration + authz tests. Depends: C1 | — |

## Log

- **L1.** User message: «ya quedo mergeado, cotinua, y te autorizo el modulo comercial». Approves the recommendation to continue with «Clientes» because «casi todas sus reglas ya están confirmadas (cliente opcional, NIT o consumidor final, varias direcciones, compras empresariales)». Authorized scope: clientes (backend); pedidos, cotizaciones, compras, precios, ventas, deployment and real migrations remain unauthorized.
- **L2.** Independent verifier finding on C2: adding an address to an archived customer was allowed because `addCustomerAddress` checked only that the customer row existed. Agent-owned decision: adding or updating an address of an archived customer is rejected with the typed `CUSTOMER_ARCHIVED` error mapped to HTTP 409 with a static message and no data change; archiving an address of an archived customer remains allowed as idempotent cleanup. Recorded commits: C1 `daa9534` + `5e9b802`, C2 `8bdbc4f`, and this follow-up.
