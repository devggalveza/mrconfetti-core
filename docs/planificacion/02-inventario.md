# Catálogo e inventario

**Confirmado:** se venden productos simples, variantes, cajas, paquetes, unidades sueltas y kits. Se distingue el empaque cerrado de las unidades sueltas. Cada producto define sus propios atributos de variante ordenados y cada variante guarda valores de texto libre opcionales para esos atributos, limitados al mismo producto; un atributo sin valor no tiene fila de valor, no hay listas de valores predefinidas ni generación automática de combinaciones y una variante sin atributos sigue permitida. Dentro de un producto no se repite la combinación completa de valores de una variante. La regla fija anterior de tamaño, color, diseño y material queda reemplazada hacia adelante; los datos existentes de esos cuatro campos se migran como atributos `Talla`, `Color`, `Diseño` y `Material` con sus valores ([P114](07-historial-preguntas.md#p114)).

**Avance de persistencia:** el catálogo ya guarda productos por nombre descriptivo, atributos de variante propios y ordenados por producto, variantes con valores de atributos opcionales y presentaciones por empaque cerrado o unidades sueltas, con unidades por presentación y marca de venta solo completa. También guarda precio de venta y costo en centavos como datos, con proyección de venta sin costo, y admite editar nombre, atributos y empaque/unidades y archivar o desarchivar de forma reversible ([P107](07-historial-preguntas.md#p107)); lo archivado se oculta por defecto y no admite movimientos de stock nuevos, aunque el historial y las lecturas de stock se conservan, y una presentación con movimientos rechaza cambiar empaque o unidades. El inventario ya registra movimientos de stock por presentación en una sola bodega: recepción, ajuste con signo y motivo obligatorio, reserva y liberación de reserva, con actor opcional y cantidades derivadas de existencia, reservado y disponible. Cada movimiento es una fila inmutable del libro y las escrituras se rechazan si dejarían el disponible o el reservado en negativo. El inventario también expone un listado de presentaciones con su stock y metadatos —incluidos los atributos de variante dinámicos en su orden— y el historial de movimientos por presentación, del más reciente al más antiguo; el listado oculta los archivados por defecto y acepta búsqueda por nombre del producto o valores de atributos de una misma variante, sin distinguir mayúsculas ni acentos, y paginación, y ninguna de estas lecturas incluye costo ni datos personales del personal. La apertura de bolsas quedó implementada como operación manual y todo o nada: descuenta bolsas cerradas disponibles de una presentación de empaque cerrado no marcada «solo completa» y suma sus unidades a una presentación de unidades sueltas de la misma variante con una unidad por presentación, elegida explícitamente y nunca creada automáticamente; no abre bolsas reservadas y expone el mismo `openingId` en el historial de ambos movimientos ([P115](07-historial-preguntas.md#p115)). Los detalles D1-D5 sobre presentaciones admitidas, destino, integridad, ruta e historial son supuestos técnicos, no reglas de negocio confirmadas. Siguen pendientes el formato del código interno, los kits, las ubicaciones, los conteos, el disparador de reservas de la tienda en línea, la política general de borrado o retención y las fórmulas o redondeos de precio; la apertura automática y el reempaque (incluidos los paquetes de 10) quedan fuera de alcance por ahora. Las reservas de pedidos manuales vencen según el plazo configurable y liberan stock automáticamente; la liberación manual del inventario está acotada a las reservas manuales (ver [Del pedido al despacho](03-pedidos.md#pedidos-manuales-implementado)). La persistencia de catálogo e inventario forma parte del historial Drizzle de `packages/db/src/migrations/`; ninguna migración se aplicó a una base real y una base local creada antes sin ese historial o sin las migraciones `0003_flexible_variant_attributes.sql` o `0004_inventory_package_opening.sql` debe recrearse. Ver [Persistencia](09-persistencia.md).

La recepción y el registro de compras se rigen por [Compras y precios](06-compras-precios.md).

## Disponibilidad y reservas

**Confirmado:** la tienda y WhatsApp comparten el mismo stock. Un pedido registrado por el vendedor aparta unidades de inmediato y esas unidades no quedan disponibles para otro canal mientras la reserva esté activa. Las cotizaciones no apartan stock. Las reservas de pedidos manuales duran el plazo configurable (24 horas por defecto) y se liberan automáticamente al vencer; en revisión de pago el plazo se detiene y al confirmar la reserva se conserva. La duración y la liberación se detallan en [Del pedido al despacho](03-pedidos.md#reserva-de-stock).

**Pendiente:** qué evento inicia una reserva desde la tienda en línea y cómo se comporta el stock en pedidos web. No asumir que la tienda en línea aparta al registrar el pedido.

## Identificación y etiquetado

**Confirmado:** hoy no se usan códigos. El producto se identifica por nombre descriptivo (por ejemplo, «globo plateado tamaño #5», «azul marino»); esto reemplaza la suposición previa de un código interno en la etiqueta. No hay lectores de códigos de barras. Los globos sueltos no traen código; las bolsas pueden traerlo o no. La impresora se usa principalmente para etiquetas de transporte o envío.

**Confirmado para el sistema:** generar automáticamente el código interno sin exigir un código de barras del fabricante. Para la etiqueta se pidió código interno y precio o descripción.

**Pendiente:** formato, nivel de asignación (producto, variante o presentación) y compatibilidad de la impresora con etiquetas de producto.

## Presentaciones: por qué no alcanza un total

**Confirmado:** los paquetes de 10 se preparan al armar el pedido con unidades sueltas, que pueden provenir de una bolsa de 100. Hay productos que se venden únicamente completos: por ejemplo, un inflador se vende por caja y sus accesorios no se venden por separado.

**Ejemplo de validación propuesto:** una misma variante de globo, con bolsas de 100, y apertura al preparar pedidos. Las cantidades muestran equivalencia y apertura; no fijan por sí solas las reglas de reserva ni el momento de descontar stock (ver [pedidos](03-pedidos.md#reserva-de-stock)).

| Operación | Bolsas cerradas | Globos sueltos | Total equivalente |
| --- | ---: | ---: | ---: |
| Recibir dos bolsas | 2 | 0 | 200 |
| Abrir una | 1 | 100 | 200 |
| Vender 12 sueltos | 1 | 88 | 188 |

Abrir no es vender. El total equivalente sirve para conciliar cantidades, pero no indica cuántas bolsas intactas se pueden ofrecer. Cien globos sueltos no demuestran que exista una bolsa cerrada.

**Implementado ([P115](07-historial-preguntas.md#p115)):** la apertura se registra manualmente y es todo o nada; solo se abren presentaciones de empaque cerrado no marcadas «solo completa» y no archivadas, hacia una presentación de unidades sueltas de la misma variante con una unidad por presentación, elegida explícitamente. Las bolsas reservadas no se pueden abrir. La apertura automática y el reempaque (incluidos los paquetes de 10) quedan fuera de alcance. Los supuestos técnicos D1-D5 están en [Arquitectura](04-arquitectura.md#inventario-backend) y [Persistencia](09-persistencia.md#esquema-del-inventario-desarrollo); no son reglas de negocio confirmadas.

## Kits y combos

**Confirmado:** los kits se arman al preparar el pedido, no se almacenan previamente como kits terminados.

**Propuesta:** definir componentes y cantidades por kit. Si un kit usa 10 globos rojos y quedan 15 sueltos, sin abrir bolsas ni considerar otros componentes alcanzan para un kit. Una venta de 6 globos sueltos reduciría esa capacidad a cero. Validar la competencia por componentes entre ambos canales.

En pedidos manuales, la reserva comienza cuando el vendedor registra el pedido; el armado físico no determina por sí solo el descuento definitivo de los componentes. Ver [reglas de reserva](03-pedidos.md#reserva-de-stock).

## Almacenamiento y ubicación

**Confirmado:** hay una sola bodega. El ordenamiento se maneja por estantes, cajas y ubicaciones.

**Propuesta:** implementar un localizador de producto por estante, caja y ubicación; el negocio lo considera útil. Validar qué nivel conviene registrar y si se actualiza al reubicar o en cada movimiento.

## Conteos físicos

**Confirmado:** se hacen conteos cada 6 meses o anuales, según la organización.

**Pendiente:** frecuencia por categoría, responsable, cómo se registran diferencias y si el conteo bloquea operaciones.

[Volver al índice](README.md)
