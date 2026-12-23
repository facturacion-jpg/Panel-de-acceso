import React, { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from './firebase.js';
import { esErrorAutorizacion, limpiarCacheLocal } from './permisos.js';
import {
  guardarAcompanamiento,
  eliminarAcompanamiento,
  guardarRevision,
  eliminarRevision,
} from './db.js';
import { enviarCorreo as enviarCorreoServicio, emailValido, CONTACTOS_AUDITORIA } from './email.js';

// Campos de observación que pide el acompañamiento previo. Se conservan como texto
// editable y se identifican con las mismas claves que se usarán en la auditoría final.
const CAMPOS = [
  { key: 'apariencia', label: 'Apariencia' },
  { key: 'medidas', label: 'Medidas' },
  { key: 'empaque', label: 'Empaque' },
  { key: 'insumos', label: 'Insumos' },
  { key: 'segundas', label: 'Segundas' },
];

const crearFormulario = () => ({
  fecha: new Date().toISOString().slice(0, 10),
  referencia: '',
  loteNum: '',
  apariencia: '',
  medidas: '',
  empaque: '',
  insumos: '',
  segundas: '',
  id: '',
  creadoEn: '',
  _firestoreId: '',
});

const resumen = (registro) => CAMPOS
  .map((campo) => registro[campo.key] && `${campo.label}: ${registro[campo.key]}`)
  .filter(Boolean)
  .join(' · ');

// Destinatario operativo que se propone al abrir el correo (se puede cambiar).
const DESTINO_PREDETERMINADO = '10ALNORTESAS@GMAIL.COM';

// Evita que los datos digitados alteren el HTML del correo.
const escaparHtml = (valor) =>
  String(valor ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Convierte la fecha ISO (aaaa-mm-dd) a dd/mm/aaaa sin desfase de zona horaria.
const fechaTexto = (fecha) => {
  const partes = String(fecha || '').split('-');
  return partes.length === 3 ? partes.reverse().join('/') : (fecha || 'Sin fecha');
};

// Adjuntos permitidos para el correo y su límite de tamaño.
const EXTENSIONES_ADJUNTO = '.pdf,.png,.jpg,.jpeg';
const TIPOS_ADJUNTO = ['application/pdf', 'image/png', 'image/jpeg'];
const MAX_ADJUNTO_BYTES = 10 * 1024 * 1024;

// Presenta el tamaño del archivo en KB o MB.
const tamanoLegible = (bytes) => {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Cada módulo reutiliza la misma pantalla, pero conserva su propio nombre, textos,
// colección de Firestore y acciones. Al no pasar "modo" se mantiene el comportamiento
// original de Acompañamiento previo.
const MODOS = {
  acompanamiento: {
    nombre: 'acompañamiento',
    titulo: 'Acompañamiento previo',
    subtitulo: 'Registra las observaciones antes de la auditoría final. Se vinculan por referencia y lote.',
    tituloDatos: 'Datos del acompañamiento',
    botonGuardar: 'Guardar acompañamiento',
    botonActualizar: 'Actualizar acompañamiento',
    msgGuardado: 'Acompañamiento guardado y sincronizado',
    msgActualizado: 'Acompañamiento actualizado y sincronizado',
    msgLocal: 'Acompañamiento guardado solo en este navegador; no se sincronizó con la nube.',
    tituloHistorial: 'Historial de acompañamientos',
    vacioTitulo: 'Aún no hay acompañamientos registrados.',
    vacioAccion: 'Guardar acompañamiento',
    tituloCorreo: 'Enviar acompañamiento por correo',
    encabezadoCorreo: 'Acompañamiento previo',
    subtituloCorreo: 'Observaciones antes de la auditoría final',
    datosCorreo: 'Datos del acompañamiento',
    asuntoCorreo: (objetivo) =>
      `Acompañamiento previo · Ref ${objetivo.referencia || 'S/N'} · Lote ${objetivo.loteNum || 'S/N'}`,
    msgEnviado: (destinos) => `Acompañamiento enviado a ${destinos.join(', ')}`,
    toastCargado: (registro) =>
      `Acompañamiento Ref ${registro.referencia || 'S/N'} cargado en el formulario`,
    confirmarEliminar: (registro) =>
      `¿Eliminar el acompañamiento de la referencia ${registro.referencia || 'S/N'} lote ${registro.loteNum || 'S/N'}?`,
    msgEliminado: 'Acompañamiento eliminado',
    msgErrorEliminar: 'Se eliminó en este navegador, pero no se pudo eliminar de la nube.',
    permiteAdjuntos: false,
    guardar: guardarAcompanamiento,
    eliminar: eliminarAcompanamiento,
  },
  revision: {
    nombre: 'revisión',
    titulo: 'Revisión y aprobación',
    subtitulo: 'Registra las observaciones de revisión y aprobación. Se vinculan por referencia y lote.',
    tituloDatos: 'Datos de la revisión',
    botonGuardar: 'Guardar revisión',
    botonActualizar: 'Actualizar revisión',
    msgGuardado: 'Revisión guardada y sincronizada',
    msgActualizado: 'Revisión actualizada y sincronizada',
    msgLocal: 'Revisión guardada solo en este navegador; no se sincronizó con la nube.',
    tituloHistorial: 'Historial de revisiones',
    vacioTitulo: 'Aún no hay revisiones registradas.',
    vacioAccion: 'Guardar revisión',
    tituloCorreo: 'Enviar revisión por correo',
    encabezadoCorreo: 'Revisión y aprobación',
    subtituloCorreo: 'Observaciones de revisión y aprobación',
    datosCorreo: 'Datos de la revisión',
    asuntoCorreo: (objetivo) =>
      `Revisión y aprobación · Ref ${objetivo.referencia || 'S/N'} · Lote ${objetivo.loteNum || 'S/N'}`,
    msgEnviado: (destinos) => `Revisión enviada a ${destinos.join(', ')}`,
    toastCargado: (registro) =>
      `Revisión Ref ${registro.referencia || 'S/N'} cargada en el formulario`,
    confirmarEliminar: (registro) =>
      `¿Eliminar la revisión de la referencia ${registro.referencia || 'S/N'} lote ${registro.loteNum || 'S/N'}?`,
    msgEliminado: 'Revisión eliminada',
    msgErrorEliminar: 'Se eliminó en este navegador, pero no se pudo eliminar de la nube.',
    permiteAdjuntos: true,
    guardar: guardarRevision,
    eliminar: eliminarRevision,
  },
};

// Arma el cuerpo HTML del correo con los datos del registro y los textos del módulo.
const construirHtmlCorreo = (registro, mensaje, config) => {
  const filas = CAMPOS.map((campo, indice) => `
              <tr style="background:${indice % 2 === 0 ? '#ffffff' : '#f8fafc'};">
                <td style="padding:10px 16px;font-size:12px;color:#64748b;font-weight:600;width:35%;vertical-align:top;">${escaparHtml(campo.label)}</td>
                <td style="padding:10px 16px;font-size:13px;color:#0f172a;line-height:1.5;">${escaparHtml(registro[campo.key]) || 'Sin observación'}</td>
              </tr>`).join('');

  return `
<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:32px 0;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);max-width:600px;width:100%;">
        <tr>
          <td style="background:#000000;padding:24px 32px;text-align:center;">
            <span style="font-size:32px;font-weight:900;color:#FFD600;letter-spacing:-1px;">CRE</span><span style="font-size:32px;font-weight:900;color:#ffffff;letter-spacing:-1px;">ARTE</span><br>
            <span style="font-size:12px;color:#9ca3af;font-style:italic;font-family:Georgia,serif;">by confeccionarte</span>
          </td>
        </tr>
        <tr>
          <td style="background:#eef2ff;padding:20px 32px;text-align:center;border-bottom:3px solid #4f46e5;">
            <p style="margin:0;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#3730a3;">${escaparHtml(config.encabezadoCorreo)}</p>
            <p style="margin:6px 0 0;font-size:20px;font-weight:900;color:#312e81;">${escaparHtml(config.subtituloCorreo)}</p>
          </td>
        </tr>
        ${mensaje ? `
        <tr>
          <td style="padding:24px 32px 0;">
            <div style="background:#fefce8;border-left:4px solid #FFD600;border-radius:8px;padding:16px 20px;">
              <p style="margin:0 0 6px;font-size:11px;font-weight:700;text-transform:uppercase;color:#92400e;">Mensaje del auditor</p>
              <p style="margin:0;font-size:14px;color:#1c1917;line-height:1.6;">${escaparHtml(mensaje).replace(/\n/g, '<br>')}</p>
            </div>
          </td>
        </tr>` : ''}
        <tr>
          <td style="padding:24px 32px 0;">
            <p style="margin:0 0 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#64748b;">${escaparHtml(config.datosCorreo)}</p>
            <table width="100%" cellpadding="0" cellspacing="0" style="border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;">
              <tr style="background:#f8fafc;">
                <td style="padding:10px 16px;font-size:12px;color:#64748b;font-weight:600;width:35%;">Fecha</td>
                <td style="padding:10px 16px;font-size:13px;color:#0f172a;font-weight:700;">${escaparHtml(fechaTexto(registro.fecha))}</td>
              </tr>
              <tr style="background:#ffffff;">
                <td style="padding:10px 16px;font-size:12px;color:#64748b;font-weight:600;">Referencia</td>
                <td style="padding:10px 16px;font-size:13px;color:#0f172a;font-weight:700;">${escaparHtml(registro.referencia) || 'S/N'}</td>
              </tr>
              <tr style="background:#f8fafc;">
                <td style="padding:10px 16px;font-size:12px;color:#64748b;font-weight:600;">Lote</td>
                <td style="padding:10px 16px;font-size:13px;color:#4338ca;font-weight:700;">${escaparHtml(registro.loteNum) || 'S/N'}</td>
              </tr>
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:20px 32px 0;">
            <p style="margin:0 0 12px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#64748b;">Observaciones</p>
            <table width="100%" cellpadding="0" cellspacing="0" style="border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;">
              ${filas}
            </table>
          </td>
        </tr>
        <tr>
          <td style="padding:24px 32px 32px;">
            <div style="background:#f8fafc;border-radius:10px;padding:16px 20px;border:1px solid #e2e8f0;">
              <p style="margin:0;font-size:11px;color:#94a3b8;font-weight:600;text-transform:uppercase;letter-spacing:1px;">Registrado por</p>
              <p style="margin:4px 0 0;font-size:14px;font-weight:700;color:#0f172a;">${escaparHtml(registro.auditor) || 'Auditoría'}</p>
              <p style="margin:8px 0 0;font-size:11px;color:#94a3b8;">${new Date().toLocaleDateString('es-CO', { year: 'numeric', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
};

// Pantalla independiente dentro de Auditorías: captura las observaciones previas
// y mantiene un historial para que la auditoría final pueda vincularlas por ref + lote.
// Con modo="revision" muestra la misma pantalla para Revisión y aprobación,
// conservando registros separados de los acompañamientos.
export default function Acompanamiento({ usuario, registros, setRegistros, onVolver, triggerToast, modo = 'acompanamiento' }) {
  const config = MODOS[modo] || MODOS.acompanamiento;
  const [form, setForm] = useState(crearFormulario);
  const [guardando, setGuardando] = useState(false);
  const [correoDestino, setCorreoDestino] = useState('');
  const [destinatariosSeleccionados, setDestinatariosSeleccionados] = useState([]);
  const [mensajeCorreo, setMensajeCorreo] = useState('');
  const [enviandoCorreo, setEnviandoCorreo] = useState(false);
  const [correoAbierto, setCorreoAbierto] = useState(false);
  const [registroCorreo, setRegistroCorreo] = useState(null);
  const [errorCorreo, setErrorCorreo] = useState('');
  // Archivo que se enviará junto con el correo (solo en los módulos que lo permiten).
  const [adjunto, setAdjunto] = useState(null);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setForm((prev) => ({ ...prev, [name]: value }));
  };

  // Lee el archivo elegido con FileReader y guarda una vista previa si es imagen.
  const handleAdjunto = (e) => {
    const archivo = e.target.files?.[0];
    e.target.value = '';
    if (!archivo) return;
    // Algunos sistemas no informan el tipo MIME; en ese caso decide la extensión.
    const extension = String(archivo.name || '').split('.').pop().toLowerCase();
    const esImagen = archivo.type.startsWith('image/') || ['png', 'jpg', 'jpeg'].includes(extension);
    if (!TIPOS_ADJUNTO.includes(archivo.type) && !['pdf', 'png', 'jpg', 'jpeg'].includes(extension)) {
      triggerToast('Solo se pueden adjuntar archivos PDF, PNG o JPG');
      return;
    }
    if (archivo.size > MAX_ADJUNTO_BYTES) {
      triggerToast('El archivo supera el límite de 10 MB');
      return;
    }

    const lector = new FileReader();
    lector.onerror = () => triggerToast('No se pudo leer el archivo');
    lector.onload = () => setAdjunto({
      archivo,
      nombre: archivo.name,
      tipo: archivo.type,
      tamano: archivo.size,
      vistaPrevia: esImagen ? String(lector.result || '') : '',
    });
    lector.readAsDataURL(archivo);
  };

  const guardar = async () => {
    if (!form.fecha || !form.referencia.trim() || !form.loteNum.trim()) {
      triggerToast('Completa fecha, referencia y lote antes de guardar');
      return;
    }

    setGuardando(true);
    const esEdicion = Boolean(form._firestoreId);
    const registro = {
      ...form,
      referencia: form.referencia.trim(),
      loteNum: form.loteNum.trim(),
      id: form.id || Date.now(),
      creadoEn: form.creadoEn || new Date().toISOString(),
      auditor: usuario.email,
    };

    const listaBase = esEdicion
      ? registros.map((item) => (item._firestoreId === form._firestoreId ? registro : item))
      : [registro, ...registros];
    setRegistros(listaBase);

    try {
      const firestoreId = await config.guardar(registro);
      const sincronizados = listaBase.map((item) =>
        item.id === registro.id ? { ...item, _firestoreId: firestoreId } : item);
      setRegistros(sincronizados);
      setForm({ ...registro, _firestoreId: firestoreId });
      triggerToast(esEdicion ? config.msgActualizado : config.msgGuardado);
    } catch (error) {
      console.error(`No fue posible guardar ${config.nombre}:`, error?.code || 'desconocido');
      if (esErrorAutorizacion(error)) {
        limpiarCacheLocal(usuario.email);
        setRegistros([]);
        triggerToast('Firebase rechazó la operación por permisos. Se retiraron los datos locales; vuelve a iniciar sesión.');
        signOut(auth);
        return;
      }
      triggerToast(config.msgLocal);
    } finally {
      setGuardando(false);
    }
  };

  const cargarRegistro = (registro) => {
    setForm({ ...registro, _firestoreId: registro._firestoreId || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
    triggerToast(config.toastCargado(registro));
  };

  const eliminar = async (registro) => {
    if (!window.confirm(config.confirmarEliminar(registro))) return;

    setRegistros(registros.filter((item) => item.id !== registro.id));
    if (form.id === registro.id) setForm(crearFormulario());

    if (registro._firestoreId) {
      try {
        await config.eliminar(registro._firestoreId);
      } catch (error) {
        console.error(`No fue posible eliminar ${config.nombre} de Firestore:`, error?.code || 'desconocido');
        if (esErrorAutorizacion(error)) {
          limpiarCacheLocal(usuario.email);
          setRegistros([]);
          triggerToast('Firebase rechazó la eliminación por permisos. Se retiraron los datos locales; vuelve a iniciar sesión.');
          signOut(auth);
          return;
        }
        triggerToast(config.msgErrorEliminar);
        return;
      }
    }
    triggerToast(config.msgEliminado);
  };

  // Abre el modal de correo con el registro del formulario o con uno del historial.
  const abrirCorreo = (registro = null) => {
    const objetivo = registro || form;
    if (!objetivo.fecha || !String(objetivo.referencia || '').trim() || !String(objetivo.loteNum || '').trim()) {
      triggerToast('Completa fecha, referencia y lote antes de enviar el correo');
      return;
    }
    setRegistroCorreo(registro);
    setMensajeCorreo('');
    setErrorCorreo('');
    setCorreoDestino('');
    setDestinatariosSeleccionados([]);
    setCorreoAbierto(true);
  };

  const cerrarCorreo = () => {
    if (enviandoCorreo) return;
    setCorreoAbierto(false);
    setErrorCorreo('');
    setRegistroCorreo(null);
  };

  // Valida los destinatarios y solicita el envío al servicio de correo.
  const enviarCorreo = async () => {
    const objetivo = registroCorreo || form;
    const escritos = correoDestino.split(/[,;]+/).map((d) => d.trim()).filter(Boolean);
    const destinos = [...new Set([...destinatariosSeleccionados, ...escritos])];
    if (destinos.length === 0) destinos.push(DESTINO_PREDETERMINADO);

    if (destinos.length === 0) {
      setErrorCorreo('Escribe al menos un destinatario.');
      return;
    }

    const invalidos = destinos.filter((d) => !emailValido(d));
    if (invalidos.length > 0) {
      setErrorCorreo(`Correo inválido: ${invalidos.join(', ')}`);
      return;
    }

    setEnviandoCorreo(true);
    setErrorCorreo('');
    try {
      const datosCorreo = { ...objetivo, auditor: objetivo.auditor || usuario.email };
      await enviarCorreoServicio({
        destino: destinos.join(','),
        asunto: config.asuntoCorreo(objetivo),
        html: construirHtmlCorreo(datosCorreo, mensajeCorreo.trim(), config),
        nombreAuditor: usuario.nombre || usuario.email,
        emailAuditor: usuario.email,
        adjunto: config.permiteAdjuntos ? adjunto?.archivo : undefined,
      });
      setCorreoAbierto(false);
      setRegistroCorreo(null);
      setMensajeCorreo('');
      setCorreoDestino('');
      setDestinatariosSeleccionados([]);
      setAdjunto(null);
      triggerToast(config.msgEnviado(destinos));
    } catch (error) {
      console.error(`No fue posible enviar ${config.nombre} por correo:`, error);
      setErrorCorreo(`No se pudo enviar el correo. ${error.message || 'Revisa la configuración del servicio.'}`);
    } finally {
      setEnviandoCorreo(false);
    }
  };

  // Registro que se enviará: el del historial seleccionado o el del formulario.
  const correoObjetivo = registroCorreo || form;

  return (
    <main className="flex-1 max-w-6xl w-full mx-auto p-3 sm:p-6 lg:p-8 pb-28 sm:pb-8 space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">{config.titulo}</h1>
          <p className="text-xs sm:text-sm text-slate-500">
            {config.subtitulo}
          </p>
        </div>
        {/* Mismo diseño que el botón de retorno de Auditorías: solo icono y tooltip. */}
        <button
          type="button"
          onClick={onVolver}
          data-tip="Volver a auditoría"
          aria-label="Volver a auditoría"
          className="inline-grid place-items-center w-10 h-10 rounded-xl border border-slate-300 bg-slate-100 text-slate-700 hover:bg-slate-200 transition-colors cursor-pointer"
        >
          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M14 4h5a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-5" />
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" d="M10 16l-4-4 4-4M6 12h9" />
          </svg>
        </button>
      </div>

      <section className="bg-white text-slate-800 rounded-2xl shadow-sm border border-slate-200 overflow-visible">
        <div className="bg-slate-50/80 px-4 sm:px-6 py-3.5 border-b border-slate-200 rounded-t-2xl flex justify-between items-center gap-2">
          <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-indigo-600"></span>
            {config.tituloDatos}
          </h2>
          <span className="text-xs bg-slate-200 text-slate-700 px-2.5 py-1 rounded-full font-semibold">
            Fecha elegida por la auditora
          </span>
        </div>

        <div className="p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-600 uppercase">Fecha</label>
            <input
              type="date"
              name="fecha"
              value={form.fecha}
              onChange={handleChange}
              className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-600 uppercase">Referencia</label>
            <input
              type="text"
              name="referencia"
              placeholder="Ej. 543678"
              value={form.referencia}
              onChange={handleChange}
              className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-600 uppercase">Lote</label>
            <input
              type="text"
              name="loteNum"
              placeholder="Ej. 123456"
              value={form.loteNum}
              onChange={handleChange}
              className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none"
            />
          </div>
        </div>

        <div className="px-4 sm:px-6 pb-4 sm:pb-6 grid grid-cols-1 md:grid-cols-2 gap-4">
          {CAMPOS.map((campo) => (
            <div key={campo.key} className="space-y-1.5">
              <label className="text-xs font-bold text-slate-600 uppercase">{campo.label}</label>
              <textarea
                name={campo.key}
                rows={3}
                placeholder={`Observaciones de ${campo.label.toLowerCase()}...`}
                value={form[campo.key]}
                onChange={handleChange}
                className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none resize-y"
              />
            </div>
          ))}
        </div>

        <div className="px-4 sm:px-6 pb-4 sm:pb-6 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={guardar}
            disabled={guardando}
            className="inline-flex items-center gap-2 bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm cursor-pointer disabled:opacity-60"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M8 7H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V9a2 2 0 00-2-2h-3m-1 4l-3 3m0 0l-3-3m3 3V4" />
            </svg>
            {guardando ? 'Guardando...' : form._firestoreId ? config.botonActualizar : config.botonGuardar}
          </button>
          <button
            type="button"
            onClick={() => abrirCorreo()}
            className="inline-flex items-center gap-2 bg-yellow-400 hover:bg-yellow-500 text-slate-900 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all shadow-sm cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
            </svg>
            Enviar correo
          </button>
          {config.permiteAdjuntos && (
            <label className="inline-flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all border border-slate-300 cursor-pointer">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13" />
              </svg>
              Adjuntar
              <input type="file" accept={EXTENSIONES_ADJUNTO} onChange={handleAdjunto} className="hidden" />
            </label>
          )}
          <button
            type="button"
            onClick={() => setForm(crearFormulario())}
            className="bg-slate-100 hover:bg-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold transition-all border border-slate-300 cursor-pointer"
          >
            Nuevo
          </button>
          {adjunto && (
            <div className="inline-flex items-center gap-2 bg-emerald-50 text-emerald-800 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs font-semibold max-w-full">
              {adjunto.vistaPrevia ? (
                <img src={adjunto.vistaPrevia} alt="" className="w-8 h-8 rounded object-cover border border-emerald-200" />
              ) : (
                <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                </svg>
              )}
              <span className="truncate max-w-[180px]" title={adjunto.nombre}>{adjunto.nombre}</span>
              <span className="text-emerald-600 font-normal shrink-0">{tamanoLegible(adjunto.tamano)}</span>
              <button
                type="button"
                onClick={() => setAdjunto(null)}
                aria-label="Quitar adjunto"
                className="text-emerald-700 hover:text-rose-600 font-bold cursor-pointer"
              >
                ×
              </button>
            </div>
          )}
        </div>
      </section>

      <section className="bg-white text-slate-800 rounded-2xl shadow-sm border border-slate-200 overflow-visible">
        <div className="bg-slate-50/80 px-4 sm:px-6 py-3.5 border-b border-slate-200 rounded-t-2xl flex justify-between items-center gap-2">
          <h2 className="text-sm font-bold text-slate-800 uppercase tracking-wider">
            {config.tituloHistorial}
          </h2>
          <span className="text-xs bg-slate-200 text-slate-700 px-2.5 py-1 rounded-full font-semibold">
            {registros.length} registros
          </span>
        </div>

        <div className="p-4 sm:p-6 space-y-3">
          {registros.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-sm font-semibold text-slate-600">{config.vacioTitulo}</p>
              <p className="text-xs text-slate-500">Diligencia el formulario y haz clic en <strong>{config.vacioAccion}</strong>.</p>
            </div>
          ) : (
            registros.map((registro) => (
              <div key={registro.id || registro._firestoreId} className="border border-slate-200 rounded-xl p-3 sm:p-4 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-slate-500 font-semibold">{registro.fecha || 'Sin fecha'}</span>
                  <span className="text-xs bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-semibold">Ref: {registro.referencia || 'S/N'}</span>
                  <span className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded font-bold">Lote: {registro.loteNum || 'S/N'}</span>
                </div>
                <p className="text-xs text-slate-600 break-words">{resumen(registro) || 'Sin observaciones registradas'}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => cargarRegistro(registro)}
                    className="bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Cargar
                  </button>
                  <button
                    type="button"
                    onClick={() => abrirCorreo(registro)}
                    className="bg-yellow-50 hover:bg-yellow-100 text-yellow-800 border border-yellow-300 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Enviar correo
                  </button>
                  <button
                    type="button"
                    onClick={() => eliminar(registro)}
                    className="bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-300 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>

      {/* Modal de correo: envía el HTML del módulo por el servicio de correo configurado. */}
      {correoAbierto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-950/50 backdrop-blur-sm transition-opacity"
            onClick={cerrarCorreo}
          />
          <div className="relative bg-white rounded-2xl shadow-2xl w-full max-w-lg max-h-[92dvh] overflow-hidden flex flex-col border border-slate-200 z-10">
            <div className="bg-slate-900 text-white px-4 sm:px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <svg className="w-5 h-5 text-yellow-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                </svg>
                <h3 className="font-bold text-base">{config.tituloCorreo}</h3>
              </div>
              <button
                type="button"
                onClick={cerrarCorreo}
                disabled={enviandoCorreo}
                aria-label="Cerrar"
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-50"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-4 overflow-y-auto flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-slate-500 font-semibold">{fechaTexto(correoObjetivo.fecha)}</span>
                <span className="text-xs bg-slate-200 text-slate-700 px-2 py-0.5 rounded font-semibold">Ref: {correoObjetivo.referencia || 'S/N'}</span>
                <span className="text-xs bg-indigo-50 text-indigo-700 border border-indigo-200 px-2 py-0.5 rounded font-bold">Lote: {correoObjetivo.loteNum || 'S/N'}</span>
              </div>

              {adjunto && (
                <div className="flex items-center gap-2 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl px-3 py-2 text-xs">
                  {adjunto.vistaPrevia ? (
                    <img src={adjunto.vistaPrevia} alt="" className="w-8 h-8 rounded object-cover border border-emerald-200" />
                  ) : (
                    <svg className="w-5 h-5 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M7 21h10a2 2 0 002-2V9.414a1 1 0 00-.293-.707l-5.414-5.414A1 1 0 0012.586 3H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
                    </svg>
                  )}
                  <span className="font-semibold truncate" title={adjunto.nombre}>{adjunto.nombre}</span>
                  <span className="text-emerald-600 shrink-0">{tamanoLegible(adjunto.tamano)} · se enviará adjunto</span>
                  <button
                    type="button"
                    onClick={() => setAdjunto(null)}
                    aria-label="Quitar adjunto"
                    className="ml-auto text-emerald-700 hover:text-rose-600 font-bold cursor-pointer"
                  >
                    ×
                  </button>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wide">Destinatario</label>
                <input
                  type="text"
                  value={correoDestino}
                  onChange={(e) => setCorreoDestino(e.target.value)}
                  placeholder="Escribe otro correo o varios separados por coma"
                  className="w-full bg-white border border-slate-300 text-slate-900 text-sm rounded-xl p-2.5 focus:ring-2 focus:ring-indigo-500 outline-none placeholder:text-slate-400"
                />
                <p className="text-[11px] text-slate-400">
                  Selecciona los mismos contactos de Auditorías o escribe otros correos. Si no eliges ninguno, se usará {DESTINO_PREDETERMINADO}.
                </p>
                <p className="text-[11px] text-slate-500 font-semibold uppercase tracking-wide pt-1">Contactos disponibles</p>
                <div className="flex flex-col gap-1.5">
                  {CONTACTOS_AUDITORIA.map((contacto) => {
                    const seleccionado = destinatariosSeleccionados.includes(contacto.email);
                    return (
                      <button
                        key={contacto.email}
                        type="button"
                        aria-pressed={seleccionado}
                        onClick={() => setDestinatariosSeleccionados((actuales) => seleccionado
                          ? actuales.filter((email) => email !== contacto.email)
                          : [...actuales, contacto.email])}
                        className={`flex items-center gap-3 px-3 py-2 rounded-xl border-2 text-left transition-all cursor-pointer ${
                          seleccionado ? 'border-[#FFD600] bg-yellow-50' : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <span className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-black shrink-0 ${
                          seleccionado ? 'bg-[#FFD600] text-black' : 'bg-slate-100 text-slate-500'
                        }`}>{contacto.nombre.charAt(0)}</span>
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-bold text-slate-800">{contacto.nombre}<span className="text-slate-400 text-xs font-medium"> · {contacto.cargo}</span></span>
                          <span className="block text-xs text-slate-400 truncate">{contacto.email}</span>
                        </span>
                        {seleccionado && <svg className="w-4 h-4 text-yellow-500 shrink-0" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true"><path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd"/></svg>}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 uppercase tracking-wide">Mensaje adicional (opcional)</label>
                <textarea
                  rows="3"
                  value={mensajeCorreo}
                  onChange={(e) => setMensajeCorreo(e.target.value)}
                  placeholder="Escribe comentarios para el destinatario..."
                  className="w-full bg-slate-50 border border-slate-300 text-slate-900 text-sm rounded-lg p-3 focus:ring-2 focus:ring-indigo-500 focus:bg-white outline-none resize-y"
                />
              </div>

              {errorCorreo && (
                <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold rounded-xl p-3 break-words">
                  {errorCorreo}
                </div>
              )}
            </div>

            <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end gap-3">
              <button
                type="button"
                onClick={cerrarCorreo}
                disabled={enviandoCorreo}
                className="px-4 py-2.5 text-slate-600 hover:bg-slate-200 rounded-lg text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={enviarCorreo}
                disabled={enviandoCorreo}
                className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-semibold transition-all shadow flex items-center gap-2 cursor-pointer disabled:opacity-60"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
                </svg>
                <span>{enviandoCorreo ? 'Enviando...' : 'Enviar correo'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
