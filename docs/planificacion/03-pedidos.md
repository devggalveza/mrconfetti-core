# Del pedido al despacho

**Confirmado:** los pedidos llegan por la tienda o por canales atendidos por el personal: WhatsApp, redes sociales y teléfono. Comparten inventario. Hoy los pedidos recibidos por WhatsApp no se registran en un sistema; el personal los atiende, los lista y el equipo de preparación los arma.

**Problema a resolver:** no existe hoy una forma de saber qué pedidos están pendientes de preparar. Es un caso que el negocio quiere resolver.

## Operación actual

| Aspecto | Confirmado |
| --- | --- |
| Datos del cliente | Se solicitan nombre, teléfono, ubicación y NIT (Número de Identificación Tributaria). Se puede comprar como consumidor final sin proporcionar NIT. Se admiten varias direcciones de entrega. Falta definir cuáles son los datos obligatorios. |
| Registro de productos | Hoy no existe un registro sistemático; el vendedor toma los productos solicitados por WhatsApp. Decisión confirmada: el pedido registrado por el vendedor aparta stock al instante (ver [Reserva de stock](#reserva-de-stock)). |
| Cotizaciones | Dos formas: con cotización (clientes empresariales que la solicitan) y sin cotización (cuando el cliente quiere comprar de una vez). Se generan en PDF con logotipo y fecha de vencimiento; no reservan stock. Ver [Cotizaciones](#cotizaciones). |
| Confirmación | El pedido se considera confirmado cuando se confirma la recepción del pago. También puede ser pago contraentrega, siempre que el cliente haya compartido sus datos y la ubicación esté habilitada. En contraentrega, el transportista recibe el dinero del cliente y luego lo entrega a MrConfetti (ver [Envíos, contraentrega y guías](#envíos-contraentrega-y-guías)). |
| Métodos de pago | Transferencias y depósitos. MrConfetti no recibe efectivo directo en sus puntos; en contraentrega cobra el transportista y luego entrega el dinero. El pago contraentrega depende de las zonas habilitadas por cada transportista. Próximamente se prevén pagos en línea desde la página. El pago es siempre completo. |
| Preparación y atención | Hoy hay personal dedicado a preparar, revisar y empacar, y otra persona atiende, responde y lista los pedidos. La preparación y la revisión pueden estar a cargo de la misma persona o de personas diferentes. No se asigna cada pedido a un empleado específico. Se necesita registrar quién preparó, revisó y empacó cada pedido. Existen pedidos urgentes o prioritarios y no hay hora límite diaria de despacho. |
| Guías | Se generan en la página del proveedor o transportista; para transportistas independientes se crean guías personalizadas para que se guíen con esa información. Ver [Guías](#guías). |
| Documentos y facturación | Hoy no se emiten facturas electrónicas y no se usa la plataforma de la SAT ni un certificador; no hay proveedor de facturación. Los precios publicados ya incluyen IVA. El negocio indicó que la factura se genera al despachar y que por el momento no quiere generación automática. También necesita imprimir recibos, órdenes de entrega u otros documentos. Ver [Documentos, facturación y notificaciones](#documentos-facturación-y-notificaciones). |

## Clientes y cuentas

**Confirmado:**
- No todos los clientes quedan registrados para futuras compras.
- Se permite comprar como consumidor final.
- Un cliente puede tener varias direcciones de entrega.
- Existen compras empresariales, aunque no son muy frecuentes.
- Se puede comprar desde la tienda en línea sin crear una cuenta.

**Pendiente:** qué datos son obligatorios en cada caso, cuándo se registra un cliente y cuándo se atiende como invitado, y cómo se asocian las direcciones a un cliente registrado o a un invitado.

**Implementado en desarrollo aislado:** la persistencia de clientes y direcciones de entrega vive en `packages/db/src/customers/`: tipo `individual` o `business`, nombre, teléfono, NIT o consumidor final, varias direcciones por cliente y archivo lógico reversible en lugar de borrado. Las rutas de clientes permiten archivar y desarchivar clientes y direcciones; desarchivar limpia solo la marca propia sin borrar datos. No vincula cuentas de la tienda ni usuarios internos y no fija los datos obligatorios ni el manejo de invitados, que siguen pendientes. La persistencia de clientes forma parte del historial Drizzle de `packages/db/src/migrations/`; ninguna migración se aplicó a una base real y una base local creada antes sin ese historial debe recrearse.

## Cotizaciones

**Confirmado:**
- Hoy se generan en PDF.
- Deben llevar el logotipo de MrConfetti.
- Tienen fecha de vencimiento.
- No apartan stock.
- Una cotización aceptada se convierte en pedido sin volver a ingresar todos los productos.

**Pendiente:**
- Cuánto dura la vigencia y cómo se calcula la fecha de vencimiento.
- Si el precio ofrecido se mantiene cuando posteriormente cambia el precio del producto: el negocio respondió que no lo sabe; queda pendiente de confirmar.
- Cómo se registra la aceptación y quién convierte la cotización en pedido.

## Pago y validación

| Tema | Confirmado |
| --- | --- |
| Medios | Transferencias y depósitos. MrConfetti no recibe efectivo directo en sus puntos. El pago contraentrega por ubicación se mantiene: el transportista cobra directamente al cliente y luego entrega el dinero a MrConfetti. |
| Pago completo | El cliente paga siempre el total; no se permite pagar una parte primero y completar el resto después. |
| Comprobante | El cliente envía una fotografía o captura del comprobante por WhatsApp. |
| Validación | Alguien revisa la cuenta bancaria antes de confirmar que recibió el dinero. |
| Almacenamiento | El sistema deberá almacenar los comprobantes de pago. |
| Contraentrega y transportista | El transportista recibe el dinero del cliente y posteriormente lo entrega a MrConfetti. El transportista cobra una comisión adicional por este servicio. La contraentrega está disponible solo en las zonas que habilita cada tercero. El negocio necesita controlar cuánto dinero tiene pendiente de entregar cada transportista. |

**Pendiente:**
- Quién valida el pago y cuánto demora la revisión.
- Cómo se registra un comprobante rechazado o un pago que no coincide.
- Cómo se controla y concilia el dinero pendiente de cada transportista, y cómo se registra la comisión que cobra el transportista por la contraentrega.
- Qué zonas de contraentrega habilita cada transportista.
- El circuito de los pagos en línea próximos.

## Reserva de stock

**Confirmado:** un pedido registrado por el vendedor aparta los productos en ese momento. Mientras la reserva esté activa, ningún canal puede vender esas unidades. La reserva dura un tiempo determinado y después se libera automáticamente; la duración exacta está pendiente de confirmar. Las cotizaciones no apartan stock.

**Pendiente:**
- Cuánto dura la reserva. Las 2 horas del ejemplo son una promesa del cliente, no una regla confirmada.
- Qué evento inicia una reserva cuando el pedido entra por la tienda en línea. No asumir que la web aparta al registrar el pedido.
- Si el plazo sigue corriendo, se extiende o se libera mientras el pago está en validación.
- Qué ocurre con la reserva cuando el pedido se confirma.
- Cómo se resuelve un pago que llega después de que la reserva se liberó.

### Ejemplo confirmado: 10 globos plateados

Quedan 10 globos plateados. Un cliente los pide todos por WhatsApp y dice que transferirá dentro de dos horas.

| Paso | Qué sucede |
| --- | --- |
| 1 | El vendedor registra el pedido por los 10 globos. |
| 2 | Los 10 quedan apartados de inmediato. |
| 3 | Otro cliente intenta comprar esos mismos 10 desde la tienda en línea y no los encuentra disponibles. |
| 4 | El plazo de dos horas no es la regla de reserva; la reserva se libera cuando venza el tiempo que el negocio defina. |
| 5 | Si el pago se valida antes del vencimiento, el pedido se confirma. Si la validación está en curso cuando vence el plazo, el comportamiento está pendiente de definir. |

**Propuesta:** para una misma presentación, calcular disponible como existencia física menos reservas activas. No sumar empaques cerrados a los sueltos sin aplicar la [regla de apertura](02-inventario.md).

## Preparación de pedidos

### Hoy (confirmado)

- Una persona atiende, responde y lista los pedidos.
- Hay personal dedicado a preparar, revisar y empacar.
- No hay forma de saber qué pedidos están pendientes de preparar; es un caso que quieren resolver.

### Decisiones confirmadas para el sistema

| Tema | Confirmado |
| --- | --- |
| Roles | Preparar, revisar y empacar puede hacerlo la misma persona o personas diferentes. |
| Asignación | No se asigna cada pedido a un empleado específico. |
| Trazabilidad | Se necesita saber quién preparó, revisó y empacó cada pedido. |
| Urgencia | Existen pedidos urgentes o prioritarios. |
| Hora límite | No se trabaja con una hora límite para despachar los pedidos del día. |

### Propuesta para validar

Crear una vista o cola **Pendiente de preparar** con los pedidos confirmados, visible para quien atiende y lista y para quien prepara, revisa y empaca. La cola separaría la atención comercial de la preparación física sin cambiar los roles actuales.

| Ejemplo propuesto | Situación | Qué mostraría la cola |
| --- | --- | --- |
| Contraentrega en zona habilitada | El pedido registrado aparta stock; el cliente comparte sus datos y se acepta pago contraentrega según la ubicación. | Pedido confirmado y pendiente de preparar; el pago se concreta al entregar por medio del transportista, que cobra al cliente, entrega luego el dinero a MrConfetti y cobra una comisión adicional. Validar qué datos son obligatorios, las zonas que habilita cada transportista y cómo se registra la comisión y la remesa. |
| Transferencia o depósito | El pedido registrado aparta stock. El cliente envía el comprobante por WhatsApp y alguien revisa la cuenta antes de confirmar la recepción. | No pasa a pendiente de preparar hasta que se valida el pago. La reserva no depende del pago para apartar, pero su plazo y su cruce con la validación siguen pendientes. |
| Cliente empresarial con cotización | La cotización en PDF no reserva stock. La cotización aceptada se convierte en pedido sin volver a ingresar productos. | Queda en estado de cotización hasta convertirse en pedido; falta definir en qué momento exacto inicia la reserva al convertirse y cómo se registra la aceptación. |
| Pedido urgente | El negocio confirma que existen pedidos urgentes o prioritarios. | La cola debería distinguirlos. Falta definir cómo se marcan, quién los prioriza y cómo se ordena la cola. |

**Límite de la propuesta:** la cola no fija reservas de stock, validación de pagos ni cancelaciones. Esas reglas se describen en sus secciones y varias siguen pendientes.

## Envíos, contraentrega y guías

### Transportistas y cobertura (confirmado)

| Tema | Confirmado |
| --- | --- |
| Transportistas actuales | Trabajan con Cargo Expreso y con una empresa de envíos adicional. |
| Entregas propias | No realizan entregas propias; únicamente despachan mediante terceros. |
| Cobertura | Realizan envíos a toda Guatemala. |
| Retiro en bodega | El cliente no puede recoger personalmente el pedido en bodega ni en establecimiento. |
| Precio del envío | Depende de la empresa de transporte y varía mucho según departamento, municipio, zona o distancia. También depende del peso y del tamaño del paquete. |
| Envío gratuito | Existe envío gratuito a partir de determinado monto; el monto todavía no está definido. |
| Contraentrega | El transportista recibe el dinero directamente del cliente y luego lo entrega a MrConfetti. El transportista cobra una comisión adicional por el servicio. La contraentrega está disponible solo en determinadas zonas y depende de cada tercero. |
| Control de remesas | El negocio necesita controlar cuánto dinero tiene pendiente de entregar cada transportista. |

### Guías

**Confirmado:** las guías se generan en la página del proveedor o transportista; para transportistas independientes se crean guías personalizadas para que se guíen con esa información.

**Pendiente (guías):** si se copian manualmente o se generan automáticamente; si se almacena el PDF; si se comparte un enlace de seguimiento por WhatsApp; cómo se registran los envíos con varios paquetes; y qué campos lleva la guía personalizada.

**Propuesta para las guías:** registrar transportista y número de guía en el pedido.

### Cobros extra y contingencias

**Confirmado:** un envío exprés genera un cobro extra. Se conoce que, si el cliente no recibe y hay que reenviar, el reenvío genera un cobro extra.

**Pendiente (desconocido):** qué sucede cuando un cliente cancela o no recibe el paquete: cuándo se considera cancelado, si se devuelve la mercadería, si hay reembolso y cómo se registra el reenvío. Tampoco se definió el monto o cálculo del extra, quién lo define, si se cobra antes o después del despacho ni cómo se registra el reenvío con su cobro.

**Pendiente de tarifas y contraentrega:** tarifario exacto por transportista (rangos por departamento, municipio, zona o distancia, peso y tamaño); monto o regla del envío gratuito; nombre de la segunda empresa de envíos; comisión por contraentrega de cada transportista y cómo se descuenta o registra; zonas de contraentrega habilitadas por cada tercero; y plazos, comprobantes y conciliación del dinero pendiente de entrega por transportista.

## Pedido, venta y cobro no son sinónimos

**Confirmado:** los precios son los mismos en la tienda y por WhatsApp, y los vendedores no deben modificar manualmente el precio al vender. Ver [Compras y precios](06-compras-precios.md).

**Propuesta:** distinguir la solicitud del cliente, la operación comercial y el dinero recibido. Que el pedido esté confirmado por pago validado o contraentrega no define por sí solo cuándo reconocer la venta, emitir el documento fiscal y registrar el pago. Una guía asignada no prueba que el paquete salió ni que se cobró.

## Documentos, facturación y notificaciones

| Tema | Confirmado |
| --- | --- |
| Facturación actual | No emiten facturas electrónicas. No usan directamente la plataforma de la SAT ni un certificador, y no tienen proveedor de facturación. |
| IVA en los precios | Los precios publicados ya incluyen IVA. |
| Momento de facturación | El negocio indicó que la factura se genera al despachar. |
| Automatización de facturas | Por el momento no quieren que el sistema genere las facturas automáticamente. |
| Otros documentos | Sí necesitan imprimir recibos, órdenes de entrega u otros documentos aparte de la factura. |
| Confirmaciones al cliente | Desean enviar confirmaciones automáticas por WhatsApp y también correos electrónicos. |
| Consulta del cliente | No quieren que el cliente consulte el estado de su pedido desde la página. |
| Notificaciones al personal | Sí necesitan que el personal reciba notificaciones cuando entra un pedido nuevo o se carga un comprobante de pago. |

**Alcance fiscal:** estas respuestas describen la operación y las expectativas del negocio; no son una determinación tributaria. La aplicabilidad de facturación electrónica (FEL), IVA y demás obligaciones debe validarla el negocio con su asesor fiscal antes de implementar.

**Pendiente:** qué documentos se imprimen exactamente, con qué contenido y formato, y cuándo se emiten; cómo se confirman por WhatsApp y correo (plantillas, disparadores y remitente); a qué roles y por qué canal se notifica al personal; y si la factura seguirá siendo manual o se integrará más adelante.

## Pendientes para cerrar las reglas del pedido

| Pendiente | Qué falta definir |
| --- | --- |
| Reserva de stock | Duración exacta (las 2 h no son regla confirmada); evento que inicia la reserva en la tienda en línea; si el plazo se extiende o libera durante la validación del pago; qué pasa con la reserva al confirmar el pedido. |
| Clientes y datos | Campos obligatorios; cuándo se registra un cliente y cuándo se atiende como invitado; manejo de direcciones. |
| Validación del pago | Quién valida, cuánto demora, cómo se registra un comprobante rechazado, cómo se controla y concilia el dinero pendiente y la comisión de cada transportista, qué zonas de contraentrega cubre cada tercero y el circuito de los pagos en línea próximos. |
| Preparación y prioridad | Cómo se marca la urgencia o prioridad, quién la asigna y cómo afecta la cola; cómo se registra quién preparó, revisó y empacó. |
| Cotizaciones | Vigencia exacta; si el precio ofrecido se mantiene al cambiar el precio del producto; cómo se registra la aceptación. |
| Envíos y guías | Tarifario exacto por transportista (zona, distancia, peso y tamaño); monto del envío gratuito; nombre de la segunda empresa de envíos; comisión de contraentrega y control de remesas; si las guías se copian o generan automáticamente, si se guarda el PDF, si se comparte seguimiento por WhatsApp, cómo se manejan varios paquetes y qué campos lleva la guía personalizada. |
| Documentos y notificaciones | Documentos exactos a imprimir, su contenido, formato y momento de emisión; plantillas, disparadores y remitente de WhatsApp y correos; roles y canales de notificación al personal; si la factura será manual o integrada. El cumplimiento fiscal debe validarlo el asesor fiscal. |
| Cancelaciones y no recepción | Información desconocida: no hay regla para cancelar, devolver, reembolsar ni reenviar. Solo se conoce el cobro extra por reenvío. |
| Faltantes y salida física | Qué ocurre si falta una pieza al preparar, qué evidencia confirma la salida y cuándo se descuenta el stock. |

[Volver al índice](README.md)
