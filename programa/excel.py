"""Escribe archivos de Excel (.xlsx) sin librerías externas.

Recibe hojas ya armadas por la pantalla: nombre, columnas y filas.
Los textos van como texto en línea, así que nada se interpreta como fórmula.
"""
from __future__ import annotations

import datetime as dt
import io
import re
import zipfile

_BASE = dt.date(1899, 12, 30)
_INVALIDOS = re.compile('[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff￾￿]')
_FECHA = re.compile(r'^\d{4}-\d{2}-\d{2}$')
_NOMBRE_HOJA_MALO = re.compile(r'[\[\]:*?/\\]')
TIPOS_COLUMNA = ('texto', 'moneda', 'numero', 'fecha')
NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
NS_PAQ = 'http://schemas.openxmlformats.org/package/2006/relationships'
TIPO_DOC = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'

ESTILOS = f"""<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="{NS}">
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
</styleSheet>"""

ESTILO_FECHA, ESTILO_MONEDA, ESTILO_TITULO = 1, 2, 3


def _esc(texto):
    texto = _INVALIDOS.sub('', str(texto))
    return (texto.replace('&', '&amp;').replace('<', '&lt;')
            .replace('>', '&gt;').replace('"', '&quot;'))


def _columna(i):
    letras = ''
    i += 1
    while i:
        i, r = divmod(i - 1, 26)
        letras = chr(65 + r) + letras
    return letras


def _texto(ref, valor, estilo=0):
    valor = _esc(valor)
    espacio = ' xml:space="preserve"' if valor != valor.strip() or '\n' in valor else ''
    s = f' s="{estilo}"' if estilo else ''
    return f'<c r="{ref}" t="inlineStr"{s}><is><t{espacio}>{valor}</t></is></c>'


def _celda(ref, valor, tipo):
    if valor is None or valor == '':
        return ''
    if isinstance(valor, bool):
        return _texto(ref, 'Sí' if valor else 'No')
    if tipo == 'fecha' and isinstance(valor, str) and _FECHA.match(valor):
        try:
            serial = (dt.date.fromisoformat(valor) - _BASE).days
        except ValueError:
            return _texto(ref, valor)
        return f'<c r="{ref}" s="{ESTILO_FECHA}"><v>{serial}</v></c>'
    if isinstance(valor, (int, float)) and tipo in ('moneda', 'numero'):
        if isinstance(valor, float) and valor != valor:  # NaN
            return ''
        estilo = f' s="{ESTILO_MONEDA}"' if tipo == 'moneda' else ''
        numero = int(valor) if float(valor).is_integer() else valor
        return f'<c r="{ref}"{estilo}><v>{numero}</v></c>'
    return _texto(ref, valor)


def validar(hojas):
    """Revisa la forma de los datos; lanza ValueError con un mensaje en español."""
    if not isinstance(hojas, list) or not 1 <= len(hojas) <= 12:
        raise ValueError('La exportación debe tener entre 1 y 12 hojas.')
    nombres = set()
    for h in hojas:
        if not isinstance(h, dict):
            raise ValueError('Una hoja no es válida.')
        nombre = h.get('nombre')
        if (not isinstance(nombre, str) or not 1 <= len(nombre.strip()) <= 31
                or _NOMBRE_HOJA_MALO.search(nombre) or nombre.strip().startswith("'")):
            raise ValueError('El nombre de una hoja no es válido.')
        if nombre.strip().lower() in nombres:
            raise ValueError('Hay dos hojas con el mismo nombre.')
        nombres.add(nombre.strip().lower())
        columnas = h.get('columnas')
        if not isinstance(columnas, list) or not 1 <= len(columnas) <= 40:
            raise ValueError(f'La hoja {nombre} no tiene columnas válidas.')
        for col in columnas:
            if (not isinstance(col, dict) or not isinstance(col.get('titulo'), str)
                    or len(col['titulo']) > 100 or col.get('tipo', 'texto') not in TIPOS_COLUMNA):
                raise ValueError(f'Una columna de la hoja {nombre} no es válida.')
            ancho = col.get('ancho', 14)
            if isinstance(ancho, bool) or not isinstance(ancho, (int, float)) or not 4 <= ancho <= 100:
                raise ValueError(f'Una columna de la hoja {nombre} no es válida.')
        filas = h.get('filas')
        if not isinstance(filas, list) or len(filas) > 200_000:
            raise ValueError(f'La hoja {nombre} no tiene filas válidas.')
        for fila in filas:
            if not isinstance(fila, list) or len(fila) > len(columnas):
                raise ValueError(f'Una fila de la hoja {nombre} no es válida.')
            for v in fila:
                if v is not None and not isinstance(v, (str, int, float, bool)):
                    raise ValueError(f'Un dato de la hoja {nombre} no es válido.')
                if isinstance(v, str) and len(v) > 32_000:
                    raise ValueError(f'Un texto de la hoja {nombre} es demasiado largo.')


def _hoja(h):
    columnas = h['columnas']
    partes = [
        f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="{NS}" xmlns:r="{NS_R}">',
        '<sheetViews><sheetView workbookViewId="0">'
        '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>'
        '<selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>',
        '<sheetFormatPr defaultRowHeight="15"/>',
        '<cols>',
    ]
    for i, col in enumerate(columnas, 1):
        partes.append(f'<col min="{i}" max="{i}" width="{float(col.get("ancho", 14)):g}" customWidth="1"/>')
    partes.append('</cols><sheetData>')
    titulos = ''.join(_texto(f'{_columna(i)}1', col['titulo'], ESTILO_TITULO) for i, col in enumerate(columnas))
    partes.append(f'<row r="1">{titulos}</row>')
    tipos = [col.get('tipo', 'texto') for col in columnas]
    for n, fila in enumerate(h['filas'], 2):
        celdas = ''.join(_celda(f'{_columna(i)}{n}', v, tipos[i]) for i, v in enumerate(fila))
        partes.append(f'<row r="{n}">{celdas}</row>')
    partes.append('</sheetData></worksheet>')
    return ''.join(partes)


def crear_xlsx(hojas):
    validar(hojas)
    n = len(hojas)
    tipos = ''.join(
        f'<Override PartName="/xl/worksheets/sheet{i}.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        for i in range(1, n + 1))
    content_types = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        '<Default Extension="xml" ContentType="application/xml"/>'
        '<Override PartName="/xl/workbook.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        '<Override PartName="/xl/styles.xml" '
        'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
        f'{tipos}</Types>')
    rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<Relationships xmlns="{NS_PAQ}">'
        f'<Relationship Id="rId1" Type="{TIPO_DOC}/officeDocument" Target="xl/workbook.xml"/>'
        '</Relationships>')
    hojas_xml = ''.join(
        f'<sheet name="{_esc(h["nombre"].strip())}" sheetId="{i}" r:id="rId{i}"/>'
        for i, h in enumerate(hojas, 1))
    libro = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<workbook xmlns="{NS}" xmlns:r="{NS_R}"><bookViews><workbookView/></bookViews>'
        f'<sheets>{hojas_xml}</sheets></workbook>')
    libro_rels = ''.join(
        f'<Relationship Id="rId{i}" Type="{TIPO_DOC}/worksheet" Target="worksheets/sheet{i}.xml"/>'
        for i in range(1, n + 1))
    libro_rels = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        f'<Relationships xmlns="{NS_PAQ}">{libro_rels}'
        f'<Relationship Id="rId{n + 1}" Type="{TIPO_DOC}/styles" Target="styles.xml"/></Relationships>')

    salida = io.BytesIO()
    with zipfile.ZipFile(salida, 'w', zipfile.ZIP_DEFLATED) as z:
        z.writestr('[Content_Types].xml', content_types)
        z.writestr('_rels/.rels', rels)
        z.writestr('xl/workbook.xml', libro)
        z.writestr('xl/_rels/workbook.xml.rels', libro_rels)
        z.writestr('xl/styles.xml', ESTILOS)
        for i, h in enumerate(hojas, 1):
            z.writestr(f'xl/worksheets/sheet{i}.xml', _hoja(h))
    return salida.getvalue()
