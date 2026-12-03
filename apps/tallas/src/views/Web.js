import {html,useState} from '../lib.js';
import {Badge,Head,AuditDialog} from '../components/ui.js';

function Web({sets,upd}){
 const l=sets.filter(s=>s.web!=='ok');
 return html`<div className="web-view"><${Head} t="Auditoría en web" s="Sets pendientes. Registra la fecha y las unidades enviadas; al marcarlos OK pasan a auditoría final."/>
 <div className="cards">${l.map(s=>html`<${WebCard} key=${s.id} s=${s} upd=${upd}/>`)}</div>${!l.length&&html`<div className="panel empty">No hay sets pendientes en auditoría web.</div>`}</div>`}

function WebCard({s,upd}){const [f,setF]=useState(s.webF||''),[u,setU]=useState(s.unid ?? ''),[obs,setObs]=useState(s.webObs||''),[open,setOpen]=useState(false);
 const close=()=>setOpen(false);
 const listo=f&&u!==''&&u!==null&&u!==undefined;
 const save=()=>{upd(s.id,{web:'ok',webF:f,unid:u,webObs:obs.trim()});close()};
 return html`<div className="card audit-card"><div className="hd"><button type="button" className="reference-trigger" aria-haspopup="dialog" onClick=${()=>setOpen(true)}>REF ${s.ref}</button><${Badge} e="pendiente"/></div>
 ${open&&html`<${AuditDialog} s=${s} title="Auditoría web" onClose=${close}>
 <div className="row"><div className="fl"><label htmlFor=${'w'+s.id}>Fecha de auditoría</label><input id=${'w'+s.id} type="date" value=${f} onInput=${x=>setF(x.target.value)}/></div>
 <div className="fl"><label htmlFor=${'u'+s.id}>Unidades enviadas</label><input id=${'u'+s.id} type="number" min="0" step="1" inputMode="numeric" autoComplete="off" value=${u} onInput=${x=>setU(x.target.value)}/></div></div>
 <div className="fl"><label htmlFor=${'wo'+s.id}>Observaciones de auditoría web</label><textarea id=${'wo'+s.id} rows="3" value=${obs} onInput=${x=>setObs(x.target.value)} placeholder="Escribe las observaciones de esta auditoría web..."></textarea></div>
 <div className="audit-actions"><button type="button" className="btn" disabled=${!listo} onClick=${save}>Marcar OK</button></div>
 ${!listo&&html`<span className="mut"> Indica la fecha y las unidades enviadas para continuar.</span>`}
 </${AuditDialog}>`}</div>`}

export default Web;
