// Pruebas de almacenamiento local PWA (almacen.js), Excel en navegador (xlsx.js) y sw.js.
// Ejecutar desde la carpeta programa:  node --test pruebas/pwa.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { Almacen, ErrorLocal, APP } from '../web/almacen.js';
import { crearXlsx } from '../web/xlsx.js';

const DIR_PRUEBAS = path.dirname(fileURLToPath(import.meta.url));
const DIR_WEB = path.resolve(DIR_PRUEBAS, '../web');

function crearMemoria() {
  let estado = null;
  return {
    async cargar() { return estado ? structuredClone(estado) : null; },
    async guardar(v) { estado = structuredClone(v); },
  };
}

test('almacen PWA siembra datos genéricos vacíos y mantiene validaciones', async () => {
  const alm = new Almacen(crearMemoria(), () => '2026-12-21');
  const d = await alm.atender('GET', 'datos');
  assert.deepEqual(d.cuentas.map((c) => c.nombre), [
    'Cuenta bancaria', 'Billetera digital', 'Efectivo', 'Tarjeta de crédito', 'Inversión',
  ]);
  assert.equal(d.movimientos.length, 0);
  assert.equal(d.personas.length, 0);
  assert.equal(d.fijos.length, 0);

  const banco = d.cuentas.find((c) => c.nombre === 'Cuenta bancaria').id;
  const tarjeta = d.cuentas.find((c) => c.nombre === 'Tarjeta de crédito').id;
  const comida = d.categorias.find((c) => c.nombre === 'Alimentación' && c.tipo === 'gasto').id;

  const r1 = await alm.atender('POST', 'movimientos', {
    tipo: 'gasto', fecha: '2026-12-21', monto: 25000, cuenta_id: banco, categoria_id: comida, detalle: 'Almuerzo',
  });
  assert.equal(r1.datos.movimientos.length, 1);

  await assert.rejects(
    () => alm.atender('POST', 'movimientos', {
      tipo: 'gasto', fecha: '2026-02-30', monto: 1000, cuenta_id: banco, categoria_id: comida, detalle: 'Mal',
    }),
    (e) => e instanceof ErrorLocal && e.campo === 'fecha',
  );

  // Cuotas en tarjeta válida y rechazada en cuenta bancaria.
  await assert.rejects(
    () => alm.atender('POST', 'movimientos', {
      tipo: 'gasto', fecha: '2026-12-21', monto: 60000, cuenta_id: banco, categoria_id: comida, detalle: 'Mal', cuotas: 3,
    }),
    (e) => e instanceof ErrorLocal && e.campo === 'cuotas',
  );
  const r2 = await alm.atender('POST', 'movimientos', {
    tipo: 'gasto', fecha: '2026-12-21', monto: 60000, cuenta_id: tarjeta, categoria_id: comida, detalle: 'Zapatos', cuotas: 3,
  });
  assert.equal(r2.datos.movimientos.length, 2);
});

test('almacen PWA garantiza lote todo-o-nada e importar/exportar JSON', async () => {
  const alm = new Almacen(crearMemoria(), () => '2026-12-21');
  const d = await alm.atender('GET', 'datos');
  const banco = d.cuentas[0].id;
  const comida = d.categorias.find((c) => c.nombre === 'Alimentación').id;

  await assert.rejects(
    () => alm.atender('POST', 'lote', {
      operaciones: [
        { op: 'crear_movimiento', datos: { tipo: 'gasto', fecha: '2026-12-21', monto: 10000, cuenta_id: banco, categoria_id: comida, detalle: 'Uno' } },
        { op: 'crear_movimiento', datos: { tipo: 'gasto', fecha: '2026-12-21', monto: 10000, cuenta_id: banco, categoria_id: null, detalle: 'Falla' } },
      ],
    }),
    ErrorLocal,
  );
  assert.equal((await alm.atender('GET', 'datos')).movimientos.length, 0);

  const ok = await alm.atender('POST', 'lote', {
    operaciones: [
      { op: 'crear_movimiento', datos: { tipo: 'presto', fecha: '2026-12-21', monto: 50000, cuenta_id: banco, persona_nombre: 'Ana', detalle: 'Préstamo' } },
      { op: 'guardar_cierre', datos: { fecha: '2026-12-21', cuenta_id: banco, saldo_real: 100000 } },
    ],
  });
  assert.equal(ok.ids.length, 2);
  assert.equal(ok.datos.personas.length, 1);

  const copia = { formato: APP, version: 1, exportado: '2026-12-21T12:00:00Z', datos: ok.datos };
  await alm.atender('DELETE', `movimientos/${ok.ids[0]}`);
  assert.equal((await alm.atender('GET', 'datos')).movimientos.length, 0);

  // Copia rota no borra los datos ni el estado previo.
  const rota = structuredClone(copia);
  rota.datos.movimientos[0].cuenta_id = 99999;
  await assert.rejects(() => alm.atender('POST', 'importar', rota), ErrorLocal);
  assert.equal((await alm.atender('GET', 'datos')).cierres.length, 1);

  const restaurado = await alm.atender('POST', 'importar', copia);
  assert.equal(restaurado.datos.movimientos.length, 1);
  assert.equal(restaurado.datos.personas[0].nombre, 'Ana');
});

test('almacen PWA permite gestionar tipos de cuenta y migra estados v1', async () => {
  // Simula un teléfono que ya tenía datos en versión 1 (sin tipos_cuenta ni tipo_id).
  let guardadoV1 = {
    versionEsquema: 1,
    sigId: { cuentas: 2, categorias: 1, subcategorias: 1, personas: 1, fijos: 1, movimientos: 1, cierres: 1, extractos: 1 },
    datos: {
      cuentas: [{ id: 1, nombre: 'Mi cuenta', tipo: 'banco', inicio: '2026-12-01', saldo_inicial: 10000, cupo: null, dia_corte: null, dia_pago: null, nota: '', orden: 1, archivada: false }],
      categorias: [{ id: 1, nombre: 'Otros', tipo: 'gasto', clave: 'otros', orden: 1, archivada: false }],
      subcategorias: [], personas: [], fijos: [], movimientos: [], cierres: [], extractos: [],
      config: { tope_gasto: null, meta_ahorro: null, apariencia: null },
    },
  };
  const persistencia = {
    async cargar() { return structuredClone(guardadoV1); },
    async guardar(v) { guardadoV1 = structuredClone(v); },
  };
  const alm = new Almacen(persistencia, () => '2026-12-28');
  const d0 = await alm.atender('GET', 'datos');
  assert.equal(d0.tipos_cuenta.length, 5);
  assert.ok(d0.tipos_cuenta.some((t) => t.nombre === 'Ahorros' && t.base === 'banco'));
  assert.ok(d0.cuentas[0].tipo_id != null);
  assert.equal(d0.cuentas[0].corte_incluye_dia, false);

  // Tarjeta guarda corte_incluye_dia y sobrevive a respaldo JSON.
  const credTipo = d0.tipos_cuenta.find((t) => t.base === 'credito').id;
  const rTar = await alm.atender('POST', 'cuentas', {
    nombre: 'Tarjeta prueba', tipo_id: credTipo, inicio: '2026-12-28', dia_corte: 25, dia_pago: 14, corte_incluye_dia: true,
  });
  const tar = rTar.datos.cuentas.find((c) => c.id === rTar.id);
  assert.equal(tar.corte_incluye_dia, true);
  const copiaTar = { formato: APP, version: 1, exportado: '2026-12-28T12:00:00Z', datos: rTar.datos };
  const restTar = await alm.atender('POST', 'importar', copiaTar);
  assert.equal(restTar.datos.cuentas.find((c) => c.id === rTar.id).corte_incluye_dia, true);
  await alm.atender('DELETE', `cuentas/${rTar.id}`);

  // Crear, renombrar, usar en cuenta y borrar tipo personalizado.
  const rTipo = await alm.atender('POST', 'tipos_cuenta', { nombre: 'CDT', base: 'inversion' });
  const cdtId = rTipo.id;
  await assert.rejects(
    () => alm.atender('POST', 'tipos_cuenta', { nombre: 'cdt', base: 'inversion' }),
    (e) => e instanceof ErrorLocal && e.estado === 409,
  );
  const rCuenta = await alm.atender('POST', 'cuentas', { nombre: 'CDT 90 días', tipo_id: cdtId, inicio: '2026-12-28' });
  const cdtCuenta = rCuenta.datos.cuentas.find((c) => c.id === rCuenta.id);
  assert.equal(cdtCuenta.tipo, 'inversion');
  assert.equal(cdtCuenta.tipo_id, cdtId);

  // En uso: se puede renombrar, no cambiar comportamiento ni borrar.
  await alm.atender('PUT', `tipos_cuenta/${cdtId}`, { nombre: 'CDT / Plazo fijo' });
  await assert.rejects(() => alm.atender('PUT', `tipos_cuenta/${cdtId}`, { base: 'banco' }), (e) => e instanceof ErrorLocal && e.campo === 'base');
  await assert.rejects(() => alm.atender('DELETE', `tipos_cuenta/${cdtId}`), (e) => e instanceof ErrorLocal && e.estado === 409);

  // Al cambiar la cuenta a Inversión, el tipo libre ya se puede borrar.
  const invId = d0.tipos_cuenta.find((t) => t.nombre === 'Inversión').id;
  await alm.atender('PUT', `cuentas/${rCuenta.id}`, { tipo_id: invId });
  await alm.atender('DELETE', `tipos_cuenta/${cdtId}`);
  const dFinal = await alm.atender('GET', 'datos');
  assert.ok(!dFinal.tipos_cuenta.some((t) => t.id === cdtId));
});

test('almacen PWA guarda, valida y restaura preferencias de Inicio', async () => {
  const alm = new Almacen(crearMemoria(), () => '2026-12-31');
  const pref = {
    enfoque: 'inversiones',
    tarjetas: ['invertido', 'disponible'],
    secciones: ['saldos'],
    profundidad_gastos: 'oculto',
    profundidad_ingresos: 'profundo',
    profundidad_inversiones: 'profundo',
  };
  const r = await alm.atender('PUT', 'config', { inicio: pref });
  assert.deepEqual(r.datos.config.inicio, pref);
  await assert.rejects(() => alm.atender('PUT', 'config', { inicio: { enfoque: 'malo' } }), ErrorLocal);
  await assert.rejects(() => alm.atender('PUT', 'config', { inicio: { tarjetas: ['no_existe'] } }), ErrorLocal);

  // Sobrevive a exportación/importación JSON.
  const copia = { formato: APP, version: 1, exportado: '2026-12-31T17:00:00Z', datos: r.datos };
  await alm.atender('PUT', 'config', { inicio: null });
  assert.equal((await alm.atender('GET', 'datos')).config.inicio, null);
  const rest = await alm.atender('POST', 'importar', copia);
  assert.deepEqual(rest.datos.config.inicio, pref);

  const rAp = await alm.atender('PUT', 'config', { apariencia: { tema: 'oscuro', claridad: 0.3, intensidad: 0.8 } });
  assert.deepEqual(rAp.datos.config.apariencia, { claridad: 0.3, intensidad: 0.8, tema: 'oscuro' });
  await assert.rejects(
    () => alm.atender('PUT', 'config', { apariencia: { tema: 'sepia', claridad: 0.5, intensidad: 0.5 } }),
    ErrorLocal,
  );
});

test('xlsx.js genera un archivo Excel válido y seguro contra inyección de fórmulas', () => {
  const bytes = crearXlsx([{
    nombre: 'Movimientos',
    columnas: [
      { titulo: 'Fecha', tipo: 'fecha', ancho: 12 },
      { titulo: 'Detalle', tipo: 'texto', ancho: 30 },
      { titulo: 'Monto', tipo: 'moneda', ancho: 14 },
    ],
    filas: [
      ['2026-12-21', '=HYPERLINK("http://evil.example")', 15000],
      ['2026-12-20', 'Café & "pan" <tinto>', 2500],
    ],
  }]);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes[0], 0x50); // 'P'
  assert.equal(bytes[1], 0x4b); // 'K'

  // Verifica con zipfile y ElementTree de Python que el ZIP/XML es 100 % válido.
  const py = `
import io, sys, zipfile
from xml.etree import ElementTree
data = sys.stdin.buffer.read()
with zipfile.ZipFile(io.BytesIO(data)) as z:
    assert z.testzip() is None
    names = set(z.namelist())
    assert {'[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'} <= names
    for n in names:
        ElementTree.fromstring(z.read(n))
    sheet = z.read('xl/worksheets/sheet1.xml').decode('utf-8')
    assert '<f>' not in sheet
    assert 'Caf' in sheet and '&amp;' in sheet and '&lt;tinto&gt;' in sheet
print('ZIP_OK')
`;
  const out = execFileSync('python', ['-c', py], { input: Buffer.from(bytes), encoding: 'utf8' });
  assert.equal(out.trim(), 'ZIP_OK');
});

test('sw.js incluye todos los archivos estáticos de web/ en su caché offline', () => {
  const swText = fs.readFileSync(path.join(DIR_WEB, 'sw.js'), 'utf8');
  const bloque = swText.match(/const ARCHIVOS = \[([\s\S]*?)\];/);
  assert.ok(bloque, 'sw.js debe definir ARCHIVOS');
  const cacheados = new Set([...bloque[1].matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]));

  const disco = [];
  function caminar(dir, prefijo = '') {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const rel = prefijo ? `${prefijo}/${ent.name}` : ent.name;
      if (ent.isDirectory()) caminar(path.join(dir, ent.name), rel);
      else if (ent.name !== 'sw.js') disco.push(rel);
    }
  }
  caminar(DIR_WEB);

  for (const archivo of disco) {
    assert.ok(cacheados.has(archivo), `Falta ./${archivo} en ARCHIVOS de sw.js`);
  }
});
