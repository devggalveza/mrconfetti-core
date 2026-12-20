# Acceso interno del personal

**Estado: base técnica aislada.** Quedan confirmados los perfiles, la combinación aditiva por persona y la invitación como única vía de acceso interno. La guarda inyectable está aislada y probada, pero no está cableada a rutas ni datos reales: no hay endpoint nuevo, aprovisionamiento de usuarios ni migraciones aplicadas; existe un esquema Drizzle y una migración SQL de desarrollo aislada, no conectada a una base real, y no equivale a protección de producción.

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

### Invitaciones y reactivación (S2, S4, S5)

| Tema | Decisión confirmada |
| --- | --- |
| Vigencia y uso | La invitación vence a las 24 horas y es de uso único. |
| Reactivación | Se reactiva solo con una invitación nueva de Administración, aceptada por la misma cuenta después de la desactivación y distinta de la invitación anterior, incluso para la cuenta de Administración original. |
| Primer arranque | El primer alta de Administración exige una cuenta verificada, ocurre una sola vez y conserva un registro histórico inmutable aparte. |
| Verificación local | El entorno local usa un buzón de verificación de desarrollo. |

## Base técnica

| Tema | Decisión técnica |
| --- | --- |
| Guarda | Inyectable; recibe la sesión y consulta si existe una invitación activa y aceptada del personal. Está aislada y probada, sin cableado a rutas vivas. |
| Respuestas | 401 sin sesión válida; 403 cuando la sesión no tiene acceso vigente. |
| Ruta pública | Sin endpoint nuevo ni ruta viva que empiece a proteger datos reales. |
| Aprovisionamiento | Sin creación de usuarios, invitaciones reales ni provisión de cuentas. |
| Persistencia | Esquema Drizzle y migración SQL de desarrollo aislados en `packages/db/src/staff/`; sin historial aplicado ni base real, sin tablas comerciales. |
| Esquema | `staff_bootstrap_history`, `staff_invitation` y `staff_invitation_role`, `staff_membership` y `staff_membership_role`, `staff_audit_event`; referencias restrictivas, digest único, roles normalizados, bootstrap verificado, reactivación con invitación distinta aceptada tras la baja y auditoría sin tokens. |

La guarda no está conectada a rutas de la aplicación ni cubre datos reales. Este límite sigue vigente y no demuestra ni promete protección de producción.

## Preguntas pendientes

| Tema | Decisión que falta |
| --- | --- |
| Primer acceso | **Parcial:** el primer alta local es única, conserva historial inmutable y usa un buzón de verificación local de desarrollo; falta detallar el procedimiento operativo. |
| Pagos | Qué perfil valida pagos y comprobantes, cómo se registra un rechazo y qué reglas aplican a los pagos en línea próximos; ver [Del pedido al despacho](03-pedidos.md). |
| Permisos detallados | Matriz de operaciones por perfil, incluida la asignación de compras sin perfil propio, más allá de las descripciones confirmadas. |
| Ciclo de vida | **Parcial:** vigencia de 24 horas, uso único y reactivación solo por invitación nueva confirmados; revocación, reenvío, cambio o baja de perfiles y operación de auditoría quedan pendientes. |
| Identidad | Método de inicio de sesión del personal y recuperación de acceso; no se deduce de Better Auth. |

## Límites y exclusiones

- No se implementan módulos comerciales ni reglas de negocio fuera del acceso técnico del personal.
- No se agregan endpoints ni aprovisionamiento de cuentas reales; la migración SQL de desarrollo aislada no se aplica a una base real.
- Las reglas de invitación y el historial inmutable del primer alta están modelados en el esquema, pero no hay flujo operativo cableado.
- No se afirma que el control esté desplegado ni que cubra todas las rutas o datos de producción.

## Referencias

- [Plan por etapas](05-plan.md)
- [Arquitectura de referencia](04-arquitectura.md)
- [Reglas de desarrollo](08-desarrollo.md)

[Volver al índice](README.md)
