# Feature: Flexible variant attributes

Branch: `style/manager-sidebar-notion` · Base: `d0a43c4` · Status: implemented, independently verified; native review blocked by candidate context budget
Scope: catálogo, inventario y pantallas del Manager ya autorizadas para esas APIs.

## Specs

- **S1 — Request (user, verbatim).** «mira vamos a cambiar eso, necesito que sea flexible, porque desconozco o no se save si todos los productos tiene las mismas variante, eso significa que puedo decir que tipo de variantes y atributos, lo estandar en cualquier sistema de inventario o ecommerce, armame el plan y te confirma para que lo implementes»
- **S2 — Previous verification (user, verbatim).** «verifica porque ya se tiene definido las variantes en los productos, la estructura permite agregar mas tipo de variantes, ya que por cada producto puede ser diferente»
- **S3 — Confirmed choices (user, selected answers).** «Valor libre por variante (recomendado)»; «Sí, implementá el plan completo»; «3 commits previos y seguir en esta rama».
- **S4 — Model accepted with the plan.** Each product defines its own ordered variant attributes; each variant stores optional free-text values for those attributes, scoped to the same product. Attributes no longer fixed to Talla, Color, Diseño and Material; missing value = no value row; duplicate full combination per product is still rejected; an attribute-less variant remains allowed as before. Product changes stay atomic and archived rules keep rejecting edits under archived ancestors.
- **S5 — Migration accepted with the plan.** Existing four fields become per-product attributes `Talla`, `Color`, `Diseño`, `Material` with values per variant, preserving existing data. Existing migrations are never applied to a real database; local databases that cannot take the new migration are recreated (`bun run db:admin:reset`).
- **S6 — API and search accepted with the plan.** Product responses expose ordered `variantAttributes`; variant responses expose their attribute values; create product accepts attributes plus variants atomically; add/update variant uses attribute ids; product attribute create/rename/delete routes exist under `catalog:manage` and deleting an attribute with values is rejected. Inventory stock rows expose dynamic variant attributes. Search in catalog and inventory is accent- and case-insensitive and matches each word against the product name or attribute values of the same variant. OpenAPI document and `openapi.json` stay in parity.
- **S7 — Manager UI accepted with the plan.** Product creation defines attributes in the local draft and edits variants in a modal with dynamic fields; detail manages product attributes in modals and edits variants in dynamic modals; cards show dynamic summaries; inventory builds variant labels from dynamic attributes; placeholders/docs update. Existing modal behavior, loading/uncertain states, focus, responsive and archived read-only rules remain.
- **S8 — Scope limits accepted with the plan.** No predefined value lists, no automatic Cartesian variant generation, no changes to presentations, prices, stock movements or orders. Existing changes in the worktree stay untouched.

### Technical decisions (agent-owned, not user-confirmed)

- Normalize the model as `catalog_variant_attribute` (per-product definition with ordered position) plus `catalog_variant_attribute_value` (one value per variant and attribute).
- `catalog_variant` keeps a canonical `combination_key` based on attribute ids and trimmed values to enforce combination uniqueness with a unique index.
- Attribute names are unique per product ignoring case and diacritics through a normalized key; values are trimmed and non-empty.
- Attribute definitions and values are batch-loaded in the existing catalog reads to preserve snapshot consistency and search semantics.
- Inventory stock responses replace the flat four fields with ordered dynamic variant attributes.

## Tasks

| ID | Specs | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1-S5 | `packages/db/src/catalog/*`, migrations and DB helpers — schema, migration with backfill, domain reads/writes/search and integration tests | 521953f |
| T2 | S1, S4, S6 | `packages/api` contracts and document/openapi, `apps/server/src/modules/catalog`, `apps/server/src/modules/inventory` — API routes, validation and unit/integration tests | c53db4a |
| T3 | S1, S4, S7 | `apps/manager/src/components` + routes — dynamic create/detail/inventory UI and modal management, design docs | 9388637 |
| T4 | S1, S4-S8 | E2E mocks/specs, remaining docs and full verification | 3ab430f + 93d2d3e + 7f5148c |

## Log

- **L1.** User request verbatim: «mira vamos a cambiar eso, necesito que sea flexible, porque desconozco o no se save si todos los productos tiene las mismas variante, eso significa que puedo decir que tipo de variantes y atributos, lo estandar en cualquier sistema de inventario o ecommerce, armame el plan y te confirma para que lo implementes». Earlier verification request: «verifica porque ya se tiene definido las variantes en los productos, la estructura permite agregar mas tipo de variantes, ya que por cada producto puede ser diferente».
- **L2.** Plan proposed and accepted by the user with selected answers: «Valor libre por variante (recomendado)», «Sí, implementá el plan completo», «3 commits previos y seguir en esta rama». Previous work was committed as `904f4a1`, `606fac1` and `d0a43c4`.
- **L3.** Model and migration decisions: free-text values per variant, normalized per-product attribute definitions, canonical combination key, backfilled old fields and dynamic search/labels.
- **L4.** T1 `521953f` implemented flexible catalog persistence: per-product ordered `catalog_variant_attribute` definitions, optional free-text `catalog_variant_attribute_value` rows, canonical `catalog_variant.combination_key`, and `0003_flexible_variant_attributes.sql` backfilling the old four fields as `Talla`, `Color`, `Diseño` and `Material` while preserving IDs, FKs, timestamps and archives. Focused DB tests: 84/84 passed.
- **L5.** T2 `c53db4a` exposed catalog and inventory contracts/routes for dynamic attributes: product creation with `variantAttributes` plus variants by `attributeName`, variant edits by attribute id with `null` clearing, nested product variant-attribute routes, dynamic inventory responses and accent/case-insensitive search by product name or attribute values of the same variant; OpenAPI document and `openapi.json` kept in parity. API tests: 182/182 passed.
- **L6.** T3 `9388637` updated Manager catalog creation/detail and inventory UI for draft attributes, dynamic variant modals, attribute management modals, dynamic cards/labels and the search placeholder «Buscar producto o atributo». Manager types, build and lint passed.
- **L7.** T4a `3ab430f` added E2E mocks/specs covering flexible attributes and updated existing catalog/inventory specs; full Playwright suite: 302/302 passed. T4 docs updated `docs/planificacion/02-inventario.md`, `docs/planificacion/04-arquitectura.md`, `docs/planificacion/07-historial-preguntas.md` (P114), `docs/planificacion/09-persistencia.md`, `docs/planificacion/10-acceso-interno.md`, `AGENTS.md`, `apps/manager/DESIGN.md` and this log; the docs commit follows `3ab430f`. The worktree branch accumulates large slices beyond the ~400-line review boundary, so delivery/review should keep the slice boundary explicit.
- **L8.** Docs commit `93d2d3e`; full verification: `bun run lint` passed, `bun run check-types` passed (7/7 packages), `bun run openapi:verify` passed, Manager build passed, `bun run test` initially caught `orders-schema.test.ts` using old columns and after `7f5148c` passed 45 files / 526 tests, and Playwright passed 302 tests. The feature branch is ready for explicit delivery/review decisions; no push, PR or merge was performed.
- **L9.** Independent verifier (`gentle-ai-verify`) reported PASS for S1-S8 with no blocking findings; it re-ran OpenAPI verify, lint, 526 workspace tests, focused flexible-attributes e2e (4 passed) and 170 relevant catalog/inventory e2e tests. Documentation nits fixed in `4de56c7`. Native `gentle_review_run` on base `d0a43c4` with `escalate` item 1 was blocked with `lens_context_budget_exceeded` before `review.start`; no review authority or lineage was created. The provider requires smaller review candidates (per work-unit commit) for native review; no push, PR or merge was performed.
