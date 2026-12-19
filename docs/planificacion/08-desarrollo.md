# Reglas de desarrollo

**Etapa actual: descubrimiento.** Este documento registra las reglas acordadas para cuando empiece el desarrollo; no modifica la etapa ni autoriza implementar. La respuesta original pidió: «Solo documentar las reglas» ([P102](07-historial-preguntas.md#p102)).

## Resumen de decisiones

| Tema | Decisión | Estado |
| --- | --- | --- |
| Idioma | Documentación en español; código en inglés. | Confirmado |
| Arquitectura | Buena arquitectura, limpia, bien estructurada, sin antipatrones. | Confirmado |
| Comentarios | Sin comentarios de ningún tipo en el código. | Confirmado |
| Pruebas | Unitarias, de integración y end-to-end, en un proyecto dedicado solo a pruebas. | Confirmado |
| Playwright | Herramienta para pruebas de interfaz y end-to-end. | Confirmado como regla; no instalado |
| Cantidad de pruebas | Sin cuota fija de 1000: crear pruebas y recortar de forma continua para conservar solo las vitales y útiles para el equilibrio y la mejora del sistema. | Confirmado en [P101](07-historial-preguntas.md#p101) |
| Linter | Validar el código con linter; agregar los controles de calidad al linter en lugar de crear skills. | Confirmado como regla; sin herramienta configurada |
| Flujo de trabajo | Cada agente o tarea trabaja en su propio worktree, luego hace commit y sube un PR para su aprobación. | Confirmado; aplica desde el desarrollo ([P103](07-historial-preguntas.md#p103)) |
| Manager | Crear el proyecto Manager con el prompt exacto de shadcn registrado abajo. | Confirmado para uso futuro |
| Resumen para agentes | Los puntos importantes se registran en `AGENTS.md` y en otros `.md`. | Confirmado; ver [AGENTS.md](../../AGENTS.md) |

## Contexto de la aclaración

La respuesta original pedía «1000 test» y, a la vez, recortar hasta dejar solo pruebas vitales. Se aclaró sin cuota fija: la cantidad no es una meta; se prioriza la calidad y el recorte continuo ([P101](07-historial-preguntas.md#p101)). La respuesta original también quedó truncada en «no puedes»; se registra literalmente y no se interpreta.

## Reglas de prueba y calidad

- **Niveles obligatorios:** pruebas unitarias, de integración y end-to-end.
- **Proyecto dedicado:** las pruebas viven en un proyecto propio destinado solo a pruebas.
- **UI y extremo a extremo:** se escriben con Playwright. Vitest ya está en el proyecto base; Playwright no está instalado todavía.
- **Sin cuota numérica:** no hay objetivo de 1000 pruebas ni otro número fijo. Cada avance recorta las pruebas que aportan poco y conserva las vitales.
- **Linter en vez de skills:** los errores de código y las convenciones se detectan con el linter. No se crean skills para reemplazar esas validaciones.
- **Sin comentarios:** el código no lleva comentarios de ningún tipo.

## Flujo de trabajo por agente o tarea

Aplica **desde el desarrollo** ([P103](07-historial-preguntas.md#p103)); esta etapa de descubrimiento solo documenta. Cuando comience el desarrollo:

1. Cada agente o tarea trabaja en su propio worktree.
2. Al terminar, hace commit en su worktree.
3. Sube un PR para que la persona responsable lo revise y lo acepte.

## Prompt del Manager

Se registra el texto exacto recibido para usarlo cuando empiece el Manager. Su uso es futuro únicamente: en esta etapa no se instala la skill ni se ejecuta el comando.

```text
Make sure the shadcn/ui skill is installed. If not, install it with:

npx skills add shadcn/ui

Then create a new Next.js app using the following command:

npx shadcn@latest init --preset bbY9zaS --template next
```

La skill de shadcn/ui se usa para crear el Manager. No reemplaza los controles de calidad del linter.

## Propuestas a validar

Estos puntos no están decididos y no deben ejecutarse sin confirmación:

- **Ubicación del proyecto de pruebas:** evaluar un espacio propio para pruebas (por ejemplo `apps/e2e` o `tests/`) y su integración con Turborepo.
- **Herramienta de linter:** el repositorio no tiene linter configurado hoy; elegir la herramienta y las reglas concretas antes de desarrollar.
- **Criterio de recorte:** antes de retirar una prueba, identificar qué fallo detecta y qué otra prueba lo sigue cubriendo. Por ejemplo, una prueba unitaria del cálculo de disponibilidad no reemplaza una prueba de integración que detecta una doble reserva entre canales.
- **Playwright en CI:** definir navegadores, entornos y ejecución en el flujo de PR cuando el desarrollo empiece.

## Puntos pendientes

| Punto | Evidencia para cerrarlo |
| --- | --- |
| La respuesta original termina en «no puedes» sin continuación registrada. | Confirmar si había una frase adicional y cuál era. |
| Integración del Manager de Next.js en el monorepo. | Definir cómo se incorpora sin reemplazar la tienda de TanStack Start ([Arquitectura](04-arquitectura.md#base-técnica-existente)). |
| El detalle de los tres niveles de prueba y del recorte continuo necesita criterios operativos. | Acordar criterios al iniciar el desarrollo, sin cuota numérica. |

[Volver al índice](README.md)
