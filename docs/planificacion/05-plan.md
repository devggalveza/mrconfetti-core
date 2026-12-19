# Plan por etapas

**Etapa actual: descubrimiento.** El orden es una propuesta, no un cronograma aprobado. El siguiente paso es validar una compra real desde la recepción hasta la primera venta por unidad.

## Decisiones confirmadas en las últimas rondas

Las respuestas sobre reservas, pagos, clientes, cotizaciones, preparación, envíos, documentos y notificaciones están incorporadas en [Del pedido al despacho](03-pedidos.md) y [Catálogo e inventario](02-inventario.md). Esta tabla resume el punto de partida; las reglas completas viven en esos documentos.

| Tema | Decisión confirmada |
| --- | --- |
| Reserva de stock | Un pedido registrado por el vendedor aparta stock de inmediato; la cotización no aparta; la reserva dura un tiempo determinado y se libera automáticamente, con duración aún sin confirmar. Las 2 h no son una regla fija. |
| Pagos | Transferencia y depósito con comprobante enviado por WhatsApp, revisión de la cuenta bancaria y almacenamiento del comprobante en el sistema. El pago es siempre completo y no se recibe efectivo directo. El contraentrega por ubicación se mantiene: el transportista cobra directamente al cliente, entrega luego el dinero a MrConfetti y cobra una comisión adicional; faltan tarifas y control de remesas. |
| Clientes | No todos los clientes se registran; el NIT puede ser consumidor final; se admiten varias direcciones de entrega; existen compras empresariales; se puede comprar en la tienda en línea sin crear cuenta. |
| Cotizaciones | Se generan en PDF con logotipo de MrConfetti y fecha de vencimiento. No reservan stock y una cotización aceptada se convierte en pedido sin volver a ingresar todos los productos. |
| Preparación | Preparar, revisar y empacar puede hacerlo la misma persona o personas diferentes. No se asigna cada pedido a un empleado específico. Se registra quién preparó, revisó y empacó. Existen pedidos urgentes o prioritarios y no hay hora límite diaria de despacho. |
| Envíos y contraentrega | Solo se despacha mediante terceros: Cargo Expreso y una empresa de envíos adicional. Cobertura a toda Guatemala. El precio depende del transportista y varía por departamento, municipio, zona o distancia, y también por peso y tamaño del paquete. Existe envío gratuito a partir de un monto aún no definido. No hay retiro en bodega ni en establecimiento. La contraentrega existe solo en zonas habilitadas por cada transportista; el transportista cobra al cliente, entrega luego el dinero a MrConfetti y cobra una comisión adicional. Se debe controlar cuánto dinero tiene pendiente de entregar cada transportista. |
| Documentos y facturación | Hoy no se emiten facturas electrónicas, no se usa directamente la plataforma de la SAT ni un certificador y no hay proveedor de facturación. Los precios publicados incluyen IVA. El negocio indicó que facturaría al despachar y por el momento no quiere generación automática de facturas. Necesita imprimir recibos, órdenes de entrega u otros documentos. La aplicabilidad fiscal debe validarla el asesor fiscal. |
| Notificaciones y portal | Desean enviar confirmaciones automáticas por WhatsApp y correos electrónicos, y notificar al personal cuando entra un pedido nuevo o se carga un comprobante de pago. No quieren que el cliente consulte el estado del pedido desde la página. |

## Preguntas pendientes, en orden de trabajo

Esta tabla conserva solo las decisiones abiertas.

| Bloque | Decisiones que faltan | Evidencia para cerrar el bloque |
| --- | --- | --- |
| 1. Catálogo e inventario | Código asignado por el sistema (formato e impresión), productos de venta completa, apertura de bolsas, kits, ubicaciones y conteos | Seguir una bolsa cerrada y una venta de sueltos con un ejemplo real. |
| 2. Compras y precios | Prorrateo del flete, cambios de costo, fórmulas y redondeo, descuentos por cantidad y promociones | Conciliar una compra con sus existencias y precios de venta. |
| 3. Pedidos y stock | Reserva: duración exacta (las 2 h no son regla confirmada), disparador en la tienda en línea, si el plazo se extiende o libera durante la validación del pago o al confirmar el pedido. Campos obligatorios. Prioridad de pedidos. Validación de pagos por rol. Cola de preparación sin implementar, faltantes, cancelaciones, no recepción y salida física. Registro de quién preparó, revisó y empacó. | Recorrer un pedido web y uno de WhatsApp (con y sin cotización) hasta la cola de preparación y el despacho; resolver dos pedidos simultáneos y una cancelación sin duplicar movimientos; validar el ejemplo de los 10 globos plateados y un vencimiento durante la validación del pago. |
| 4. Cobro y venta | Confirmados: transferencia, depósito y contraentrega por zona habilitada; MrConfetti no recibe efectivo directo; en contraentrega el transportista cobra al cliente, entrega el dinero después y cobra comisión; pago siempre completo; comprobante por WhatsApp, revisión de cuenta y almacenamiento; precios publicados incluyen IVA; sin facturación electrónica, SAT, certificador ni proveedor actualmente; el negocio indicó facturación al despachar y sin automatización por ahora; necesita otros documentos impresos. Faltan: quién valida, conciliación y comisión de contraentrega, compras en dólares al importar, aplicabilidad fiscal/FEL/IVA con asesor fiscal, reglas de los pagos en línea próximos, detalle de documentos a imprimir y si la factura será manual o integrada. | Validar con el negocio y su asesor fiscal cuándo cobrar, reconocer la venta y facturar; recorrer un pedido pagado por transferencia y otro contraentrega. |
| 5. Distribución | Confirmados: solo entregas por terceros (Cargo Expreso y una empresa de envíos adicional); cobertura a toda Guatemala; precio según transportista, departamento, municipio, zona o distancia, y también por peso y tamaño; existe envío gratuito con monto pendiente; sin retiro en bodega; contraentrega solo en zonas de cada tercero, con cobro directo, entrega posterior del dinero y comisión; control de dinero pendiente por transportista; guías actuales en página del proveedor/transportista o personalizadas para transportistas independientes. Faltan: tarifario exacto, monto del envío gratuito, nombre de la segunda empresa de envíos, comisión por transportista, zonas de contraentrega, plazos y conciliación de remesas, si las guías se copian o generan automáticamente, almacenamiento del PDF, enlace de seguimiento por WhatsApp, varios paquetes, campos de la guía personalizada, entregas fallidas, cancelaciones, reenvíos (se conoce cobro extra) y devoluciones. | Recorrer un despacho normal, uno exprés, uno contraentrega y otro rechazado. |
| 6. Personas y datos | Confirmados: preparación y atención pueden ser la misma o distintas personas; no se asigna empleado por pedido; se registra quién preparó, revisó y empacó; no todos los clientes se registran, NIT consumidor final, varias direcciones y compra en la tienda sin cuenta; desean confirmaciones automáticas por WhatsApp y correos, notificaciones al personal por pedido nuevo o comprobante cargado, y no quieren consulta de estado del cliente en la página. Faltan: roles, permisos, auditoría, reportes, Excel, app móvil, destinatarios y plantillas de notificaciones y confirmaciones. | Identificar quién hace cada operación y qué fuente contiene los datos válidos. |
| 7. Operación técnica | Volúmenes, concurrencia, disponibilidad, infraestructura y recuperación | Acordar criterios para elegir almacenamiento, despliegue y respaldos. |
| 8. Reglas de desarrollo | Continuación de la frase truncada «no puedes …»; convivencia del prompt del Manager (Next.js) con el stack existente (TanStack Start); ubicación del proyecto de pruebas; herramienta y reglas del linter. Acordado: sin cuota fija de pruebas, solo recortar a las vitales; worktree, commit y PR por agente o tarea desde el desarrollo. | Confirmar la frase faltante y revisar [Reglas de desarrollo](08-desarrollo.md) antes de iniciar el desarrollo. |

## Reglas de desarrollo

Durante el descubrimiento solo se documentan las reglas de desarrollo, la calidad y el flujo de trabajo. Están detalladas en [Reglas de desarrollo](08-desarrollo.md) y resumidas en [AGENTS.md](../../AGENTS.md). El flujo de worktree, commit y PR aplica desde que empieza el desarrollo, no en esta etapa. El prompt del Manager registrado allí es de uso futuro y no se ejecutó.

## Entregas propuestas después de validar las reglas

1. **Diseño técnico:** modelo de datos, contratos de API, permisos, pruebas y estrategia de transición. Revisar antes de implementar.
2. **Gestión interna:** acceso del personal, catálogo, compras e inventario. Validar que una recepción, una apertura y un ajuste se puedan conciliar.
3. **Gestión comercial:** clientes, cotizaciones, pedidos manuales y web, cola de preparación, reservas, ventas, cobros y despacho. Recorrer un pedido de WhatsApp con y sin cotización hasta la salida del paquete.
4. **Ecommerce integrado:** conectar catálogo, carrito y checkout al mismo flujo. Verificar que el Manager vea el pedido web y ambos canales coincidan en disponibilidad. Los pagos en línea desde la página son próximos y requieren reglas propias antes de prometerse.
5. **Salida controlada:** validar integraciones necesarias, datos iniciales, reportes, seguridad, carga, restauración de respaldos y capacitación antes de operar con datos reales.

Las obligaciones fiscales, los pagos y las guías necesarios para cada entrega deben resolverse antes de usarla en producción. No hay autorización para iniciar estas entregas. Al comenzar el desarrollo rigen las reglas de [Reglas de desarrollo](08-desarrollo.md).

[Volver al índice](README.md)
