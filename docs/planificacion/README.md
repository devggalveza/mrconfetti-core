# MrConfetti Core · Planificación

**Fase: preparación técnica con autorización comercial parcial.** El usuario autorizó el desarrollo comercial para catálogo e inventario (backend), clientes (backend) y pedidos manuales con reserva (backend) ([P110](07-historial-preguntas.md#p110)), además de las pantallas del Manager para catálogo, inventario y clientes sobre las APIs existentes; cotizaciones, compras, precios, ventas, el despliegue, las migraciones de base real y las pantallas del Manager para pedidos siguen sin autorizar. El acceso interno del personal, el catálogo, el inventario, los clientes y los pedidos cuentan con esquemas Drizzle incluidos en el único historial de migraciones de desarrollo (`packages/db/src/migrations/`), sin aplicar a una base real; una base local creada antes sin ese historial debe recrearse y, si le falta `0002_orders.sql`, las rutas de pedidos fallan y el barrido de vencimientos registra un fallo cada minuto (ver [Acceso interno](10-acceso-interno.md) y [Persistencia](09-persistencia.md)).

## Ruta de lectura para agentes

1. Leé [Negocio y alcance](01-negocio.md) antes de proponer cambios. La decisión de trabajar con una sola empresa reemplaza el boceto inicial.
2. Para productos, variantes, ubicaciones y stock, consultá [Catálogo e inventario](02-inventario.md).
3. Para ventas web o manuales, consultá [Del pedido al despacho](03-pedidos.md).
4. Para ubicar responsabilidades, revisá [Arquitectura](04-arquitectura.md).
5. Para compras, moneda, costos y precios, consultá [Compras y precios](06-compras-precios.md).
6. Para continuar la conversación, usá [Plan por etapas y decisiones pendientes](05-plan.md).
7. Para consultar las preguntas y respuestas originales, revisá el [Historial de preguntas y respuestas](07-historial-preguntas.md).
8. Para conocer las reglas acordadas para el desarrollo futuro (pruebas, linter, worktree y PR), revisá [Reglas de desarrollo](08-desarrollo.md).
9. Para identificadores, dinero, fechas, relaciones y transacciones técnicas, revisá [Persistencia](09-persistencia.md).
10. Para perfiles del personal, invitaciones y alcance técnico del acceso interno, revisá [Acceso interno](10-acceso-interno.md).

Los asistentes tienen un resumen en [AGENTS.md](../../AGENTS.md).

## Cómo interpretar y actualizar el plan

- **Confirmado:** decisión del negocio o descripción de la operación actual. No significa que el software ya lo haga.
- **Propuesta:** alternativa a validar. Los ejemplos y criterios de prueba no son políticas aprobadas.
- **Pendiente:** no deduzcas la respuesta de una pantalla, de datos de ejemplo ni de una tecnología instalada.

Al recibir una respuesta, actualizá la regla en su documento y el pendiente correspondiente en el plan. Si cambia una decisión, indicá qué reemplaza. No mantengas dos versiones activas de una misma regla.
