# Reporte de regresión de seguridad — Auditorías

Fecha: 2026-12-23. Alcance: `apps/auditorias` y las reglas que protegen sus colecciones. **No se modificó `apps/tallas` ni `apps/telas`**; las reglas heredadas de `app_records`, `app_access` y `registration_requests` quedaron intactas (verificadas por prueba de regresión).

Entorno: Firebase Emulator Suite (Firestore local), exclusivamente datos sintéticos (IDs `syn-*`, dominio `ejemplo.test`). Sin credenciales reales, sin lecturas/escrituras en producción, sin despliegue, sin impresión de tokens, contraseñas, códigos ni payloads.

## Hallazgos verificados en el código

| # | Hallazgo | Causa raíz confirmada | Impacto | Parche |
|---|---|---|---|---|
| 1 | Cuenta sin `app_access` creaba y leía auditorías | `firestore.rules`: `allow create: if signedIn() && auditor == token.email` y `allow read: if canSeeSharedHistory() \|\| (signedIn() && auditor == token.email)`. La comprobación de `app_access.crearte` existía solo en la UI (`apps/auditorias/src/App.jsx`). | Cualquier cuenta autenticada podía insertar registros en el historial oficial y leerlos por ID. | `auditorias`, `acompanamientos` y `revisiones_aprobacion` exigen `hasVerifiedAppAccess('crearte')` o administrador confiable; validación estricta de campos y autor; `update: false` en `auditorias`. |
| 2 | Falsificación de autor y campos de rol/propiedad | No había validación de tipos ni lista blanca de claves en create/update. | Un cliente podía atribuir una auditoría a otro correo o añadir `ownerUid`, `appId`, `role`. | `esAuditoriaValida()` y `esObservacionValida()` imponen `keys().hasOnly([...])`, tipos y `auditor == request.auth.token.email`. |
| 3 | Administrador decidido por correo escrito en el bundle | `apps/auditorias/src/db.js` (`EMAILS_HISTORIAL_COMPARTIDO`), `apps/auditorias/src/firebase.js` (`ADMIN_EMAIL`), `apps/auditorias/src/App.jsx` y `firestore.rules` (`isAccessAdmin()`, `canSeeSharedHistory()`). | Modificar el JavaScript local cambiaba botones/consultas, y las reglas seguían confiando en emails fijos. | Nuevo `apps/auditorias/src/permisos.js`: el rol se lee de Custom Claim `admin` (Admin SDK) o `/admin_roles/{uid}`; `db.js` recibe el indicador explícitamente; `admin_roles` solo es escribible por admin; consultas `where('auditor','==',email)` compatibles con reglas. |
| 4 | Correo no verificado aceptado | Ninguna regla exigía `email_verified`; el gate de `App.jsx` no revisaba `user.emailVerified` y no enviaba verificación. | Una cuenta sin control del buzón podía entrar y escribir. | `verifiedAuth()`, `hasVerifiedAppAccess()` e `isAuditoriasAdmin()` exigen `email_verified == true`; `App.jsx` bloquea con pantalla de verificación, reenvío con espera de 60 s y mensaje neutral; sin impresión de tokens/códigos. |
| 5 | Secretos y datos personales en la consola compartida | Filtración externa al código (pase de acceso y contraseña de prueba en el registro compartido). | Riesgo de suplantación si la sesión sigue activa. | No se copiaron ni imprimieron valores. Pendiente de acción manual: invalidar sesiones/rotar credenciales de las cuentas de prueba en Firebase Console. |

Hallazgo adicional corregido: ante 401/403 la app mostraba la copia de `localStorage`; ahora `limpiarCacheLocal()` borra las claves de esa cuenta, vacía el estado y cierra sesión (`App.jsx`, `Acompanamiento.jsx`); los catch solo registran `error.code`, nunca el objeto completo.

Correcciones adicionales en el panel principal (`src/App.jsx`, autorizadas después del alcance inicial): al registrarse se envía el enlace de verificación de Firebase; el mensaje de registro ya no confirma si un correo tiene cuenta (mensaje neutral para `auth/email-already-in-use`); y registro/recuperación tienen una espera local de 60 s entre intentos, complementaria a la cuota de Firebase Authentication (la barrera real está en el servidor). La recuperación ya respondía con un mensaje neutral. Ante 401/403 la app de Auditorías ya no muestra la copia local antes de confirmar autorización: la caché solo se usa como respaldo si la falla no es de autorización (`App.jsx`).

Nota sobre el informe original («25 fichas de otra cuenta»): proviene del modelo compartido de `app_records` con `appId: 'tallas'`, documentado en `README.md`. Conforme a tu indicación, **Tallas no se tocó**: la regla heredada se conservó y se añadió una prueba que confirma que sigue funcionando igual.

## Pruebas antes / después (Firestore Emulator Suite)

Comando: `firebase emulators:exec --only firestore "node --test apps/auditorias/tests/rules.test.mjs"` (o emulator en segundo plano + `node --test apps/auditorias/tests/rules.test.mjs`). Fuente: `apps/auditorias/tests/rules.test.mjs`.

- **Antes** (`HEAD:firestore.rules`): 7 pruebas aprobadas, 19 fallidas de 26 (56 resultados registrados antes de que las aserciones fallidas interrumpieran cada caso). Fallaron: cuenta sin verificar con `app_access.crearte` podía crear/borrar; cuenta sin permiso podía crear y leer por ID; campos `appId/ownerUid/role` falsificados eran aceptados; Custom Claim `admin` y `/admin_roles/{uid}` no concedían acceso; no existía mecanismo de rol de administrador en el servidor.
- **Después** (`firestore.rules`): **26 pruebas aprobadas, 0 fallidas** (108 aserciones `[REG-0001]..[REG-0108]`).

Ejemplos representativos antes → después:

| Método | Ruta lógica | Rol sintético | Antes | Después |
|---|---|---|---|---|
| CREATE | /auditorias | sin-verificar (con app_access) | PERMITIDO | DENEGADO |
| CREATE | /auditorias | sin-permiso | PERMITIDO | DENEGADO |
| CREATE-EXTRA-FIELDS | /auditorias | propietario | PERMITIDO | DENEGADO |
| CREATE-FAKE-AUTHOR | /acompanamientos | propietario | PERMITIDO | DENEGADO |
| LIST-ALL | /auditorias | admin-claim | DENEGADO | PERMITIDO |
| CREATE | /admin_roles | propietario | DENEGADO (sin regla previa) | DENEGADO |
| CREATE | /admin_roles | admin-claim | DENEGADO (sin regla previa) | PERMITIDO |
| LIST | /app_records?appId=tallas | tallas | PERMITIDO | PERMITIDO (sin cambios) |

## Bitácora de ejecución (después del parche)

Formato: correlation ID · método · ruta lógica · rol sintético · resultado. Sin payloads, correos reales, tokens ni contenido de documentos.

```
[REG-0001] GET /auditorias/syn-aud-01 rol=anon => DENEGADO
[REG-0002] LIST /auditorias rol=anon => DENEGADO
[REG-0003] CREATE /auditorias rol=anon => DENEGADO
[REG-0004] UPDATE /auditorias/syn-aud-01 rol=anon => DENEGADO
[REG-0005] DELETE /auditorias/syn-aud-01 rol=anon => DENEGADO
[REG-0006] GET /auditorias/syn-aud-01 rol=sin-verificar => DENEGADO
[REG-0007] LIST /auditorias rol=sin-verificar => DENEGADO
[REG-0008] CREATE /auditorias rol=sin-verificar => DENEGADO
[REG-0009] DELETE /auditorias/syn-aud-01 rol=sin-verificar => DENEGADO
[REG-0010] GET /auditorias/syn-aud-01 rol=sin-permiso => DENEGADO
[REG-0011] LIST /auditorias rol=sin-permiso => DENEGADO
[REG-0012] CREATE /auditorias rol=sin-permiso => DENEGADO
[REG-0013] DELETE /auditorias/syn-aud-01 rol=sin-permiso => DENEGADO
[REG-0014] LIST /auditorias rol=ui-tampered => DENEGADO
[REG-0015] CREATE /auditorias rol=ui-tampered => DENEGADO
[REG-0016] GET /auditorias/syn-aud-01 rol=propietario => PERMITIDO
[REG-0017] LIST /auditorias rol=propietario => PERMITIDO
[REG-0018] LIST-ALL /auditorias rol=propietario => DENEGADO
[REG-0019] CREATE /auditorias rol=propietario => PERMITIDO
[REG-0020] CREATE-FAKE-AUTHOR /auditorias rol=propietario => DENEGADO
[REG-0021] CREATE-EXTRA-FIELDS /auditorias rol=propietario => DENEGADO
[REG-0022] UPDATE /auditorias/syn-aud-01 rol=propietario => DENEGADO
[REG-0023] DELETE /auditorias/syn-aud-01 rol=propietario => PERMITIDO
[REG-0024] GET /auditorias/syn-aud-01 rol=otro => DENEGADO
[REG-0025] LIST /auditorias rol=otro => DENEGADO
[REG-0026] UPDATE /auditorias/syn-aud-01 rol=otro => DENEGADO
[REG-0027] DELETE /auditorias/syn-aud-01 rol=otro => DENEGADO
[REG-0028] GET /auditorias/syn-aud-01 rol=admin-claim => PERMITIDO
[REG-0029] LIST-ALL /auditorias rol=admin-claim => PERMITIDO
[REG-0030] CREATE /auditorias rol=admin-claim => PERMITIDO
[REG-0031] UPDATE /auditorias/syn-aud-01 rol=admin-claim => DENEGADO
[REG-0032] DELETE /auditorias/syn-aud-01 rol=admin-claim => PERMITIDO
[REG-0033] LIST-ALL /auditorias rol=admin-doc => PERMITIDO
[REG-0034] GET /auditorias/syn-aud-01 rol=admin-doc => PERMITIDO
[REG-0035] GET /acompanamientos/syn-obs-01 rol=anon => DENEGADO
[REG-0036] LIST /acompanamientos rol=anon => DENEGADO
[REG-0037] CREATE /acompanamientos rol=anon => DENEGADO
[REG-0038] UPDATE /acompanamientos/syn-obs-01 rol=anon => DENEGADO
[REG-0039] DELETE /acompanamientos/syn-obs-01 rol=anon => DENEGADO
[REG-0040] GET /acompanamientos/syn-obs-01 rol=sin-verificar => DENEGADO
[REG-0041] LIST /acompanamientos rol=sin-verificar => DENEGADO
[REG-0042] CREATE /acompanamientos rol=sin-verificar => DENEGADO
[REG-0043] DELETE /acompanamientos/syn-obs-01 rol=sin-verificar => DENEGADO
[REG-0044] GET /acompanamientos/syn-obs-01 rol=sin-permiso => DENEGADO
[REG-0045] LIST /acompanamientos rol=sin-permiso => DENEGADO
[REG-0046] CREATE /acompanamientos rol=sin-permiso => DENEGADO
[REG-0047] DELETE /acompanamientos/syn-obs-01 rol=sin-permiso => DENEGADO
[REG-0048] LIST /acompanamientos rol=ui-tampered => DENEGADO
[REG-0049] CREATE /acompanamientos rol=ui-tampered => DENEGADO
[REG-0050] GET /acompanamientos/syn-obs-01 rol=propietario => PERMITIDO
[REG-0051] LIST /acompanamientos rol=propietario => PERMITIDO
[REG-0052] LIST-ALL /acompanamientos rol=propietario => DENEGADO
[REG-0053] CREATE /acompanamientos rol=propietario => PERMITIDO
[REG-0054] CREATE-FAKE-AUTHOR /acompanamientos rol=propietario => DENEGADO
[REG-0055] CREATE-EXTRA-FIELDS /acompanamientos rol=propietario => DENEGADO
[REG-0056] UPDATE /acompanamientos/syn-obs-01 rol=propietario => PERMITIDO
[REG-0057] DELETE /acompanamientos/syn-obs-01 rol=propietario => PERMITIDO
[REG-0058] GET /acompanamientos/syn-obs-01 rol=otro => DENEGADO
[REG-0059] LIST /acompanamientos rol=otro => DENEGADO
[REG-0060] UPDATE /acompanamientos/syn-obs-01 rol=otro => DENEGADO
[REG-0061] DELETE /acompanamientos/syn-obs-01 rol=otro => DENEGADO
[REG-0062] GET /acompanamientos/syn-obs-01 rol=admin-claim => PERMITIDO
[REG-0063] LIST-ALL /acompanamientos rol=admin-claim => PERMITIDO
[REG-0064] CREATE /acompanamientos rol=admin-claim => PERMITIDO
[REG-0065] UPDATE /acompanamientos/syn-obs-01 rol=admin-claim => PERMITIDO
[REG-0066] DELETE /acompanamientos/syn-obs-01 rol=admin-claim => PERMITIDO
[REG-0067] LIST-ALL /acompanamientos rol=admin-doc => PERMITIDO
[REG-0068] GET /acompanamientos/syn-obs-01 rol=admin-doc => PERMITIDO
[REG-0069] GET /revisiones_aprobacion/syn-rev-01 rol=anon => DENEGADO
[REG-0070] LIST /revisiones_aprobacion rol=anon => DENEGADO
[REG-0071] CREATE /revisiones_aprobacion rol=anon => DENEGADO
[REG-0072] UPDATE /revisiones_aprobacion/syn-rev-01 rol=anon => DENEGADO
[REG-0073] DELETE /revisiones_aprobacion/syn-rev-01 rol=anon => DENEGADO
[REG-0074] GET /revisiones_aprobacion/syn-rev-01 rol=sin-verificar => DENEGADO
[REG-0075] LIST /revisiones_aprobacion rol=sin-verificar => DENEGADO
[REG-0076] CREATE /revisiones_aprobacion rol=sin-verificar => DENEGADO
[REG-0077] DELETE /revisiones_aprobacion/syn-rev-01 rol=sin-verificar => DENEGADO
[REG-0078] GET /revisiones_aprobacion/syn-rev-01 rol=sin-permiso => DENEGADO
[REG-0079] LIST /revisiones_aprobacion rol=sin-permiso => DENEGADO
[REG-0080] CREATE /revisiones_aprobacion rol=sin-permiso => DENEGADO
[REG-0081] DELETE /revisiones_aprobacion/syn-rev-01 rol=sin-permiso => DENEGADO
[REG-0082] LIST /revisiones_aprobacion rol=ui-tampered => DENEGADO
[REG-0083] CREATE /revisiones_aprobacion rol=ui-tampered => DENEGADO
[REG-0084] GET /revisiones_aprobacion/syn-rev-01 rol=propietario => PERMITIDO
[REG-0085] LIST /revisiones_aprobacion rol=propietario => PERMITIDO
[REG-0086] LIST-ALL /revisiones_aprobacion rol=propietario => DENEGADO
[REG-0087] CREATE /revisiones_aprobacion rol=propietario => PERMITIDO
[REG-0088] CREATE-FAKE-AUTHOR /revisiones_aprobacion rol=propietario => DENEGADO
[REG-0089] CREATE-EXTRA-FIELDS /revisiones_aprobacion rol=propietario => DENEGADO
[REG-0090] UPDATE /revisiones_aprobacion/syn-rev-01 rol=propietario => PERMITIDO
[REG-0091] DELETE /revisiones_aprobacion/syn-rev-01 rol=propietario => PERMITIDO
[REG-0092] GET /revisiones_aprobacion/syn-rev-01 rol=otro => DENEGADO
[REG-0093] LIST /revisiones_aprobacion rol=otro => DENEGADO
[REG-0094] UPDATE /revisiones_aprobacion/syn-rev-01 rol=otro => DENEGADO
[REG-0095] DELETE /revisiones_aprobacion/syn-rev-01 rol=otro => DENEGADO
[REG-0096] GET /revisiones_aprobacion/syn-rev-01 rol=admin-claim => PERMITIDO
[REG-0097] LIST-ALL /revisiones_aprobacion rol=admin-claim => PERMITIDO
[REG-0098] CREATE /revisiones_aprobacion rol=admin-claim => PERMITIDO
[REG-0099] UPDATE /revisiones_aprobacion/syn-rev-01 rol=admin-claim => PERMITIDO
[REG-0100] DELETE /revisiones_aprobacion/syn-rev-01 rol=admin-claim => PERMITIDO
[REG-0101] LIST-ALL /revisiones_aprobacion rol=admin-doc => PERMITIDO
[REG-0102] GET /revisiones_aprobacion/syn-rev-01 rol=admin-doc => PERMITIDO
[REG-0103] GET /admin_roles/syn-u-owner rol=propietario => PERMITIDO
[REG-0104] CREATE /admin_roles rol=propietario => DENEGADO
[REG-0105] DELETE /admin_roles/syn-u-admin-doc rol=propietario => DENEGADO
[REG-0106] CREATE /admin_roles rol=admin-claim => PERMITIDO
[REG-0107] LIST /app_records?appId=tallas rol=tallas => PERMITIDO
[REG-0108] GET /app_records/syn-rec-telas-01 rol=tallas => DENEGADO
```

## Pasos de despliegue revisables (NO ejecutados)

1. Antes de publicar reglas, crear `admin_roles/{uid}` con `{ role: 'admin', uid, email }` para la cuenta administradora actual en Firebase Console, **o** asignar la Custom Claim `admin: true` mediante Admin SDK. Si no se hace, nadie podrá consultar el historial completo tras publicar.
2. Confirmar que las cuentas con `app_access.crearte == true` tienen el correo verificado (en Firebase Console o desde el nuevo aviso de verificación de Auditorías).
3. Revisar y publicar manualmente `firestore.rules`: `firebase deploy --only firestore:rules`. También se sincronizó la copia `apps/auditorias/firestore.rules` para evitar divergencias.
4. Recién entonces redesplegar el sitio estático (Render) y probar con una cuenta sintética autorizada.
5. Acciones externas al repositorio: invalidar sesiones activas y rotar credenciales de las cuentas de prueba; revisar el registro de auditoría de Firebase para confirmar si hubo acceso a datos reales.
6. Panel principal (`src/App.jsx`): ya se corrigieron el mensaje neutral de registro, el envío de verificación al crear cuenta y la espera local entre intentos. Para que el mensaje sea realmente indistinguible también del lado del servidor, habilita la protección de enumeración de correo en Firebase Console (Authentication → Settings).
