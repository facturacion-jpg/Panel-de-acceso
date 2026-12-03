import { useEffect, useState } from 'react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { db } from '../firebase';
import { COTIZADOR_SUPABASE } from '../config/cotizadorSupabase';

const MODULOS = [
  { id: 'crearte', nombre: 'Auditorías' },
  { id: 'tallas', nombre: 'Estado de tallas' },
  { id: 'telas', nombre: 'Inspección de telas' },
  { id: 'cotizador_muestras', nombre: 'Cotizador de muestras' },
];

function fechaDe(item, appId) {
  const value = appId === 'crearte'
    ? item.fecha
    : appId === 'cotizador_muestras'
      ? item.createdAt
    : appId === 'tallas'
      ? item.updatedAt
      : item.record?.info?.date || item.record?.savedAt;
  if (value?.toDate) return value.toDate().toLocaleString('es-CO');
  if (value) {
    const fecha = new Date(value);
    return Number.isNaN(fecha.getTime()) ? String(value) : fecha.toLocaleString('es-CO');
  }
  return '—';
}

function resumen(item, appId) {
  const registro = appId === 'crearte' || appId === 'cotizador_muestras' ? item : item.record || {};
  if (appId === 'crearte') return `Empresa: ${registro.empresa || '—'} · Referencia: ${registro.referencia || '—'} · Lote: ${registro.loteNum || '—'} · Resultado: ${registro.decision?.estado || registro.decision?.texto || registro.decision || '—'}`;
  if (appId === 'cotizador_muestras') return `Referencia: ${registro.reference || '—'} · Marca: ${registro.marca || '—'} · Precio sugerido: ${Number(registro.result?.totals?.precioSugerido || 0).toLocaleString('es-CO')}`;
  if (appId === 'tallas' && registro.recordType === 'plan') return 'Plano de referencias';
  if (appId === 'tallas') return `OC: ${registro.oc || '—'} · REF: ${registro.ref || '—'} · Marca: ${registro.marca || '—'} · Web: ${registro.web || '—'} · Final: ${registro.fin || '—'}`;
  const info = registro.info || {};
  return `Proveedor: ${info.supplier || '—'} · Tela: ${info.fabric || '—'} · Remisión: ${info.remision || '—'} · Resultado: ${registro.finalDecision?.verdict || '—'}`;
}

const ETIQUETAS = {
  id: 'ID',
  oc: 'OC',
  ref: 'Referencia',
  marca: 'Marca',
  colores: 'Colores',
  web: 'Auditoría web',
  webF: 'Fecha auditoría web',
  fin: 'Auditoría final',
  finF: 'Fecha auditoría final',
  unid: 'Unidades enviadas',
  env: 'Enviados a',
  obs: 'Observación / motivo',
  por: 'Diligenciado por',
  empresa: 'Empresa',
  referencia: 'Referencia',
  loteNum: 'Número de lote',
  tamañoLote: 'Tamaño del lote',
  nivelInspeccion: 'Nivel de inspección',
  aqlMayores: 'AQL mayores',
  aqlMenores: 'AQL menores',
  criticosAcRe: 'Críticos AC/RE',
  planMuestreo: 'Plan de muestreo',
  defectos: 'Defectos',
  segundas: 'Segundas',
  decision: 'Decisión',
  estado: 'Estado',
  texto: 'Detalle',
  comentarios: 'Comentarios',
  acompanamientoPrevio: 'Acompañamiento previo',
  cantidadFotos: 'Cantidad de fotos',
  correo: 'Correo',
  fecha: 'Fecha',
  auditor: 'Auditor',
  info: 'Información general',
  email: 'Correo',
  supplier: 'Proveedor',
  fabric: 'Tela',
  remision: 'Remisión',
  date: 'Fecha',
  rolls: 'Rolos',
  lot: 'Lote',
  fabricTest: 'Prueba de tela',
  planilla4Puntos: 'Planilla 4 puntos',
  finalDecision: 'Decisión final',
  savedAt: 'Guardado',
  verdict: 'Resultado',
  evidence: 'Evidencia',
  rows: 'Filas',
  failingTests: 'Pruebas rechazadas',
  failingRolls: 'Rolos rechazados',
  hasData: 'Tiene datos',
  reference: 'Referencia',
  description: 'Descripción',
  type: 'Tipo',
  lines: 'Líneas',
  result: 'Resultado',
  parameters: 'Parámetros',
  totals: 'Totales',
  precioSugerido: 'Precio sugerido',
  createdAt: 'Creado',
  recordType: 'Tipo de registro',
  ownerEmail: 'Registrado por',
  ownerUid: 'UID del propietario',
  updatedAt: 'Actualizado',
  status: 'Estado',
  cost: 'Costo',
  price: 'Precio',
  quantity: 'Cantidad',
  total: 'Total',
  notes: 'Notas',
  observations: 'Observaciones',
  result4: 'Resultado 4 puntos',
  weightStatus: 'Estado del peso',
};

const ESTADOS = new Map([
  ['ok', 'ok'], ['aprobado', 'ok'], ['aprobada', 'ok'], ['conforme', 'ok'],
  ['liberada', 'ok'], ['liberada para corte', 'ok'], ['released', 'ok'],
  ['pendiente', 'pendiente'], ['pending', 'pendiente'], ['pendiente de resultados', 'pendiente'],
  ['sin estándar', 'pendiente'], ['sin estandar', 'pendiente'], ['falta estándar', 'pendiente'],
  ['rechazado', 'rechazado'], ['rechazada', 'rechazado'], ['no conforme', 'rechazado'], ['rejected', 'rechazado'],
]);
const CAMPOS_ESTADO = new Set(['web', 'fin', 'decision', 'estado', 'verdict', 'result', 'result4', 'weightStatus', 'status']);

function etiqueta(clave) {
  if (ETIQUETAS[clave]) return ETIQUETAS[clave];
  const texto = String(clave || '')
    .replace(/([a-záéíóúñ\d])([A-ZÁÉÍÓÚÑ])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim();
  return texto ? texto.charAt(0).toUpperCase() + texto.slice(1) : String(clave || '');
}

function estadoClase(valor) {
  const clave = String(valor ?? '').trim().toLowerCase();
  if (!clave) return '';
  if (ESTADOS.has(clave)) return ESTADOS.get(clave);
  if (clave.startsWith('aprobado') || clave.startsWith('liberada')) return 'ok';
  if (clave.startsWith('rechazad')) return 'rechazado';
  if (clave.startsWith('pendiente')) return 'pendiente';
  return '';
}

function textoFecha(valor, campo) {
  if (typeof valor !== 'string') return null;
  const esFecha = /fecha|date|savedAt|createdAt|updatedAt|testDate|finF|webF/i.test(campo);
  if (!esFecha && !/^\d{4}-\d{2}-\d{2}([T ]|$)/.test(valor)) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    const [anio, mes, dia] = valor.split('-').map(Number);
    if (!anio || !mes || !dia) return null;
    return new Date(anio, mes - 1, dia).toLocaleDateString('es-CO');
  }
  const fecha = new Date(valor);
  return Number.isNaN(fecha.getTime()) ? null : fecha.toLocaleString('es-CO');
}

function TablaObjetos({ filas }) {
  const columnas = [];
  filas.forEach((fila) => {
    Object.keys(fila || {}).forEach((clave) => {
      if (!clave.startsWith('_') && !columnas.includes(clave)) columnas.push(clave);
    });
  });
  if (!columnas.length) return <span className="admin-data-empty">Sin datos</span>;
  return <div className="admin-data-table-wrap"><table>
    <thead><tr>{columnas.map((clave) => <th key={clave}>{etiqueta(clave)}</th>)}</tr></thead>
    <tbody>{filas.map((fila, indice) => <tr key={indice}>{columnas.map((clave) => <td key={clave}><Valor valor={fila?.[clave]} campo={clave} /></td>)}</tr>)}</tbody>
  </table></div>;
}

function Valor({ valor, campo = '' }) {
  if (valor === null || valor === undefined || valor === '') return <span className="admin-data-empty">—</span>;
  if (typeof valor === 'boolean') return <span>{valor ? 'Sí' : 'No'}</span>;
  if (typeof valor === 'number') {
    if (!Number.isFinite(valor)) return <span>{String(valor)}</span>;
    if (/(^id$|Id$|UID$|uid$|code$)/.test(campo)) return <span>{String(valor)}</span>;
    return <span>{valor.toLocaleString('es-CO', { maximumFractionDigits: 4 })}</span>;
  }
  if (Array.isArray(valor)) {
    if (!valor.length) return <span className="admin-data-empty">—</span>;
    if (valor.some((item) => item !== null && typeof item === 'object' && !Array.isArray(item))) {
      return <TablaObjetos filas={valor} />;
    }
    return <span className="admin-chip-list">{valor.map((item, indice) => <span className="admin-chip" key={indice}>{Array.isArray(item) ? item.join(' · ') : String(item)}</span>)}</span>;
  }
  if (typeof valor === 'object') return <DatosObjeto valor={valor} />;
  const texto = String(valor);
  const fecha = textoFecha(texto, campo);
  if (fecha) return <span>{fecha}</span>;
  const clase = CAMPOS_ESTADO.has(campo) ? estadoClase(texto) : '';
  if (clase) return <span className={`admin-status ${clase}`}>{texto}</span>;
  if (texto.length > 120 || texto.includes('\n')) return <span className="admin-data-text">{texto}</span>;
  return <span>{texto}</span>;
}

function DatosObjeto({ valor }) {
  const entradas = Object.entries(valor || {}).filter(([clave]) => !clave.startsWith('_'));
  if (!entradas.length) return <span className="admin-data-empty">Sin datos</span>;
  const esComplejo = (item) => {
    if (item === null || typeof item !== 'object') return false;
    if (Array.isArray(item)) return item.some((elemento) => elemento !== null && typeof elemento === 'object');
    return Object.keys(item).length > 0;
  };
  const simples = entradas.filter(([, item]) => !esComplejo(item));
  const complejos = entradas.filter(([, item]) => esComplejo(item));
  return <div className="admin-data-stack">
    {simples.length > 0 && <dl className="admin-data-grid">{simples.map(([clave, item]) => <div className="admin-data-field" key={clave}><dt>{etiqueta(clave)}</dt><dd><Valor valor={item} campo={clave} /></dd></div>)}</dl>}
    {complejos.map(([clave, item]) => <section className="admin-data-group" key={clave}>
      <h4>{etiqueta(clave)}</h4>
      <div className="admin-data-group-body">{Array.isArray(item) ? <Valor valor={item} campo={clave} /> : <DatosObjeto valor={item} />}</div>
    </section>)}
  </div>;
}

function PlanoDatos({ filas }) {
  const coloresDe = (fila) => (Array.isArray(fila?.colores)
    ? fila.colores
    : String(fila?.colores || '').split(/[,;|]/).map((color) => color.trim()).filter(Boolean));
  if (!filas.length) return <div className="admin-data-view"><p className="admin-data-empty">El plano no tiene referencias.</p></div>;
  return <div className="admin-data-view">
    <p className="admin-data-note">{filas.length} referencias guardadas en el plano.</p>
    <div className="admin-data-table-wrap"><table>
      <thead><tr><th>OC</th><th>Referencia</th><th>Marca</th><th>Colores</th></tr></thead>
      <tbody>{filas.map((fila, indice) => {
        const colores = coloresDe(fila);
        return <tr key={`${fila?.oc || ''}-${fila?.ref || ''}-${indice}`}>
          <td>{fila?.oc || '—'}</td><td>{fila?.ref || '—'}</td><td>{fila?.marca || '—'}</td>
          <td>{colores.length > 0 ? <span className="admin-chip-list">{colores.map((color, posicion) => <span className="admin-chip" key={`${color}-${posicion}`}>{color}</span>)}</span> : <span className="admin-data-empty">—</span>}</td>
        </tr>;
      })}</tbody>
    </table></div>
  </div>;
}

function DatosRegistro({ registro, appId, recordType }) {
  if (appId === 'tallas' && recordType === 'plan' && Array.isArray(registro)) return <PlanoDatos filas={registro} />;
  if (registro === null || registro === undefined) return <div className="admin-data-view"><p className="admin-data-empty">Este registro no tiene datos para mostrar.</p></div>;
  if (Array.isArray(registro)) return <div className="admin-data-view"><Valor valor={registro} campo="datos" /></div>;
  if (typeof registro !== 'object') return <div className="admin-data-view"><Valor valor={registro} /></div>;
  if (!Object.keys(registro).length) return <div className="admin-data-view"><p className="admin-data-empty">Este registro no tiene datos para mostrar.</p></div>;
  return <div className="admin-data-view"><DatosObjeto valor={registro} /></div>;
}

function RegistroExpandible({ registro, appId, recordType }) {
  const [abierto, setAbierto] = useState(false);
  return <div className="admin-data-disclosure">
    <button type="button" className="admin-data-toggle" aria-expanded={abierto} onClick={() => setAbierto((actual) => !actual)}>
      Ver datos completos <span className="admin-data-chevron" aria-hidden="true">▾</span>
    </button>
    {abierto && <DatosRegistro registro={registro} appId={appId} recordType={recordType} />}
  </div>;
}

export default function AdminRegistros() {
  const [appId, setAppId] = useState('crearte');
  const [registros, setRegistros] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState('');
  const [registroSeleccionado, setRegistroSeleccionado] = useState(null);

  useEffect(() => {
    let vigente = true;
    setCargando(true);
    setError('');
    if (appId === 'cotizador_muestras') {
      const { url, anonKey, stateKey } = COTIZADOR_SUPABASE;
      const base = String(url || '').replace(/\/+$/, '');
      const consulta = `${base}/rest/v1/cotizador_state?select=value,updated_at&key=eq.${encodeURIComponent(stateKey)}&limit=1`;
      fetch(consulta, {
        cache: 'no-store',
        headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}`, Accept: 'application/json' },
      })
        .then(async (response) => {
          if (!response.ok) throw new Error(`Supabase respondió ${response.status}.`);
          const rows = await response.json();
          if (!Array.isArray(rows)) throw new Error('Supabase devolvió un formato de registros inesperado.');
          const quotes = rows[0]?.value?.quotes;
          if (!Array.isArray(quotes)) throw new Error('El estado compartido no contiene cotizaciones.');
          const ordenadas = [...quotes].sort((a, b) =>
            (Date.parse(b.createdAt || '') || 0) - (Date.parse(a.createdAt || '') || 0));
          if (vigente) {
            setRegistros(ordenadas);
            setCargando(false);
          }
        })
        .catch((cause) => {
          console.error('No se pudieron cargar las cotizaciones:', cause);
          if (vigente) {
            setError('No se pudieron cargar las cotizaciones. Verifica la conexión con Supabase y las políticas de la tabla cotizador_state.');
            setCargando(false);
          }
        });
      return () => { vigente = false; };
    }
    const fuente = appId === 'crearte'
      ? collection(db, 'auditorias')
      : query(collection(db, 'app_records'), where('appId', '==', appId));
    const unsubscribe = onSnapshot(fuente, (snapshot) => {
      if (!vigente) return;
      const items = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      const filtrados = appId === 'crearte'
        ? items
        : items.filter((item) => appId === 'tallas'
          ? ['set', 'plan'].includes(item.recordType)
          : item.recordType === 'inspection');
      filtrados.sort((a, b) => {
        const dateOf = (item) => item.updatedAt?.toMillis?.() || Date.parse(item.record?.savedAt || item.record?.info?.date || item.createdAt || item.fecha || '') || 0;
        return dateOf(b) - dateOf(a);
      });
      setRegistros(filtrados);
      setCargando(false);
    }, (cause) => {
      console.error(`No se pudieron cargar registros de ${appId}:`, cause);
      if (vigente) { setError('No se pudieron cargar los registros. Revisa que las reglas actualizadas de Firestore estén publicadas.'); setCargando(false); }
    });
    return () => { vigente = false; unsubscribe(); };
  }, [appId]);

  useEffect(() => {
    if (!registroSeleccionado) return undefined;
    const overflowAnterior = document.body.style.overflow;
    const paddingAnterior = document.body.style.paddingRight;
    const overflowRaizAnterior = document.documentElement.style.overflow;
    const anchoBarra = window.innerWidth - document.documentElement.clientWidth;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    if (anchoBarra > 0) document.body.style.paddingRight = `${anchoBarra}px`;
    const cerrarConEscape = (event) => {
      if (event.key === 'Escape') setRegistroSeleccionado(null);
    };
    window.addEventListener('keydown', cerrarConEscape);
    return () => {
      window.removeEventListener('keydown', cerrarConEscape);
      document.body.style.overflow = overflowAnterior;
      document.body.style.paddingRight = paddingAnterior;
      document.documentElement.style.overflow = overflowRaizAnterior;
    };
  }, [registroSeleccionado]);

  return <section className="admin-records">
    <div className="admin-record-tabs" aria-label="Registros por aplicativo">
      {MODULOS.map((modulo) => <button key={modulo.id} type="button" className={appId === modulo.id ? 'selected' : ''} onClick={() => setAppId(modulo.id)}>{modulo.nombre}</button>)}
    </div>
    <h2>{MODULOS.find((modulo) => modulo.id === appId)?.nombre}</h2>
    <p className="sub">{cargando ? 'Consultando registros…' : `${registros.length} registros guardados`}</p>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {!cargando && !error && registros.length === 0 && <p className="empty">Todavía no hay registros en este aplicativo.</p>}
    <div className="admin-record-list">{registros.map((item) => {
      const registro = appId === 'crearte' || appId === 'cotizador_muestras' ? item : item.record || {};
      return <article className="admin-record-card" key={item.id}>
        <div className="admin-record-heading"><strong>{resumen(appId === 'tallas' ? { ...item.record, recordType: item.recordType } : item, appId)}</strong><span>{fechaDe(item, appId)}</span></div>
        <p>{appId === 'cotizador_muestras' ? `Descripción: ${item.description || '—'} · Tipo: ${item.type || '—'} · Líneas: ${item.lines?.length || 0}` : `Registrado por: ${appId === 'crearte' ? item.auditor || '—' : item.ownerEmail || '—'}`}</p>
        <div className="admin-record-actions">
          <button type="button" className="admin-summary-button" onClick={() => setRegistroSeleccionado({ item, registro })} aria-label="Ver resumen del registro" title="Ver resumen">
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>
          </button>
          <RegistroExpandible registro={registro} appId={appId} recordType={item.recordType} />
        </div>
      </article>;
    })}</div>
    {registroSeleccionado && (
      <div className="admin-record-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setRegistroSeleccionado(null); }}>
        <section className="admin-record-modal" role="dialog" aria-modal="true" aria-labelledby="admin-record-modal-title">
          <header className="admin-record-modal-header">
            <div className="admin-record-modal-title-wrap">
              <span className="admin-record-modal-icon" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></span>
              <div><span className="admin-modal-eyebrow">Detalle del registro</span><h3 id="admin-record-modal-title">{registroSeleccionado.registro.referencia ? `Referencia ${registroSeleccionado.registro.referencia}` : 'Resumen del registro'}</h3><p>{resumen(appId === 'tallas' ? { ...registroSeleccionado.registro, recordType: registroSeleccionado.item.recordType } : registroSeleccionado.item, appId)}</p></div>
            </div>
            <button type="button" className="admin-record-modal-close" onClick={() => setRegistroSeleccionado(null)} aria-label="Cerrar">×</button>
          </header>
          <div className="admin-record-modal-body">
            {appId === 'crearte' ? (
              <>
                <div className="admin-summary-facts">
                  <div><span>Fecha auditoría final</span><strong>{fechaDe(registroSeleccionado.item, appId)}</strong></div>
                  <div><span>Referencia</span><strong>{registroSeleccionado.registro.referencia || '—'}</strong></div>
                  <div><span>Lote</span><strong>{registroSeleccionado.registro.loteNum || '—'}</strong></div>
                  <div><span>Resultado</span><strong><Valor valor={registroSeleccionado.registro.decision?.estado || registroSeleccionado.registro.decision} campo="decision" /></strong></div>
                </div>
                <section className="admin-summary-observation">
                  <h4>Observaciones de auditoría final</h4>
                  <p>{registroSeleccionado.registro.comentarios || 'Esta auditoría no tiene observaciones generales.'}</p>
                </section>
              </>
            ) : <p className="admin-record-date"><strong>Fecha del registro:</strong> {fechaDe(registroSeleccionado.item, appId)}</p>}
            {appId === 'crearte' && registroSeleccionado.registro.acompanamientoPrevio && (
              <section className="admin-summary-observation admin-summary-history">
                <div className="admin-summary-section-heading"><div><span className="admin-modal-eyebrow">{registroSeleccionado.registro.acompanamientoPrevio.referencia || registroSeleccionado.registro.referencia || 'Referencia'} · Lote {registroSeleccionado.registro.acompanamientoPrevio.loteNum || registroSeleccionado.registro.loteNum || '—'}</span><h4>Observaciones del acompañamiento</h4></div><span className="admin-date-pill">{registroSeleccionado.registro.acompanamientoPrevio.fecha || 'Sin fecha'}</span></div>
                <div className="admin-observation-grid">
                  {Object.entries(registroSeleccionado.registro.acompanamientoPrevio.observaciones || {}).map(([campo, valor]) => (
                    <div key={campo}><span>{etiqueta(campo)}</span><p>{valor || 'Sin observación'}</p><small>{registroSeleccionado.registro.acompanamientoPrevio.verificacion?.[campo] === 'si' ? 'Realizado' : registroSeleccionado.registro.acompanamientoPrevio.verificacion?.[campo] === 'no' ? 'No realizado' : 'Sin verificar'}</small></div>
                  ))}
                </div>
                <div className="admin-summary-general"><span>Observaciones generales</span><p>{registroSeleccionado.registro.acompanamientoPrevio.observacionesGenerales || 'Sin observaciones generales.'}</p></div>
              </section>
            )}
            {appId === 'crearte' && !registroSeleccionado.registro.acompanamientoPrevio && (
              <section className="admin-summary-observation"><h4>Acompañamiento previo</h4><p>No hay un acompañamiento previo vinculado a esta auditoría.</p></section>
            )}
            {appId !== 'crearte' && <DatosRegistro registro={registroSeleccionado.registro} appId={appId} recordType={registroSeleccionado.item.recordType} />}
          </div>
        </section>
      </div>
    )}
  </section>;
}
