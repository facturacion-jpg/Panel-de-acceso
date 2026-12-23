// Envío de correo del módulo de Auditorías. Dos destinos posibles:
// - Google Apps Script (apps-script/correo.gs), gratuito y usando la cuenta de Workspace.
// - El servicio propio de server/, que envía por SMTP.
// El navegador no puede hablar SMTP directamente, así que siempre se manda por HTTP.
import { auth } from './firebase.js';

// URL del servicio de correo. En desarrollo apunta al servidor local; en
// producción se define con VITE_MAIL_API_URL al compilar el aplicativo.
const MAIL_API_URL = import.meta.env.VITE_MAIL_API_URL
  || (import.meta.env.DEV ? 'http://127.0.0.1:8787' : '');

// Indica si el sitio fue compilado con un servicio de correo capaz de enviar adjuntos.
export const hayServicioCorreo = Boolean(MAIL_API_URL);

// Respaldo: si aún no hay servicio configurado, se conserva el envío original
// por EmailJS para que Acompañamiento siga funcionando como antes.
const EMAILJS_SERVICE_ID = 'service_31xahnu';
const EMAILJS_TEMPLATE_ID = 'template_nlyhaax';
const EMAILJS_PUBLIC_KEY = 'ap1JwPqq4y6vCvg6I';

export const CONTACTOS_AUDITORIA = [
  { nombre: 'Yaqueline Cano', cargo: 'Analista de Calidad', email: 'analista.calidad@crearte-sas.com' },
  { nombre: 'Jasbleidy González', cargo: 'Producción', email: 'produccion.creartesas@gmail.com' },
  { nombre: 'Walter Quintana', cargo: 'Dirección', email: 'walter.quintana@crearte-sas.com' },
  { nombre: 'Integración', cargo: 'Integración', email: 'integracion.crearte@gmail.com' },
];

// Comprobación sintáctica básica del correo; la validez real la confirma el proveedor.
export const emailValido = (valor) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(valor || '').trim());

// Límite por archivo adjunto (el total del correo no debe superar ~20 MB en Gmail).
const MAX_ADJUNTO_BYTES = 10 * 1024 * 1024;

// Convierte el archivo a base64 (sin el encabezado data:...) para enviarlo por JSON.
const archivoABase64 = (archivo) =>
  new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onerror = reject;
    lector.onload = () => {
      const resultado = String(lector.result || '');
      resolve(resultado.includes(',') ? resultado.split(',')[1] : resultado);
    };
    lector.readAsDataURL(archivo);
  });

// Envía el correo al servicio configurado con la sesión de Firebase como autorización.
export const enviarCorreo = async ({ destino, asunto, html, nombreAuditor, emailAuditor, adjunto, adjuntos }) => {
  if (!MAIL_API_URL) {
    // Sin servicio configurado se usa EmailJS como antes (los adjuntos no viajan).
    const respuesta = await fetch('https://api.emailjs.com/api/v1.0/email/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        service_id: EMAILJS_SERVICE_ID,
        template_id: EMAILJS_TEMPLATE_ID,
        user_id: EMAILJS_PUBLIC_KEY,
        template_params: {
          to_email: destino,
          subject: asunto,
          message: html,
          from_name: nombreAuditor,
          reply_to: emailAuditor,
        },
      }),
    });
    if (!respuesta.ok) {
      const detalle = await respuesta.text();
      throw new Error(detalle || `EmailJS respondió con estado ${respuesta.status}`);
    }
    return respuesta;
  }

  const usuario = auth.currentUser;
  if (!usuario) {
    throw new Error('No hay una sesión activa para enviar el correo.');
  }
  const token = await usuario.getIdToken();

  const listaArchivos = adjuntos?.length ? adjuntos : (adjunto ? [adjunto] : []);
  const adjuntosCodificados = [];
  for (const archivo of listaArchivos) {
    if (archivo.size > MAX_ADJUNTO_BYTES) {
      throw new Error(`"${archivo.name}" supera el límite de 10 MB y no se puede adjuntar.`);
    }
    adjuntosCodificados.push({
      nombre: archivo.name,
      tipo: archivo.type || 'application/octet-stream',
      contenido: await archivoABase64(archivo),
    });
  }

  const cuerpo = JSON.stringify({
    token,
    to: destino,
    subject: asunto,
    html,
    replyTo: emailAuditor,
    fromName: nombreAuditor,
    attachments: adjuntosCodificados,
  });

  // Apps Script no admite encabezados personalizados ni JSON con preflight CORS:
  // se envía text/plain a la URL /exec y el token viaja dentro del cuerpo.
  const esAppsScript = /^https:\/\/script\.google\.com\//.test(MAIL_API_URL);
  const respuesta = esAppsScript
    ? await fetch(MAIL_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: cuerpo,
      })
    : await fetch(`${MAIL_API_URL}/enviar`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: cuerpo,
      });

  if (!respuesta.ok) {
    const detalle = await respuesta.text();
    throw new Error(detalle || `El servicio de correo respondió con estado ${respuesta.status}`);
  }

  // Apps Script responde 200 incluso cuando el script devuelve un error, así que
  // se revisa el cuerpo para no reportar como enviado algo que en realidad falló.
  const texto = await respuesta.text();
  let datos = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch (_) { /* EmailJS responde "OK" */ }
  if (esAppsScript && !datos) {
    throw new Error('El Apps Script no respondió con datos válidos. Revisa que la implementación permita "Cualquier usuario" y que la URL termine en /exec.');
  }
  if (datos && datos.error) {
    throw new Error(datos.error);
  }

  return respuesta;
};
