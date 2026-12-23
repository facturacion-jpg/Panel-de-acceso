# Servicio de correo con Google Apps Script

Alternativa gratuita al servidor SMTP (`server/`): usa la cuenta de Google
Workspace que ejecuta el script para enviar los correos con adjuntos.

## Pasos para desplegarlo

1. Entra a <https://script.google.com> con la cuenta de Google que enviará los correos.
2. **Nuevo proyecto** y ponle un nombre, por ejemplo `Correo Auditorías`.
3. Reemplaza el contenido con el archivo [`correo.gs`](./correo.gs).
4. **Implementar** → **Nueva implementación** → tipo **Aplicación web**.
   - **Ejecutar como**: `Yo` (la cuenta que envía).
   - **Quién tiene acceso**: `Cualquier usuario` (la app valida la sesión de Firebase dentro del script).
5. **Implementar** y autoriza los permisos que pida Google (acceso a Gmail).
6. Copia la URL que termina en `/exec`, por ejemplo:
   `https://script.google.com/macros/s/AKfy.../exec`
7. Define esa URL como `VITE_MAIL_API_URL`:
   - En local: en `.env.local` o en el entorno antes de `npm run dev`.
   - En producción: en las variables del sitio estático de Render, y vuelve a desplegar.

La aplicación detecta que la URL es de Apps Script y le envía el correo en
formato `text/plain` (evita el bloqueo de CORS de Google).

## Notas

- Cada envío exige un ID token válido de Firebase; la URL no puede usarse anónimamente.
- El remitente es la cuenta que ejecuta el script; el nombre y el "responder a" los pone la app.
- Cuotas de Gmail/Apps Script: alrededor de 100 destinatarios por día en cuentas
  personales y bastante más en Workspace; el tamaño máximo del mensaje con
  adjuntos lo define Gmail (25 MB). Si se excede, el script responde con el error.
- Si cambias el código, debes crear una **nueva versión** de la implementación
  (Implementar → Administrar implementaciones → Editar → Nueva versión).
