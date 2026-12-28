# mrconfetti-core

Monorepo Bun: `apps/server` (Hono), `apps/manager` y `apps/web` (TanStack Start), `apps/tests`, `packages/*`.

## Reglas

- Autorizado: backend de catálogo, inventario, clientes y pedidos; pantallas del Manager de los tres primeros. Todo otro módulo comercial, el despliegue y las migraciones de base real requieren permiso del usuario.
- No deduzcas decisiones de negocio desde el código.
- Código en inglés y sin comentarios; documentación en español.
- Datos solo con Drizzle: escrituras con `withWriteTransaction`, lecturas consistentes con `db.batch`, nunca `db.transaction`.
- API: el contrato va primero, en `packages/api/src/contracts`; mantené `openapi.json` al día.
- Manager y tienda no comparten UI ni estado. Colores solo con tokens.
- Pruebas nuevas en `apps/tests`, solo las vitales.
- Cada tarea: worktree propio, commit y PR.

## Leé solo si la tarea lo necesita

- Negocio: `docs/planificacion/README.md`
- Detalle de rutas y permisos de la API: `docs/planificacion/04-arquitectura.md`
- Pruebas y flujo: `docs/planificacion/08-desarrollo.md`
- Base de datos: `docs/planificacion/09-persistencia.md`
- Personal y permisos: `docs/planificacion/10-acceso-interno.md`
- Diseño: `apps/manager/DESIGN.md`, `apps/web/DESIGN_SYSTEM.md`
- UI de Catálogo en Manager: antes de cambiar Productos, Categorías o Etiquetas, leé `apps/manager/CATALOG_UI.md`.
- Dónde va cada cambio y reglas de capas: `docs/guias/arquitectura.md`

## Validar

`bun run lint`, `bun run check-types`, `bun run test`, `bun run test:e2e`

<!-- <better-fullstack:recipes sha256=e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855> -->

<!-- </better-fullstack:recipes> -->
