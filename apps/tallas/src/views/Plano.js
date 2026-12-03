import {html,useEffect,useState} from '../lib.js';
import {Chips,Head} from '../components/ui.js';
import {tallasKey} from '../cloud.js';
import * as XLSX from 'xlsx';

const EditIcon=()=>html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20h4L18.5 9.5a2.12 2.12 0 0 0-3-3L5 17v3z"/><path d="m13.5 6.5 3 3"/></svg>`;
const DeleteIcon=()=>html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="m6 7 1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>`;

const norm=x=>(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const decode=buf=>{try{return new TextDecoder('utf-8',{fatal:true}).decode(buf)}catch(e){return new TextDecoder('windows-1252').decode(buf)}};
function splitRow(line,d){
 const out=[];let cur='',q=false;
 for(let i=0;i<line.length;i++){
  const c=line[i];
  if(q){if(c==='"'){if(line[i+1]==='"'){cur+='"';i++}else q=false}else cur+=c}
  else if(c==='"')q=true;
  else if(c===d){out.push(cur);cur=''}
  else cur+=c;
 }
 out.push(cur);
 return out.map(x=>x.trim());
}
function parsePlano(text){
 const lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.replace(/[,;\t\s"]/g,''));
 if(!lines.length)return {rows:[],skipped:0};
 const d=[',',';','\t'].map(c=>[c,lines[0].split(c).length]).sort((a,b)=>b[1]-a[1])[0][0];
 const raw=splitRow(lines[0],d),cells=raw.map(norm);
 const find=names=>cells.findIndex(c=>names.includes(c));
 let iOc=find(['OC','ORDEN','ORDENDECOMPRA']),iRef=find(['REF','REFERENCIA']),iMarca=find(['MARCA']),iColor=find(['COLOR','COLORES']),start=1;
 if(iOc<0||iRef<0){iOc=0;iRef=1;iMarca=2;iColor=3;if(/^\d+$/.test(raw[0]||''))start=0}
 if(iMarca<0)iMarca=2;
 if(iColor<0)iColor=3;
 const m={};let skipped=0;
 lines.slice(start).forEach(l=>{
  const r=splitRow(l,d),oc=r[iOc]||'',ref=r[iRef]||'';
  if(!oc||!ref){skipped++;return}
  const k=oc+'|'+ref;
  m[k]=m[k]||{oc,ref,marca:(r[iMarca]||'').toUpperCase(),colores:[]};
  (r[iColor]||'').split(/[,;|]/).map(x=>x.trim()).filter(Boolean).forEach(c=>{if(!m[k].colores.includes(c))m[k].colores.push(c)});
 });
 return {rows:Object.values(m),skipped};
}

function mergePlano(actual,nuevos){
 const merged=actual.map(p=>({...p,colores:[...(p.colores||[])]}));
 const index=new Map(merged.map((p,i)=>[`${p.oc.trim().toUpperCase()}|${p.ref.trim().toUpperCase()}`,i]));
 nuevos.forEach(n=>{
  const key=`${n.oc.trim().toUpperCase()}|${n.ref.trim().toUpperCase()}`;
  const i=index.get(key);
  if(i===undefined){index.set(key,merged.length);merged.push({...n,colores:[...(n.colores||[])]});return}
  const existente=merged[i];
  if(!existente.marca&&n.marca)existente.marca=n.marca;
  const colores=new Set((existente.colores||[]).map(c=>c.trim().toUpperCase()));
  (n.colores||[]).forEach(c=>{if(!colores.has(c.trim().toUpperCase())){existente.colores.push(c);colores.add(c.trim().toUpperCase())}});
 });
 return merged;
}

function AddSetDialog({title,onClose,children}){
 useEffect(()=>{
  const onKeyDown=e=>{if(e.key==='Escape')onClose()};
  window.addEventListener('keydown',onKeyDown);
  return()=>window.removeEventListener('keydown',onKeyDown);
 },[onClose]);
 return html`<div className="ov" role="dialog" aria-modal="true" aria-labelledby="add-set-title" onClick=${e=>{if(e.target===e.currentTarget)onClose()}}>
 <section className="audit-dialog">
 <div className="audit-dialog-head"><div><p className="audit-kicker">Plano de referencias</p><h2 id="add-set-title">${title}</h2></div><button type="button" className="audit-close" aria-label="Cerrar formulario" onClick=${onClose}>×</button></div>
 ${children}
 </section></div>`;
}

function Plano({plano,setPlano,sets=[],removePlanItem,editPlanItem}){
 const [oc,setOc]=useState(''),[ref,setRef]=useState(''),[marca,setMarca]=useState(''),[colores,setColores]=useState(''),[formError,setFormError]=useState(''),[showAdd,setShowAdd]=useState(false),[editIndex,setEditIndex]=useState(null),[msg,setMsg]=useState(null),[pendingDelete,setPendingDelete]=useState(null);
  const closeAdd=()=>{setShowAdd(false);setFormError('');setEditIndex(null)};
  const openAdd=()=>{setOc('');setRef('');setMarca('');setColores('');setFormError('');setEditIndex(null);setShowAdd(true)};
  const openEdit=index=>{
   const item=plano[index];
   if(!item)return;
   setOc(item.oc||'');setRef(item.ref||'');setMarca(item.marca||'');setColores((item.colores||[]).join(', '));
   setFormError('');setEditIndex(index);setShowAdd(true);
  };
  const saveReference=ev=>{
  ev.preventDefault();
  const cleanOc=oc.trim(),cleanRef=ref.trim(),cleanMarca=marca.trim().toUpperCase();
  const cleanColors=colores.split(',').map(c=>c.trim()).filter(Boolean).filter((c,i,list)=>list.findIndex(other=>other.toUpperCase()===c.toUpperCase())===i);
  if(!cleanOc||!cleanRef||!cleanMarca||!cleanColors.length){
   setFormError('Completa OC, referencia, marca y al menos un color.');
   return;
  }
  const duplicate=plano.some((p,i)=>i!==editIndex&&p.oc.trim().toUpperCase()===cleanOc.toUpperCase()&&p.ref.trim().toUpperCase()===cleanRef.toUpperCase());
  if(duplicate){
   setFormError(`La combinación OC ${cleanOc} / REF ${cleanRef} ya existe en el plano.`);
   return;
  }
  if(editIndex===null){
   setPlano(actual=>mergePlano(actual,[{oc:cleanOc,ref:cleanRef,marca:cleanMarca,colores:cleanColors}]));
   setMsg({ok:true,text:`Referencia ${cleanRef} agregada al plano.`});
  }else{
   const previous=plano[editIndex];
   const nextRow={...previous,oc:cleanOc,ref:cleanRef,marca:cleanMarca,colores:cleanColors};
   const moved=editPlanItem?editPlanItem(previous,nextRow):0;
   if(!editPlanItem)setPlano(actual=>actual.map((item,i)=>i===editIndex?nextRow:item));
   const movedText=moved?` y ${moved} set${moved===1?'':'s'} actualizado${moved===1?'':'s'}`:'';
   setMsg({ok:true,text:`Referencia ${cleanRef} actualizada en el plano${movedText}.`});
  }
  setOc('');setRef('');setMarca('');setColores('');closeAdd();
 };
 const removeReference=item=>{
  if(!item)return;
  const key=tallasKey(item);
  const linked=sets.filter(s=>tallasKey(s)===key).length;
  if(removePlanItem){
   removePlanItem(item);
  }else{
   setPlano(actual=>actual.filter(row=>tallasKey(row)!==key));
  }
  setMsg({ok:true,text:`Referencia ${item.ref} eliminada del plano${linked?` y ${linked} set${linked===1?'':'s'} asociado${linked===1?'':'s'}`:''}.`});
  setPendingDelete(null);
 };
 const load=ev=>{
  const input=ev.target,f=input.files[0];
  if(!f)return;
  f.arrayBuffer().then(b=>{
   const ext=f.name.split('.').pop().toLowerCase();
   let content;
   if(ext==='csv'||ext==='txt')content=decode(b);
   else {
    const workbook=XLSX.read(b,{type:'array'});
    const sheet=workbook.Sheets[workbook.SheetNames[0]];
    content=sheet?XLSX.utils.sheet_to_csv(sheet):'';
   }
   const {rows,skipped}=parsePlano(content);
   if(!rows.length){setMsg({ok:false,text:'No se encontraron registros. Revisa que la primera hoja tenga las columnas OC, REF, MARCA y COLOR, con esos encabezados o en ese orden.'});return}
   setPlano(actual=>mergePlano(actual,rows));
   setMsg({ok:true,text:`Se agregaron ${rows.length} registro${rows.length===1?'':'s'}${skipped?` · ${skipped} fila${skipped===1?'':'s'} omitida${skipped===1?'':'s'} por no tener OC o REF`:''}.`});
  }).catch(()=>setMsg({ok:false,text:'No se pudo leer el archivo.'})).finally(()=>{input.value=''});
 };
 const linkedDeleteCount=pendingDelete?sets.filter(s=>tallasKey(s)===tallasKey(pendingDelete)).length:0;
 return html`<div className="plano-view"><${Head} t="Plano de referencias" s="Carga un archivo Excel (.xlsx o .xls) o CSV con las columnas OC, REF, MARCA y COLOR. Los registros del archivo se agregan al plano; puedes editar o eliminar las referencias que ya no se usen. Al eliminar una referencia también se eliminan sus sets y auditorías para todos."/>
  <div className="tools"><button type="button" className="btn" onClick=${openAdd}>Agregar set</button><label className="btn g" style=${{display:'inline-flex',alignItems:'center'}}>Subir plano (Excel o CSV)<input type="file" accept=".xlsx,.xls,.xlsm,.csv,.txt" onChange=${load} hidden/></label></div>
  ${msg&&html`<p className=${msg.ok?'mail-success':'mail-error'} role=${msg.ok?'status':'alert'}>${msg.text}</p>`}
  ${plano.length?html`<div className="tw"><table><thead><tr><th>OC</th><th>REF</th><th>Marca</th><th>Colores</th><th>Acciones</th></tr></thead><tbody>${plano.map((p,i)=>html`<tr key=${i}><td>${p.oc}</td><td className="ref">${p.ref}</td><td>${p.marca}</td><td><${Chips} l=${p.colores}/></td><td><div className="row-actions"><button type="button" className="icon-btn" title="Editar" aria-label=${`Editar referencia ${p.ref} de la OC ${p.oc}`} onClick=${()=>openEdit(i)}><${EditIcon}/></button><button type="button" className="icon-btn danger" title="Eliminar" aria-label=${`Eliminar referencia ${p.ref} de la OC ${p.oc}`} onClick=${()=>setPendingDelete(p)}><${DeleteIcon}/></button></div></td></tr>`)}</tbody></table></div>`:html`<div className="panel empty">El plano está vacío. Agrega un set o sube un archivo para crear referencias.</div>`}
  ${showAdd&&html`<${AddSetDialog} title=${editIndex===null?'Agregar set':'Editar referencia'} onClose=${closeAdd}><form onSubmit=${saveReference}>
  <div className="row"><div className="fl"><label htmlFor="plan-oc">OC</label><input id="plan-oc" required value=${oc} onInput=${e=>setOc(e.target.value)} placeholder="Ej. 54677"/></div>
  <div className="fl"><label htmlFor="plan-ref">Referencia</label><input id="plan-ref" required value=${ref} onInput=${e=>setRef(e.target.value)} placeholder="Ej. 41959"/></div></div>
  <div className="fl"><label htmlFor="plan-marca">Marca</label><input id="plan-marca" required value=${marca} onInput=${e=>setMarca(e.target.value)} placeholder="Ej. BRONZINI"/></div>
  <div className="fl"><label htmlFor="plan-colores">Colores</label><input id="plan-colores" required value=${colores} onInput=${e=>setColores(e.target.value)} placeholder="Separados por coma: Negro, Blanco"/></div>
  ${formError&&html`<p className="mail-error" role="alert">${formError}</p>`}
  <div className="audit-actions"><button type="submit" className="btn">${editIndex===null?'Agregar set':'Guardar cambios'}</button></div>
  </form></${AddSetDialog}>`}
  ${pendingDelete&&html`<${AddSetDialog} title="Eliminar referencia" onClose=${()=>setPendingDelete(null)}>
  <p className="confirm-text">¿Seguro que quieres eliminar la referencia <b>${pendingDelete.ref}</b> de la OC <b>${pendingDelete.oc}</b>?</p>
  ${linkedDeleteCount>0&&html`<p className="confirm-warning">También se eliminarán ${linkedDeleteCount} set${linkedDeleteCount===1?'':'s'} y todas sus auditorías.</p>`}
  <p className="mut">Esta acción no se puede deshacer.</p>
  <div className="audit-actions" style=${{gap:'8px'}}><button type="button" className="btn g" onClick=${()=>setPendingDelete(null)}>Cancelar</button><button type="button" className="btn danger" onClick=${()=>removeReference(pendingDelete)}>Sí, eliminar</button></div>
  </${AddSetDialog}>`}</div>`}

export default Plano;
