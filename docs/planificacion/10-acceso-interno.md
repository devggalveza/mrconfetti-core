# Acceso interno del personal

**Estado: T1 en progreso; T2 pendiente.** Quedan confirmados los perfiles, la combinación aditiva por persona y la invitación como única vía de acceso interno. La base técnica es inyectable y aislada: no hay endpoint nuevo, aprovisionamiento de usuarios ni migraciones, y no equivale a protección de producción.

## Decisiones confirmadas

### Perfiles (S2)

| Perfil | Alcance confirmado |
| --- | --- |
| Administración | «Gestiona usuarios, permisos, precios y todas las operaciones internas.» |
| Atención y ventas | «Consulta catálogo y stock, gestiona clientes y pedidos, sin modificar precios ni ver costos.» |
| Preparación y despacho | «Consulta los datos necesarios para preparar, revisar, empacar y despachar pedidos.» |

No hay un perfil de Compras en las opciones confirmadas. Los textos son las respuestas registradas y no amplían permisos por inferencia.

### Reglas de acceso (S1, S3, S4)

| Referencia | Decisión confirmada |
| --- | --- |
| S1 | continua. |
| S3 | Varios perfiles por persona (recomendado). El acceso es aditivo: los perfiles se suman. |
| S4 | Solo por invitación de Administración (recomendado). La invitación define el acceso. Registrarse en la tienda no concede acceso interno. |

## Alcance técnico de T1

| Tema | Decisión técnica |
| --- | --- |
| Guarda | Inyectable; recibe la sesión y consulta si existe una invitación activa y aceptada del personal. |
| Respuestas | 401 sin sesión válida; 403 cuando la sesión no tiene acceso vigente. |
| Ruta pública | Sin endpoint nuevo ni ruta viva que empiece a proteger datos reales. |
| Aprovisionamiento | Sin creación de usuarios, invitaciones reales ni provisión de cuentas en esta tarea. |
| Persistencia | Sin migraciones ni tablas comerciales. |

La tarea T1 avanza con pruebas aisladas y este documento; los commits locales quedan pendientes. T2, con verificaciones integradas, verificación independiente y revisión nativa, sigue pendiente. Este arranque no demuestra ni promete protección de producción.

## Preguntas pendientes

| Tema | Decisión que falta |
| --- | --- |
| Primer acceso | Cómo se crea o invita a la primera cuenta de Administración si solo Administración puede invitar. |
| Pagos | Qué perfil valida pagos y comprobantes, cómo se registra un rechazo y qué reglas aplican a los pagos en línea próximos; ver [Del pedido al despacho](03-pedidos.md). |
| Permisos detallados | Matriz de operaciones por perfil, incluida la asignación de compras sin perfil propio, más allá de las descripciones confirmadas. |
| Ciclo de vida | Vigencia, revocación, reenvío y aceptación de invitaciones; cambio o baja de perfiles; auditoría. |
| Identidad | Método de inicio de sesión del personal y recuperación de acceso; no se deduce de Better Auth. |

## Exclusiones de esta etapa

- No se implementan módulos comerciales ni reglas de negocio fuera del acceso técnico del personal.
- No se agregan endpoints, migraciones ni aprovisionamiento de cuentas reales.
- No se afirma que el control esté desplegado ni que cubra todas las rutas o datos de producción.

## Referencias

- [Plan por etapas](05-plan.md)
- [Arquitectura de referencia](04-arquitectura.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
