# Reglas de desarrollo

**Etapa actual: preparación técnica.** La decisión de solo documentar ([P102](07-historial-preguntas.md#p102)) correspondía a la etapa anterior. Las funcionalidades comerciales implementadas se limitan a catálogo, inventario, clientes y pedidos (backend), según autorización expresa ([P110](07-historial-preguntas.md#p110)); el resto de los módulos comerciales y las pantallas del Manager para pedidos siguen pendientes de autorización.

## Resumen de decisiones

| Tema | Decisión | Estado |
| --- | --- | --- |
| Idioma | Documentación en español; código en inglés. | Confirmado |
| Arquitectura | Buena arquitectura, limpia, bien estructurada, sin antipatrones. | Confirmado |
| Comentarios | Sin comentarios de ningún tipo en el código. | Confirmado |
| Pruebas | Unitarias, de integración y end-to-end, en un proyecto dedicado solo a pruebas. | Confirmado |
| Playwright | Herramienta para pruebas de interfaz y end-to-end. | Playwright en `apps/tests` |
| Cantidad de pruebas | Sin cuota fija de 1000: crear pruebas y recortar de forma continua para conservar solo las vitales y útiles para el equilibrio y la mejora del sistema. | Confirmado en [P101](07-historial-preguntas.md#p101) |
| Linter | Validar el código con linter; agregar los controles de calidad al linter en lugar de crear skills. | Oxlint en la raíz |
| Acceso a datos | Drizzle es obligatorio para todo acceso a datos; el detalle está en [Acceso a datos con Drizzle](#acceso-a-datos-con-drizzle). | Confirmado en [P109](07-historial-preguntas.md#p109) |
| Flujo de trabajo | Cada agente o tarea trabaja en su propio worktree, luego hace commit y sube un PR para su aprobación. | Confirmado; aplica desde el desarrollo ([P103](07-historial-preguntas.md#p103)) |
| Manager | Proyecto Manager en TanStack Start, creado con el prompt de shadcn registrado abajo y migrado desde Next.js. | Confirmado en [P111](07-historial-preguntas.md#p111) |
| Resumen para agentes | Los puntos importantes se registran en `AGENTS.md` y en otros `.md`. | Confirmado; ver [AGENTS.md](../../AGENTS.md) |

## Contexto de la aclaración

La respuesta original pedía «1000 test» y, a la vez, recortar hasta dejar solo pruebas vitales. Se aclaró sin cuota fija: la cantidad no es una meta; se prioriza la calidad y el recorte continuo ([P101](07-historial-preguntas.md#p101)). La respuesta original también quedó truncada en «no puedes»; se registra literalmente y no se interpreta.

## Reglas de prueba y calidad

- **Niveles obligatorios:** pruebas unitarias, de integración y end-to-end.
- **Proyecto dedicado:** las pruebas viven en un proyecto propio destinado solo a pruebas.
- **UI y extremo a extremo:** se escriben con Playwright. Las pruebas previas se conservan en sus paquetes. Las nuevas se agregan en `apps/tests`.
- **Sin cuota numérica:** no hay objetivo de 1000 pruebas ni otro número fijo. Cada avance recorta las pruebas que aportan poco y conserva las vitales.
- **Linter en vez de skills:** los errores de código y las convenciones se detectan con el linter. No se crean skills para reemplazar esas validaciones.
- **Sin comentarios:** el código no lleva comentarios de ningún tipo.

## Acceso a datos con Drizzle

Regla confirmada en [P109](07-historial-preguntas.md#p109): Drizzle es obligatorio para todo acceso a datos. Aplica a cualquier persona o agente que modifique el código.

- **Tablas:** cada módulo define sus tablas en su propio `schema.ts` y las consultas parten de esos esquemas.
- **Consultas:** se escriben con el generador de consultas de Drizzle. Las funciones de dominio reciben la base Drizzle (`Database` de `packages/db/src/database.ts`).
- **Escrituras:** pasan por `withWriteTransaction` de `packages/db/src/database.ts`, que verifica `PRAGMA foreign_keys`, controla la serialización y mapea los errores.
- **Lecturas consistentes:** usan `db.batch` y nunca `db.transaction`, porque la transacción toma el bloqueo de escritura.
- **Fragmentos `sql`:** se permiten solo dentro de Drizzle, para expresiones que el generador no puede expresar, como `json_each` o `PRAGMA`.
- **SQL escrito a mano:** prohibido; no se arman cadenas SQL ni se consulta `@libsql/client` directamente.
- **Migraciones:** se generan con `drizzle-kit generate` desde los esquemas; los triggers, que Drizzle no modela, van en una migración personalizada de `drizzle-kit` dentro del mismo historial. Una base SQLite local creada antes del historial debe recrearse; ninguna migración se aplicó a una base real.
- **Linter:** Oxlint rechaza las importaciones estáticas, de tipo y dinámicas de `@libsql/client` y `libsql` en `apps` y `packages`. Quedan exentos `packages/db/src/index.ts`, `packages/db/src/database.ts`, `packages/db/src/staff/bootstrap.ts` y los ayudantes de prueba que crean bases temporales en `apps/tests/integration/helpers/` (`catalog.ts`, `customers.ts`, `inventory.ts`, `migrations.ts`, `staff.ts`). También rechaza `sql.raw(...)` y el acceso a `$client` fuera de `packages/db/src/database.ts`. La regla reconoce importaciones y propiedades por nombre; no detecta alias, `require` ni `createRequire`.
- **Registro:** la regla se publica en el [README](../../README.md) y en [AGENTS.md](../../AGENTS.md) para que otros agentes la conozcan.

## Flujo de trabajo por agente o tarea

Aplica **desde el desarrollo** ([P103](07-historial-preguntas.md#p103)):

1. Cada agente o tarea trabaja en su propio worktree.
2. Al terminar, hace commit en su worktree.
3. Sube un PR para que la persona responsable lo revise y lo acepte.

## Prompt del Manager

Prompt original utilizado para crear `apps/manager`. No repetir la inicialización. Se conserva como registro histórico: el Manager se migró después a TanStack Start y Next.js ya no se usa ([P111](07-historial-preguntas.md#p111)).

```text
Make sure the shadcn/ui skill is installed. If not, install it with:

npx skills add shadcn/ui

Then create a new Next.js app using the following command:

npx shadcn@latest init --preset bbY9zaS --template next
```

La skill de shadcn/ui se usa para crear el Manager. No reemplaza los controles de calidad del linter.

## Preparar y comprobar el entorno

Desde la raíz del monorepo, con Bun y Node.js:

1. Instalá las dependencias: `bun install --frozen-lockfile`.
2. Instalá Chromium: `cd apps/tests && bunx playwright install chromium`. Volvé a la raíz.
3. Ejecutá `bun run lint`, `bun run check-types` y `bun run test`.
4. Ejecutá `bun run test:e2e` con el puerto 3002 libre. Playwright inicia el Manager.
5. Para uso interactivo ejecutá `bun run dev:manager` y abrí http://localhost:3002. Para compilarlo usá `bun run --cwd apps/manager build`.

Oxlint valida `apps` y `packages` con `--deny-warnings`. Las reglas se configuran en `.oxlintrc.json`; `oxlint-plugin.mjs` conserva la regla `project/no-comments`. Para revisar solo el Manager ejecutá `bun run --cwd apps/manager lint`. La prohibición automática de comentarios se aplica al Manager y al proyecto de pruebas, no al árbol de rutas generado por TanStack Router (`*.gen.ts`). El código anterior conserva sus pruebas y directivas de Vitest.

## Propuestas a validar

Estos puntos no están decididos y no deben ejecutarse sin confirmación:

- **Criterio de recorte:** antes de retirar una prueba, identificar qué fallo detecta y qué otra prueba lo sigue cubriendo. Por ejemplo, una prueba unitaria del cálculo de disponibilidad no reemplaza una prueba de integración que detecta una doble reserva entre canales.
- **Playwright en CI:** definir navegadores, entornos y ejecución en el flujo de PR cuando el desarrollo empiece.

## Puntos pendientes

| Punto | Evidencia para cerrarlo |
| --- | --- |
| La respuesta original termina en «no puedes» sin continuación registrada. | Confirmar si había una frase adicional y cuál era. |
| El detalle de los tres niveles de prueba y del recorte continuo necesita criterios operativos. | Acordar criterios al iniciar el desarrollo, sin cuota numérica. |

[Volver al índice](README.md)
