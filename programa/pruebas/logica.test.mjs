// Pruebas de web/logica.js. Ejecutar desde la carpeta programa:  node --test pruebas/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../web/logica.js';

function base() {
  return {
    cuentas: [
      { id: 1, nombre: 'Cuenta bancaria', tipo: 'banco', inicio: '2026-12-04', saldo_inicial: 1000000, archivada: false },
      { id: 2, nombre: 'Efectivo', tipo: 'efectivo', inicio: '2026-12-04', saldo_inicial: 0, archivada: false },
      { id: 3, nombre: 'Billetera digital', tipo: 'banco', inicio: '2026-12-18', saldo_inicial: null, archivada: false },
      { id: 4, nombre: 'Tarjeta de crédito', tipo: 'credito', inicio: '2026-12-18', saldo_inicial: -50000, cupo: 500000, dia_corte: 25, dia_pago: 14, archivada: false },
      { id: 5, nombre: 'Inversión', tipo: 'inversion', inicio: '2026-12-04', saldo_inicial: 400000, archivada: false },
    ],
    personas: [{ id: 1, nombre: 'Persona A' }, { id: 2, nombre: 'Persona B' }],
    movimientos: [],
    cierres: [],
    extractos: [],
    fijos: [],
  };
}
let sig = 1;
function mov(d, x) {
  const m = { id: sig++, cuotas: 1, partes: [], revisar: false, detalle: 'x', comentario: '', fijo_id: null,
    cuenta_id: null, destino_id: null, persona_id: null, categoria_id: null, subcategoria_id: null, ...x };
  d.movimientos.push(m);
  d.movimientos.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.id - b.id);
  return m;
}

test('efectos de cada tipo de movimiento', () => {
  const e = (x) => L.efectos({ monto: 1000, cuenta_id: 1, destino_id: 2, persona_id: 7, partes: [], ...x });
  assert.deepEqual(e({ tipo: 'gasto' }), { cuentas: [[1, -1000]], personas: [], gasto: 1000, ingreso: 0 });
  assert.deepEqual(e({ tipo: 'ingreso' }), { cuentas: [[1, 1000]], personas: [], gasto: 0, ingreso: 1000 });
  assert.deepEqual(e({ tipo: 'transferencia' }).cuentas, [[1, -1000], [2, 1000]]);
  for (const t of ['presto', 'encargo', 'pago_deuda']) {
    assert.deepEqual(e({ tipo: t }), { cuentas: [[1, -1000]], personas: [[7, 1000]], gasto: 0, ingreso: 0 }, t);
  }
  for (const t of ['cobro', 'me_presto']) {
    assert.deepEqual(e({ tipo: t }), { cuentas: [[1, 1000]], personas: [[7, -1000]], gasto: 0, ingreso: 0 }, t);
  }
  assert.deepEqual(e({ tipo: 'pagado_por' }), { cuentas: [], personas: [[7, -1000]], gasto: 1000, ingreso: 0 });
  assert.deepEqual(e({ tipo: 'deuda_me_debe' }), { cuentas: [], personas: [[7, 1000]], gasto: 0, ingreso: 0 });
  assert.deepEqual(e({ tipo: 'deuda_le_debo' }), { cuentas: [], personas: [[7, -1000]], gasto: 0, ingreso: 0 });
  assert.deepEqual(e({ tipo: 'perdono' }), { cuentas: [], personas: [[7, -1000]], gasto: 1000, ingreso: 0 });
  assert.deepEqual(e({ tipo: 'me_perdonan' }), { cuentas: [], personas: [[7, 1000]], gasto: 0, ingreso: 1000 });
  const compartido = e({ tipo: 'gasto', partes: [{ persona_id: 8, monto: 300 }, { persona_id: 9, monto: 200 }] });
  assert.deepEqual(compartido, { cuentas: [[1, -1000]], personas: [[8, 300], [9, 200]], gasto: 500, ingreso: 0 });
});

test('saldos de cuentas respetan la fecha de inicio de cada cuenta', () => {
  const d = base();
  mov(d, { fecha: '2026-12-05', tipo: 'gasto', monto: 2200, cuenta_id: 1 });
  mov(d, { fecha: '2026-12-10', tipo: 'transferencia', monto: 200000, cuenta_id: 3, destino_id: 1 });
  mov(d, { fecha: '2026-12-18', tipo: 'ingreso', monto: 5000, cuenta_id: 3 });
  mov(d, { fecha: '2026-12-10', tipo: 'transferencia', monto: 500000, cuenta_id: 1, destino_id: 5 });
  const s = L.saldosCuentas(d, '2026-12-18');
  assert.equal(s.get(1), 1000000 - 2200 + 200000 - 500000);
  assert.equal(s.get(3), 5000, 'Billetera digital no cuenta lo anterior a su inicio');
  assert.equal(s.get(5), 900000);
  assert.equal(L.saldosCuentas(d, '2026-12-09').get(1), 1000000 - 2200);
  const serie = L.serieSaldos(d, '2026-12-04', '2026-12-18');
  for (const [fecha, saldos] of serie) {
    assert.deepEqual([...saldos], [...L.saldosCuentas(d, fecha)], fecha);
  }
  const t = L.totales(d, '2026-12-18');
  assert.equal(t.disponible, s.get(1) + s.get(2) + s.get(3));
  assert.equal(t.invertido, 900000);
  assert.equal(t.deudaTarjetas, 50000);
});

test('saldos e historial de personas, con gasto compartido', () => {
  const d = base();
  mov(d, { fecha: '2026-12-05', tipo: 'me_presto', monto: 20000, cuenta_id: 2, persona_id: 2 });
  mov(d, { fecha: '2026-12-08', tipo: 'encargo', monto: 40000, cuenta_id: 1, persona_id: 2 });
  mov(d, { fecha: '2026-12-08', tipo: 'gasto', monto: 64700, cuenta_id: 1, partes: [{ persona_id: 1, monto: 27000 }] });
  mov(d, { fecha: '2026-12-08', tipo: 'cobro', monto: 27000, cuenta_id: 2, persona_id: 1 });
  const s = L.saldosPersonas(d);
  assert.equal(s.get(2), 20000, 'Persona B le debe 20.000');
  assert.equal(s.get(1), 0, 'Persona A quedó a paz y salvo');
  const h = L.historialPersona(d, 2);
  assert.deepEqual(h.map((x) => [x.delta, x.saldo]), [[-20000, -20000], [40000, 20000]]);
  const r = L.resumenPersonas(d);
  assert.equal(r.meDeben, 20000);
  assert.equal(r.debo, 0);
});

test('resumen del mes: gastos, ingresos, categorías y días', () => {
  const d = base();
  mov(d, { fecha: '2026-12-08', tipo: 'gasto', monto: 64700, cuenta_id: 1, categoria_id: 1, subcategoria_id: 11, partes: [{ persona_id: 1, monto: 27000 }] });
  mov(d, { fecha: '2026-12-09', tipo: 'gasto', monto: 5000, cuenta_id: 2, categoria_id: 2 });
  mov(d, { fecha: '2026-12-09', tipo: 'pagado_por', monto: 3000, persona_id: 1, categoria_id: 1 });
  mov(d, { fecha: '2026-12-14', tipo: 'ingreso', monto: 500000, cuenta_id: 1, categoria_id: 20 });
  mov(d, { fecha: '2026-12-10', tipo: 'transferencia', monto: 500000, cuenta_id: 1, destino_id: 5 });
  mov(d, { fecha: '2026-11-30', tipo: 'gasto', monto: 999, cuenta_id: 1, categoria_id: 1 });
  const r = L.resumenMes(d, '2026-12');
  assert.equal(r.gastos, 37700 + 5000 + 3000);
  assert.equal(r.ingresos, 500000);
  assert.equal(r.ahorro, 500000 - 45700);
  assert.deepEqual(r.porCategoria.map((c) => [c.categoria_id, c.total]), [[1, 40700], [2, 5000]]);
  assert.equal(r.porDia.length, 31);
  assert.equal(r.porDia[7].total, 37700);
  assert.equal(r.porDia[8].total, 8000);
  assert.equal(r.nGastos, 3);
  assert.equal(r.nIngresos, 1);
  assert.equal(r.mayorGasto.monto, 37700);
  assert.equal(r.mayorIngreso.monto, 500000);
  assert.deepEqual(r.ingresosPorCategoria, [{ categoria_id: 20, total: 500000, n: 1 }]);
  assert.equal(r.ingresosPorDia[13].total, 500000);
  assert.deepEqual(r.gastosPorCuenta, [{ cuenta_id: 1, total: 37700, n: 1 }, { cuenta_id: 2, total: 5000, n: 1 }, { cuenta_id: null, total: 3000, n: 1 }]);
  assert.deepEqual(r.ingresosPorCuenta, [{ cuenta_id: 1, total: 500000, n: 1 }]);
  assert.deepEqual(L.mesesConMovimientos(d, '2026-12-18'), ['2026-12', '2026-11']);

  const inv = L.resumenInversiones(d, '2026-12', '2026-12-18');
  assert.equal(inv.total, 900000);
  assert.equal(inv.aportesMes, 500000);
  assert.equal(inv.retirosMes, 0);
  assert.equal(inv.netoMes, 500000);
  assert.equal(inv.movimientos.length, 1);
});

test('montos: leer y mostrar', () => {
  assert.equal(L.parsearMonto('64.700'), 64700);
  assert.equal(L.parsearMonto('$ 1.050.000,00'), 1050000);
  assert.equal(L.parsearMonto('1050000'), 1050000);
  assert.equal(L.parsearMonto('36358'), 36358);
  assert.equal(L.parsearMonto('1.234,60'), 1235);
  assert.equal(L.parsearMonto('1,050,000'), 1050000);
  assert.equal(L.parsearMonto(''), null);
  assert.equal(L.parsearMonto('abc'), null);
  assert.equal(L.parsearMonto('-5.000', { negativo: true }), -5000);
  assert.equal(L.parsearMonto('-5.000'), 5000);
  assert.equal(L.pesos(1050000), '$1.050.000');
  assert.equal(L.pesos(-64700), '−$64.700');
  assert.equal(L.pesos(110000, { signo: true }), '+$110.000');
  assert.equal(L.pesos(0, { signo: true }), '$0');
  assert.equal(L.pesosCorto(50000), '$50 mil');
  assert.equal(L.pesosCorto(2500), '$2,5 mil');
  assert.equal(L.pesosCorto(1500000), '$1,5 M');
  assert.equal(L.pesosCorto(800), '$800');
});

test('fechas', () => {
  assert.equal(L.sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(L.sumarDias('2026-03-01', -1), '2026-02-28');
  assert.equal(L.diasEntre('2026-12-18', '2027-01-14'), 27);
  assert.equal(L.fechaLarga('2026-12-18'), 'viernes 18 de diciembre');
  assert.equal(L.fechaCorta('2026-12-08'), '8 dic');
  assert.equal(L.nombreMes('2026-12'), 'diciembre de 2026');
  assert.equal(L.sumarMeses('2026-12', 1), '2027-01');
  assert.equal(L.sumarMeses('2026-01', -1), '2025-12');
  assert.equal(L.fechaRelativa('2026-12-17', '2026-12-18'), 'ayer');
  assert.equal(L.diasDelMes('2027-02').length, 28);
  assert.equal(L.fechaCon(2026, 13, 31), '2027-01-31');
  assert.equal(L.fechaCon(2027, 2, 31), '2027-02-28');
});

test('cortes y fechas de pago de la tarjeta', () => {
  // Por defecto (incluyeDia = false): el día de corte abre el nuevo ciclo (ej. 25 → 25 al 24).
  assert.equal(L.cortePara('2026-12-18', 25), '2026-12-25');
  assert.equal(L.cortePara('2026-12-24', 25), '2026-12-25');
  assert.equal(L.cortePara('2026-12-25', 25), '2027-01-25');
  assert.equal(L.cortePara('2026-12-26', 25), '2027-01-25');
  assert.equal(L.cortePara('2027-02-27', 31), '2027-02-28');
  assert.equal(L.cortePara('2027-02-28', 31), '2027-03-31');
  assert.equal(L.cortePara('2028-03-01', 30), '2028-03-30');
  assert.deepEqual(L.rangoCiclo('2027-01-25', 25), { desde: '2026-12-25', hasta: '2027-01-24' });
  assert.deepEqual(L.rangoCiclo('2027-02-28', 31), { desde: '2027-01-31', hasta: '2027-02-27' });

  // Con incluyeDia = true: el día de corte cierra el ciclo actual (ej. 25 → 26 al 25).
  assert.equal(L.cortePara('2026-12-25', 25, true), '2026-12-25');
  assert.equal(L.cortePara('2026-12-26', 25, true), '2027-01-25');
  assert.deepEqual(L.rangoCiclo('2027-01-25', 25, true), { desde: '2026-12-26', hasta: '2027-01-25' });

  assert.equal(L.corteAnterior('2027-01-25', 25), '2026-12-25');
  assert.equal(L.corteSiguiente('2027-01-31', 31), '2027-02-28');
  assert.equal(L.fechaPago('2026-12-25', 14), '2027-01-14');
  assert.equal(L.fechaPago('2026-12-05', 20), '2026-12-20');
  assert.equal(L.fechaPago('2026-12-28', 30), '2027-01-30');
  assert.equal(L.fechaPago('2026-12-20', 26), '2027-01-26');
  assert.equal(L.fechaPago('2026-12-20', 27), '2026-12-27');
  assert.equal(L.fechaPago('2027-01-31', 30), '2027-02-28');
  assert.equal(L.mesesEntre('2026-12-25', '2027-03-25'), 3);
});

test('estado de la tarjeta: factura, cuotas, pagos, vencido y extracto', () => {
  const d = base();
  const tarjeta = d.cuentas[3];
  mov(d, { fecha: '2026-12-20', tipo: 'gasto', monto: 30000, cuenta_id: 4 });
  mov(d, { fecha: '2026-12-22', tipo: 'gasto', monto: 90000, cuenta_id: 4, cuotas: 3 });

  let e = L.estadoTarjeta(d, tarjeta, '2026-12-23');
  assert.equal(e.deuda, 170000);
  assert.equal(e.disponible, 330000);
  assert.equal(e.proximo.corte, '2026-12-25');
  assert.equal(e.proximo.desde, '2026-11-25');
  assert.equal(e.proximo.hasta, '2026-12-24');
  assert.equal(e.proximo.pago, '2027-01-14');
  assert.equal(e.proximo.pendiente, 50000 + 30000 + 30000);
  assert.equal(e.proximo.cerrada, false);
  assert.equal(e.vencido, 0);
  assert.equal(e.cuotas.length, 1);
  assert.deepEqual([e.cuotas[0].facturadas, e.cuotas[0].valorCuota, e.cuotas[0].porFacturar], [1, 30000, 60000]);
  assert.equal(e.periodo.length, 2);

  // Una compra hecha el mismo 25 dic abre el nuevo ciclo (25 dic – 24 ene), no entra en el corte del 25 dic.
  mov(d, { fecha: '2026-12-25', tipo: 'gasto', monto: 12000, cuenta_id: 4 });
  mov(d, { fecha: '2026-12-28', tipo: 'transferencia', monto: 20000, cuenta_id: 1, destino_id: 4 });
  e = L.estadoTarjeta(d, tarjeta, '2026-12-28');
  assert.equal(e.proximo.corte, '2026-12-25');
  assert.equal(e.proximo.pago, '2027-01-14');
  assert.equal(e.proximo.cerrada, true);
  assert.equal(e.proximo.pendiente, 90000);
  assert.equal(e.anterior.calculado, 110000);
  assert.equal(e.anterior.pagosDespues, 20000);
  assert.equal(e.abierta.desde, '2026-12-25');
  assert.equal(e.abierta.hasta, '2027-01-24');
  assert.equal(e.deuda, 162000);
  assert.equal(e.cuotas[0].facturadas, 2, 'en la factura abierta de enero ya va la segunda cuota');
  assert.equal(e.periodo.length, 2, 'el periodo 25 dic – 24 ene incluye la compra del 25 dic y el pago del 28 dic');

  // Si la tarjeta se configura con corte_incluye_dia = true (ciclo 26 al 25), la compra del 25 dic sí entra al corte del 25 dic.
  const eIncluye = L.estadoTarjeta(d, { ...tarjeta, corte_incluye_dia: true }, '2026-12-28');
  assert.equal(eIncluye.anterior.calculado, 122000);
  assert.equal(eIncluye.abierta.desde, '2026-12-26');
  assert.equal(eIncluye.abierta.hasta, '2027-01-25');
  assert.equal(eIncluye.periodo.length, 1);

  e = L.estadoTarjeta(d, tarjeta, '2027-01-20');
  assert.equal(e.vencido, 90000);
  assert.equal(e.proximo.corte, '2027-01-25');
  assert.equal(e.proximo.pendiente, 50000 + 30000 + 60000 + 12000 - 20000);

  // Extracto manual y caso donde los pagos posteriores cubren la factura antes del vencimiento.
  d.extractos.push({ id: 1, cuenta_id: 4, corte: '2026-12-25', valor: 112000 });
  e = L.estadoTarjeta(d, tarjeta, '2026-12-28');
  assert.equal(e.proximo.pendiente, 112000 - 20000);
  assert.equal(e.anterior.calculado, 110000);
  assert.equal(e.anteriorPagada, false);

  d.extractos[0].valor = 15000;
  e = L.estadoTarjeta(d, tarjeta, '2027-01-01');
  assert.equal(e.enVentanaPago, true);
  assert.equal(e.anterior.pagada, true);
  assert.equal(e.anteriorPagada, true);
  assert.equal(e.anterior.pendiente, 0);
  assert.equal(e.proximo.corte, '2027-01-25');
  assert.equal(e.proximo.pago, '2027-02-14');

  e = L.estadoTarjeta(d, tarjeta, '2027-03-26');
  assert.equal(e.cuotas.length, 0, 'la compra a 3 cuotas ya quedó facturada');
});

test('cierre del día e historial de cierres', () => {
  const d = base();
  mov(d, { fecha: '2026-12-05', tipo: 'transferencia', monto: 100000, cuenta_id: 1, destino_id: 2 });
  mov(d, { fecha: '2026-12-05', tipo: 'gasto', monto: 30000, cuenta_id: 2 });
  d.cierres.push({ id: 1, fecha: '2026-12-05', cuenta_id: 1, saldo_real: 900000 });
  d.cierres.push({ id: 2, fecha: '2026-12-05', cuenta_id: 2, saldo_real: 40000 });
  const c = L.cierreDelDia(d, '2026-12-05');
  assert.deepEqual(c.map((x) => x.cuenta.id), [1, 2, 3, 4], 'Inversión no entra al cierre');
  assert.equal(c[0].diferencia, 0);
  assert.equal(c[1].diferencia, -30000);
  assert.equal(c[2].activa, false, 'Billetera digital empieza el 18');
  const h = L.historialCierres(d);
  assert.equal(h.length, 1);
  assert.equal(h[0].cuentas.get(2).diferencia, -30000);
});

test('gastos fijos pendientes del mes', () => {
  const d = base();
  d.fijos.push({ id: 1, nombre: 'Internet', dia_mes: 20 }, { id: 2, nombre: 'Streaming', dia_mes: 2 }, { id: 3, nombre: 'Sin día', dia_mes: null });
  mov(d, { fecha: '2026-12-02', tipo: 'gasto', monto: 1000, cuenta_id: 1, fijo_id: 2 });
  assert.deepEqual(L.fijosPendientes(d, '2026-12-18').map((x) => x.fijo.id), [1]);
  assert.deepEqual(L.fijosPendientes(d, '2026-12-10').map((x) => x.fijo.id), []);
});

test('sugerencias de detalle: la más reciente primero, sin repetir', () => {
  const d = base();
  mov(d, { fecha: '2026-12-08', tipo: 'gasto', monto: 2000, cuenta_id: 2, detalle: 'Parqueadero', categoria_id: 3 });
  mov(d, { fecha: '2026-12-09', tipo: 'gasto', monto: 2000, cuenta_id: 2, detalle: 'Salpicón', categoria_id: 1 });
  mov(d, { fecha: '2026-12-11', tipo: 'gasto', monto: 9400, cuenta_id: 1, detalle: 'parqueadero ', categoria_id: 3, subcategoria_id: 31 });
  const s = L.sugerenciasDetalle(d);
  assert.deepEqual(s.map((x) => [x.detalle, x.veces]), [['parqueadero', 2], ['Salpicón', 1]]);
  assert.equal(s[0].subcategoria_id, 31);
});
