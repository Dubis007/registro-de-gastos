// Genera archivos Excel (.xlsx) en el navegador sin librerías externas.
// Réplica directa de programa/excel.py usando PKZIP (método STORE) y XML en línea.

const BASE_UTC = Date.UTC(1899, 11, 30);
const INVALIDOS = /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffd]/g;
const FECHA_RE = /^\d{4}-\d{2}-\d{2}$/;
const NOMBRE_HOJA_MALO = /[\[\]:*?/\\]/;
const TIPOS_COLUMNA = new Set(['texto', 'moneda', 'numero', 'fecha']);
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const NS_PAQ = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TIPO_DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const ESTILOS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="${NS}">
<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font><font><b/><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="4">
<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>
<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>
</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

const ESTILO_FECHA = 1;
const ESTILO_MONEDA = 2;
const ESTILO_TITULO = 3;

function esc(texto) {
  return String(texto)
    .replace(INVALIDOS, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function columna(i) {
  let letras = '';
  let n = i + 1;
  while (n > 0) {
    const r = (n - 1) % 26;
    n = Math.floor((n - 1) / 26);
    letras = String.fromCharCode(65 + r) + letras;
  }
  return letras;
}

function textoXml(ref, valor, estilo = 0) {
  const v = esc(valor);
  const espacio = v !== v.trim() || v.includes('\n') ? ' xml:space="preserve"' : '';
  const s = estilo ? ` s="${estilo}"` : '';
  return `<c r="${ref}" t="inlineStr"${s}><is><t${espacio}>${v}</t></is></c>`;
}

function serialFecha(valor) {
  if (typeof valor !== 'string' || !FECHA_RE.test(valor)) return null;
  const [y, m, d] = valor.split('-').map(Number);
  const utc = Date.UTC(y, m - 1, d);
  const dt = new Date(utc);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return Math.round((utc - BASE_UTC) / 86400000);
}

function celdaXml(ref, valor, tipo) {
  if (valor === null || valor === undefined || valor === '') return '';
  if (typeof valor === 'boolean') return textoXml(ref, valor ? 'Sí' : 'No');
  if (tipo === 'fecha') {
    const serial = serialFecha(valor);
    if (serial !== null) return `<c r="${ref}" s="${ESTILO_FECHA}"><v>${serial}</v></c>`;
    return textoXml(ref, valor);
  }
  if (typeof valor === 'number' && (tipo === 'moneda' || tipo === 'numero')) {
    if (!Number.isFinite(valor)) return '';
    const estilo = tipo === 'moneda' ? ` s="${ESTILO_MONEDA}"` : '';
    return `<c r="${ref}"${estilo}><v>${valor}</v></c>`;
  }
  return textoXml(ref, valor);
}

function validar(hojas) {
  if (!Array.isArray(hojas) || hojas.length < 1 || hojas.length > 12) {
    throw new Error('La exportación debe tener entre 1 y 12 hojas.');
  }
  const nombres = new Set();
  for (const h of hojas) {
    if (!h || typeof h !== 'object' || Array.isArray(h)) throw new Error('Una hoja no es válida.');
    const nombre = h.nombre;
    if (typeof nombre !== 'string' || nombre.trim().length < 1 || nombre.trim().length > 31
      || NOMBRE_HOJA_MALO.test(nombre) || nombre.trim().startsWith("'")) {
      throw new Error('El nombre de una hoja no es válido.');
    }
    const clave = nombre.trim().toLowerCase();
    if (nombres.has(clave)) throw new Error('Hay dos hojas con el mismo nombre.');
    nombres.add(clave);

    const columnas = h.columnas;
    if (!Array.isArray(columnas) || columnas.length < 1 || columnas.length > 40) {
      throw new Error(`La hoja ${nombre} no tiene columnas válidas.`);
    }
    for (const col of columnas) {
      if (!col || typeof col !== 'object' || typeof col.titulo !== 'string'
        || col.titulo.length > 100 || !TIPOS_COLUMNA.has(col.tipo ?? 'texto')) {
        throw new Error(`Una columna de la hoja ${nombre} no es válida.`);
      }
      const ancho = col.ancho ?? 14;
      if (typeof ancho !== 'number' || !Number.isFinite(ancho) || ancho < 4 || ancho > 100) {
        throw new Error(`Una columna de la hoja ${nombre} no es válida.`);
      }
    }
    const filas = h.filas;
    if (!Array.isArray(filas) || filas.length > 200_000) {
      throw new Error(`La hoja ${nombre} no tiene filas válidas.`);
    }
    for (const fila of filas) {
      if (!Array.isArray(fila) || fila.length > columnas.length) {
        throw new Error(`Una fila de la hoja ${nombre} no es válida.`);
      }
      for (const v of fila) {
        if (v !== null && v !== undefined && !['string', 'number', 'boolean'].includes(typeof v)) {
          throw new Error(`Un dato de la hoja ${nombre} no es válido.`);
        }
        if (typeof v === 'string' && v.length > 32_000) {
          throw new Error(`Un texto de la hoja ${nombre} es demasiado largo.`);
        }
      }
    }
  }
}

function hojaXml(h) {
  const { columnas, filas } = h;
  const partes = [
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="${NS}" xmlns:r="${NS_R}">`,
    '<sheetViews><sheetView workbookViewId="0">'
    + '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
    + '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="15"/>',
    '<cols>',
  ];
  columnas.forEach((col, idx) => {
    partes.push(`<col min="${idx + 1}" max="${idx + 1}" width="${Number(col.ancho ?? 14)}" customWidth="1"/>`);
  });
  partes.push('</cols><sheetData>');
  const titulos = columnas.map((col, i) => textoXml(`${columna(i)}1`, col.titulo, ESTILO_TITULO)).join('');
  partes.push(`<row r="1">${titulos}</row>`);
  const tipos = columnas.map((col) => col.tipo ?? 'texto');
  filas.forEach((fila, idx) => {
    const n = idx + 2;
    const celdas = fila.map((v, i) => celdaXml(`${columna(i)}${n}`, v, tipos[i])).join('');
    partes.push(`<row r="${n}">${celdas}</row>`);
  });
  partes.push('</sheetData></worksheet>');
  return partes.join('');
}

// ------------------------------------------------------------------ PKZIP

const TABLA_CRC = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let j = 0; j < 8; j++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    c = TABLA_CRC[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function fechaDos(ahora = new Date()) {
  const anio = Math.max(1980, ahora.getFullYear()) - 1980;
  const fecha = (anio << 9) | ((ahora.getMonth() + 1) << 5) | ahora.getDate();
  const hora = (ahora.getHours() << 11) | (ahora.getMinutes() << 5) | (ahora.getSeconds() >> 1);
  return { fecha, hora };
}

function empacarZip(entradas) {
  const enc = new TextEncoder();
  const { fecha, hora } = fechaDos();
  const locales = [];
  const centrales = [];
  let offset = 0;

  for (const [nombre, contenido] of entradas) {
    const nomBytes = enc.encode(nombre);
    const dataBytes = enc.encode(contenido);
    const crc = crc32(dataBytes);

    const lh = new Uint8Array(30 + nomBytes.length);
    const lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, hora, true);
    lv.setUint16(12, fecha, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nomBytes.length, true);
    lv.setUint16(28, 0, true);
    lh.set(nomBytes, 30);

    locales.push(lh, dataBytes);

    const ch = new Uint8Array(46 + nomBytes.length);
    const cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, hora, true);
    cv.setUint16(14, fecha, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nomBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    ch.set(nomBytes, 46);

    centrales.push(ch);
    offset += lh.length + dataBytes.length;
  }

  const cdSize = centrales.reduce((s, b) => s + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entradas.length, true);
  ev.setUint16(10, entradas.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const total = offset + cdSize + eocd.length;
  const salida = new Uint8Array(total);
  let pos = 0;
  for (const b of [...locales, ...centrales, eocd]) {
    salida.set(b, pos);
    pos += b.length;
  }
  return salida;
}

export function crearXlsx(hojas) {
  validar(hojas);
  const n = hojas.length;
  const tipos = Array.from({ length: n }, (_, i) => (
    `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" `
    + 'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
  )).join('');

  const contentTypes = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
    + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
    + '<Default Extension="xml" ContentType="application/xml"/>'
    + '<Override PartName="/xl/workbook.xml" '
    + 'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
    + '<Override PartName="/xl/styles.xml" '
    + 'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
    + `${tipos}</Types>`
  );

  const rels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + `<Relationships xmlns="${NS_PAQ}">`
    + `<Relationship Id="rId1" Type="${TIPO_DOC}/officeDocument" Target="xl/workbook.xml"/>`
    + '</Relationships>'
  );

  const hojasXml = hojas
    .map((h, i) => `<sheet name="${esc(h.nombre.trim())}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`)
    .join('');

  const libro = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + `<workbook xmlns="${NS}" xmlns:r="${NS_R}"><bookViews><workbookView/></bookViews>`
    + `<sheets>${hojasXml}</sheets></workbook>`
  );

  const hojasRels = Array.from({ length: n }, (_, i) => (
    `<Relationship Id="rId${i + 1}" Type="${TIPO_DOC}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`
  )).join('');

  const libroRels = (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
    + `<Relationships xmlns="${NS_PAQ}">${hojasRels}`
    + `<Relationship Id="rId${n + 1}" Type="${TIPO_DOC}/styles" Target="styles.xml"/></Relationships>`
  );

  const entradas = [
    ['[Content_Types].xml', contentTypes],
    ['_rels/.rels', rels],
    ['xl/workbook.xml', libro],
    ['xl/_rels/workbook.xml.rels', libroRels],
    ['xl/styles.xml', ESTILOS],
  ];
  hojas.forEach((h, i) => {
    entradas.push([`xl/worksheets/sheet${i + 1}.xml`, hojaXml(h)]);
  });
  return empacarZip(entradas);
}
