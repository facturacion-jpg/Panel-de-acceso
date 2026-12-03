import { html, useState, useEffect, fd } from '../lib.js';
import { Badge, Chips, Head } from '../components/ui.js';

function Filtro({ value, placeholder, options, onChange, label }) {
  const [open, setOpen] = useState(false);
  return html`<div className="filter-select" onBlur=${(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }} onKeyDown=${(event) => { if (event.key === 'Escape') setOpen(false); }}>
    <button type="button" className="filter-trigger" aria-label=${label} aria-haspopup="listbox" aria-expanded=${open} onClick=${() => setOpen(!open)}>${value || placeholder}<span className="filter-chevron" aria-hidden="true"></span></button>
    ${open && html`<div className="filter-menu" role="listbox" aria-label=${label}>${options.map((option) => html`<button type="button" key=${option.value || 'all'} role="option" aria-selected=${value === option.value} className=${'filter-option' + (value === option.value ? ' selected' : '')} onClick=${() => { onChange(option.value); setOpen(false); }}>${option.label}</button>`)}</div>`}
  </div>`;
}

function Tablero({ sets }) {
  const [q, setQ] = useState('');
  const [marca, setMarca] = useState('');
  const [estado, setEstado] = useState('');
  const [resumen, setResumen] = useState(null);
  const marcas = [...new Set(sets.map((set) => set.marca))];
  const etapa = (set) => set.web !== 'ok' ? 'Auditoría web' : set.fin === 'aprobado' ? 'Aprobado' : set.fin === 'rechazado' ? 'Rechazado' : 'Auditoría final';
  const rows = sets.filter((set) => (!q || `${set.ref}${set.oc}`.toLowerCase().includes(q.toLowerCase())) && (!marca || set.marca === marca) && (!estado || etapa(set) === estado));
  const contar = (filtro) => sets.filter(filtro).length;

  useEffect(() => {
    if (!resumen) return undefined;
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    const cerrarConEscape = (event) => { if (event.key === 'Escape') setResumen(null); };
    window.addEventListener('keydown', cerrarConEscape);
    return () => {
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = rootOverflow;
      window.removeEventListener('keydown', cerrarConEscape);
    };
  }, [resumen]);

  return html`<div className="tablero-view">
    <${Head} t="Tablero" s="Todos los sets de tallas y en qué etapa van."/>
    <div className="stats"><div><b>${contar((set) => set.web !== 'ok')}</b><span>en auditoría web</span></div><div><b>${contar((set) => set.web === 'ok' && set.fin !== 'aprobado')}</b><span>en auditoría final</span></div><div><b>${contar((set) => set.fin === 'aprobado')}</b><span>aprobados</span></div></div>
    <div className="tools">
      <input placeholder="Buscar por REF u OC" value=${q} onInput=${(event) => setQ(event.target.value)} aria-label="Buscar"/>
      <${Filtro} value=${marca} placeholder="Todas las marcas" label="Marca" options=${[{ value: '', label: 'Todas las marcas' }, ...marcas.map((item) => ({ value: item, label: item }))]} onChange=${setMarca}/>
      <${Filtro} value=${estado} placeholder="Todos los estados" label="Estado" options=${[{ value: '', label: 'Todos los estados' }, ...['Auditoría web', 'Auditoría final', 'Rechazado', 'Aprobado'].map((item) => ({ value: item, label: item }))]} onChange=${setEstado}/>
    </div>
    <div className="tw"><table>
      <thead><tr><th>REF</th><th>OC</th><th>Marca</th><th>Colores</th><th>Auditoría web</th><th>Auditoría final</th><th>Unidades</th><th aria-label="Resumen"></th></tr></thead>
      <tbody>${rows.map((set) => html`<tr key=${set.id}>
        <td className="ref">${set.ref}</td><td>${set.oc}</td><td>${set.marca}</td><td><${Chips} l=${set.colores}/></td>
        <td><${Badge} e=${set.web}/><div className="mut">${fd(set.webF)}</div>${set.webObs && html`<div className="web-observation"><strong>Observaciones:</strong> ${set.webObs}</div>`}</td>
        <td><${Badge} e=${set.fin}/><div className="mut">${fd(set.finF)}</div></td><td>${set.unid || '—'}</td>
        <td className="summary-cell"><button type="button" className="icon-btn summary-eye" aria-label=${`Ver resumen de referencia ${set.ref}`} title="Ver resumen" onClick=${() => setResumen(set)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></td>
      </tr>`)}</tbody>
    </table>${!rows.length && html`<div className="empty">No hay sets con ese filtro.</div>`}</div>
    ${resumen && html`<div className="reference-summary-overlay" role="presentation" onMouseDown=${(event) => { if (event.target === event.currentTarget) setResumen(null); }}>
      <section className="reference-summary" role="dialog" aria-modal="true" aria-labelledby="reference-summary-title">
        <header className="reference-summary-head"><div><span className="reference-summary-kicker">Historial de auditorías</span><h2 id="reference-summary-title">Referencia ${resumen.ref}</h2><p>OC ${resumen.oc || '—'} · ${resumen.marca || 'Sin marca'}</p></div><button type="button" className="reference-summary-close" aria-label="Cerrar resumen" onClick=${() => setResumen(null)}>×</button></header>
        <div className="reference-summary-content">
          <section className="reference-summary-stage"><div className="reference-summary-stage-head"><div><span className="reference-summary-kicker">Etapa 1</span><h3>Auditoría web</h3></div><${Badge} e=${resumen.web}/></div><p className="reference-summary-date"><strong>Fecha:</strong> ${fd(resumen.webF)}</p><div className="reference-summary-note"><strong>Observaciones</strong><p>${resumen.webObs || 'Sin observaciones registradas.'}</p></div></section>
          <section className="reference-summary-stage"><div className="reference-summary-stage-head"><div><span className="reference-summary-kicker">Etapa 2</span><h3>Auditoría final</h3></div><${Badge} e=${resumen.fin}/></div><p className="reference-summary-date"><strong>Fecha:</strong> ${fd(resumen.finF)}</p><div className="reference-summary-note"><strong>Observaciones</strong><p>${resumen.obs || 'Sin observaciones registradas.'}</p></div><p className="reference-summary-units"><strong>Unidades enviadas:</strong> ${resumen.unid || '—'} · <strong>Colores:</strong> ${(resumen.env || []).join(', ') || '—'}</p></section>
        </div>
      </section>
    </div>`}
  </div>`;
}

export default Tablero;
