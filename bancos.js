import {correctBankZip, ZIP_LIMITS, STATUS_LABELS} from './lib/bancos-zip.js';

const $=id=>document.getElementById(id);
let selected=null, generation=0, urls=[];
const labels={tipo_cuenta:'Tipo de cuenta',tipo_documento:'Tipo de documento',guiones_cuenta_cargo:'Cuenta de cargo sin guiones',documento_nulo:'Documento nulo eliminado',registros_proveedor:'Registros del proveedor',documentos_proveedor:'Documentos del proveedor',registros_lote:'Registros del lote'};
function status(message,error=false) {$('status').textContent=message;$('status').dataset.error=String(error);}
function release() {
  for(const url of urls) URL.revokeObjectURL(url);
  urls=[];
  for(const id of ['download','report-download']) {$(id).removeAttribute('href');$(id).removeAttribute('download');}
  $('result').hidden=true;$('files').replaceChildren();
}
function select(file) {
  generation++;release();selected=null;$('generate').disabled=true;
  $('filename').textContent='Ningún archivo seleccionado.';
  if(!file) return;
  if(!/\.zip$/i.test(file.name) || file.size>ZIP_LIMITS.compressed) {status('Selecciona un archivo .zip de hasta 20 MiB.',true);return;}
  selected=file;$('filename').textContent=`${file.name} · ${(file.size/1024).toLocaleString('es-PE',{maximumFractionDigits:1})} KiB`;
  $('generate').disabled=false;status('Archivo seleccionado. Pulsa «Corregir ZIP» para revisarlo.');
}
function clear() {select(null);$('file').value='';status('Selección y resultados eliminados de esta sesión.');}
function node(tag,text,className) {const element=document.createElement(tag);if(text!==undefined)element.textContent=text;if(className)element.className=className;return element;}
function renderFile(file) {
  const card=node('article',undefined,'bank-file');card.dataset.state=file.status;
  const heading=node('div',undefined,'bank-file-heading');
  heading.append(node('h3',file.path),node('span',`${file.bank||'Adjunto'} · ${STATUS_LABELS[file.status]}`,'bank-state'));
  card.append(heading);
  if(file.totals) card.append(node('p',`Total ${file.totals.currency}: ${file.totals.before} → ${file.totals.after}. ${file.removed ? `${file.removed} documento(s) nulo(s) eliminado(s).` : 'Importes conservados.'}`));
  for(const issue of file.issues) card.append(node('p',`${issue.line ? `Línea ${issue.line}: ` : ''}${issue.message}`));
  if(file.changes.length) {
    const details=node('details'), list=node('ul',undefined,'bank-change-list');
    details.append(node('summary',`Ver ${file.changes.length} cambio(s)`));
    for(const change of file.changes) {
      const item=node('li');item.append(node('strong',`Línea ${change.line} · ${labels[change.field]||change.field}`));
      const context=[change.provider,change.document ? `DNI/RUC: ${change.document}` : '',change.account ? `Cuenta: ${change.account}` : ''].filter(Boolean).join(' · ');
      if(context) item.append(node('p',context));
      if(change.field==='documento_nulo') item.append(node('p','Importe cero con documento o fechas incompletos o inválidos.'));
      else {const p=node('p','Antes: ');p.append(node('code',change.before),document.createTextNode(' · Después: '),node('code',change.after));item.append(p);}
      list.append(item);
    }
    details.append(list);card.append(details);
  } else if(!file.issues.length) card.append(node('p',file.status==='skipped'?'Adjunto conservado sin modificar.':'Sin correcciones necesarias para las reglas de esta herramienta.'));
  return card;
}
function attachDownload(id,bytes,name,type) {const url=URL.createObjectURL(new Blob([bytes],{type}));urls.push(url);$(id).href=url;$(id).download=name;}
function render(result) {
  const c=result.counts;
  $('bank-counts').textContent=`${result.files.length} archivos · ${c.bcp} BCP · ${c.bbva} BBVA`;
  $('count-corrected').textContent=c.corrected;$('count-unchanged').textContent=c.unchanged;$('count-review').textContent=c.review;
  $('review-warning').hidden=!c.review;
  $('review-warning').textContent=`${c.review} archivo(s) requieren revisión y se incluyen completos, SIN CORREGIR, en el ZIP. Consulta los motivos abajo antes de utilizarlos para el pago.`;
  $('result-note').textContent=`${c.changes} cambios aplicados · ${c.removed} documentos nulos eliminados.${c.skipped ? ` ${c.skipped} adjunto(s) conservados sin procesar.` : ''}`;
  $('files').replaceChildren(...result.files.map(renderFile));
  attachDownload('download',result.bytes,result.name,'application/zip');
  attachDownload('report-download',result.reportBytes,result.name.replace(/\.zip$/i,'_reporte.csv'),'text/csv;charset=utf-8');
  $('result').hidden=false;
}
$('file').addEventListener('change',event=>{select(event.target.files[0]);event.target.value='';});
for(const type of ['dragenter','dragover']) $('drop').addEventListener(type,event=>{event.preventDefault();$('drop').classList.add('is-dragging');});
$('drop').addEventListener('dragleave',()=>$('drop').classList.remove('is-dragging'));
$('drop').addEventListener('drop',event=>{
  event.preventDefault();$('drop').classList.remove('is-dragging');
  if(event.dataTransfer.files.length!==1) {select(null);status('Arrastra un solo ZIP por vez.',true);return;}
  select(event.dataTransfer.files[0]);
});
document.addEventListener('dragover',event=>event.preventDefault());document.addEventListener('drop',event=>event.preventDefault());
$('clear').addEventListener('click',clear);window.addEventListener('pagehide',clear);
$('generate').addEventListener('click',async()=>{
  if(!selected) return;
  const file=selected,ticket=++generation;release();$('generate').disabled=true;status('Leyendo el ZIP…');
  try {
    const data=await file.arrayBuffer();if(ticket!==generation)return;
    const result=await correctBankZip(data,file.name,globalThis.JSZip,{
      shouldCancel:()=>ticket!==generation,
      onProgress:progress=>{if(ticket===generation)status(`Revisando ${progress.done} de ${progress.total}: ${progress.name}`);}
    });
    if(ticket!==generation)return;
    render(result);
    status(result.counts.review ? 'Revisión terminada. Hay archivos pendientes de revisión; consulta el resultado.' : 'Revisión terminada. Ya puedes descargar el ZIP y el reporte.');
  } catch(error) {if(ticket===generation)status(`No se generó el ZIP: ${error.message}`,true);}
  finally {if(ticket===generation)$('generate').disabled=!selected;}
});
