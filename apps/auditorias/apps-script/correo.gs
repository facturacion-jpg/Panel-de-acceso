// Servicio de correo para Auditorías con Google Apps Script.
// Se despliega como "Aplicación web" y el frontend le envía el correo por POST.
// No requiere servidor propio ni contraseña de aplicación: usa la cuenta de
// Google que ejecuta el script para enviar con Gmail.

// Clave web pública del proyecto Firebase; se usa solo para validar la sesión.
const FIREBASE_API_KEY = 'AIzaSyA1__VruS3tHvNpeMpg6g50-5NyNmcMXlQ';

// Recibe el correo armado por la app y lo envía con los adjuntos en base64.
function doPost(e) {
  try {
    const datos = JSON.parse((e.postData && e.postData.contents) || '{}');

    if (!sesionValida(datos.token)) {
      return respuesta({ error: 'La sesión no es válida o expiró.' });
    }
    if (!datos.to || !datos.subject || !datos.html) {
      return respuesta({ error: 'Faltan destinatario, asunto o contenido.' });
    }

    const adjuntos = (datos.attachments || []).map(function (a) {
      return Utilities.newBlob(
        Utilities.base64Decode(a.contenido),
        a.tipo || 'application/octet-stream',
        a.nombre
      );
    });

    // El remitente es la cuenta que ejecuta el script; el nombre y el
    // "responder a" vienen de la aplicación.
    GmailApp.sendEmail(datos.to, datos.subject, 'Este correo requiere un lector compatible con HTML.', {
      htmlBody: datos.html,
      name: datos.fromName || 'Auditorías',
      replyTo: datos.replyTo || undefined,
      attachments: adjuntos,
    });

    return respuesta({ ok: true });
  } catch (error) {
    return respuesta({ error: String(error && error.message ? error.message : error) });
  }
}

// Comprueba el ID token de Firebase contra la API de identidad de Google.
function sesionValida(idToken) {
  if (!idToken) return false;

  const respuestaHttp = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + FIREBASE_API_KEY,
    {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ idToken: idToken }),
      muteHttpExceptions: true,
    }
  );

  if (respuestaHttp.getResponseCode() !== 200) return false;

  const datos = JSON.parse(respuestaHttp.getContentText());
  return Boolean(datos.users && datos.users.length);
}

// Devuelve la respuesta JSON que lee la aplicación.
function respuesta(objeto) {
  return ContentService
    .createTextOutput(JSON.stringify(objeto))
    .setMimeType(ContentService.MimeType.JSON);
}
