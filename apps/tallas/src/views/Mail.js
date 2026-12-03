import emailjs from '@emailjs/browser';
import {html,useState,useLS,fd} from '../lib.js';

const serviceId=import.meta.env.VITE_EMAILJS_SERVICE_ID;
const templateId=import.meta.env.VITE_EMAILJS_TEMPLATE_ID;
const publicKey=import.meta.env.VITE_EMAILJS_PUBLIC_KEY;
const configured=Boolean(serviceId&&templateId&&publicKey);
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const CONTACTS=[
 {nombre:'Integración',cargo:'Integración',email:'integracion.crearte@gmail.com'},
 {nombre:'Estefanía Buriticá',cargo:'Calidad',email:'Estefania.buritica@crearte-sas.com'},
 {nombre:'Walter Quintana',cargo:'Dirección',email:'walter.quintana@crearte-sas.com'},
 {nombre:'Analista',cargo:'Analista de calidad',email:'analista@crearte-sas.com'},
 {nombre:'Comercial',cargo:'Comercial',email:'Comercial@crearte-sas.com'},
];
const DEFAULT_RECIPIENTS=CONTACTS.map(c=>c.email);
const separarCorreos=value=>String(value||'').split(/[,;\s]+/).map(correo=>correo.trim()).filter(Boolean);
const emailValido=value=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

function Mail({s,por,close}){
 const [sending,setSending]=useState(false);
 const [result,setResult]=useState('');
 const [error,setError]=useState('');
 const [selected,setSelected]=useLS('tallas:emailRecipients:v2',DEFAULT_RECIPIENTS);
 const [extra,setExtra]=useState('');
 const seleccionados=Array.isArray(selected)?selected:[];
 const recipients=[...new Set([...seleccionados,...separarCorreos(extra)])];
 const status=s.fin==='aprobado'?'Aprobado':s.fin==='rechazado'?'Rechazado':'Pendiente';
 const statusColors=s.fin==='aprobado'?{color:'#166534',background:'#dcfce7'}:s.fin==='rechazado'?{color:'#991b1b',background:'#fee2e2'}:{color:'#854d0e',background:'#fef3c7'};
 const reason=s.obs?.trim()||'Sin observaciones';
 const title=`Resultado de auditoría de set de tallas — REF ${s.ref}`;
 const subject=title;
 const notesLabel=s.fin==='rechazado'?'Motivo':'Observaciones';
 const units=s.unid===undefined||s.unid===null||s.unid===''?'—':s.unid;
 const date=fd(s.finF);
 const webReason=s.webObs?.trim()||'Sin observaciones registradas en auditoría web';
 const fields=[['Unidades enviadas',units],[notesLabel,reason],['Observaciones auditoría web',webReason],['Referencia',s.ref],['OC',s.oc],['Marca',s.marca],['Fecha',date],['Diligenciado por',por]];
 const message=`Estado: ${status}\nUnidades enviadas: ${units}\n${notesLabel}: ${reason}\nObservaciones auditoría web: ${webReason}\n\nReferencia: ${s.ref}\nOC: ${s.oc}\nMarca: ${s.marca}\nFecha: ${date}\nDiligenciado por: ${por}`;
 const htmlBody=`<div style="margin:0;padding:32px 12px;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#1f2937">
 <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent">Resultado de auditoría para la referencia ${escapeHtml(s.ref)}: ${escapeHtml(status)}.</div>
 <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;max-width:900px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden">
  <tr><td style="padding:32px 40px;background:#10243a;color:#ffffff;border-bottom:4px solid #c69b4b">
   <div style="font-size:11px;letter-spacing:1.8px;text-transform:uppercase;color:#d8bd83;font-weight:bold">Control de calidad</div>
   <div style="font-size:25px;line-height:1.3;font-weight:bold;margin-top:9px">Resultado de auditoría</div>
   <div style="font-size:14px;color:#dbe4ed;margin-top:6px">Set de tallas · Referencia ${escapeHtml(s.ref)}</div>
  </td></tr>
  <tr><td style="padding:32px 40px 8px">
   <div style="font-size:14px;color:#64748b">Hola,</div>
   <div style="font-size:15px;line-height:1.6;color:#334155;margin-top:5px">Compartimos el resultado registrado para la auditoría del set de tallas.</div>
   <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:20px"><tr><td style="padding:8px 14px;border-radius:20px;background:${statusColors.background};color:${statusColors.color};font-size:13px;font-weight:bold;letter-spacing:.2px">${escapeHtml(status.toUpperCase())}</td></tr></table>
  </td></tr>
  <tr><td style="padding:20px 40px 8px">
   <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="border-collapse:collapse">
    <tr><td colspan="2" style="padding:0 0 10px;color:#10243a;font-size:12px;font-weight:bold;letter-spacing:1px;text-transform:uppercase">Resumen de auditoría</td></tr>
    ${fields.map(([label,value],index)=>`<tr style="background:${index%2===0?'#f8fafc':'#ffffff'}"><td width="40%" style="padding:12px 14px;border-bottom:1px solid #e8edf2;color:#64748b;font-size:13px;vertical-align:top">${escapeHtml(label)}</td><td style="padding:12px 14px;border-bottom:1px solid #e8edf2;color:#1e293b;font-size:14px;font-weight:600;line-height:1.45;vertical-align:top;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`).join('')}
   </table>
  </td></tr>
  <tr><td style="padding:28px 40px 32px"><div style="height:1px;background:#e2e8f0;font-size:1px;line-height:1px">&nbsp;</div><div style="font-size:12px;line-height:1.6;color:#94a3b8;margin-top:16px">Este mensaje fue generado automáticamente por el sistema de auditoría de sets de tallas. Por favor, conserva la referencia para cualquier seguimiento.</div></td></tr>
 </table>
 </div>`;
 const toggle=email=>setSelected(prev=>{
  const current=Array.isArray(prev)?prev:[];
  return current.includes(email)?current.filter(item=>item!==email):[...current,email];
 });
 const send=async()=>{
  if(!configured){setError('Falta configurar EmailJS. Revisa las variables VITE_EMAILJS_* y reinicia la aplicación.');return;}
  if(!recipients.length){setError('Selecciona al menos un destinatario.');return;}
  const invalidos=recipients.filter(correo=>!emailValido(correo));
  if(invalidos.length){setError(`Revisa ${invalidos.length===1?'este correo':'estos correos'}: ${invalidos.join(', ')}.`);return;}
  setSending(true);setError('');
  try{
   const destino=recipients.join(',');
   await emailjs.send(serviceId,templateId,{
    to_email:destino,recipient_list:destino,subject,title,name:por||'Auditoría de sets de tallas',
    from_name:por||'Auditoría de sets de tallas',message,html_body:htmlBody,
    status,status_color:statusColors.color,status_background:statusColors.background,
    reason,observations:reason,units,reference:s.ref,order:s.oc,brand:s.marca,date,completed_by:por
   },{publicKey});
   setResult('Correo enviado correctamente.');
  }catch(err){
   console.error('Error al enviar correo con EmailJS:',err);
   setError(err?.text||'No se pudo enviar el correo. Verifica la configuración de EmailJS e inténtalo de nuevo.');
  }finally{setSending(false);}
 };
 return html`<div className="ov" role="dialog" aria-modal="true" aria-labelledby="mail-title"><div className="mail">
 <h3 id="mail-title" style=${{margin:0}}>${title}</h3>
 <div className="fl"><span className="lbl">Destinatarios</span>
 <div className="contact-list">${CONTACTS.map(c=>{const sel=seleccionados.includes(c.email);return html`<button type="button" key=${c.email} className=${'contact-option'+(sel?' selected':'')} aria-pressed=${sel} onClick=${()=>toggle(c.email)}><span className="contact-avatar" aria-hidden="true">${c.nombre.charAt(0)}</span><span className="contact-text"><b>${c.nombre}</b><span>${c.cargo}</span><small>${c.email}</small></span>${sel&&html`<span className="contact-check" aria-hidden="true">✓</span>`}</button>`})}</div>
 <label htmlFor="email-extra">Agregar otro correo (opcional)</label>
 <input id="email-extra" type="text" value=${extra} onInput=${x=>{setExtra(x.target.value);setError('')}} placeholder="correo@empresa.com, otro@empresa.com" autoComplete="off"/>
 <p className="recipient-note" role="status">Se enviará a: ${recipients.length?recipients.join(', '):'ningún destinatario seleccionado'}</p></div>
 <div className="mail-preview-status" style=${{color:statusColors.color,background:statusColors.background}}>${status}</div><pre>${message}</pre>
 ${!configured&&html`<p className="mut" role="status">EmailJS aún no está configurado. Consulta README.md. Si ya completaste .env.local, detén y vuelve a iniciar la aplicación (npm run dev).</p>`}
 ${error&&html`<p className="mail-error" role="alert">${error}</p>`}
 ${result&&html`<p className="mail-success" role="status">${result}</p>`}
 <div style=${{display:'flex',gap:'8px',justifyContent:'flex-end',marginTop:'12px'}}>
 <button type="button" className="btn" disabled=${sending||Boolean(result)} onClick=${send}>${sending?'Enviando…':result?'Enviado':'Enviar correo'}</button>
 <button type="button" className="btn btn-ghost" disabled=${sending} onClick=${close}>Cerrar</button>
 </div></div></div>`;
}

export default Mail;
