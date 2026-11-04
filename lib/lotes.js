import {norm,asDate,INSURANCE,readSheet,DEFAULT_EXCLUSIONS} from './report.js';
export async function readBatch(buffer,Excel,sheetName='Sheet1'){
 const w=new Excel.Workbook();await w.xlsx.load(buffer);const s=w.worksheets.find(s=>s.name.trim().toUpperCase()===sheetName.trim().toUpperCase());
 if(!s)throw Error(`No existe la hoja ${sheetName}. Escribe el nombre de la base: ${w.worksheets.map(s=>s.name).join(', ')}.`);
 return readSheet(s,w.properties.date1904);
}
export const EXCLUSIONS=[...new Set([...DEFAULT_EXCLUSIONS,'APM TERMINALS CALLAO','BANCO DE CREDITO DEL PERU','ALMACENES FORWARDER','DP WORLD CALLAO','DP WORLD LOGISTICS','EVERGREEN SHIPPING','EVERGREEEN SHIPPING','LAN PERU','MAERSK LOGISTICS AND SERVICES','MERCATOR PERU','RED CIENTIFICA DEL PERU','RIMAC','SERVICIOS AEROPORTUARIOS','SERVICIOS AEROPUERTARIOS','SKY AIRLINE','SUNAT','SUPERINTENDENCIA NACIONAL DE ADUANAS','TALMA SERVICIOS AEROP','TALM SERVICIOS AEROP','VILLAS OQUENDO','WANCHAK REAL','WIC LOGISTICS'])];
const accounts=new Set(['42120001','42120002','42410001','43120001','43120002']);
export function previousMonth(s){const d=asDate(s);if(!d)return '';const y=d.getUTCFullYear(),m=d.getUTCMonth();return new Date(Date.UTC(y,m-1,Math.min(d.getUTCDate(),new Date(Date.UTC(y,m,0)).getUTCDate()))).toISOString().slice(0,10);}
export function oldestDate(s){const d=asDate(s);return d?new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()-3,1)).toISOString().slice(0,10):'';}
export function filterBatch(headers,source,{cutoff,lotDate,exclusions=EXCLUSIONS,authorizedDni=[]}={}){
 const cut=asDate(cutoff);if(!cut)throw Error('Selecciona una fecha de corte válida.');cut.setUTCHours(23,59,59,999);
 const startDate=lotDate?oldestDate(lotDate):new Date(Date.UTC(cut.getUTCFullYear(),cut.getUTCMonth()-2,1)).toISOString().slice(0,10);const start=asDate(startDate);if(!start||start>cut)throw Error('El rango de fechas del lote no es válido.');
 const find=n=>{const a=headers.map((h,i)=>norm(h)===norm(n)?i:-1).filter(i=>i>=0);if(a.length!==1)throw Error(`Falta o se repite ${n}.`);return a[0];};
 const p=find('Proveedor'),a=find('Cuenta principal'),seat=find('Asiento'),id=find('Cuenta proveedor'),date=find('Fecha comprobante'),currency=find('Moneda');
 const money=['Importe PEN','Importe USD','Saldo PEN','Saldo USD'].map(find);
 const eur=headers.findIndex(h=>norm(h)==='SALDOEUR'),end=eur<0?Math.max(...money)+1:eur;
 const keep=headers.map((_,i)=>i).filter(i=>i<end&&norm(headers[i])!=='IMPORTEEUR');
 if(![p,a,seat,id,date,currency,...money].every(i=>keep.includes(i)))throw Error('Las columnas principales deben estar antes de Saldo EUR.');
 const approved=new Set(authorizedDni.map(v=>String(v).trim()));if([...approved].some(v=>!/^\d{8}$/.test(v)))throw Error('Las autorizaciones DNI deben tener exactamente 8 dígitos, una por línea.');
 const data={headers:keep.map(i=>headers[i]),rows:[],pen:[],usd:[],excluded:[],ignored:0,total:0,cutoff,startDate};
 source.forEach((r,j)=>{
  if(r.every(v=>v==null||v===''))return;data.total++;
  const name=norm(r[p]),account=String(r[a]??'').trim(),forced=name.includes('ZETAGLOBAL')||(name.includes('ESTUDIO')&&name.includes('PONCE')),dhl=name.includes('DHL');
  if(!accounts.has(account)&&!forced){data.ignored++;return;}
  const d=asDate(r[date]);if(!d)throw Error(`Fila ${j+2}: fecha de comprobante inválida.`);
  if(!name)throw Error(`Fila ${j+2}: proveedor vacío.`);
  for(const c of money)if(typeof r[c]!=='number'||!Number.isFinite(r[c]))throw Error(`Fila ${j+2}: ${headers[c]} debe ser numérico.`);
  const reasons=[],notes=[],dni=String(r[id]??'').trim(),special=['43120001','43120002'].includes(account),negative=money.slice(0,2).some(c=>r[c]<0);
  if(/^\d{8}$/.test(dni)){if(!approved.has(dni))reasons.push('DNI sin autorización para este lote');else notes.push('DNI autorizado para este lote');}
  if(negative)reasons.push('Importe negativo en PEN o USD: excluido sin excepciones');
  if(forced)notes.push('Inclusión obligatoria: excepción de cuenta, fecha, asiento y proveedor');
  else{
   if(!special){if(d<start)reasons.push('Anterior al límite de antigüedad: '+startDate);if(d.getUTCFullYear()!==2026)reasons.push('Año distinto de 2026');if(d>cut)reasons.push('Posterior a la fecha de corte');}else notes.push('Cuenta sin restricción de fecha');
   if(/^(DET|LOTE|LIQ|TRANS|ABFIN|NCREP)/.test(norm(r[seat])))reasons.push('Prefijo de asiento excluido');
   if(!dhl&&!name.includes('ONCOSALUD')){const hit=[...exclusions,...INSURANCE].find(v=>norm(v)&&name.includes(norm(v)));if(hit)reasons.push(`Proveedor excluido: ${hit}`);}
   if(dhl)notes.push('DHL: excepción solo de proveedor');
  }
  const copy=keep.map(i=>r[i]??null);copy[keep.indexOf(date)]=d;
  if(reasons.length){if(accounts.has(account)&&d.getUTCFullYear()===2026)data.excluded.push([...copy,reasons.join('; ')]);else data.ignored++;return;}
  const mon=norm(r[currency]);if(!['PEN','USD'].includes(mon))throw Error(`Fila ${j+2}: Moneda debe ser PEN o USD.`);
  copy[keep.indexOf(currency)]=mon;const out=[...copy,notes.join('; ')||'Cumple reglas generales'];data.rows.push(out);data[mon==='PEN'?'pen':'usd'].push(out);
 });return data;
}
export async function buildBatch(data,Excel,{lotDate,sourceName,authorizedDni=[]}={}){
 const w=new Excel.Workbook();w.creator='Herramientas de trabajo';
 const add=(name,headers,rows)=>{const s=w.addWorksheet(name,{views:[{state:'frozen',ySplit:1}]});s.addRows([headers,...rows]);s.autoFilter={from:{row:1,column:1},to:{row:Math.max(1,rows.length+1),column:headers.length}};s.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};s.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF163F4A'}};s.getRow(1).height=30;headers.forEach((h,i)=>{const c=s.getColumn(i+1);c.width=/PROVEEDOR|CRITERIO|MOTIVO/.test(norm(h))?48:20;if(norm(h).startsWith('FECHA'))c.numFmt='dd/mm/yyyy';if(/^(SALDO|IMPORTE)/.test(norm(h)))c.numFmt='#,##0.00;[Red]-#,##0.00';});return s;};
 const h=[...data.headers,'Criterio de inclusión'];add('TOTAL',h,data.rows);add('PEN',h,data.pen);add('USD',h,data.usd);add('EXCLUIDOS',[...data.headers,'Motivo de exclusión'],data.excluded);
 add('CONTROL',['Concepto','Valor'],[['Archivo fuente',sourceName||''],['Fecha de lote',lotDate||''],['Fecha más antigua (regla general)',data.startDate],['Fecha de corte',data.cutoff],['Importes negativos','Importe PEN o USD negativo: excluido para todos, sin excepciones'],['Año general',2026],['Registros fuente',data.total],['Incluidos PEN',data.pen.length],['Incluidos USD',data.usd.length],['EXCLUIDOS (cuentas seleccionadas, 2026)',data.excluded.length],['Otros registros omitidos',data.ignored],['DNI autorizados para este lote',authorizedDni.join(', ')],['Separación de monedas','Según Moneda; se mantienen importes y saldos PEN/USD'],['Excepciones por proveedor','Zeta Global / Estudios Ponce: sin filtros de cuenta, fecha y asiento; importes no negativos; DNI requiere autorización.'],['DHL','Solo excepción de proveedor; importes no negativos.'],['Cuentas 43120001 y 43120002','Exentas de año y corte; las otras exclusiones se aplican.']]);
 return w.xlsx.writeBuffer();
}
