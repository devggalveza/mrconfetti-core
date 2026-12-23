# mrconfetti-core

Created with [Better Fullstack](https://github.com/Marve10s/Better-Fullstack).

## Applications and resources

- **tanstack-start** (typescript, frontend): `apps/web`; part `frontend:typescript:tanstack-start`
- **hono** (typescript, backend): `apps/server`; part `backend:typescript:hono`
- **sqlite** (universal, database): `packages/db`; part `database:universal:sqlite`
- **turborepo** (universal, workspaceRunner): `.`; part `workspacerunner:universal:turborepo`

## Setup

Install the SDKs for the selected languages before preparing dependencies. SwiftUI needs macOS, Xcode, and XcodeGen; Kotlin Android apps need a JDK and Android SDK; Flutter needs the Flutter SDK. Rust web apps also need the WebAssembly target and Trunk or Dioxus CLI.

JavaScript dependencies are installed at the workspace root. Each native application keeps its own toolchain. Native package scripts require `bash` on PATH; install Git Bash on Windows. Run the shell commands below in Bash.

If dependencies were not prepared during creation, run:

```sh
bun install
```

Copy each application's `.env.example` to `.env` when present and configure database credentials before starting database-backed services.

## Acceso a datos con Drizzle

Drizzle es obligatorio para todo acceso a datos. Aplica a cualquier persona o agente que modifique el código.

- Las tablas se definen en el `schema.ts` de cada módulo.
- Las consultas usan el generador de consultas de Drizzle. Las funciones de dominio reciben la base Drizzle (`Database` de `packages/db/src/database.ts`).
- Las escrituras pasan por `withWriteTransaction` de `packages/db/src/database.ts`; las lecturas consistentes usan `db.batch` y nunca `db.transaction`, que toma el bloqueo de escritura.
- Los fragmentos `sql` de Drizzle se usan solo para expresiones que el generador no puede expresar, como `json_each` o `PRAGMA`.
- No se escriben consultas SQL a mano ni se consultan datos con `@libsql/client` directamente.
- Las migraciones se generan con `bun run --cwd packages/db db:generate` en el único historial de `packages/db/src/migrations/`; los triggers, que Drizzle no modela, se agregan con `bun run --cwd packages/db db:generate --custom --name=<nombre>`. No apliques migraciones a una base real y recreá cualquier base SQLite local creada antes de este historial.
- El linter lo verifica: `bun run lint` (Oxlint) rechaza las importaciones estáticas, de tipo y dinámicas de `@libsql/client` y `libsql` en `apps/` y `packages/`, salvo en `packages/db/src/index.ts`, `packages/db/src/database.ts`, `packages/db/src/staff/bootstrap.ts` y los ayudantes de prueba de `apps/tests/integration/helpers/`; también rechaza `sql.raw(...)` y el acceso a `$client` fuera de `packages/db/src/database.ts`. La regla reconoce importaciones y propiedades por nombre; no detecta alias, `require` ni `createRequire`.

La regla detallada está en [Reglas de desarrollo](docs/planificacion/08-desarrollo.md#acceso-a-datos-con-drizzle).

## Manager y validaciones

El Manager usa TanStack Start y shadcn/ui en el puerto 3002. Ejecutá `bun run dev:manager` para iniciarlo por separado. La skill de shadcn se instala localmente con `npx skills add shadcn/ui --skill shadcn -a codex` y no forma parte de la aplicación.

Consultá [la guía de desarrollo](docs/planificacion/08-desarrollo.md) para instalar Chromium y ejecutar Oxlint, Vitest y Playwright.

## Entorno local con administrador

El entorno de los agentes sigue usando `local.db` y `apps/server/.env`. Para probar a mano hay un entorno separado en `local-admin.db`, con sus propios `apps/server/.env.admin.local`, `apps/manager/.env.admin.local` y `apps/web/.env.admin.local`, y puertos propios: servidor 3100, tienda 3101 y Manager 3102.

```sh
bun run dev:admin
```

El comando prepara la base si no existe, aplica las migraciones, crea la cuenta administradora verificada con membresía de Administración y luego inicia los tres servicios. Credenciales locales: `admin@mrconfetti.local` / `admin12345`.

- `bun run db:admin:setup`: crea o repara la base y la cuenta sin borrar datos existentes.
- `bun run db:admin:reset`: elimina `local-admin.db` y lo recrea desde cero con la cuenta administradora.

Los archivos `local-admin.db*` y `.env.admin.local` quedan fuera de Git.

## Local development

Start the selected web applications and backend services together:

```sh
bun run dev
```

The supervisor stops the other services when one exits. Native mobile applications run separately so you can choose a simulator or device. Open Kotlin applications in Android Studio.

## Connections

See each application's README and environment file for its local endpoint.

Cross-language clients communicate over HTTP. Framework-specific clients such as tRPC are used only with compatible backends. Generated connection files identify the default backend; additional services retain their own paths and endpoints.
