# Product

<!-- impeccable:product-schema 1 -->

Alcance: solo el Manager (`apps/manager`). La tienda (`apps/web`) es otro producto, con otra audiencia y un sistema de diseño independiente. Las reglas de negocio vigentes viven en [docs/planificacion](../../docs/planificacion/README.md); si algo difiere, prevalece esa documentación.

## Platform

web

## Users

**Usuario principal: Atención y ventas.** Atiende pedidos y consultas por WhatsApp, redes sociales y teléfono. Necesita consultar catálogo y stock y gestionar clientes mientras responde. No modifica precios ni ve costos. Cuando dos perfiles necesitan cosas distintas, se prioriza este.

**Usuarios secundarios:**

- **Administración:** gestiona usuarios, permisos, precios y todas las operaciones internas. Es quien modifica catálogo y stock, y la única que ve costos.
- **Preparación y despacho:** consulta los datos necesarios para preparar, revisar, empacar y despachar pedidos. Hoy no tiene acceso a catálogo, inventario ni clientes, y todavía no existen pantallas para su trabajo.

Una persona puede tener varios perfiles y sus permisos se suman.

## Product Purpose

MrConfetti compra artículos de fiesta a proveedores y los revende en Guatemala. El Manager es la herramienta interna para operar ese negocio, que hoy se lleva entre Excel y una aplicación móvil sencilla.

El problema que el negocio quiere resolver es que hoy no hay forma de saber qué pedidos están pendientes de preparar. El backend de pedidos manuales ya permite responderlo; las pantallas siguen sin autorizar.

Tiene éxito cuando el personal puede responder con datos confiables qué hay disponible y no se compromete dos veces la misma mercadería.

## Positioning

La tienda en línea y los canales atendidos por el personal comparten un único stock. Un pedido manual aparta unidades al registrarse, y el inventario distingue empaques cerrados de unidades sueltas: cien globos sueltos no equivalen a una bolsa cerrada.

## Operating Context

- Se usa en computadora, teléfono y tablet. Las tareas principales deben poder completarse en los tres.
- La consulta de stock y clientes ocurre mientras se atiende a alguien por otro canal.
- Hay una sola empresa y una sola bodega, ordenada por estantes, cajas y ubicaciones. El sistema todavía no registra ubicaciones.
- Hoy los productos se identifican por nombre descriptivo, por ejemplo «globo plateado tamaño #5». No hay lectores de códigos de barras.
- Preparar, revisar y empacar puede hacerlo la misma persona o personas distintas.

## Capabilities and Constraints

**Pantallas disponibles**

- **Catálogo:** productos, variantes por tamaño, color, diseño y material, y presentaciones con empaque, unidades y venta solo completa.
- **Inventario:** existencia, reservado y disponible por presentación, registro de movimientos e historial.
- **Clientes:** personas o empresas, NIT o consumidor final y varias direcciones.
- **Acceso:** inicio de sesión, perfil propio, aceptación de invitaciones y pantalla sin acceso.

**Límites que toda pantalla debe respetar**

- La navegación y las acciones dependen de las capacidades de cada persona. Los costos nunca se muestran a quien no tiene permiso.
- Archivar es reversible y no borra datos. Lo archivado se oculta por defecto y es de solo lectura.
- Una presentación con movimientos no puede cambiar de empaque ni de unidades.
- El historial de movimientos es inmutable. Un ajuste exige motivo y ningún movimiento puede dejar el disponible o el reservado en negativo.
- El acceso es solo por invitación de Administración. La invitación vence a las 24 horas y es de un solo uso.
- Montos en quetzales. Los precios publicados incluyen IVA.

**Sin autorizar:** pantallas de pedidos, cotizaciones, compras, precios y ventas. No deben aparecer como disponibles ni como promesa en la interfaz.

**Decisiones abiertas:** formato del código interno, kits, apertura de bolsas, ubicaciones, conteos físicos, prioridad y cola de preparación, y matriz detallada de permisos.

## Brand Commitments

- Nombre visible: «MrConfetti Manager».
- La interfaz está en español.
- El sistema de diseño es propio del Manager: no comparte estilos, componentes ni paquetes de UI con la tienda.
- Existe un logotipo en `apps/web/public/mrconfetti-logo.webp`. El Manager no lo usa hoy y no está decidido si debe usarlo.
- La voz de la interfaz no está definida.

## Evidence on Hand

- Reglas y respuestas originales del negocio en `docs/planificacion/`.
- Datos simulados para pruebas en `apps/tests/e2e/helpers/`. No son datos reales.
- No hay métricas de uso, volúmenes de operación, testimonios ni investigación con usuarios. No se deben inventar.

## Product Principles

1. **Responder mientras se atiende.** Encontrar un producto y su disponibilidad es la tarea más frecuente a proteger.
2. **La disponibilidad no admite ambigüedad.** Existencia, reservado y disponible son cantidades distintas, igual que empaque cerrado y unidades sueltas.
3. **Decir la verdad sobre cada resultado.** Si no se sabe si una operación se guardó, se dice; no se muestra éxito ni se invita a repetirla a ciegas.
4. **Mostrar solo lo que cada persona puede hacer.** Los permisos definen la pantalla, no un aviso posterior.
5. **Corregir sin borrar.** Se archiva, se ajusta y se conserva el historial.

## Accessibility & Inclusion

Requisito: WCAG 2.2 nivel AA en tema claro y oscuro, incluidos contraste, uso completo con teclado, foco visible y tamaño mínimo de los objetivos táctiles. El cumplimiento actual todavía no fue auditado.
