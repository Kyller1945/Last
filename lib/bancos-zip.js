import {correctBankFile, MAX_BANK_FILE_BYTES} from './bancos.js';

export const ZIP_LIMITS = Object.freeze({compressed:20*1024*1024, expanded:60*1024*1024, entries:200});
export const STATUS_LABELS = Object.freeze({corrected:'Corregido',unchanged:'Sin cambios',review:'Revisar · original conservado',skipped:'Adjunto conservado'});
const cp437 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜ¢£¥₧ƒáíóúñÑªº¿⌐¬½¼¡«»░▒▓│┤╡╢╖╕╣║╗╝╜╛┐└┴┬├─┼╞╟╚╔╩╦╠═╬╧╨╤╥╙╘╒╓╫╪┘┌█▄▌▐▀αßΓπΣσµτΦΘΩδ∞φε∩≡±≥≤⌠⌡÷≈°∙·√ⁿ²■ ';
function decodeLegacyName(bytes) {
  return Array.from(bytes,b=>b<128 ? String.fromCharCode(b) : cp437[b-128]).join('');
}
function safePath(name) {
  if (!name || /^[\/]/.test(name) || /[\\:\x00-\x1f\x7f]/.test(name) || name.split('/').some((part,i,all)=>part==='.' || part==='..' || (!part && i<all.length-1))) {
    throw Error('El ZIP contiene una ruta o nombre no seguro. No se ha generado una salida.');
  }
}
function checkCancelled(options) { if (options.shouldCancel?.()) throw Error('Procesamiento cancelado.'); }
function inspectArchive(data) {
  if (data.length > ZIP_LIMITS.compressed) throw Error('El ZIP supera 20 MiB.');
  if (data.length < 22) throw Error('No es un ZIP válido.');
  const view = new DataView(data.buffer,data.byteOffset,data.byteLength);
  let end = -1;
  for (let i=data.length-22;i>=Math.max(0,data.length-65557);i--) {
    if (view.getUint32(i,true)===0x06054b50 && i+22+view.getUint16(i+20,true)===data.length) {end=i;break;}
  }
  if (end<0) throw Error('El ZIP está incompleto o no tiene un directorio válido.');
  const count=view.getUint16(end+10,true), size=view.getUint32(end+12,true), start=view.getUint32(end+16,true);
  if (view.getUint16(end+4,true)!==0 || view.getUint16(end+6,true)!==0 || view.getUint16(end+8,true)!==count || count===65535 || start===0xffffffff || size===0xffffffff) throw Error('Usa un ZIP normal, sin volúmenes múltiples ni ZIP64.');
  if (!count) throw Error('El ZIP está vacío.');
  if (count>ZIP_LIMITS.entries) throw Error('El ZIP supera 200 entradas, incluidas carpetas.');
  if (start+size!==end) throw Error('Directorio del ZIP fuera de la estructura soportada.');
  let cursor=start, expanded=0; const seen=new Set();
  for(let i=0;i<count;i++) {
    if(cursor+46>end || view.getUint32(cursor,true)!==0x02014b50) throw Error('Directorio del ZIP incompleto.');
    const flags=view.getUint16(cursor+8,true), method=view.getUint16(cursor+10,true);
    const compressed=view.getUint32(cursor+20,true), uncompressed=view.getUint32(cursor+24,true);
    const nameLength=view.getUint16(cursor+28,true), extra=view.getUint16(cursor+30,true), comment=view.getUint16(cursor+32,true);
    const local=view.getUint32(cursor+42,true), attrs=view.getUint32(cursor+38,true);
    if(flags&1) throw Error('No se admiten ZIP cifrados o con contraseña.');
    if(![0,8].includes(method)) throw Error('Compresión ZIP no compatible; utiliza ZIP estándar (Deflate).');
    if(((attrs>>>16)&0xf000)===0xa000) throw Error('El ZIP contiene enlaces simbólicos, que no se procesan.');
    expanded+=uncompressed;
    if(uncompressed>MAX_BANK_FILE_BYTES || expanded>ZIP_LIMITS.expanded) throw Error('Límite descomprimido: 5 MiB por archivo y 60 MiB en total.');
    if(cursor+46+nameLength+extra+comment>end) throw Error('Nombre o metadatos de ZIP incompletos.');
    if(uncompressed===0 && view.getUint32(cursor+16,true)!==0) throw Error('CRC inválido en una entrada ZIP vacía.');
    const rawName=data.subarray(cursor+46,cursor+46+nameLength);
    const name=flags&0x800 ? new TextDecoder('utf-8',{fatal:true}).decode(rawName) : decodeLegacyName(rawName); safePath(name);
    if(name.endsWith('/') && uncompressed!==0) throw Error('El ZIP contiene una carpeta con datos inesperados.');
    if(seen.has(name)) throw Error('El ZIP contiene nombres repetidos; no se sobrescribirán archivos.');
    seen.add(name);
    if(local+30>start || view.getUint32(local,true)!==0x04034b50) throw Error('Cabecera local del ZIP inválida.');
    const localNameLength=view.getUint16(local+26,true), localExtra=view.getUint16(local+28,true);
    if(localNameLength!==nameLength || rawName.some((b,j)=>b!==data[local+30+j])) throw Error('El nombre local no coincide con el directorio del ZIP.');
    if(local+30+localNameLength+localExtra+compressed>start) throw Error('Contenido ZIP truncado o superpuesto al directorio.');
    cursor+=46+nameLength+extra+comment;
  }
  if(cursor!==end) throw Error('El directorio del ZIP no coincide con su número de entradas.');
  return count;
}
const crcTable = Uint32Array.from({length:256},(_,n)=>{
  for(let i=0;i<8;i++) n=n&1 ? 0xedb88320^(n>>>1) : n>>>1;
  return n>>>0;
});
function crc32(bytes) {
  let crc=0xffffffff;
  for(const b of bytes) crc=crcTable[(crc^b)&255]^(crc>>>8);
  return (crc^0xffffffff)>>>0;
}
// Check actual output as it arrives, rather than trusting the declared size.
function unpack(entry, options) {
  return new Promise((resolve,reject)=>{
    let size=0, failed=false; const chunks=[];
    const stream=entry.internalStream('uint8array');
    stream.on('data',chunk=>{
      if(failed) return;
      try {
        checkCancelled(options); size+=chunk.length;
        if(size>MAX_BANK_FILE_BYTES) throw Error(`El archivo ${entry.name} supera 5 MiB al descomprimir.`);
        chunks.push(chunk);
      } catch(error) {failed=true;stream.pause();reject(error);}
    });
    stream.on('error',error=>{if(!failed) {failed=true;reject(Error(`No se pudo leer ${entry.name}: ${error.message}`));}});
    stream.on('end',()=>{
      if(failed) return;
      const bytes=new Uint8Array(size);let offset=0;
      for(const chunk of chunks) {bytes.set(chunk,offset);offset+=chunk.length;}
      // JSZip represents empty entries as an empty Promise, not CompressedObject.
      if(size!==(entry._data.uncompressedSize??0) || crc32(bytes)!==((entry._data.crc32??0)>>>0)) reject(Error(`Falló la integridad CRC del archivo ${entry.name}.`));
      else resolve(bytes);
    });
    stream.resume();
  });
}
function csvCell(value) {
  let text=String(value??'');
  if (/^[\s]*[=+@-]/.test(text) || /^\d{8,}$/.test(text)) text="'"+text;
  return '"'+text.replaceAll('"','""')+'"';
}
export function makeReport(files) {
  const rows=[['Tipo','Archivo','Banco','Estado','Línea original','Proveedor','DNI/RUC','Cuenta','Campo','Antes','Después','Detalle','Moneda','Total antes','Total después']];
  for(const file of files) {
    const common=[file.path,file.bank||'',STATUS_LABELS[file.status]];
    rows.push(['Resumen',...common,'','','','','','','',file.status==='review'?'Archivo completo conservado sin corregir: requiere revisión.':`${file.changes.length} cambios aplicados.`,file.totals?.currency,file.totals?.before,file.totals?.after]);
    for(const c of file.changes) rows.push(['Cambio',...common,c.line,c.provider,c.document,c.account,c.field,c.before,c.after,c.detail]);
    for(const issue of file.issues) rows.push(['Revisión',...common,issue.line||'','','','','','','',issue.message]);
  }
  return new TextEncoder().encode('\ufeff'+rows.map(row=>Array.from({length:15},(_,i)=>csvCell(row[i])).join(';')).join('\r\n')+'\r\n');
}
export async function correctBankZip(input, sourceName, Zip, options={}) {
  checkCancelled(options);
  const raw=input instanceof Uint8Array ? input : new Uint8Array(input);
  const declared=inspectArchive(raw);
  if(!Zip) throw Error('No se cargó la biblioteca ZIP. Recarga la página.');
  // JSZip honors the UTF-8 flag and valid Unicode path extra fields itself;
  // this callback applies only when neither specifies a Unicode name.
  const source=await Zip.loadAsync(raw,{createFolders:false,decodeFileName:decodeLegacyName});
  const entries=Object.values(source.files);
  if(entries.length!==declared) throw Error('El ZIP contiene nombres duplicados o rutas que se normalizan; no se perderán entradas silenciosamente.');
  const output=new Zip(), files=[]; let expanded=0;
  for(const [index,entry] of entries.entries()) {
    checkCancelled(options);
    safePath(entry.name);
    if(entry.unsafeOriginalName && entry.unsafeOriginalName!==entry.name) throw Error('El ZIP contiene una ruta modificada al leerla.');
    options.onProgress?.({done:index,total:entries.length,name:entry.name});
    const metadata={date:entry.date,comment:entry.comment,unixPermissions:entry.unixPermissions,dosPermissions:entry.dosPermissions,dir:entry.dir,createFolders:false};
    const data=await unpack(entry,options); expanded+=data.length;
    if(expanded>ZIP_LIMITS.expanded) throw Error('El ZIP supera 60 MiB al descomprimir.');
    if(entry.dir) {output.file(entry.name,data,metadata);continue;}
    const result=correctBankFile(data);
    const name=entry.name.split('/').at(-1);
    if(!result.bank && /\.[^.]+$/.test(name) && !/\.txt$/i.test(name)) {
      result.status='skipped'; result.issues=[];
    }
    const {bytes,...details}=result;
    files.push({path:entry.name,...details});
    output.file(entry.name,bytes,metadata);
  }
  if(!files.length) throw Error('El ZIP está vacío: solo contiene carpetas.');
  let reportPath='_reporte_correcciones.csv', suffix=2;
  const occupied=new Set();
  for(const entry of entries) {
    const parts=entry.name.replace(/\/$/,'').split('/');
    for(let i=1;i<=parts.length;i++) occupied.add(parts.slice(0,i).join('/'));
  }
  while(occupied.has(reportPath)) reportPath=`_reporte_correcciones_${suffix++}.csv`;
  const reportBytes=makeReport(files);
  output.file(reportPath,reportBytes,{createFolders:false});
  checkCancelled(options);
  options.onProgress?.({done:entries.length,total:entries.length,name:'Preparando descarga'});
  const bytes=await output.generateAsync({type:'uint8array',compression:'DEFLATE',compressionOptions:{level:6},comment:source.comment||''},()=>checkCancelled(options));
  checkCancelled(options);
  const counts={corrected:0,unchanged:0,review:0,skipped:0,bcp:0,bbva:0,removed:0,changes:0};
  for(const file of files) {counts[file.status]++;if(file.bank) counts[file.bank.toLowerCase()]++;counts.removed+=file.removed;counts.changes+=file.changes.length;}
  const name=String(sourceName||'lotes.zip').replace(/\.zip$/i,'')+'_corregido.zip';
  return {bytes,name,reportBytes,reportPath,files,counts};
}
