// Envío de correo del módulo de Auditorías a través del servicio propio
// (server/) que usa SMTP de Google Workspace. El navegador no puede hablar
// SMTP directamente, así que se manda el contenido armado por HTTP.
import { auth } from './firebase.js';

// URL del servicio de correo. En desarrollo apunta al servidor local; en
// producción se define con VITE_MAIL_API_URL al compilar el aplicativo.
const MAIL_API_URL = import.meta.env.VITE_MAIL_API_URL
  || (import.meta.env.DEV ? 'http://127.0.0.1:8787' : '');

export const CONTACTOS_AUDITORIA = [
  { nombre: 'Yaqueline Cano', cargo: 'Analista de Calidad', email: 'analista.calidad@crearte-sas.com' },
  { nombre: 'Jasbleidy González', cargo: 'Producción', email: 'produccion.creartesas@gmail.com' },
  { nombre: 'Walter Quintana', cargo: 'Dirección', email: 'walter.quintana@crearte-sas.com' },
  { nombre: 'Integración', cargo: 'Integración', email: 'integracion.crearte@gmail.com' },
];

// Comprobación sintáctica básica del correo; la validez real la confirma el proveedor.
export const emailValido = (valor) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(valor || '').trim());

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

// Envía el correo al servicio propio con la sesión de Firebase como autorización.
export const enviarCorreo = async ({ destino, asunto, html, nombreAuditor, emailAuditor, adjunto }) => {
  if (!MAIL_API_URL) {
    throw new Error('Falta configurar VITE_MAIL_API_URL con la dirección del servicio de correo.');
  }

  const usuario = auth.currentUser;
  if (!usuario) {
    throw new Error('No hay una sesión activa para enviar el correo.');
  }
  const token = await usuario.getIdToken();

  const adjuntos = adjunto
    ? [{
        nombre: adjunto.name,
        tipo: adjunto.type || 'application/octet-stream',
        contenido: await archivoABase64(adjunto),
      }]
    : [];

  const respuesta = await fetch(`${MAIL_API_URL}/enviar`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      to: destino,
      subject: asunto,
      html,
      replyTo: emailAuditor,
      fromName: nombreAuditor,
      attachments: adjuntos,
    }),
  });

  if (!respuesta.ok) {
    const detalle = await respuesta.text();
    throw new Error(detalle || `El servicio de correo respondió con estado ${respuesta.status}`);
  }

  return respuesta;
};
