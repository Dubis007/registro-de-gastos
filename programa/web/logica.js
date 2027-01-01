// Cálculos del Registro de gastos. Sin pantalla: se prueban con `node --test pruebas/`.
// Montos en pesos enteros. Fechas como texto 'AAAA-MM-DD' en hora local.

// ------------------------------------------------------------------ tipos

// cuenta: 'sale' baja el saldo de la cuenta, 'entra' lo sube.
// persona: +1 = esa persona queda debiéndome más; -1 = yo le quedo debiendo más.
// cat: el movimiento lleva categoría de gasto o de ingreso y cuenta en el resumen.
export const TIPOS = {
  gasto:         { nombre: 'Gasto', cuenta: 'sale', cat: 'gasto' },
  ingreso:       { nombre: 'Ingreso', cuenta: 'entra', cat: 'ingreso' },
  transferencia: { nombre: 'Entre mis cuentas', cuenta: 'sale', destino: true },
  presto:        { nombre: 'Le presté', cuenta: 'sale', persona: 1, grupo: 'sale' },
  encargo:       { nombre: 'Le pagué algo (encargo)', cuenta: 'sale', persona: 1, grupo: 'sale' },
  pago_deuda:    { nombre: 'Le pagué o le aboné lo que le debo', cuenta: 'sale', persona: 1, grupo: 'sale' },
  cobro:         { nombre: 'Me pagó o me abonó', cuenta: 'entra', persona: -1, grupo: 'entra' },
  me_presto:     { nombre: 'Me prestó o me dio plata para algo', cuenta: 'entra', persona: -1, grupo: 'entra' },
  pagado_por:    { nombre: 'Pagó algo por mí', persona: -1, cat: 'gasto', grupo: 'nada' },
  deuda_me_debe: { nombre: 'Me debía de antes', persona: 1, grupo: 'nada' },
  deuda_le_debo: { nombre: 'Le debía de antes', persona: -1, grupo: 'nada' },
  perdono:       { nombre: 'Le perdoné lo que me debía', persona: -1, cat: 'gasto', grupo: 'nada' },
  me_perdonan:   { nombre: 'Me perdonó lo que le debía', persona: 1, cat: 'ingreso', grupo: 'nada' },
};
export const TIPOS_PERSONA = Object.keys(TIPOS).filter((t) => TIPOS[t].persona);
export const TIPOS_CON_CUOTAS = ['gasto', 'presto', 'encargo'];

// Efecto de un movimiento sobre cuentas, personas y el resumen de gastos e ingresos.
export function efectos(m) {
  const r = { cuentas: [], personas: [], gasto: 0, ingreso: 0 };
  const t = TIPOS[m.tipo];
  if (!t) return r;
  if (t.cuenta === 'sale') r.cuentas.push([m.cuenta_id, -m.monto]);
  if (t.cuenta === 'entra') r.cuentas.push([m.cuenta_id, m.monto]);
  if (t.destino) r.cuentas.push([m.destino_id, m.monto]);
  if (t.persona) r.personas.push([m.persona_id, t.persona * m.monto]);
  if (m.tipo === 'gasto') {
    let suma = 0;
    for (const p of m.partes ?? []) {
      r.personas.push([p.persona_id, p.monto]);
      suma += p.monto;
    }
    r.gasto = m.monto - suma;
  } else if (t.cat === 'gasto') {
    r.gasto = m.monto;
  } else if (t.cat === 'ingreso') {
    r.ingreso = m.monto;
  }
  return r;
}

// Cuánto cambia el saldo de una cuenta con un movimiento (sin mirar la fecha de inicio).
export function efectoEnCuenta(m, cuentaId) {
  let d = 0;
  for (const [id, x] of efectos(m).cuentas) if (id === cuentaId) d += x;
  return d;
}

// -------------------------------------------------------------- fechas

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto',
  'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const dos = (n) => String(n).padStart(2, '0');

export function aISO(d) {
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
}
export function hoyISO() {
  return aISO(new Date());
}
export function partesFecha(fecha) {
  return fecha.split('-').map(Number);
}
function aFecha(fecha) {
  const [y, m, d] = partesFecha(fecha);
  return new Date(y, m - 1, d);
}
export function sumarDias(fecha, n) {
  const [y, m, d] = partesFecha(fecha);
  return aISO(new Date(y, m - 1, d + n));
}
export function diasEntre(a, b) {
  const [ya, ma, da] = partesFecha(a);
  const [yb, mb, db] = partesFecha(b);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}
export function finDeMes(anio, mes) {
  return new Date(anio, mes, 0).getDate();
}
// Fecha con el día dado; si el mes no tiene ese día, usa el último. Acepta meses 0 o 13.
export function fechaCon(anio, mes, dia) {
  const base = new Date(anio, mes - 1, 1);
  const y = base.getFullYear();
  const m = base.getMonth() + 1;
  return `${y}-${dos(m)}-${dos(Math.min(dia, finDeMes(y, m)))}`;
}
export const mesDe = (fecha) => fecha.slice(0, 7);
export function sumarMeses(mes, n) {
  const [y, m] = partesFecha(mes);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}`;
}
export function diasDelMes(mes) {
  const [y, m] = partesFecha(mes);
  return Array.from({ length: finDeMes(y, m) }, (_, i) => `${mes}-${dos(i + 1)}`);
}
export function nombreMes(mes, { anio = true } = {}) {
  const [y, m] = partesFecha(mes);
  return anio ? `${MESES[m - 1]} de ${y}` : MESES[m - 1];
}
export function fechaLarga(fecha, { anio = false } = {}) {
  const d = aFecha(fecha);
  const texto = `${DIAS[d.getDay()]} ${d.getDate()} de ${MESES[d.getMonth()]}`;
  return anio ? `${texto} de ${d.getFullYear()}` : texto;
}
export function fechaCorta(fecha, { anio = false } = {}) {
  const d = aFecha(fecha);
  const texto = `${d.getDate()} ${MESES_CORTOS[d.getMonth()]}`;
  return anio ? `${texto} ${d.getFullYear()}` : texto;
}
export function diaSemana(fecha) {
  return DIAS[aFecha(fecha).getDay()];
}
// 'hoy', 'ayer', 'mañana' o la fecha larga.
export function fechaRelativa(fecha, hoy) {
  const n = diasEntre(hoy, fecha);
  if (n === 0) return 'hoy';
  if (n === -1) return 'ayer';
  if (n === 1) return 'mañana';
  return fechaLarga(fecha, { anio: fecha.slice(0, 4) !== hoy.slice(0, 4) });
}

// -------------------------------------------------------------- montos

const miles = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 });
export const MENOS = '−';

export function formatearMiles(n) {
  return miles.format(n);
}
// '$1.050.000'; con signo: '+$110.000' o '−$64.700'.
export function pesos(n, { signo = false } = {}) {
  const s = n < 0 ? MENOS : signo && n > 0 ? '+' : '';
  return `${s}$${miles.format(Math.abs(n))}`;
}
// Para ejes y etiquetas pequeñas: '$950', '$50 mil', '$1,2 M'.
export function pesosCorto(n) {
  const a = Math.abs(n);
  const s = n < 0 ? MENOS : '';
  if (a < 1000) return `${s}$${a}`;
  if (a < 1_000_000) {
    const k = a / 1000;
    return `${s}$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: k < 10 ? 1 : 0 }).format(k)} mil`;
  }
  const m = a / 1_000_000;
  return `${s}$${new Intl.NumberFormat('es-CO', { maximumFractionDigits: m < 10 ? 2 : 1 }).format(m)} M`;
}
// Lee lo que la persona escribe: '64.700', '$ 1.050.000,00', '1050000'. Devuelve entero o null.
export function parsearMonto(texto, { negativo = false } = {}) {
  if (typeof texto === 'number') return Number.isFinite(texto) ? Math.round(texto) : null;
  let s = String(texto ?? '').trim();
  if (!s) return null;
  const esNegativo = negativo && /^[-−–]/.test(s.replace(/^\$\s*/, ''));
  let decimales = '';
  const coma = s.match(/,(\d{1,2})\s*$/);
  if (coma) {
    decimales = coma[1];
    s = s.slice(0, coma.index);
  }
  const digitos = s.replace(/\D/g, '');
  if (!digitos) return null;
  let n = Number(digitos);
  if (decimales && Number(decimales.padEnd(2, '0')) >= 50) n += 1;
  if (!Number.isSafeInteger(n)) return null;
  return esNegativo ? -n : n;
}

// ------------------------------------------------------- saldos de cuentas

// Saldo de cada cuenta al final del día `hasta`. Los movimientos anteriores
// a la fecha de inicio de una cuenta no la afectan.
export function saldosCuentas(datos, hasta = '9999-12-31') {
  const inicio = new Map();
  const saldo = new Map();
  for (const c of datos.cuentas) {
    inicio.set(c.id, c.inicio);
    saldo.set(c.id, c.saldo_inicial ?? 0);
  }
  for (const m of datos.movimientos) {
    if (m.fecha > hasta) continue;
    for (const [id, d] of efectos(m).cuentas) {
      if (!saldo.has(id) || m.fecha < inicio.get(id)) continue;
      saldo.set(id, saldo.get(id) + d);
    }
  }
  return saldo;
}

// Saldos al final de cada día entre `desde` y `hasta`: Map(fecha → Map(cuenta → saldo)).
export function serieSaldos(datos, desde, hasta) {
  const actual = saldosCuentas(datos, sumarDias(desde, -1));
  const inicio = new Map(datos.cuentas.map((c) => [c.id, c.inicio]));
  const porDia = new Map();
  for (const m of datos.movimientos) {
    if (m.fecha < desde || m.fecha > hasta) continue;
    if (!porDia.has(m.fecha)) porDia.set(m.fecha, []);
    porDia.get(m.fecha).push(m);
  }
  const serie = new Map();
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
    for (const m of porDia.get(f) ?? []) {
      for (const [id, d] of efectos(m).cuentas) {
        if (!actual.has(id) || m.fecha < inicio.get(id)) continue;
        actual.set(id, actual.get(id) + d);
      }
    }
    serie.set(f, new Map(actual));
  }
  return serie;
}

// Para una tarjeta de crédito el saldo es negativo cuando se debe.
export const deudaDe = (saldo) => Math.max(0, -saldo);

export function totales(datos, hasta) {
  const saldos = saldosCuentas(datos, hasta);
  const r = { disponible: 0, efectivo: 0, invertido: 0, deudaTarjetas: 0, saldos };
  for (const c of datos.cuentas) {
    if (c.archivada && !saldos.get(c.id)) continue;
    const s = saldos.get(c.id) ?? 0;
    if (c.tipo === 'banco' || c.tipo === 'efectivo') r.disponible += s;
    if (c.tipo === 'efectivo') r.efectivo += s;
    if (c.tipo === 'inversion') r.invertido += s;
    if (c.tipo === 'credito') r.deudaTarjetas += deudaDe(s);
  }
  return r;
}

// ---------------------------------------------------------------- personas

export function saldosPersonas(datos, hasta = '9999-12-31') {
  const s = new Map(datos.personas.map((p) => [p.id, 0]));
  for (const m of datos.movimientos) {
    if (m.fecha > hasta) continue;
    for (const [id, d] of efectos(m).personas) s.set(id, (s.get(id) ?? 0) + d);
  }
  return s;
}

export function resumenPersonas(datos) {
  const saldos = saldosPersonas(datos);
  let meDeben = 0;
  let debo = 0;
  for (const v of saldos.values()) {
    if (v > 0) meDeben += v;
    else debo -= v;
  }
  return { saldos, meDeben, debo };
}

// Movimientos de una persona en orden, con el saldo que va quedando.
export function historialPersona(datos, personaId) {
  const filas = [];
  let saldo = 0;
  for (const m of datos.movimientos) {
    let delta = 0;
    let toca = false;
    for (const [id, d] of efectos(m).personas) {
      if (id === personaId) {
        delta += d;
        toca = true;
      }
    }
    if (!toca) continue;
    saldo += delta;
    filas.push({ m, delta, saldo });
  }
  return filas;
}

// -------------------------------------------------------------- resúmenes

export function resumenMes(datos, mes) {
  const r = {
    mes, gastos: 0, ingresos: 0, ahorro: 0, n: 0, nGastos: 0, nIngresos: 0,
    mayorGasto: null, mayorIngreso: null,
    porCategoria: [], porDia: [], ingresosPorCategoria: [], ingresosPorDia: [],
    gastosPorCuenta: [], ingresosPorCuenta: [],
  };
  const cats = new Map();
  const ingresos = new Map();
  const gCuentas = new Map();
  const iCuentas = new Map();
  const diasLista = diasDelMes(mes);
  const dias = new Map(diasLista.map((f) => [f, { fecha: f, total: 0, n: 0 }]));
  const iDias = new Map(diasLista.map((f) => [f, { fecha: f, total: 0, n: 0 }]));
  const sumar = (mapa, clave, monto) => {
    const prev = mapa.get(clave) ?? { total: 0, n: 0 };
    prev.total += monto;
    prev.n += 1;
    mapa.set(clave, prev);
  };
  for (const m of datos.movimientos) {
    if (mesDe(m.fecha) !== mes) continue;
    r.n += 1;
    const e = efectos(m);
    if (e.gasto) {
      r.gastos += e.gasto;
      r.nGastos += 1;
      if (!r.mayorGasto || e.gasto > r.mayorGasto.monto) r.mayorGasto = { m, monto: e.gasto };
      const c = cats.get(m.categoria_id) ?? { categoria_id: m.categoria_id, total: 0, n: 0, subs: new Map() };
      c.total += e.gasto;
      c.n += 1;
      c.subs.set(m.subcategoria_id ?? null, (c.subs.get(m.subcategoria_id ?? null) ?? 0) + e.gasto);
      cats.set(m.categoria_id, c);
      sumar(gCuentas, m.cuenta_id ?? null, e.gasto);
      const d = dias.get(m.fecha);
      if (d) {
        d.total += e.gasto;
        d.n += 1;
      }
    }
    if (e.ingreso) {
      r.ingresos += e.ingreso;
      r.nIngresos += 1;
      if (!r.mayorIngreso || e.ingreso > r.mayorIngreso.monto) r.mayorIngreso = { m, monto: e.ingreso };
      sumar(ingresos, m.categoria_id, e.ingreso);
      sumar(iCuentas, m.cuenta_id ?? null, e.ingreso);
      const d = iDias.get(m.fecha);
      if (d) {
        d.total += e.ingreso;
        d.n += 1;
      }
    }
  }
  r.ahorro = r.ingresos - r.gastos;
  r.porCategoria = [...cats.values()]
    .map((c) => ({ ...c, subs: [...c.subs].map(([id, total]) => ({ subcategoria_id: id, total })).sort((a, b) => b.total - a.total) }))
    .sort((a, b) => b.total - a.total);
  r.ingresosPorCategoria = [...ingresos].map(([id, v]) => ({ categoria_id: id, total: v.total, n: v.n })).sort((a, b) => b.total - a.total);
  r.gastosPorCuenta = [...gCuentas].map(([id, v]) => ({ cuenta_id: id, total: v.total, n: v.n })).sort((a, b) => b.total - a.total);
  r.ingresosPorCuenta = [...iCuentas].map(([id, v]) => ({ cuenta_id: id, total: v.total, n: v.n })).sort((a, b) => b.total - a.total);
  r.porDia = [...dias.values()];
  r.ingresosPorDia = [...iDias.values()];
  return r;
}

export function resumenInversiones(datos, mes, hoy) {
  const [y, m] = partesFecha(mes);
  const hasta = mes === mesDe(hoy) ? hoy : fechaCon(y, m, 31);
  const saldos = saldosCuentas(datos, hasta);
  const cuentasInv = datos.cuentas.filter((c) => c.tipo === 'inversion' && (!c.archivada || (saldos.get(c.id) ?? 0) !== 0));
  const ids = new Set(cuentasInv.map((c) => c.id));
  const porCuenta = new Map(cuentasInv.map((c) => [c.id, { cuenta: c, saldo: saldos.get(c.id) ?? 0, aportes: 0, retiros: 0, n: 0 }]));
  const movimientos = [];
  for (const mov of datos.movimientos) {
    if (mesDe(mov.fecha) !== mes) continue;
    let toca = false;
    for (const [cid, delta] of efectos(mov).cuentas) {
      if (!ids.has(cid)) continue;
      const item = porCuenta.get(cid);
      if (mov.fecha < item.cuenta.inicio) continue;
      toca = true;
      item.n += 1;
      if (delta > 0) item.aportes += delta;
      else if (delta < 0) item.retiros += -delta;
    }
    if (toca) movimientos.push(mov);
  }
  const lista = [...porCuenta.values()].sort((a, b) => b.saldo - a.saldo || a.cuenta.orden - b.cuenta.orden);
  const total = lista.reduce((s, x) => s + x.saldo, 0);
  const aportesMes = lista.reduce((s, x) => s + x.aportes, 0);
  const retirosMes = lista.reduce((s, x) => s + x.retiros, 0);
  return { total, aportesMes, retirosMes, netoMes: aportesMes - retirosMes, cuentas: lista, movimientos: movimientos.reverse() };
}

export function mesesConMovimientos(datos, hoy) {
  const meses = new Set(datos.movimientos.map((m) => mesDe(m.fecha)));
  meses.add(mesDe(hoy));
  return [...meses].sort().reverse();
}

// Lo ya escrito en "detalle", del más reciente al más viejo, con la categoría que se le dio.
export function sugerenciasDetalle(datos) {
  const mapa = new Map();
  for (const m of datos.movimientos) {
    if (m.tipo !== 'gasto' && m.tipo !== 'ingreso') continue;
    const clave = `${m.tipo}|${m.detalle.trim().toLowerCase()}`;
    const previo = mapa.get(clave);
    mapa.delete(clave);
    mapa.set(clave, {
      detalle: m.detalle.trim(), tipo: m.tipo, categoria_id: m.categoria_id, subcategoria_id: m.subcategoria_id,
      cuenta_id: m.cuenta_id, veces: (previo?.veces ?? 0) + 1, ultima: m.fecha,
    });
  }
  return [...mapa.values()].reverse();
}

// Gastos fijos con día de pago que no se han registrado este mes (desde 3 días antes).
export function fijosPendientes(datos, hoy) {
  const mes = mesDe(hoy);
  const [y, m, d] = partesFecha(hoy);
  return datos.fijos
    .filter((f) => f.dia_mes)
    .filter((f) => !datos.movimientos.some((x) => x.fijo_id === f.id && mesDe(x.fecha) === mes))
    .map((f) => ({ fijo: f, fecha: fechaCon(y, m, f.dia_mes) }))
    .filter((x) => d >= Math.min(x.fijo.dia_mes, finDeMes(y, m)) - 3);
}

// ------------------------------------------------------------ cierre del día

export function cierreDelDia(datos, fecha) {
  const saldos = saldosCuentas(datos, fecha);
  return datos.cuentas
    .filter((c) => c.tipo !== 'inversion' && (!c.archivada || datos.cierres.some((x) => x.cuenta_id === c.id && x.fecha === fecha)))
    .map((c) => {
      const cierre = datos.cierres.find((x) => x.fecha === fecha && x.cuenta_id === c.id) ?? null;
      const registro = saldos.get(c.id) ?? 0;
      return {
        cuenta: c,
        activa: fecha >= c.inicio,
        sinInicial: c.saldo_inicial == null,
        registro,
        cierre,
        diferencia: cierre ? cierre.saldo_real - registro : null,
      };
    });
}

// Cierres guardados por día (más reciente primero) con la diferencia de cada cuenta.
export function historialCierres(datos, maxDias = 31) {
  const fechas = [...new Set(datos.cierres.map((c) => c.fecha))].sort().reverse().slice(0, maxDias);
  if (!fechas.length) return [];
  const serie = serieSaldos(datos, fechas.at(-1), fechas[0]);
  return fechas.map((fecha) => {
    const saldos = serie.get(fecha);
    const cuentas = new Map();
    for (const c of datos.cierres.filter((x) => x.fecha === fecha)) {
      cuentas.set(c.cuenta_id, { real: c.saldo_real, registro: saldos.get(c.cuenta_id) ?? 0, diferencia: c.saldo_real - (saldos.get(c.cuenta_id) ?? 0) });
    }
    return { fecha, cuentas };
  });
}

// -------------------------------------------------------- tarjeta de crédito

// Corte al que pertenece una fecha.
// Si incluyeDia = false (predeterminado): el día de corte abre el nuevo ciclo (ej. 25 → compras del 25 al 24).
// Si incluyeDia = true: el día de corte cierra el ciclo actual (ej. 25 → compras del 26 al 25).
export function cortePara(fecha, diaCorte, incluyeDia = false) {
  const [y, m] = partesFecha(fecha);
  const esteMes = fechaCon(y, m, diaCorte);
  const entraEnEste = incluyeDia ? fecha <= esteMes : fecha < esteMes;
  return entraEnEste ? esteMes : fechaCon(y, m + 1, diaCorte);
}
export function corteAnterior(corte, diaCorte) {
  const [y, m] = partesFecha(corte);
  return fechaCon(y, m - 1, diaCorte);
}
export function corteSiguiente(corte, diaCorte) {
  const [y, m] = partesFecha(corte);
  return fechaCon(y, m + 1, diaCorte);
}
// Primer y último día de compras incluidos en la factura de un corte.
export function rangoCiclo(corte, diaCorte, incluyeDia = false) {
  const previo = corteAnterior(corte, diaCorte);
  return incluyeDia
    ? { desde: sumarDias(previo, 1), hasta: corte }
    : { desde: previo, hasta: sumarDias(corte, -1) };
}
// Fecha límite de pago: primer día de pago con al menos `margenMin` días después del corte.
export function fechaPago(corte, diaPago, { margenMin = 7 } = {}) {
  const [y, m] = partesFecha(corte);
  const mismo = fechaCon(y, m, diaPago);
  return diasEntre(corte, mismo) >= margenMin ? mismo : fechaCon(y, m + 1, diaPago);
}
export function mesesEntre(a, b) {
  const [ya, ma] = partesFecha(a);
  const [yb, mb] = partesFecha(b);
  return (yb - ya) * 12 + (mb - ma);
}

export function estadoTarjeta(datos, cuenta, hoy) {
  const dc = cuenta.dia_corte || 25;
  const dp = cuenta.dia_pago || 14;
  const incluyeDia = Boolean(cuenta.corte_incluye_dia);
  const movs = [];
  for (const m of datos.movimientos) {
    if (m.fecha < cuenta.inicio) continue;
    const d = efectoEnCuenta(m, cuenta.id);
    if (d) movs.push({ m, d });
  }
  const cargos = movs.filter((x) => x.d < 0);
  const pagos = movs.filter((x) => x.d > 0);
  const inicial = cuenta.saldo_inicial ?? 0;
  const deudaInicial = Math.max(0, -inicial);
  const favorInicial = Math.max(0, inicial);
  const extractos = new Map(datos.extractos.filter((e) => e.cuenta_id === cuenta.id).map((e) => [e.corte, e]));

  const parteCuota = (m, total, C) => {
    const n = Math.max(1, m.cuotas || 1);
    if (n === 1) return total;
    const k = Math.min(n, mesesEntre(cortePara(m.fecha, dc, incluyeDia), C) + 1);
    return Math.round((total * k) / n);
  };
  const cargadoHasta = (C, hasta) => {
    let t = cuenta.inicio <= hasta ? deudaInicial : 0;
    for (const { m, d } of cargos) if (m.fecha <= hasta) t += parteCuota(m, -d, C);
    return t;
  };
  const pagadoEntre = (desde, hasta) => {
    let t = 0;
    for (const { m, d } of pagos) if (m.fecha > desde && m.fecha <= hasta) t += d;
    return t;
  };
  const pagadoTotal = favorInicial + pagadoEntre('0000-00-00', hoy);
  const factura = (C) => {
    const { desde, hasta } = rangoCiclo(C, dc, incluyeDia);
    const topeAntes = hasta <= hoy ? hasta : hoy;
    const pagosAntes = favorInicial + pagadoEntre('0000-00-00', topeAntes);
    const pagosDespues = hasta < hoy ? pagadoEntre(hasta, hoy) : 0;
    const cargado = cargadoHasta(C, hasta);
    const calculado = Math.max(0, cargado - pagosAntes);
    const extracto = extractos.get(C) ?? null;
    const base = extracto ? extracto.valor : calculado;
    const pendiente = extracto
      ? Math.max(0, extracto.valor - pagosDespues)
      : Math.max(0, cargado - pagadoTotal);
    const pago = fechaPago(C, dp);
    return {
      corte: C,
      pago,
      pagoMismoMes: mesDe(pago) === mesDe(C),
      desde,
      hasta,
      calculado,
      base,
      pagosDespues,
      pendiente,
      extracto,
      pagada: base > 0 && pendiente === 0,
    };
  };

  const abierto = cortePara(hoy, dc, incluyeDia);
  const anterior = corteAnterior(abierto, dc);
  const fAnterior = factura(anterior);
  const cuentaAntes = cuenta.inicio <= fAnterior.hasta || Boolean(fAnterior.extracto);
  const pendienteAnterior = cuentaAntes ? fAnterior.pendiente : 0;
  const enVentanaPago = hoy <= fAnterior.pago;
  const anteriorPagada = cuentaAntes && enVentanaPago && fAnterior.pagada;
  const fAbierta = factura(abierto);
  let proximo;
  let vencido = 0;
  if (pendienteAnterior > 0 && enVentanaPago) {
    proximo = { ...fAnterior, cerrada: true };
  } else {
    if (pendienteAnterior > 0) vencido = pendienteAnterior;
    proximo = { ...fAbierta, cerrada: false };
  }

  const saldo = saldosCuentas(datos, hoy).get(cuenta.id) ?? 0;
  const deuda = deudaDe(saldo);
  const cuotas = cargos
    .filter(({ m }) => (m.cuotas || 1) > 1)
    .map(({ m, d }) => {
      const total = -d;
      const n = m.cuotas;
      const primera = cortePara(m.fecha, dc, incluyeDia);
      const facturadas = Math.max(0, Math.min(n, mesesEntre(primera, abierto) + 1));
      const cargado = Math.round((total * facturadas) / n);
      const [py, pm] = partesFecha(primera);
      const ultima = fechaCon(py, pm + n - 1, dc);
      return { m, total, n, facturadas, valorCuota: Math.round(total / n), porFacturar: total - cargado, ultima };
    })
    .filter((x) => x.porFacturar > 0 || x.ultima >= anterior)
    .sort((a, b) => b.m.fecha.localeCompare(a.m.fecha));
  const periodo = movs
    .filter(({ m }) => m.fecha >= fAbierta.desde && m.fecha <= fAbierta.hasta)
    .sort((a, b) => b.m.fecha.localeCompare(a.m.fecha) || b.m.id - a.m.id);

  return {
    cuenta, saldo, deuda,
    cupo: cuenta.cupo ?? null,
    disponible: cuenta.cupo != null ? cuenta.cupo - deuda : null,
    abierta: fAbierta, anterior: fAnterior, proximo, vencido, cuotas, periodo,
    cuentaAntes, enVentanaPago, anteriorPagada, incluyeDia,
    sinInicial: cuenta.saldo_inicial == null,
  };
}

// ------------------------------------------------------------- utilidades

export function indexar(lista) {
  return new Map(lista.map((x) => [x.id, x]));
}

// Texto para buscar en un movimiento (sin tildes ni mayúsculas).
export function normalizar(texto) {
  return String(texto ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

// Lo que se manda al servidor para crear de nuevo o restaurar un movimiento.
export function aCarga(m) {
  return {
    tipo: m.tipo, fecha: m.fecha, monto: m.monto, cuenta_id: m.cuenta_id, destino_id: m.destino_id,
    persona_id: m.persona_id, categoria_id: m.categoria_id, subcategoria_id: m.subcategoria_id,
    detalle: m.detalle, comentario: m.comentario, cuotas: m.cuotas, revisar: m.revisar, fijo_id: m.fijo_id,
    partes: (m.partes ?? []).map((p) => ({ persona_id: p.persona_id, monto: p.monto })),
  };
}
