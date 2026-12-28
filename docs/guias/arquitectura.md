# Guía de arquitectura

Cómo está organizado el código y dónde va cada cambio. El detalle de rutas y permisos está en [Arquitectura de referencia](../planificacion/04-arquitectura.md).

## Recorrido de una solicitud

```text
Manager ──HTTP──> módulo del servidor ──> función de dominio ──> SQLite
                        │                  (packages/db)
                        └── contrato compartido (packages/api)
```

1. El Manager llama a la API y valida la respuesta con el contrato.
2. El módulo comprueba sesión y permiso, y valida la entrada.
3. La función de dominio aplica las reglas de negocio y accede a los datos.
4. El módulo convierte el resultado o el error en una respuesta HTTP.

## Qué va en cada capa

| Capa | Ubicación | Hace | No hace |
| --- | --- | --- | --- |
| Contrato | `packages/api/src/contracts/<módulo>.ts` | Esquemas Zod, rutas y tipos públicos | Lógica ni acceso a datos |
| Dominio | `packages/db/src/<módulo>/` | Tablas, reglas, transacciones y errores con código | Conocer HTTP, sesiones o Hono |
| Módulo HTTP | `apps/server/src/modules/<módulo>/index.ts` | Permisos, validación y traducción de errores | Consultar la base o repetir reglas |
| Composición | `apps/server/src/app.ts` e `index.ts` | `app.ts` registra módulos; `index.ts` inyecta la base y Better Auth | Contener reglas de negocio |
| Pantallas | `apps/manager/src/routes` y `src/lib` | Mostrar datos y llamar a la API | Importar `packages/db` |

## Reglas de dependencias

- `apps/manager` depende solo de `@mrconfetti-core/api`; nunca de `db`, `auth` ni del servidor.
- El Manager y la tienda no se importan entre sí ni comparten UI o estado.
- `packages/db` no importa `api`, `auth` ni ninguna app.
- `packages/api` solo toma de `db` las convenciones de valores (`db/conventions`).
- Los módulos HTTP reciben sus operaciones por parámetro. De `packages/db` importan tipos y ayudantes de error, no la instancia `db`.

## Reglas de diseño

- **Una regla, un lugar.** Las reglas de negocio viven en el dominio. La pantalla puede anticipar un error, pero el servidor siempre lo valida.
- **Permisos en el servidor.** Cada ruta del personal usa `createStaffGuard` con una capacidad. Ocultar un botón no es seguridad.
- **El actor sale de la sesión**, nunca del cuerpo de la solicitud.
- **Errores con código.** El dominio lanza errores con código y el módulo los traduce a 400, 404, 409 o 500, sin exponer datos personales ni detalles internos.
- **Todo o nada.** Los cambios relacionados van en una sola `withWriteTransaction`.
- **Archivar, no borrar** productos, variantes, presentaciones, clientes y direcciones.
- **Stock solo por movimientos.** El libro de inventario es de solo agregado; no se edita una cantidad directamente.
- **Valores:** dinero en centavos enteros, fechas en milisegundos UTC e identificadores UUID, según `packages/db/src/conventions.ts`.

## Agregar una operación

Usá `customers` como módulo de referencia.

1. Confirmá que el módulo esté autorizado en [AGENTS.md](../../AGENTS.md).
2. Definí esquemas y ruta en el contrato, exportalos en `packages/api/src/index.ts` y registralos en `document.ts`.
3. Escribí la función de dominio. Si cambian las tablas, editá `schema.ts` y generá la migración.
4. Registrá la ruta en el módulo con `createRoute`, `app.openapi` y su permiso.
5. Agregá la dependencia en `app.ts` y conectala con la base en `index.ts`. Si usa un método HTTP nuevo, sumalo a `allowMethods` de CORS.
6. Actualizá `packages/api/src/openapi.json` y comprobalo con `bun run --cwd packages/api openapi:verify`.
7. Agregá las pruebas vitales en `apps/tests`: contrato en `unit`, dominio y HTTP en `integration`, pantalla en `e2e`.

Si el módulo es nuevo, agregá también su `schema.ts` a `packages/db/drizzle.config.ts`.

## Antes de terminar

- [ ] Cada regla está en su capa y no se repite.
- [ ] La ruta exige el permiso correcto.
- [ ] El contrato y `openapi.json` coinciden.
- [ ] Pasan `bun run lint`, `bun run check-types` y `bun run test`.
