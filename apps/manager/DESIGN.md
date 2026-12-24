---
name: MrConfetti Manager
description: Herramienta interna clara y directa para responder a clientes con stock confiable.
colors:
  background: "#f5f5f6"
  foreground: "#18181b"
  card: "#ffffff"
  primary: "#5a2bd6"
  primary-foreground: "#ffffff"
  secondary: "#efecfb"
  secondary-foreground: "#3f1da0"
  muted: "#f3f3f5"
  muted-foreground: "#62626b"
  border: "#e6e6ea"
  input: "#dcdce2"
  ring: "#7a55e6"
  destructive: "#c81e2b"
  success: "#0b6b22"
  success-soft: "#e4fbe6"
  success-solid: "#12b32f"
  danger: "#b3142a"
  danger-soft: "#ffecee"
  danger-solid: "#f0202e"
  sidebar-foreground: "#55555e"
  background-dark: "#121215"
  foreground-dark: "#f4f4f6"
  card-dark: "#1b1b20"
  primary-dark: "#7350e8"
  secondary-dark: "#2c2545"
  secondary-foreground-dark: "#d9cffc"
  muted-dark: "#27272e"
  muted-foreground-dark: "#a6a6b0"
  border-dark: "#2e2e36"
  input-dark: "#3b3b45"
  ring-dark: "#9d84f2"
  destructive-dark: "#ff7b80"
  success-dark: "#7be495"
  success-soft-dark: "#143220"
  success-solid-dark: "#2fbf55"
  danger-dark: "#ff9a9f"
  danger-soft-dark: "#411a20"
  danger-solid-dark: "#f0525c"
typography:
  headline:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 600
    lineHeight: "2rem"
    letterSpacing: "-0.025em"
  title:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 600
    lineHeight: "1.5rem"
  body:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: "1.25rem"
  label:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 500
    lineHeight: "1.25rem"
  caption:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "0.75rem"
    fontWeight: 500
    lineHeight: "1rem"
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  xl: "14px"
  2xl: "18px"
  full: "9999px"
spacing:
  "2": "8px"
  "3": "12px"
  "4": "16px"
  "6": "24px"
  "8": "32px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.primary-foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-outline:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.label}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "36px"
  button-outline-hover:
    backgroundColor: "{colors.muted}"
  input:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    typography: "{typography.body}"
    rounded: "{rounded.lg}"
    padding: "0 12px"
    height: "40px"
  card:
    backgroundColor: "{colors.card}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.xl}"
    padding: "16px"
  badge-success:
    backgroundColor: "{colors.success-soft}"
    textColor: "{colors.success}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
  badge-danger:
    backgroundColor: "{colors.danger-soft}"
    textColor: "{colors.danger}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
  badge-neutral:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.muted-foreground}"
    typography: "{typography.caption}"
    rounded: "{rounded.full}"
    padding: "4px 10px"
  table-header:
    backgroundColor: "{colors.muted}"
    textColor: "{colors.foreground}"
    typography: "{typography.caption}"
    rounded: "{rounded.lg}"
    padding: "12px"
---

# Design System: MrConfetti Manager

## Overview

**Creative North Star: "El mostrador ordenado"**

El Manager se siente como un mostrador bien atendido: lo que se pide está a mano, cada cosa tiene un lugar fijo y nada estorba mientras se responde a un cliente. La superficie es neutra y tranquila para que resalten los nombres, las cantidades y la acción siguiente.

El sistema es deliberadamente familiar. Usa controles estándar, una sola familia tipográfica y tarjetas blancas sobre un gris muy claro. El color aparece cuando informa: violeta para actuar o elegir, verde y rojo para disponibilidad y resultados.

No debe parecer la tienda ni algo festivo: no lleva confeti, colores de globos ni ilustraciones de fiesta. Tampoco debe parecer un ERP denso y gris, con barras repletas, letra diminuta y todo a la vez.

**Key Characteristics:**

- Fondo neutro con contenido agrupado en superficies planas y bordes finos.
- Un único acento violeta, usado con moderación.
- Texto de trabajo de 14px y jerarquía por peso antes que por tamaño.
- Temas claro, oscuro y del sistema con los mismos roles de color.
- Estados siempre escritos, nunca comunicados solo con color.

## Colors

Una base de grises apenas fríos con un violeta de acción y dos colores semánticos. Los tokens sin sufijo corresponden al tema claro; los terminados en `-dark`, al oscuro. En el código ambos comparten la misma variable CSS, definida en `:root` y `.dark` dentro de `src/index.css`.

### Primary

- **Violeta de acción** (#5a2bd6; oscuro #7350e8): botón principal, opción de tema elegida, casillas marcadas e ícono de marca. El texto encima siempre es blanco.
- **Violeta de foco** (#7a55e6; oscuro #9d84f2): borde y anillo del elemento enfocado.
- **Violeta suave** (#efecfb con texto #3f1da0; oscuro #2c2545 con texto #d9cffc): variante secundaria del botón.

### Neutral

- **Gris mostrador** (#f5f5f6; oscuro #121215): fondo de la aplicación, la barra lateral y la superior.
- **Superficie** (#ffffff; oscuro #1b1b20): tarjetas, campos y botones con borde.
- **Tinta** (#18181b; oscuro #f4f4f6): títulos, nombres y la cantidad que decide.
- **Tinta secundaria** (#62626b; oscuro #a6a6b0): metadatos, ayudas y celdas comunes.
- **Gris de apoyo** (#f3f3f5; oscuro #27272e): encabezado de tabla, íconos de fila, estado neutro y hover.
- **Borde** (#e6e6ea; oscuro #2e2e36) y **borde de campo** (#dcdce2; oscuro #3b3b45): separación de superficies y límite de controles.

### Semantic

- **Verde disponible** (#0b6b22 sobre #e4fbe6; oscuro #7be495 sobre #143220): disponibilidad y resultados correctos. La versión sólida (#12b32f; oscuro #2fbf55) se usa solo en marcas gráficas, no en texto.
- **Rojo sin disponible** (#b3142a sobre #ffecee; oscuro #ff9a9f sobre #411a20): estado sin disponible. La versión sólida (#f0202e; oscuro #f0525c) se usa solo en marcas gráficas.
- **Rojo de error** (#c81e2b; oscuro #ff7b80): mensajes de error, validación y confirmación de archivo, sobre un velo del mismo rojo al 10 %.

### Named Rules

**Regla del violeta.** El violeta se reserva para acción, selección, foco y marca. No decora encabezados, fondos ni resúmenes, y no comunica estados.

**Regla del estado escrito.** Verde y rojo siempre acompañan un texto que dice lo mismo. Si se quita el color, el estado se sigue entendiendo.

**Regla del token.** Todo color nuevo se define en `:root` y en `.dark`. Un componente nunca usa un color fijo.

## Typography

**Display / Body Font:** Geist Variable, con respaldo del sistema. **Mono Font:** Geist Mono Variable está definida, pero no tiene un uso establecido.

Una sola familia neutra y legible. La jerarquía sale del peso, el color y la posición, con pocos saltos de tamaño.

### Hierarchy

- **Headline** (600, 24px/32px, -0.025em): título único de cada pantalla y cifra destacada de un resumen. En acceso e inicio sube a 30px desde 640px de ancho.
- **Title** (600, 16px/24px): título de una sección o formulario dentro de una pantalla.
- **Body** (400, 14px/20px): contenido, tablas, ayudas y mensajes. Los campos de acceso usan 16px.
- **Label** (500, 14px/20px): etiquetas de campo, botones, navegación y nombres de fila.
- **Caption** (500, 12px/16px): encabezados de tabla y estados. Con peso 400, metadatos bajo un nombre.

### Named Rules

**Regla de las cifras alineadas.** En tablas y resúmenes, las cantidades usan cifras tabulares. En tablas van alineadas a la derecha.

## Layout

La aplicación usa una barra lateral fija de 240px desde 1024px de ancho. Por debajo, la navegación pasa a un panel lateral de 288px, con un máximo del 85 % de la pantalla, que se abre desde la barra superior. Esa barra mide 64px y permanece visible.

El contenido se centra con un ancho máximo de 1280px. Los márgenes laterales son de 16px, y de 24px desde 640px. Las pantallas separan sus bloques con 24px; dentro de una tarjeta se usan 16px, y entre etiqueta y campo, 8px.

Los listados siguen un orden constante: título, resumen si corresponde, filtros, tabla y «Cargar más». Los formularios usan una columna en teléfono y dos desde 640px. Las tablas conservan sus columnas y se desplazan horizontalmente dentro de una región enfocable; la de inventario tiene un ancho mínimo de 896px.

## Elevation & Depth

El sistema es plano. La profundidad se construye con tono: superficie blanca sobre fondo gris, borde de 1px y encabezados de tabla en gris de apoyo.

### Shadow Vocabulary

- **Marca de lugar** (`box-shadow: 0 1px 2px 0 rgb(0 0 0 / 0.05)`): solo la sección activa de la barra lateral.
- **Tarjeta aislada** (`box-shadow: 0 1px 3px 0 rgb(0 0 0 / 0.1), 0 1px 2px -1px rgb(0 0 0 / 0.1)`): solo pantallas sin navegación, como acceso, invitación y errores de acceso.

El menú móvil se separa del contenido con un velo negro al 50 %, sin sombra.

### Named Rules

**Regla de la superficie plana.** Dentro de la aplicación, una tarjeta se distingue por borde y tono, nunca por sombra.

## Shapes

Las esquinas son suaves y crecen con el contenedor: 8px en íconos de fila y opciones internas, 10px en botones, campos y avisos de formulario, 14px en tarjetas y 18px en las tarjetas aisladas de acceso. La forma de píldora queda reservada para estados.

Los bordes son continuos, de 1px. El borde discontinuo significa que no hay contenido o que no se encontró lo pedido.

## Components

### Buttons

Compactos y directos, con un verbo que nombra la acción.

- **Forma:** esquinas de 10px, texto de 14px con peso 500 e ícono opcional de 16px.
- **Tamaños:** 36px por defecto, 32px dentro de filas y acciones secundarias, 40px o más en envíos de formulario y 44px en acceso.
- **Principal:** violeta con texto blanco; una por formulario o bloque de decisión. En hover, el violeta baja al 80 % de opacidad.
- **Con borde:** superficie blanca; acciones secundarias, de fila y de reintento. En hover pasa a gris de apoyo.
- **Fantasma:** sin fondo ni borde visible; acciones de bajo peso, como «Limpiar».
- **Destructivo:** texto rojo sobre velo rojo, no un bloque sólido; se usa en la confirmación y no en el primer clic.
- **Estados:** el foco suma borde y anillo de 3px; al presionar baja 1px; deshabilitado queda al 50 %. Mientras envía, el texto cambia a una acción en curso, por ejemplo «Registrando…».

### Inputs / Fields

Sobrios y siempre identificados.

- **Forma:** superficie blanca, borde de 1px, esquinas de 10px y 40px de alto; 36px en la búsqueda de listados.
- **Etiqueta:** visible sobre el campo. En la búsqueda se reemplaza por texto de ayuda e ícono, y conserva una etiqueta para lectores de pantalla.
- **Foco:** borde violeta y anillo de 3px.
- **Error:** borde rojo y mensaje junto al campo que explica cómo corregirlo.

### Status Badges

Píldora con un punto y un texto breve.

- **Variantes:** verde para «Con disponible», rojo para «Sin disponible» y gris para «Archivado».
- **Uso:** solo informan; no son botones ni filtros.

### Cards / Containers

Planas, con borde de 1px y esquinas de 14px.

- **Relleno:** 16px por defecto y 20px en el resumen de inventario.
- **Uso:** agrupan una tarea completa, como un listado con sus filtros o un formulario.

### Data Table

La pieza central para comparar productos, clientes y cantidades.

- **Encabezado:** franja gris con esquinas de 10px y texto de 12px.
- **Filas:** separadas por líneas finas, sin bandas alternas. Empiezan con un ícono, el nombre enlazado y sus metadatos.
- **Énfasis:** el nombre y la cantidad disponible usan tinta plena; el resto, tinta secundaria.

### Navigation

Vertical, estable y limitada a lo que la persona puede usar.

- **Reposo:** ícono de 18px y texto secundario en una fila de 40px.
- **Activa:** superficie blanca, tinta plena y sombra mínima. No usa violeta.
- **Perfil y cierre de sesión:** al pie de la barra.

### Feedback

Los mensajes aparecen donde ocurrió el problema y ofrecen una salida.

- **Error recuperable:** velo rojo con borde y botón «Reintentar».
- **Resultado incierto:** dice que no se pudo confirmar y cómo verificarlo antes de repetir.
- **Vacío:** borde discontinuo y texto centrado que distingue «todavía no hay datos» de «no hay coincidencias».
- **Confirmación:** se abre en el mismo lugar, con la pregunta y sus dos opciones, sin ventana modal.

## Do's and Don'ts

### Do:

- **Do** reservar el violeta (#5a2bd6; oscuro #7350e8) para acción, selección, foco y marca.
- **Do** destacar «Disponible» por encima de existencia y reservado cuando aparezcan juntos.
- **Do** definir cada color nuevo en `:root` y `.dark`, y comprobar contraste AA en ambos temas y en hover.
- **Do** usar `DataTable`, `ListFilters` y `StatusBadge` en los listados.
- **Do** usar al menos 40px de alto en las acciones principales de formularios.
- **Do** escribir el estado y el resultado con palabras, además del color.

### Don't:

- **Don't** usar confeti, colores de globos ni ilustraciones de fiesta.
- **Don't** construir pantallas de ERP densas y grises, con barras repletas, letra menor a 12px o todo visible a la vez.
- **Don't** usar violeta para comunicar estados ni decorar superficies.
- **Don't** agregar sombras a tarjetas dentro de la aplicación.
- **Don't** usar colores fijos de Tailwind, como `emerald-600`, en lugar de los tokens semánticos.
- **Don't** importar estilos ni componentes de la tienda (`apps/web`).
