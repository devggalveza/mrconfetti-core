# Clasificar productos en el Manager

La categoría identifica el tipo de producto. Las etiquetas agrupan productos de distintos tipos por ocasión o temática. Ninguna de las dos genera variantes ni modifica el inventario.

Por ejemplo, para un globo de látex, elegí **Globos / Globos de látex** y agregá **Cumpleaños** y **Boda**. Si cambia el color o el tamaño, usá los atributos de variante.

## Organizar el catálogo

- En `/catalogo/categorias`, creá primero una categoría principal y después sus subcategorías. Hay dos niveles. Los nombres no se pueden repetir bajo el mismo padre.
- En `/catalogo/etiquetas`, gestioná los nombres que se reutilizan en todo el catálogo. Renombrar una etiqueta cambia cómo se muestra en todos los productos relacionados.
- En el alta o el detalle del producto, elegí una categoría y tantas etiquetas como necesites. Podés dejar ambos campos vacíos. Los productos anteriores siguen sin clasificar hasta que los edites.
- En `/catalogo`, filtrá por categoría principal para incluir también las subcategorías. Usá el filtro sin categoría para encontrar productos pendientes de clasificar.

Para archivar una categoría, primero resolvé sus subcategorías y productos activos. Archivar una etiqueta conserva sus asociaciones anteriores e impide asignarla a nuevos productos. Los productos archivados son de solo lectura.

## Integración con la API

Las lecturas requieren `catalog:read` y las escrituras `catalog:manage`. Los recursos están en `/api/catalog/categories` y `/api/catalog/tags`. Consultá `packages/api/src/openapi.json` para los esquemas y operaciones.

`POST /api/catalog/products` y `PATCH /api/catalog/products/{productId}` admiten `categoryId` y `tagIds`. La clasificación se guarda junto con los demás cambios del producto. En una edición, omitir un campo conserva su valor. Enviar `tagIds` reemplaza el conjunto completo, no lo amplía.

Para quitar la categoría sin modificar las etiquetas:

```json
{ "categoryId": null }
```

Para quitar las etiquetas sin modificar la categoría:

```json
{ "tagIds": [] }
```

El listado acepta `categoryId`, `tagId` y `uncategorized=true` junto con la búsqueda y la paginación. Los identificadores corresponden a productos, categorías o etiquetas, nunca a variantes ni presentaciones.
