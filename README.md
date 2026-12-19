# mrconfetti-ecommerce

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

## Manager y validaciones

El Manager usa Next.js y shadcn/ui en el puerto 3002. Ejecutá `bun run dev:manager` para iniciarlo por separado. La skill de shadcn se instala localmente con `npx skills add shadcn/ui --skill shadcn -a codex` y no forma parte de la aplicación.

Consultá [la guía de desarrollo](docs/planificacion/08-desarrollo.md) para instalar Chromium y ejecutar ESLint, Vitest y Playwright.

## Local development

Start the selected web applications and backend services together:

```sh
bun run dev
```

The supervisor stops the other services when one exits. Native mobile applications run separately so you can choose a simulator or device. Open Kotlin applications in Android Studio.

## Connections

See each application's README and environment file for its local endpoint.

Cross-language clients communicate over HTTP. Framework-specific clients such as tRPC are used only with compatible backends. Generated connection files identify the default backend; additional services retain their own paths and endpoints.
