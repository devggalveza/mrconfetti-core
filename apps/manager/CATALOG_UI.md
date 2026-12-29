# Catálogo del Manager: guía de implementación

**Referencia: Productos en `/catalogo`.** Antes de cambiar un listado, abrí esa ruta y la pantalla objetivo con el mismo perfil, tema y ancho. Reutilizá los componentes indicados abajo. Este documento concreta [DESIGN.md](./DESIGN.md) para Productos, Categorías y Etiquetas; no cambia Clientes, Inventario ni la tienda.

## Qué copiar y qué no

| Necesidad | Referencia en `src/components/` | Regla |
| --- | --- | --- |
| Listar registros | `catalog-product-list.tsx` | Título, descripción, filtros con alta, tabla y pie. No ubicar el alta en el título. |
| Filtrar categorías o etiquetas | `catalog-classification-list.tsx` | `ClassificationListFilters` y `useClassificationListState`. No copiar los filtros específicos de producto. |
| Cambiar de página | `catalog-list-pagination.tsx` | `CatalogListPagination`. Cambiar etiquetas e identificadores, no duplicar los controles. |
| Crear o editar una clasificación | `catalog-classification-form.tsx` | `ClassificationFormLayout` y `ClassificationFormActions`. Página propia, sin modal ni pasos artificiales. |
| Confirmar archivo o recuperación | `catalog-classification-admin.tsx` | Mantener la confirmación. No convertirla en otra página ni ejecutar al primer clic. |

Productos mantiene su alta por pasos, detalle y edición de entidades subordinadas. No trasladar sus variantes, pestañas ni presentaciones a formularios simples. Tampoco sustituir el alta rápida de etiquetas dentro de un producto por la administración completa.

## Listado: de arriba abajo

1. Usar el contenedor del Manager. Dentro de `section`, `space-y-10` (40 px) entre `PageHeader` y el bloque de resultados. Título único y descripción breve, sin borde inferior ni tarjeta extra. Dentro del bloque, `space-y-4` (16 px) entre filtros y tabla.
2. Búsqueda con lupa, etiqueta accesible y `h-11 w-full sm:w-80` (44 px de alto; 320 px de ancho desde 640 px). Aplicar después de 300 ms sin escribir. No exigir un botón «Buscar». El control de archivados («Mostrar archivadas» en clasificación) va al lado, con casilla y texto, sin cápsula. Mostrar «Limpiar filtros» solo cuando haya algo que limpiar.
3. Un enlace primario con `+` y «Nuevo producto», «Nueva categoría» o «Nueva etiqueta». Usar `buttonVariants` con `min-h-11 w-full sm:w-auto`. En escritorio, centrar respecto de la búsqueda y alinear su borde derecho con la tabla. En teléfono, colocarlo debajo, de ancho completo. Separar controles con `gap-3` y permitir que se reacomoden.
4. Productos tiene una segunda fila de filtros. No reservar ese espacio en las demás pantallas: la tabla empieza 16 px después del último control, no en una coordenada fija.

### Tabla y estados

- Usar `DataTable` con `variant="framed"`, `table-fixed` y el patrón de marco de Productos (`CLASSIFICATION_FRAMED_LIST_CLASSES` en clasificación). Solo la región desplazable lleva borde de 1 px, `rounded-xl` y `bg-card`. No duplicar el borde ni añadir sombra. Encabezado `bg-muted/50`, texto de 12 px y `font-semibold`.
- Dar prioridad a la columna de nombre. Ícono de 16 px en fondo neutro de 32 px, separación de 12 px y nombres largos divisibles. Para subcategorías, sangría de 32 px, ícono de rama y control de expansión independiente en la raíz. No inventar una segunda línea para igualar el alto de Productos.
- Centrar cantidades con cifras tabulares y estados con `StatusBadge`. Los conteos de productos enlazan al catálogo filtrado. Para quien puede gestionar, el nombre del registro activo también enlaza a edición, sin obligar a desplazarse a la derecha en móvil. Alinear acciones al final y reservar `w-32` para ambas en clasificación: «Editar» visible con `outline`, `sm`, y archivo con ícono y nombre accesible específico. No dejar solo un lápiz para editar.
- Mantener las columnas en móvil. El desplazamiento horizontal pertenece a la región enfocable, nunca a la página. Comprobar ambos extremos de la tabla, incluido el acceso a las acciones.
- Durante la carga mantener encabezado, columnas y pie; usar filas de carga y un único anuncio accesible. En clasificación, `useMinimumLoading` usa 400 ms. El vacío es una fila con `colSpan` real, `px-4 py-10`, texto a la izquierda en móvil y centrado desde `sm`. Distinguir lista vacía, búsqueda sin resultados, error con reintento y acceso denegado.

### Paginación

El pie pertenece a la tabla, **fuera del borde y del desplazamiento horizontal**, separado por 16 px. Anterior, «Página N» y siguiente a la izquierda; selector de cantidad a la derecha, con salto de línea si falta espacio. Opciones 10, 20 y 50; inicial 20. Deshabilitar los extremos. Cambiar búsqueda, archivados o tamaño reinicia la página. Evitar páginas vacías tras archivar la última fila.

| Pantalla | Unidad y origen |
| --- | --- |
| Productos | Cursor de API; no reemplazarlo por recorte local. |
| Categorías | Paginar localmente los grupos de la jerarquía filtrada. Las hijas visibles acompañan a su raíz; expandir no consume otra página. |
| Etiquetas | Paginar localmente las filas filtradas. |

No enviar parámetros de cursor o límite a endpoints que no los admiten. No reemplazar el pie por «Cargar más».

## Alta y edición

| Registro | Alta | Edición |
| --- | --- | --- |
| Producto | `/catalogo/nuevo` | `/catalogo/$productId` |
| Categoría | `/catalogo/categorias/nueva` | `/catalogo/categorias/$categoryId` |
| Etiqueta | `/catalogo/etiquetas/nueva` | `/catalogo/etiquetas/$tagId` |

- Categoría y etiqueta: ruta propia recargable, sin renderizar el listado debajo. Mantener una sola sección activa y un enlace de vuelta al listado. En móvil, la ruta no debe invadir los controles del tema.
- Centrar con `mx-auto w-full max-w-[810px] space-y-8 pt-6 sm:pt-8`. `PageHeader` y formulario sin tarjeta exterior. Campos de 40 px con etiqueta visible, separados de su etiqueta por 8 px. Usar los tokens y componentes del Manager, nunca colores literales ni componentes de la tienda.
- Categoría: nombre, padre y orden. Etiqueta: nombre. Obtener las opciones de padre independientemente de la búsqueda del listado. No permitir ciclos, tercer nivel ni nuevas asignaciones archivadas. Conservar las reglas del contrato; la vista no define reglas comerciales.
- En el alta y la edición de Categorías y Etiquetas, usar `ClassificationFormActions` en el flujo del formulario. El texto de ayuda y los botones van directamente sobre la página, sin tarjeta, fondo, borde exterior, sombra ni posición flotante. No usar `FormActionBar`. En móvil, colocar la ayuda arriba de los botones.
- En los tres formularios, agrupar las acciones a la derecha, sin tarjeta, con `gap-2` (8 px) y altura mínima de 44 px. «Atrás» con borde va inmediatamente antes de la acción primaria. No agregar «Cancelar» ni «Anterior» en estas páginas. Los diálogos conservan «Cancelar».
- Edición de Productos (General), Categorías y Etiquetas: «Atrás» vuelve al listado correspondiente sin guardar; «Actualizar» envía los cambios. En el alta de Categorías y Etiquetas, usar «Atrás» junto a «Crear categoría» o «Crear etiqueta». Al crear o actualizar una clasificación, volver al listado.
- Alta de Productos: mostrar un solo «Atrás» junto a «Continuar» o «Guardar producto». Desde el primer paso vuelve al catálogo; desde los pasos 2 a 5 retrocede un paso sin perder el borrador. Durante el envío impedir duplicados e indicar progreso. Ante validación o conflicto, conservar datos y mostrar el motivo en el formulario.
- `catalog:read` permite consultar; `catalog:manage` habilita las acciones de gestión. Verificar también acceso por URL directa. No mostrar controles de escritura operativos para registros archivados ni perfiles de lectura. Distinguir registro inexistente, error de red y sesión vencida.

## Selectores de clasificación en Productos

En el alta y en la pestaña General de edición, usar `SearchSelect` de `src/components/ui/search-select.tsx`. Cada campo tiene una etiqueta visible y un único control: al abrirlo muestra opciones y al escribir filtra en el mismo lugar. No agregar un buscador, un selector nativo o un formulario de creación por separado.

- **Categoría**: selección única, con «Sin categoría» para quitarla. Mostrar la ruta «Padre / Hija». No ofrecer creación.
- **Etiquetas**: selección múltiple con chips removibles dentro del campo. Si el nombre escrito no existe, ofrecer «Crear etiqueta» con ese nombre en el desplegable. Seleccionar la nueva etiqueta al confirmar el servidor, sin perder las demás.
- Habilitar el alta rápida solo cuando el campo reciba una acción de creación. En solo lectura, no permitir cambios. Mantener visibles los valores archivados ya asignados.
- Verificar búsqueda sin tildes, flechas, Enter y Escape. Enter en el selector no debe enviar el formulario de producto.

## Verificación antes de entregar

1. Probá a 1366 y 390 px, con teclado, en tema claro y oscuro. Compará con Productos en el mismo ancho. En la referencia medida, la búsqueda pasó de 288 × 36 a **320 × 44** en escritorio; en 390 px ocupa **358 × 44** con márgenes de 16 px. Son medidas de control, no posiciones absolutas para CSS.
2. Probá nombres largos, lista vacía, carga, error, búsqueda, limpieza, archivados, segunda página y cambio de tamaño. Confirmá que una raíz no pierda sus hijas al paginar.
3. Abrí alta y edición desde la lista y por URL. Probá «Atrás», creación, actualización, conflicto, solo lectura y regreso. Revisá el foco, el contraste y que los botones no queden dentro de una tarjeta ni tapen campos.
4. Ejecutá `bun run lint`, `bun run check-types`, `bun run test` y `bun run test:e2e`. Pruebas de referencia en `apps/tests/e2e/`: `manager-catalog.spec.ts`, `manager-classification-admin.spec.ts` y `manager-classification-pages.spec.ts`.

Si se cambia deliberadamente el patrón, actualizá esta guía y la prueba que lo demuestra en el mismo cambio. Si una decisión no está documentada ni aparece en Productos, señalá la diferencia antes de inventar otra convención.
