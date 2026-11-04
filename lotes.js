import {EXCLUSIONS,oldestDate,previousMonth,filterBatch,buildBatch,readBatch} from './lib/lotes.js';
const $=id=>document.getElementById(id);let selected=null,url=null,generation=0;
const status=t=>{$('status').textContent=t;};
const lines=id=>$(id).value.split('\n').map(s=>s.trim()).filter(Boolean);
function release(){if(url)URL.revokeObjectURL(url);url=null;$('download').removeAttribute('href');$('result').hidden=true;}
function invalidate(){generation++;release();$('generate').disabled=!selected;}
function select(file){invalidate();selected=null;$('generate').disabled=true;$('filename').textContent='Ningún archivo seleccionado.';if(!file)return;if(!/\.xlsx$/i.test(file.name)||file.size>20*1024*1024){status('Selecciona un .xlsx de hasta 20 MiB.');return;}selected=file;$('filename').textContent=file.name;$('generate').disabled=false;status('Revisa la fecha de corte y genera el lote.');}
$('file').addEventListener('change',e=>{select(e.target.files[0]);e.target.value='';});
for(const t of ['dragenter','dragover'])$('drop').addEventListener(t,e=>{e.preventDefault();$('drop').classList.add('is-dragging');});
$('drop').addEventListener('dragleave',()=>$('drop').classList.remove('is-dragging'));
$('drop').addEventListener('drop',e=>{e.preventDefault();$('drop').classList.remove('is-dragging');if(e.dataTransfer.files.length!==1){status('Selecciona un solo archivo por empresa.');return;}select(e.dataTransfer.files[0]);});
document.addEventListener('dragover',e=>e.preventDefault());document.addEventListener('drop',e=>e.preventDefault());
const now=new Date();$('lot-date').value=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;$('cutoff').value=previousMonth($('lot-date').value);$('oldest').value=oldestDate($('lot-date').value);$('exclusions').value=EXCLUSIONS.join('\n');
$('lot-date').addEventListener('change',()=>{$('cutoff').value=previousMonth($('lot-date').value);$('oldest').value=oldestDate($('lot-date').value);invalidate();});
for(const id of ['cutoff','exclusions','dni','sheet-name'])$(id).addEventListener('input',invalidate);
function clear(){select(null);$('file').value='';$('dni').value='';status('Archivo y autorizaciones DNI eliminados de esta sesión.');}
$('clear').addEventListener('click',clear);window.addEventListener('pagehide',clear);
$('generate').addEventListener('click',async()=>{
 if(!selected)return;const file=selected,ticket=++generation,cutoff=$('cutoff').value,lotDate=$('lot-date').value,sheetName=$('sheet-name').value,authorizedDni=lines('dni'),exclusions=lines('exclusions');release();$('generate').disabled=true;status('Preparando el lote…');
 try{if(!lotDate||!cutoff)throw Error('Indica fecha de lote y corte.');if(cutoff>lotDate)throw Error('El corte no puede ser posterior a la fecha del lote.');const raw=await file.arrayBuffer();const zip=await JSZip.loadAsync(raw);let expanded=0;for(const e of Object.values(zip.files)){expanded+=e._data?.uncompressedSize||0;if(expanded>120*1024*1024)throw Error('El Excel descomprimido supera 120 MiB.');}
  const source=await readBatch(raw,ExcelJS,sheetName);if(ticket!==generation)return;const data=filterBatch(source.headers,source.rows,{cutoff,lotDate,authorizedDni,exclusions});const bytes=await buildBatch(data,ExcelJS,{lotDate,sourceName:file.name,authorizedDni});if(ticket!==generation)return;
  url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));$('download').href=url;$('download').download=`${file.name.replace(/\.xlsx$/i,'')}_lote_${lotDate}.xlsx`;$('counts').textContent=`${data.pen.length} registros PEN · ${data.usd.length} USD · ${data.excluded.length} en EXCLUIDOS · ${data.ignored} omitidos fuera del alcance de EXCLUIDOS.`;$('result').hidden=false;status(data.rows.length?'Lote listo. Revisa EXCLUIDOS y los criterios de inclusión.':'No hay registros incluidos. Puedes descargar EXCLUIDOS y CONTROL para revisar las reglas.');
 }catch(e){if(ticket===generation)status(`No se generó el lote: ${e.message}`);}finally{if(ticket===generation)$('generate').disabled=!selected;}
});
