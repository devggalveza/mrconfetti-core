# Arquitectura de referencia

**Propuesta del boceto:** dos aplicaciones con un backend compartido. El Manager es una aplicación prevista, no una carpeta que ya exista en el repositorio.

| Área | Ubicación | Responsabilidad propuesta |
| --- | --- | --- |
| Ecommerce | `apps/web` | Catálogo público, categorías, búsqueda, carrito, checkout, cuenta y pedidos del cliente. |
| Manager | `apps/manager` (propuesta) | Productos, proveedores, compras, inventario, clientes, pedidos manuales y web, ventas, guías y usuarios internos. |
| Backend | `apps/server` | Validar permisos, precios y disponibilidad; coordinar cambios de inventario y pedidos sin duplicar reglas por canal. |

## Base técnica existente

El proyecto usa TypeScript, Bun y Turborepo. El frontend usa TanStack Start, Vite, Tailwind y shadcn/ui. El servidor usa Hono. El repositorio incluye paquetes para API/OpenAPI, autenticación con Better Auth y datos con Drizzle y SQLite. También contempla Zod, Typesense y Vitest.

El stack se consulta en [bts.jsonc](../../bts.jsonc) y las versiones instaladas en los manifiestos y el archivo de bloqueo. El catálogo y el carrito existentes son puntos de partida, no evidencia de integración con existencias reales.

## Prácticas de desarrollo acordadas

Las reglas para cuando empiece el desarrollo están en [Reglas de desarrollo](08-desarrollo.md): arquitectura limpia y sin antipatrones, código en inglés sin comentarios, pruebas unitarias, de integración y end-to-end en un proyecto dedicado, Playwright para interfaz y extremo a extremo, linter para validar calidad en lugar de skills, y un worktree, commit y PR por agente o tarea.

El proyecto base incluye Vitest. Playwright está confirmado para UI y pruebas de extremo a extremo. Quedan por definir la ubicación del proyecto de pruebas y la herramienta de lint. El Manager se creará con Next.js y shadcn/ui; la tienda existente seguirá usando TanStack Start. Falta definir la integración del Manager en el monorepo.

## Decisiones técnicas por validar

- Empezar con un backend modular, no microservicios. El Manager podría reutilizar TanStack Start, TypeScript y Vite sin copiar la interfaz de la tienda.
- Centralizar la comprobación y reserva de existencias en una sola operación para que dos canales no comprometan la misma unidad.
- Evaluar SQLite para producción según escrituras simultáneas, volumen, alojamiento, copias de seguridad y recuperación. No hay decisión de migrar a PostgreSQL.
- Definir permisos de personal y clientes, almacenamiento de imágenes, búsqueda e integraciones según necesidades comprobadas.

[Volver al índice](README.md)
