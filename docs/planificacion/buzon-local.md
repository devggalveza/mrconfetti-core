# Buzón local de verificación (S8)

El buzón local permite probar la verificación de Better Auth en desarrollo sin enviar correos reales ni habilitar nada en producción. Se activa solo con opt-in explícito, en `NODE_ENV=development` y con URLs de la aplicación en loopback. Los archivos quedan en una carpeta local ignorada y no se expone ningún endpoint HTTP de correo.

## Camino rápido

1. Usá un entorno local con `NODE_ENV=development`, `BETTER_AUTH_URL` y `CORS_ORIGIN` en loopback (`localhost`, `127.0.0.1` o `[::1]`).
2. Activá el buzón con `AUTH_DEV_MAILBOX=true`. Sin ese valor exacto, el buzón queda apagado.
3. Iniciá el servidor y pedí la verificación con una cuenta sintética de prueba, por ejemplo `POST /api/auth/send-verification-email` con `{"email":"persona.sintetica@example.test"}`.
4. Abrí el archivo `.json` más reciente en `packages/auth/.dev-mailbox/` y usá el contenido solo en local.
5. Al terminar, borrá la carpeta `packages/auth/.dev-mailbox/` (ver [Limpieza](#limpieza)).

## Detalles

| Tema | Decisión |
| --- | --- |
| Opt-in | Solo `AUTH_DEV_MAILBOX=true`; cualquier otro valor o ausencia lo deja apagado. |
| Entorno | Solo `NODE_ENV=development` explícito. Si falta o vale `production` o `test`, no se habilita; no se usa el valor por defecto de `NODE_ENV`. |
| URLs confiables | `BETTER_AUTH_URL` y los orígenes confiables deben ser `http` o `https` en loopback, sin credenciales en la URL. |
| Producción | Deshabilitado: no se registra el callback de verificación ni se crea la carpeta. |
| Ubicación | `packages/auth/.dev-mailbox/`, ignorada por `packages/auth/.gitignore` y fuera de assets servidos. |
| Archivos | Nombre aleatorio `<32 hexadecimales>.json`, sin correo ni otros datos personales en el nombre; permisos privados (`0700` para carpeta y `0600` para archivo cuando el sistema lo permite). |
| Contenido | JSON con destinatario, URL de verificación, token y marca de tiempo; usalo solo con datos sintéticos en pruebas. |
| Sin endpoint HTTP | No existe ruta para leer el buzón; se consulta directamente el archivo local. |
| Seguridad de rutas | Rechaza una carpeta de buzón que sea enlace simbólico o archivo, y crea cada archivo de forma exclusiva sin seguir enlaces. |
| Alcance | Solo agrega el callback `sendVerificationEmail` de Better Auth; conserva el inicio de sesión con correo y contraseña sin exigir verificación. |
| Correo real | No envía correos reales, no usa servicios externos ni credenciales, no agrega dependencias y no se despliega. |

## Limpieza

El buzón es descartable. Borrá la carpeta antes de cambiar de entorno o al terminar las pruebas locales:

```powershell
Remove-Item -Recurse -Force packages/auth/.dev-mailbox
```

```bash
rm -rf packages/auth/.dev-mailbox
```

La carpeta está ignorada por Git, así que no debe aparecer en `git status`.

## Checklist

- [ ] `AUTH_DEV_MAILBOX=true` y `NODE_ENV=development` están definidos solo en el entorno local.
- [ ] `BETTER_AUTH_URL` y `CORS_ORIGIN` apuntan a loopback.
- [ ] Los datos usados en la prueba son sintéticos.
- [ ] No se enviaron correos reales ni se desplegó el buzón.
- [ ] La carpeta `packages/auth/.dev-mailbox/` se borró al terminar.

## Referencias

- [Acceso interno del personal](10-acceso-interno.md)
- [Reglas de desarrollo](08-desarrollo.md)
