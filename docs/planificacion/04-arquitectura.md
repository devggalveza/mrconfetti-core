# Arquitectura de referencia

**Estado actual: preparación técnica.** El repositorio ya tiene una base modular, contratos API compartidos y pruebas; los módulos comerciales no están autorizados.

## Estructura actual

| Área | Ubicación | Responsabilidad actual |
| --- | --- | --- |
| Contratos API | `packages/api/src` | Esquemas Zod, contratos planos `healthRoute` y `privateRoute`, y documento OpenAPI compartido (`createOpenApiDocument`, `openApiDocument`). |
| Servidor | `apps/server/src` | `app.ts` compone CORS, auth en `/api/auth/*`, módulos y raíz `/`; `index.ts` cablea entorno y Better Auth. `modules/system` expone `/health`, `/openapi.json` y `/docs`; `modules/private` expone `/private` con sesión. |
| Pruebas | `apps/tests` | Vitest en `unit` (contratos) e `integration` (app HTTP); Playwright en `e2e`. |
| Frontends | `apps/web`, `apps/manager` | Tienda en TanStack Start (`web`) y Manager en Next.js con shadcn/ui (`manager`). Sin lógica comercial nueva. |
| Paquetes de soporte | `packages/auth`, `packages/db`, `packages/env` | Better Auth, Drizzle con SQLite y validación de entorno. |

El stack y la evidencia de sus partes se consultan en [bts.jsonc](../../bts.jsonc); las versiones instaladas, en los manifiestos y `bun.lock`.

## Convenciones de extensión

- **Contrato primero:** definir esquemas Zod y la definición plana de ruta en `packages/api/src/contracts`; exportarla desde `packages/api/src/index.ts`. Si cambia el documento público, actualizar `document.ts` y `packages/api/src/openapi.json`.
- **Rutas del servidor:** en `apps/server/src/modules/<módulo>/index.ts`, importar el contrato desde `@mrconfetti-core/api`, envolverlo con `createRoute` de `@hono/zod-openapi` y registrarlo con `app.openapi` sin duplicar definiciones inline.
- **Dependencias y auth:** inyectar CORS y auth mediante `createApp`; conservar el montaje `/api/auth/*` y el reenvío de cabeceras. Las respuestas deben conservar status y cuerpo declarados por el contrato.
- **Documentación pública:** `/openapi.json` sirve el documento compartido y `/docs` la referencia Scalar. No separar la definición pública del contrato.
- **Código y pruebas:** código en inglés y sin comentarios; documentación en español. Agregar pruebas unitarias o de integración en `apps/tests`; validar con `bun run test`, `bun run --cwd apps/tests test`, typechecks por paquete y `bun run lint`.

## Decisiones de negocio pendientes

- **Módulos comerciales:** catálogo, inventario, pedidos, compras, precios, clientes y ventas quedan para la etapa siguiente, con autorización explícita. La base técnica aislada del acceso del personal se rige por [Acceso interno](10-acceso-interno.md) y no autoriza módulos comerciales ni migraciones. No implementar lógica comercial a partir de ejemplos o del boceto.
- **Alcance del Manager:** perfiles e invitación del personal confirmados en [Acceso interno](10-acceso-interno.md); faltan la matriz detallada de permisos, la validación de pagos por rol, el ciclo de vida de invitaciones y la creación de la primera cuenta de Administración.
- **Operación y datos:** validar reglas de stock por canal, uso de SQLite en producción, búsqueda, almacenamiento de imágenes e integraciones según necesidades comprobadas.

Las reglas de desarrollo acordadas están en [Reglas de desarrollo](08-desarrollo.md).

[Volver al índice](README.md)
