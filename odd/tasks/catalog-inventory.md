# Feature: Catalog and inventory backend

Branch: `feat/catalog-inventory` · Base: `c580e74` · Status: proposed, docs recorded (T1)
Scope: catálogo e inventario (backend) only; other commercial modules remain unauthorized.

## Specs

- **S1 — Authorization (user, verbatim).** «dale, continua, lanza varios agents para continuar con el desarrollo, el tema de acceso interno si falta algo dejalo pendiente no quiero deternemo por eso, asi que continuemos». Answers to the question round: «Sí, autorizo el desarrollo comercial»; module selected: «Catálogo e inventario (backend)». Only this module is authorized; customers, orders, quotes, purchases and pricing stay out.
- **S2 — Products, variants and packaging.** `docs/planificacion/02-inventario.md:3`: «**Confirmado:** se venden productos simples, variantes, cajas, paquetes, unidades sueltas y kits. Se distingue el empaque cerrado de las unidades sueltas. Las variantes se diferencian por tamaño, color, diseño y material.»
- **S3 — Shared stock and reservations.** `docs/planificacion/02-inventario.md:9`: «**Confirmado:** la tienda y WhatsApp comparten el mismo stock. Un pedido registrado por el vendedor aparta unidades de inmediato y esas unidades no quedan disponibles para otro canal mientras la reserva esté activa. Las cotizaciones no apartan stock. La duración de la reserva y su liberación se detallan en [Del pedido al despacho](03-pedidos.md#reserva-de-stock).»
- **S4 — Identification today.** `docs/planificacion/02-inventario.md:15`: «**Confirmado:** hoy no se usan códigos. El producto se identifica por nombre descriptivo (por ejemplo, «globo plateado tamaño #5», «azul marino»); esto reemplaza la suposición previa de un código interno en la etiqueta. No hay lectores de códigos de barras. Los globos sueltos no traen código; las bolsas pueden traerlo o no. La impresora se usa principalmente para etiquetas de transporte o envío.»
- **S5 — System-generated internal code.** `docs/planificacion/02-inventario.md:17`: «**Confirmado para el sistema:** generar automáticamente el código interno sin exigir un código de barras del fabricante. Para la etiqueta se pidió código interno y precio o descripción.»
- **S6 — Presentations and sold-only-complete products.** `docs/planificacion/02-inventario.md:23`: «**Confirmado:** los paquetes de 10 se preparan al armar el pedido con unidades sueltas, que pueden provenir de una bolsa de 100. Hay productos que se venden únicamente completos: por ejemplo, un inflador se vende por caja y sus accesorios no se venden por separado.»
- **S7 — Kits are assembled at order preparation.** `docs/planificacion/02-inventario.md:39`: «**Confirmado:** los kits se arman al preparar el pedido, no se almacenan previamente como kits terminados.»
- **S8 — Single warehouse.** `docs/planificacion/02-inventario.md:47`: «**Confirmado:** hay una sola bodega. El ordenamiento se maneja por estantes, cajas y ubicaciones.»
- **S9 — Physical counts cadence.** `docs/planificacion/02-inventario.md:53`: «**Confirmado:** se hacen conteos cada 6 meses o anuales, según la organización.»
- **S10 — Purchases currency and payment.** `docs/planificacion/06-compras-precios.md:3`: «**Confirmado:** las compras se registran en quetzales y se pagan al contado por el momento. Las presentaciones, variantes y reglas de apertura están en [Catálogo e inventario](02-inventario.md).»
- **S11 — Promotion price does not change supplier cost.** `docs/planificacion/06-compras-precios.md:17`: «**Confirmado:** las promociones u ofertas pueden cambiar el precio final de venta. Esto no implica un cambio en el costo del proveedor.»
- **S12 — Selling price rules.** `docs/planificacion/06-compras-precios.md:23`: «**Confirmado:** el precio se calcula mediante porcentajes y fórmulas. El precio es el mismo en la tienda y por WhatsApp. Los vendedores no deben modificar manualmente el precio al vender.»
- **S13 — Staff profiles relevant to catalog and stock.** `docs/planificacion/05-plan.md:19` / `docs/planificacion/10-acceso-interno.md:11-13`: Administración: «Gestiona usuarios, permisos, precios y todas las operaciones internas.» · Atención y ventas: «Consulta catálogo y stock, gestiona clientes y pedidos, sin modificar precios ni ver costos.» · Preparación y despacho: «Consulta los datos necesarios para preparar, revisar, empacar y despachar pedidos.» No hay perfil de Compras (`10-acceso-interno.md:15`).
- **S14 — Pending, not implemented.** Implementation must not invent these rules:
  - `docs/planificacion/02-inventario.md:11`: «**Pendiente:** cuánto dura la reserva, qué evento inicia una reserva desde la tienda en línea y cómo se cruza el vencimiento con la validación del pago o la confirmación del pedido. No asumir que la tienda en línea aparta al registrar el pedido.»
  - `docs/planificacion/02-inventario.md:19`: «**Pendiente:** formato, nivel de asignación (producto, variante o presentación) y compatibilidad de la impresora con etiquetas de producto.» The internal-code format is NOT implemented; only the confirmed system-generated rule is recorded, with format pending.
  - `docs/planificacion/02-inventario.md:25`: «**Ejemplo de validación propuesto:** una misma variante de globo, con bolsas de 100, y apertura al preparar pedidos. Las cantidades muestran equivalencia y apertura; no fijan por sí solas las reglas de reserva ni el momento de descontar stock (ver [pedidos](03-pedidos.md#reserva-de-stock)).»
  - `docs/planificacion/02-inventario.md:35`: «**Pendiente:** qué presentaciones admiten apertura y cuáles son de venta completa; si la apertura se registra manualmente o se genera al vender sueltos; si se admiten otros reempaques además del paquete de 10.»
  - `docs/planificacion/02-inventario.md:41`: «**Propuesta:** definir componentes y cantidades por kit. Si un kit usa 10 globos rojos y quedan 15 sueltos, sin abrir bolsas ni considerar otros componentes alcanzan para un kit. Una venta de 6 globos sueltos reduciría esa capacidad a cero. Validar la competencia por componentes entre ambos canales.»
  - `docs/planificacion/02-inventario.md:49`: «**Propuesta:** implementar un localizador de producto por estante, caja y ubicación; el negocio lo considera útil. Validar qué nivel conviene registrar y si se actualiza al reubicar o en cada movimiento.»
  - `docs/planificacion/02-inventario.md:55`: «**Pendiente:** frecuencia por categoría, responsable, cómo se registran diferencias y si el conteo bloquea operaciones.»
  - `docs/planificacion/06-compras-precios.md:13`: «**Propuesta:** distinguir lo solicitado de lo recibido. Validar con una compra real cómo registrar faltantes, daños, costos y el momento en que la mercadería queda disponible para venta.»
  - `docs/planificacion/06-compras-precios.md:19`: «**Pendiente:** confirmar si varía el costo entre compras y, en ese caso, cómo actualizarlo (último costo, promedio, manual u otro); cuándo y por cuánto tiempo una promoción reemplaza al precio calculado.»
  - `docs/planificacion/06-compras-precios.md:25`: «**Ejemplo para validar, no una fórmula aprobada:** con un costo de Q80, un recargo del 20 % da Q96; un margen del 20 % sobre la venta da Q100. Revisar un ejemplo de Excel antes de elegir.»
  - `docs/planificacion/06-compras-precios.md:27`: «**Pendiente:** fórmulas concretas por producto o categoría y redondeo; si hay descuentos por cantidad y, en ese caso, sus umbrales y porcentajes; quién autoriza promociones o excepciones; cómo se reflejan promociones y descuentos en ambos canales y pedidos manuales.»
  - `docs/planificacion/09-persistencia.md:116-120`: «Migraciones | No hay historial de migraciones aplicado ni se ejecutaron `db:generate`, `db:push` o `db:migrate`. Existe una migración SQL de desarrollo aislada del personal en `packages/db/src/staff/001-staff.sql`, no aplicada a una base real.» · «Políticas comerciales | Catálogo, inventario, pedidos, compras, precios, clientes y ventas siguen pendientes de autorización; estas convenciones no fijan reglas de negocio.» · «Redondeo | **Pendiente.** `decimalStringToCentavos` no redondea: rechaza más de dos decimales. Las fórmulas y el redondeo de precios siguen abiertos ([Compras y precios](06-compras-precios.md)).» · «Zona horaria | **Pendiente.** Se guardan instantes UTC y fechas de calendario sin zona; no hay regla confirmada sobre la zona horaria de negocio (vencimientos, cortes diarios ni reservas).» · «Reglas de borrado | **Pendiente.** No hay política confirmada de borrado lógico, retención o histórico para datos comerciales. `ON DELETE RESTRICT` es solo el comportamiento del ejemplo aislado.»

### Technical decisions (agent-owned, not user-confirmed)

- New staff capabilities `catalog:manage` and `stock:manage`, granted only to Administración. Atención y ventas keeps `catalog:read` and `stock:read` and must never see costs.
- Stock is an append-only movement ledger in a single warehouse.
- Money is stored in centavos using `packages/db/src/conventions.ts` helpers.
- Development SQL stays isolated in `packages/db/src/catalog` and `packages/db/src/inventory`; no real-database migrations, no deployment.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S14 | `odd/tasks/catalog-inventory.md`, `docs/planificacion/README.md`, `docs/planificacion/05-plan.md`, `docs/planificacion/07-historial-preguntas.md`, `AGENTS.md` | be32c14 |
| U1 | S2, S4, S5, S6, S12, S13, S14 | `packages/db/src/catalog/*` (`schema.ts`, `001-catalog.sql`, domain module), `apps/tests/integration/catalog-*.test.ts` + `helpers/catalog.ts` — products, variants (tamaño, color, diseño, material), presentations (empaque cerrado vs unidades sueltas, units per presentation, sold-only-complete flag). Depends: none | 7452763 + 88a1880 |
| U2 | S3, S8, S13, S14 | `packages/db/src/inventory/*` — ledger of stock movements per variant/presentation, single warehouse, reservation movement type without duration logic. Depends: U1 | 9f8cc02 + f9c9f7a |
| U3 | S2, S4, S5, S6, S9, S10, S11, S12, S13, S14 | `packages/api` contracts/document/openapi.json, `apps/server/src/modules/catalog`, app wiring, capability additions, unit + integration + authz tests. Depends: U1 | b9a4c42 |
| U4 | S3, S7, S8, S9, S13, S14 | same shared files as U3 (contracts/document/openapi.json), `apps/server/src/modules/inventory`, tests. Sequential after U3 and U2 | ad694ef |
| U3/U4 | S2, S3, S4, S5, S6, S9, S10, S11, S12, S13, S14 | review fixes: `packages/api` contracts/document/openapi.json, `packages/db/src/catalog/catalog.ts`, `apps/tests` contracts and integration tests | — |

## Log

- **L1.** User request: «dale, continua, lanza varios agents para continuar con el desarrollo, el tema de acceso interno si falta algo dejalo pendiente no quiero deternemo por eso, asi que continuemos». Selected answers: «Sí, autorizo el desarrollo comercial»; module «Catálogo e inventario (backend)».
- **L2.** Exploration handoff mapped confirmed rules and the staff module pattern; units U1-U4 proposed.
- **L3.** Implementation commits: T1 `be32c14`; U1 `7452763` + `88a1880`; U2 `9f8cc02` + `f9c9f7a`; U3 `b9a4c42`. La rama supera el corte de ~400 líneas, por lo que la publicación debe dividirse en PRs encadenados: persistencia / API de catálogo / API de inventario.
- **L4.** Revisiones nativas de `b9a4c42` y `ad694ef` aprobadas con hallazgos asesores; correcciones de seguimiento R1-001, R3-001..R3-003 (U3) y R3-001 (U4); diferidos: R4-001 clave de idempotencia para el POST de movimientos de stock y R3-002 (U4) forma del cuerpo de error de validación.
