// Servicio pequeño que envía los correos de Auditorías usando la cuenta de
// Google Workspace por SMTP. El navegador no puede hablar SMTP directamente,
// por eso el frontend le manda aquí el contenido ya armado.

import express from 'express';
import cors from 'cors';
import nodemailer from 'nodemailer';

const PORT = Number(process.env.PORT || 8787);
const SMTP_HOST = process.env.SMTP_HOST || 'smtp.gmail.com';
const SMTP_PORT = Number(process.env.SMTP_PORT || 465);
const SMTP_SECURE = String(process.env.SMTP_SECURE || 'true') === 'true';
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
// Clave web pública del proyecto Firebase; se usa solo para validar la sesión.
const FIREBASE_API_KEY =
  process.env.FIREBASE_API_KEY || 'AIzaSyA1__VruS3tHvNpeMpg6g50-5NyNmcMXlQ';

const MAX_ADJUNTOS = 3;
const MAX_ADJUNTO_BASE64 = 18 * 1024 * 1024; // ~13 MB reales por archivo

const app = express();
// Cualquier origen puede llamar al servicio, pero siempre se exige una sesión
// válida de Firebase; el token es lo que impide el uso anónimo.
app.use(cors());
app.use(express.json({ limit: '25mb' }));

const transportador = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_SECURE,
  auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
});

// Valida el ID token contra la API de identidad de Firebase (la misma que usa
// la app para iniciar sesión) sin necesitar credenciales de administrador.
const verificarToken = async (idToken) => {
  const respuesta = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(FIREBASE_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
    },
  );
  if (!respuesta.ok) return null;
  const datos = await respuesta.json();
  return datos.users?.[0] || null;
};

const esCorreoValido = (valor) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(valor || '').trim());

app.get('/salud', (_req, res) => {
  res.json({ ok: true, servicio: 'correo-auditorias' });
});

app.post('/enviar', async (req, res) => {
  try {
    const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
    if (!token) {
      return res.status(401).json({ error: 'Falta el token de sesión.' });
    }

    const usuario = await verificarToken(token);
    if (!usuario) {
      return res.status(401).json({ error: 'La sesión no es válida o expiró.' });
    }

    const { to, subject, html, replyTo, fromName, attachments } = req.body || {};

    const destinos = String(to || '')
      .split(/[,;]+/)
      .map((correo) => correo.trim())
      .filter(Boolean);
    if (!destinos.length || destinos.some((correo) => !esCorreoValido(correo))) {
      return res.status(400).json({ error: 'Destinatario inválido.' });
    }
    if (!subject || !html) {
      return res.status(400).json({ error: 'Faltan el asunto o el contenido del correo.' });
    }

    const listaAdjuntos = Array.isArray(attachments) ? attachments : [];
    if (listaAdjuntos.length > MAX_ADJUNTOS) {
      return res.status(400).json({ error: `Máximo ${MAX_ADJUNTOS} archivos adjuntos.` });
    }
    const adjuntos = [];
    for (const item of listaAdjuntos) {
      const contenido = String(item?.contenido || '');
      if (!item?.nombre || !contenido) {
        return res.status(400).json({ error: 'Adjunto inválido.' });
      }
      if (contenido.length > MAX_ADJUNTO_BASE64) {
        return res.status(413).json({ error: `El archivo ${item.nombre} supera el tamaño permitido.` });
      }
      adjuntos.push({
        filename: String(item.nombre),
        contentType: item.tipo || 'application/octet-stream',
        content: Buffer.from(contenido, 'base64'),
      });
    }

    await transportador.sendMail({
      // El remitente siempre es la cuenta de Workspace configurada en el servidor.
      from: `"${fromName || 'Auditorías'}" <${SMTP_USER}>`,
      to: destinos.join(', '),
      replyTo: esCorreoValido(replyTo) ? replyTo : undefined,
      subject: String(subject),
      html: String(html),
      attachments: adjuntos,
    });

    return res.json({ ok: true });
  } catch (error) {
    console.error('No se pudo enviar el correo:', error);
    return res.status(500).json({
      error: 'El servidor no pudo enviar el correo.',
      detalle: error?.message || '',
    });
  }
});

app.listen(PORT, () => {
  console.log(`Servicio de correo escuchando en el puerto ${PORT}`);
  if (!SMTP_USER || !SMTP_PASS) {
    console.warn('Faltan SMTP_USER o SMTP_PASS: el envío de correo no funcionará hasta configurarlos.');
  }
});
