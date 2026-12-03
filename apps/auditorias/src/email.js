// Envío de correo con EmailJS para el módulo de Auditorías.
// Se reutilizan el mismo servicio, plantilla y clave pública que ya usa el
// reporte de auditoría en App.jsx, para no duplicar configuración en EmailJS.
export const EMAILJS_SERVICE_ID = 'service_31xahnu';
export const EMAILJS_TEMPLATE_ID = 'template_nlyhaax';
export const EMAILJS_PUBLIC_KEY = 'ap1JwPqq4y6vCvg6I';

export const CONTACTOS_AUDITORIA = [
  { nombre: 'Yaqueline Cano', cargo: 'Analista de Calidad', email: 'analista.calidad@crearte-sas.com' },
  { nombre: 'Jasbleidy González', cargo: 'Producción', email: 'produccion.creartesas@gmail.com' },
  { nombre: 'Walter Quintana', cargo: 'Dirección', email: 'walter.quintana@crearte-sas.com' },
  { nombre: 'Integración', cargo: 'Integración', email: 'integracion.crearte@gmail.com' },
];

// Comprobación sintáctica básica del correo; la validez real la confirma el proveedor.
export const emailValido = (valor) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(valor || '').trim());

// Envía a EmailJS el destinatario, el asunto, el contenido HTML y los datos del auditor.
// EmailJS responde 200 cuando acepta la solicitud; si no, devolvemos el detalle del error.
export const enviarEmailJS = async ({ destino, asunto, html, nombreAuditor, emailAuditor }) => {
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
};
