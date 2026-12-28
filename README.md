# mrconfetti-core

Monorepo de MrConfetti: tienda en línea, Manager interno y API.

## Inicio rápido

Necesitás [Bun](https://bun.sh) y Node.js. En Windows, usá Git Bash.

```sh
bun install
bun run dev:admin
```

`dev:admin` prepara una base local con una cuenta administradora e inicia los tres servicios:

| Servicio | Dirección |
| --- | --- |
| Servidor | http://localhost:3100 |
| Tienda | http://localhost:3101 |
| Manager | http://localhost:3102 |

Credenciales, solo para uso local: `admin@mrconfetti.local` / `admin12345`.

Para recrear la base desde cero, ejecutá `bun run db:admin:reset`. **Borra los datos de `local-admin.db`.**

## Estructura

| Ruta | Contenido |
| --- | --- |
| `apps/web` | Tienda (TanStack Start) |
| `apps/manager` | Manager (TanStack Start y shadcn/ui) |
| `apps/server` | API (Hono y OpenAPI) |
| `apps/tests` | Pruebas (Vitest y Playwright) |
| `packages/` | Contratos, autenticación, base de datos y configuración |

## Comandos

| Comando | Uso |
| --- | --- |
| `bun run dev` | Iniciar todas las apps con el entorno general |
| `bun run dev:manager` | Iniciar solo el Manager (puerto 3002) |
| `bun run build` | Compilar |
| `bun run lint` | Validar el código |
| `bun run check-types` | Comprobar tipos |
| `bun run test` | Pruebas unitarias y de integración |
| `bun run test:e2e` | Pruebas de extremo a extremo |

`bun run dev` requiere configurar antes las variables de entorno de cada app; si la app incluye un archivo de ejemplo, partí de él. Para las pruebas de extremo a extremo, instalá Chromium con `cd apps/tests && bunx playwright install chromium`.

## Acceso a datos

Drizzle es obligatorio para todo acceso a datos y el linter controla los accesos directos. Consultá las [reglas completas](docs/planificacion/08-desarrollo.md#acceso-a-datos-con-drizzle).

## Documentación

- [Planificación](docs/planificacion/README.md): negocio, alcance y decisiones.
- [Guía de arquitectura](docs/guias/arquitectura.md): capas, reglas y cómo agregar una operación.
- [Arquitectura de referencia](docs/planificacion/04-arquitectura.md): rutas y permisos de la API.
- [Desarrollo](docs/planificacion/08-desarrollo.md): reglas, pruebas y flujo de trabajo.
- [AGENTS.md](AGENTS.md): guía para agentes de IA.
