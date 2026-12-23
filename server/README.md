# Servicio de correo (Google Workspace SMTP)

Pequeño servicio Node que envía los correos del módulo de Auditorías usando la
cuenta de Google Workspace por SMTP. Existe porque el navegador no puede hablar
SMTP directamente.

## Variables de entorno

| Variable | Obligatoria | Descripción |
| --- | --- | --- |
| `SMTP_USER` | Sí | Correo de la cuenta de Workspace que envía (ej. `auditorias@crearte-sas.com`). |
| `SMTP_PASS` | Sí | Contraseña de aplicación de esa cuenta (no la contraseña normal). |
| `SMTP_HOST` | No | Por defecto `smtp.gmail.com`. |
| `SMTP_PORT` | No | Por defecto `465`. |
| `SMTP_SECURE` | No | Por defecto `true` (TLS directo en el puerto 465). |
| `FIREBASE_API_KEY` | No | Clave web del proyecto; solo se usa para validar la sesión. Trae un valor por defecto. |
| `PORT` | No | Puerto donde escucha (Render lo asigna). |

### Contraseña de aplicación

1. La cuenta de Workspace debe tener activada la verificación en dos pasos.
2. En <https://myaccount.google.com/apppasswords> se genera una contraseña de
   aplicación y se guarda como `SMTP_PASS`.

## Ejecutar en local

```bash
cd server
npm install
$env:SMTP_USER="correo@crearte-sas.com"; $env:SMTP_PASS="..."
npm start
```

El servicio queda en `http://127.0.0.1:8787` (`GET /salud` para comprobar).

## Conectar el frontend

El aplicativo usa `VITE_MAIL_API_URL` para saber dónde enviar:

- Desarrollo: si no se define, usa `http://127.0.0.1:8787`.
- Producción: se define al compilar con la URL pública del servicio
  (por ejemplo `https://correo-auditorias.onrender.com`).

## Seguridad

- Cada solicitud exige un ID token válido de Firebase (`Authorization: Bearer`).
- Las credenciales SMTP viven solo en el servidor (variables de entorno).
- El remitente siempre es la cuenta configurada en `SMTP_USER`; el cliente no
  puede elegir otro.
- Se limitan los adjuntos (máximo 3 y ~13 MB reales por archivo).
