// Fixed positions are byte offsets in the AX layouts supplied for this tool.
// Text is mapped one byte to one code unit, never re-encoded during editing.
export const MAX_BANK_FILE_BYTES = 5 * 1024 * 1024;

class ReviewError extends Error {
  constructor(message, line = 0) { super(message); this.line = line; }
}
function requireField(ok, message, line) { if (!ok) throw new ReviewError(message, line); }
function byteText(bytes) {
  const chunks = [];
  for (let i = 0; i < bytes.length; i += 8192) chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
  return chunks.join('');
}
function outputBytes(text) { return Uint8Array.from(text, c => c.charCodeAt(0)); }
function records(text) {
  const rows = []; let start = 0;
  for (const match of text.matchAll(/\r\n|\r|\n/g)) {
    rows.push({text: text.slice(start, match.index), ending: match[0], line: rows.length + 1});
    start = match.index + match[0].length;
  }
  if (start < text.length) rows.push({text: text.slice(start), ending: '', line: rows.length + 1});
  requireField(rows.length > 0 && rows.length <= 100000, 'Archivo vacío o con más de 100 000 líneas.', 0);
  for (const row of rows) requireField(row.text.length && !/[\x00-\x1f\x7f]/.test(row.text), 'Línea vacía o carácter de control dentro de un registro.', row.line);
  return rows;
}
function display(text) {
  const data = outputBytes(text);
  try { return new TextDecoder('utf-8', {fatal:true}).decode(data); }
  catch { return new TextDecoder('windows-1252').decode(data); }
}
function decimal(cents) { return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`; }
function integer(field, line, label) {
  requireField(/^\d+$/.test(field), `${label}: campo numérico inválido.`, line);
  return BigInt(field);
}
function amount(field, line) {
  requireField(/^\d{14}\.\d{2}$/.test(field), 'Importe fuera del formato esperado.', line);
  return BigInt(field.replace('.', ''));
}
function dateOK(text, yearFirst = false) {
  if (!/^\d{8}$/.test(text)) return false;
  const year = +(yearFirst ? text.slice(0,4) : text.slice(4));
  const month = +text.slice(yearFirst ? 4 : 2, yearFirst ? 6 : 4);
  const day = +(yearFirst ? text.slice(6) : text.slice(0,2));
  if (year < 1900 || year > 9999 || month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(Date.UTC(year, month, 0)).getUTCDate();
}
function replace(row, start, end, after, changes, field, context = {}) {
  const before = row.text.slice(start, end);
  if (before === after) return;
  requireField(after.length === end - start, 'La corrección desplazaría campos del registro.', row.line);
  changes.push({line:row.line, field, before:display(before), after:display(after), ...context});
  row.text = row.text.slice(0, start) + after + row.text.slice(end);
}
function counter(row, start, width, value, changes, field, context = {}) {
  const formatted = String(value).padStart(width, '0');
  requireField(formatted.length === width && value >= 0, 'Contador fuera del rango permitido.', row.line);
  replace(row, start, start + width, formatted, changes, field, context);
}

function correctBCP(rows, changes) {
  const header = rows[0];
  requireField(header.text.length === 113 && /^1\d{14}[A-Z](0001|1001)/.test(header.text), 'Cabecera BCP no reconocida: se esperan 113 posiciones.', 1);
  requireField(dateOK(header.text.slice(7,15), true), 'Fecha de proceso BCP inválida.', 1);
  const currency = header.text.slice(16,20);
  const headerAmount = amount(header.text.slice(40,57), 1);
  const chargeField = header.text.slice(20,40), charge = chargeField.trimEnd();
  requireField(/^[\d-]+ *$/.test(chargeField) && /^\d+(?:-\d+)*$/.test(charge), 'Cuenta de cargo incompleta o con caracteres no reconocidos.', 1);
  if (charge.includes('-')) {
    const digits = charge.replaceAll('-', '');
    requireField([13,14,20].includes(digits.length), 'La cuenta de cargo sin guiones no tiene una longitud reconocida.', 1);
    replace(header, 20, 40, digits.padEnd(20), changes, 'guiones_cuenta_cargo', {account:digits, detail:'Guiones retirados; espacios añadidos al final del mismo campo, sin desplazar el importe.'});
  }
  let total = 0n, group = null, providers = 0;
  function finishGroup() {
    if (!group) return;
    requireField(group.documents > 0, 'Proveedor sin documentos asociados.', group.line);
    requireField(group.sum === group.amount, 'La suma de documentos no coincide con el importe del proveedor.', group.line);
  }
  for (const row of rows.slice(1)) {
    const s = row.text;
    if (s[0] === '2') {
      finishGroup();
      requireField(s.length === 196, `Registro de proveedor BCP con ${s.length} posiciones; se esperan 196. Revisa cuenta vacía o saltos dentro del registro.`, row.line);
      const accountField = s.slice(2,22), account = accountField.trimEnd();
      const idField = s.slice(24,39), id = idField.trimEnd(), prefix = s.slice(22,24);
      requireField(/^[CAB]$/.test(s[1]) && /^\d+ *$/.test(accountField) && [13,14,20].includes(account.length), 'Cuenta bancaria vacía, longitud desconocida o tipo no reconocido; no se modifica.', row.line);
      requireField(/^\d+ *$/.test(idField) && [8,11].includes(id.length) && ['16','11'].includes(prefix), 'DNI/RUC incompleto o tipo de documento no reconocido; no se modifica.', row.line);
      requireField(s.slice(174,178) === currency, 'Moneda del proveedor distinta a la de la cabecera.', row.line);
      const value = amount(s.slice(178,195), row.line);
      requireField(s[195] === 'S' || s[195] === 'N', 'Final del registro de proveedor no reconocido.', row.line);
      const context = {provider:display(s.slice(39,114).trimEnd()), document:id, account};
      replace(row, 1, 2, ({13:'C',14:'A',20:'B'})[account.length], changes, 'tipo_cuenta', context);
      replace(row, 22, 24, id.length === 11 ? '16' : '11', changes, 'tipo_documento', context);
      total += value; providers++;
      group = {line:row.line, amount:value, sum:0n, documents:0};
    } else if (s[0] === '3') {
      requireField(group && s.length === 34 && s.slice(0,2) === '3F', 'Documento BCP fuera de orden o de un tipo no soportado.', row.line);
      group.sum += amount(s.slice(17,34), row.line); group.documents++;
    } else throw new ReviewError('Registro BCP desconocido o partido por un salto de línea.', row.line);
  }
  finishGroup();
  requireField(providers > 0 && total === headerAmount, 'El total de la cabecera BCP no coincide con los importes de los proveedores.', 1);
  return {removed:0, totals:{currency:currency === '0001' ? 'PEN' : 'USD', before:decimal(total), after:decimal(total)}};
}

function bbvaDocument(row, currency) {
  // AX sometimes omits both eight-character date fields entirely.
  const body = row.text.slice(30).trimEnd();
  const match = /^1(.{12})(.{0,16})(PEN|USD)(\d{14})1$/.exec(body);
  requireField(match && [0,8,16].includes(match[2].length), 'Documento BBVA fuera de las variantes reconocidas; se conserva para revisión.', row.line);
  requireField(match[3] === currency, 'Moneda de documento BBVA distinta a la del lote.', row.line);
  const value = BigInt(match[4]);
  const invoiceValid = !/^[0 ]*$/.test(match[1]);
  const datesValid = match[2].length === 16 && dateOK(match[2].slice(0,8)) && dateOK(match[2].slice(8));
  const invalid = !invoiceValid || !datesValid;
  requireField(!invalid || value === 0n, 'Documento con datos incompletos o fechas inválidas e importe distinto de cero; no se elimina.', row.line);
  requireField(row.text.length === 255 || (invalid && value === 0n && row.text.length === 239 + match[2].length), 'Documento BBVA con longitud no explicada por las fechas ausentes.', row.line);
  return {value, remove:invalid && value === 0n, invoice:match[1]};
}

function correctBBVA(rows, changes) {
  for (const row of rows) requireField(row.text.length === 255 || (row.text.startsWith('3310') && [239,247].includes(row.text.length)), `Registro BBVA con ${row.text.length} posiciones; se esperan 255.`, row.line);
  requireField(rows.length >= 7 && rows[0].text.startsWith('3110') && rows[1].text.startsWith('3120') && rows.at(-1).text.startsWith('3910'), 'Cabeceras o control final BBVA fuera de orden.', 1);
  const payer = rows[0].text.slice(4,17), currency = rows[0].text.slice(53,56);
  requireField(/^[A-Z]\d+ *$/.test(payer) && ['PEN','USD'].includes(currency), 'Ordenante o moneda BBVA no reconocidos.', 1);
  for (const row of rows) requireField(row.text.slice(4,17) === payer, 'El ordenante no coincide con la cabecera.', row.line);
  let i = 2, providers = 0, removed = 0, total = 0n;
  while (i < rows.length - 1) {
    const supplier = rows[i++], key = supplier.text.slice(17,30);
    requireField(supplier.text.startsWith('3210') && /^[A-Z]\d+ *$/.test(key), 'Registro de proveedor BBVA fuera de orden o sin identificación.', supplier.line);
    const payment = rows[i++];
    requireField(payment && payment.text.startsWith('3220') && payment.text.slice(17,30) === key, 'Datos de pago BBVA ausentes o de otro proveedor.', payment?.line || supplier.line);
    requireField(supplier.text.slice(79,82) === currency, 'Moneda del proveedor distinta a la cabecera BBVA.', supplier.line);
    const providerAmount = integer(supplier.text.slice(65,79), supplier.line, 'Importe proveedor');
    const docs = []; let sum = 0n;
    while (i < rows.length - 1 && rows[i].text.startsWith('3310')) {
      const row = rows[i++];
      requireField(row.text.slice(17,30) === key, 'Documento asociado a un proveedor distinto.', row.line);
      const doc = bbvaDocument(row, currency);
      sum += doc.value; docs.push({row, ...doc});
    }
    const control = rows[i++];
    requireField(control && control.text.startsWith('3810') && control.text.slice(17,30) === key, 'Control de proveedor BBVA ausente o fuera de orden.', control?.line || supplier.line);
    requireField(docs.length > 0, 'Proveedor BBVA sin documentos.', supplier.line);
    requireField(integer(control.text.slice(30,40), control.line, 'Registros proveedor') === BigInt(docs.length + 3) && integer(control.text.slice(40,48), control.line, 'Documentos proveedor') === BigInt(docs.length), 'Los contadores originales del proveedor no coinciden con sus registros y documentos.', control.line);
    requireField(sum === providerAmount && integer(control.text.slice(48,62), control.line, 'Total proveedor') === sum, 'Los importes del proveedor, documentos y control BBVA no coinciden.', control.line);
    const removedDocs = docs.filter(d => d.remove);
    requireField(removedDocs.length < docs.length, 'El proveedor quedaría sin documentos válidos. Se conserva el archivo para revisión.', supplier.line);
    const context = {provider:display(supplier.text.slice(30,65).trimEnd()), document:key.trimEnd().slice(1)};
    for (const doc of removedDocs) {
      doc.row.remove = true;
      changes.push({line:doc.row.line, field:'documento_nulo', before:display(doc.row.text.trimEnd()), after:'Registro eliminado', ...context, detail:'Importe 0.00 con documento o fechas incompletos/invalidos.'});
    }
    if (removedDocs.length) {
      counter(control,30,10,docs.length + 3 - removedDocs.length,changes,'registros_proveedor',context);
      counter(control,40,8,docs.length - removedDocs.length,changes,'documentos_proveedor',context);
    }
    removed += removedDocs.length; total += sum; providers++;
  }
  const control = rows.at(-1);
  requireField(i === rows.length - 1 && providers > 0, 'Estructura BBVA incompleta.', control.line);
  // In this AX layout 3910 counts all records except 3810, and separately
  // counts suppliers. Removing a document changes only the first counter.
  const recordCount = rows.length - providers;
  requireField(integer(control.text.slice(17,27),control.line,'Registros lote') === BigInt(recordCount) && integer(control.text.slice(27,35),control.line,'Proveedores lote') === BigInt(providers), 'Los contadores generales BBVA no coinciden con la estructura original.', control.line);
  requireField(integer(control.text.slice(35,49),control.line,'Total lote') === total, 'El total general BBVA no coincide con los importes de los proveedores.', control.line);
  if (removed) counter(control,17,10,recordCount - removed,changes,'registros_lote');
  return {removed, totals:{currency,before:decimal(total),after:decimal(total)}};
}

/** A review result always returns the complete original file, never a partial fix. */
export function correctBankFile(input) {
  const original = input instanceof Uint8Array ? input : new Uint8Array(input);
  const base = {bank:null, bytes:original.slice(), status:'review', changes:[], issues:[], removed:0, totals:null};
  try {
    requireField(original.length <= MAX_BANK_FILE_BYTES, 'El archivo supera 5 MiB.', 0);
    requireField(!original.includes(0), 'Codificación UTF-16/UTF-32 o datos binarios no soportados.', 0);
    const hasBom = original[0] === 239 && original[1] === 187 && original[2] === 191;
    const source = byteText(original.subarray(hasBom ? 3 : 0));
    base.bank = source.startsWith('3110') ? 'BBVA' : /^1\d{6}/.test(source) ? 'BCP' : null;
    requireField(base.bank, 'No se reconoce un archivo BCP o BBVA del formato utilizado.', 0);
    const rows = records(source), changes = [];
    const info = base.bank === 'BCP' ? correctBCP(rows,changes) : correctBBVA(rows,changes);
    const result = rows.filter(r=>!r.remove).map(r=>r.text+r.ending).join('');
    return {...base,...info,status:changes.length ? 'corrected' : 'unchanged',changes,bytes:outputBytes((hasBom ? '\xef\xbb\xbf' : '') + result)};
  } catch (error) {
    if (!(error instanceof ReviewError)) throw error;
    return {...base,issues:[{line:error.line,message:error.message}]};
  }
}
