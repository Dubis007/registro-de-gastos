// Inicio: cifras del mes, metas, saldos y análisis personalizable (gastos, ingresos e inversiones).
import {
  h, svg, icono, vaciar, anunciar, uid, abrirDialogo, grupoChips, avisar,
} from '../ui.js';
import {
  estado, api, nombreCuenta, nombreTipoCuenta, nombreCategoria, nombreSub, nombrePersona,
} from '../estado.js';
import { filaMovimiento } from '../formulario.js';
import { reemplazarConsulta } from '../ruta.js';
import * as L from '../logica.js';

const porcentaje = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 0 });
const mayuscula = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : t);

const TARJETAS_META = [
  ['gastos', 'Gastos del mes'],
  ['ingresos', 'Ingresos del mes'],
  ['ahorro', 'Ahorro del mes'],
  ['disponible', 'Disponible hoy'],
  ['efectivo', 'Efectivo'],
  ['me_deben', 'Me deben / Debo'],
  ['deuda_tarjetas', 'Deuda de tarjetas'],
  ['invertido', 'Invertido'],
];

const SECCIONES_META = [
  ['alertas', 'Avisos y pendientes'],
  ['metas', 'Metas del mes'],
  ['saldos', 'Saldos de hoy'],
  ['ultimos', 'Últimos movimientos'],
  ['personas', 'Personas'],
];

const ENFOQUES_META = [
  { valor: 'todo', texto: 'Todo' },
  { valor: 'gastos', texto: 'Solo gastos' },
  { valor: 'ingresos', texto: 'Solo ingresos' },
  { valor: 'inversiones', texto: 'Inversiones' },
];

const PLANTILLAS = {
  completa: {
    nombre: 'Completa',
    enfoque: 'todo',
    tarjetas: TARJETAS_META.map(([k]) => k),
    secciones: SECCIONES_META.map(([k]) => k),
    profundidad_gastos: 'normal',
    profundidad_ingresos: 'oculto',
    profundidad_inversiones: 'normal',
  },
  solo_gastos: {
    nombre: 'Solo gastos',
    enfoque: 'gastos',
    tarjetas: ['gastos', 'disponible', 'deuda_tarjetas'],
    secciones: ['alertas', 'metas', 'ultimos'],
    profundidad_gastos: 'profundo',
    profundidad_ingresos: 'oculto',
    profundidad_inversiones: 'normal',
  },
  solo_ingresos: {
    nombre: 'Solo ingresos',
    enfoque: 'ingresos',
    tarjetas: ['ingresos', 'disponible'],
    secciones: ['alertas', 'ultimos'],
    profundidad_gastos: 'oculto',
    profundidad_ingresos: 'profundo',
    profundidad_inversiones: 'normal',
  },
  solo_inversiones: {
    nombre: 'Solo inversiones',
    enfoque: 'inversiones',
    tarjetas: ['invertido', 'disponible'],
    secciones: ['saldos'],
    profundidad_gastos: 'oculto',
    profundidad_ingresos: 'oculto',
    profundidad_inversiones: 'profundo',
  },
};

export const PREF_INICIO_DEFECTO = {
  enfoque: PLANTILLAS.completa.enfoque,
  tarjetas: [...PLANTILLAS.completa.tarjetas],
  secciones: [...PLANTILLAS.completa.secciones],
  profundidad_gastos: PLANTILLAS.completa.profundidad_gastos,
  profundidad_ingresos: PLANTILLAS.completa.profundidad_ingresos,
  profundidad_inversiones: PLANTILLAS.completa.profundidad_inversiones,
};

function normalizarPref(raw) {
  if (!raw || typeof raw !== 'object') return structuredClone(PREF_INICIO_DEFECTO);
  const validasT = new Set(TARJETAS_META.map(([k]) => k));
  const validasS = new Set(SECCIONES_META.map(([k]) => k));
  return {
    enfoque: ENFOQUES_META.some((e) => e.valor === raw.enfoque) ? raw.enfoque : 'todo',
    tarjetas: Array.isArray(raw.tarjetas) ? raw.tarjetas.filter((x) => validasT.has(x)) : [...PREF_INICIO_DEFECTO.tarjetas],
    secciones: Array.isArray(raw.secciones) ? raw.secciones.filter((x) => validasS.has(x)) : [...PREF_INICIO_DEFECTO.secciones],
    profundidad_gastos: ['oculto', 'normal', 'profundo'].includes(raw.profundidad_gastos) ? raw.profundidad_gastos : 'normal',
    profundidad_ingresos: ['oculto', 'normal', 'profundo'].includes(raw.profundidad_ingresos) ? raw.profundidad_ingresos : 'oculto',
    profundidad_inversiones: ['normal', 'profundo'].includes(raw.profundidad_inversiones) ? raw.profundidad_inversiones : 'normal',
  };
}

function kpi(titulo, valor, nota) {
  return h('div', { class: 'kpi' },
    h('p', { class: 'kpi-titulo' }, titulo),
    h('p', { class: 'kpi-valor' }, valor),
    nota ? h('p', { class: 'kpi-nota' }, nota) : null);
}

function medidor({ titulo, valor, maximo, cifras, nivel = '', texto, iconoEstado = 'info' }) {
  const id = uid('medidor');
  const fraccion = maximo > 0 ? Math.min(1, Math.max(0, valor) / maximo) : 0;
  return h('div', { class: `medidor ${nivel}`.trim() },
    h('div', { class: 'medidor-cabeza' }, h('h3', { id: `${id}-titulo` }, titulo), h('span', { class: 'medidor-cifras' }, cifras)),
    h('div', {
      class: 'pista', role: 'meter', 'aria-labelledby': `${id}-titulo`,
      'aria-valuemin': 0, 'aria-valuemax': maximo, 'aria-valuenow': Math.min(Math.max(0, valor), maximo),
      'aria-valuetext': `${cifras}. ${texto}`,
    }, h('div', { class: 'relleno', estilo: { '--p': `${(fraccion * 100).toFixed(1)}%` } })),
    h('p', { class: `estado ${nivel}`.trim() }, icono(iconoEstado, { tam: 16 }), texto));
}

function sinMeta(titulo, texto) {
  return h('div', { class: 'medidor' },
    h('div', { class: 'medidor-cabeza' }, h('h3', null, titulo)),
    h('p', { class: 'estado' }, icono('info', { tam: 16 }), texto, ' ', h('a', { href: '#/ajustes?ir=metas' }, 'Definirla en Ajustes')));
}

// Escala con valores redondos para el eje.
function escala(max) {
  const bruto = max / 4;
  const e = 10 ** Math.floor(Math.log10(bruto));
  const f = bruto / e;
  const paso = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * e;
  const n = Math.max(2, Math.ceil(max / paso));
  return [n * paso, n];
}

function caminoColumna(x, y, w, alto) {
  const r = Math.min(4, w / 2, alto);
  return `M${x},${y + alto}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + alto}Z`;
}

function ubicarBurbuja(burbuja, contenedor, x, y) {
  burbuja.hidden = false;
  const w = burbuja.offsetWidth;
  const ancho = contenedor.clientWidth;
  const izquierda = Math.min(Math.max(x, w / 2 + 4), ancho - w / 2 - 4);
  burbuja.style.setProperty('left', `${izquierda}px`);
  burbuja.style.setProperty('top', `${y}px`);
}

// ------------------------------------------------------------ gráfico diario

function graficoDiario({ dias, total, mes, hoy, nombrePlural, singular, plural, textoVacio, filtroTipo }) {
  const contenedor = h('div', { class: 'grafico' });
  const burbuja = h('div', { class: 'burbuja', hidden: true, id: uid('burbuja') });
  const esActual = mes === L.mesDe(hoy);
  const transcurridos = esActual ? Number(hoy.slice(8, 10)) : dias.length;
  const promedio = Math.round(total / Math.max(1, transcurridos));
  let activo = -1;
  let geometria = null;
  let observador = null;

  const textoDia = (i) => {
    const d = dias[i];
    const fecha = `${L.diaSemana(d.fecha)} ${L.fechaCorta(d.fecha)}`;
    const valor = d.total > 0 ? `${L.pesos(d.total)} en ${d.n} ${d.n === 1 ? singular : plural}` : textoVacio;
    return [fecha, valor];
  };

  function activar(i, { anunciarlo = false } = {}) {
    if (!geometria) return;
    activo = Math.max(0, Math.min(dias.length - 1, i));
    for (const c of geometria.svg.querySelectorAll('.columna')) c.classList.toggle('activa', Number(c.dataset.i) === activo);
    const [fecha, valor] = textoDia(activo);
    vaciar(burbuja, h('strong', null, mayuscula(fecha)), h('br'), valor);
    const x = geometria.x(activo) + geometria.paso / 2;
    ubicarBurbuja(burbuja, contenedor, x, geometria.y(dias[activo].total));
    if (anunciarlo) anunciar(`${fecha}: ${valor}`);
  }
  function ocultar() {
    burbuja.hidden = true;
    geometria?.svg.querySelectorAll('.columna.activa').forEach((c) => c.classList.remove('activa'));
  }
  const abrirDia = (i) => {
    const q = new URLSearchParams({ dia: dias[i].fecha });
    if (filtroTipo) q.set('tipo', filtroTipo);
    location.hash = `#/movimientos?${q.toString()}`;
  };

  function pintar() {
    const W = Math.max(420, Math.floor(contenedor.clientWidth));
    const H = 240;
    const m = { t: 24, r: 16, b: 30, l: 68 };
    const pw = W - m.l - m.r;
    const ph = H - m.t - m.b;
    const max = Math.max(1000, promedio, ...dias.map((x) => x.total));
    const [tope, pasos] = escala(max);
    const y = (v) => m.t + ph - (v / tope) * ph;
    const paso = pw / dias.length;
    const x = (i) => m.l + i * paso;
    const bw = Math.max(3, Math.min(24, paso * 0.62));
    const s = svg('svg', {
      viewBox: `0 0 ${W} ${H}`, width: W, height: H, tabindex: 0, role: 'img',
      'aria-label': `${nombrePlural} por día de ${L.nombreMes(mes)}. Promedio ${L.pesos(promedio)} por día. Use las flechas para recorrer los días.`,
    });
    const eje = svg('g', { class: 'eje' });
    for (let i = 0; i <= pasos; i++) {
      const v = (tope * i) / pasos;
      const yy = Math.round(y(v)) + 0.5;
      s.append(svg('line', { class: i === 0 ? 'base' : 'rejilla-linea', x1: m.l, x2: W - m.r, y1: yy, y2: yy }));
      eje.append(svg('text', { x: m.l - 8, y: yy + 4, 'text-anchor': 'end' }, L.pesosCorto(v)));
    }
    const cada = paso >= 22 ? 1 : paso >= 12 ? 2 : 5;
    dias.forEach((d, i) => {
      const n = i + 1;
      if (n !== 1 && n % cada !== 0) return;
      eje.append(svg('text', { x: x(i) + paso / 2, y: H - 10, 'text-anchor': 'middle' }, String(n)));
    });
    s.append(eje);
    dias.forEach((d, i) => {
      if (d.total <= 0) return;
      const arriba = y(d.total);
      s.append(svg('path', { class: 'columna', d: caminoColumna(x(i) + (paso - bw) / 2, arriba, bw, y(0) - arriba), dataset: { i } }));
    });
    if (promedio > 0) {
      const yy = Math.round(y(promedio)) + 0.5;
      s.append(svg('line', { class: 'referencia', x1: m.l, x2: W - m.r, y1: yy, y2: yy }));
      s.append(svg('text', { class: 'referencia-texto', x: W - m.r, y: yy - 6, 'text-anchor': 'end' }, `Promedio ${L.pesos(promedio)}`));
    }
    dias.forEach((d, i) => {
      const zona = svg('rect', { class: 'zona', x: x(i), y: m.t, width: paso, height: ph });
      zona.addEventListener('pointerenter', () => activar(i));
      zona.addEventListener('click', () => abrirDia(i));
      s.append(zona);
    });
    s.addEventListener('pointerleave', () => {
      if (document.activeElement !== s) ocultar();
    });
    s.addEventListener('focus', () => {
      const inicial = activo >= 0 ? activo : esActual ? transcurridos - 1 : dias.findLastIndex((d) => d.total > 0);
      activar(inicial < 0 ? 0 : inicial, { anunciarlo: true });
    });
    s.addEventListener('blur', ocultar);
    s.addEventListener('keydown', (e) => {
      const mover = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (mover) activar(activo + mover, { anunciarlo: true });
      else if (e.key === 'Home') activar(0, { anunciarlo: true });
      else if (e.key === 'End') activar(dias.length - 1, { anunciarlo: true });
      else if (e.key === 'Enter' && activo >= 0) abrirDia(activo);
      else if (e.key === 'Escape') ocultar();
      else return;
      e.preventDefault();
    });
    geometria = { svg: s, x, y, paso };
    contenedor.replaceChildren(s, burbuja);
    if (activo >= 0 && document.activeElement === s) activar(activo);
  }

  let ultimoAncho = 0;
  observador = new ResizeObserver(() => {
    const w = Math.floor(contenedor.clientWidth);
    if (w && w !== ultimoAncho) {
      ultimoAncho = w;
      pintar();
    }
  });
  observador.observe(contenedor);

  const tabla = h('details', { class: 'tabla-gemela' },
    h('summary', null, 'Ver como tabla'),
    h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Día'), h('th', { scope: 'col', class: 'monto' }, nombrePlural), h('th', { scope: 'col', class: 'monto' }, 'Cantidad'))),
      h('tbody', null, dias.filter((d) => d.total > 0).map((d) => h('tr', null,
        h('td', null, mayuscula(L.fechaLarga(d.fecha))), h('td', { class: 'monto' }, L.pesos(d.total)), h('td', { class: 'monto' }, d.n)))),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Promedio por día'), h('td', { class: 'monto' }, L.pesos(promedio)), h('td'))))));

  return { elementos: [contenedor, tabla], detener: () => observador?.disconnect() };
}

// --------------------------------------------------------- barras por categoría

function barrasCategorias({ lista, total, mes, tipo, etiquetaPlural, desplegarSubs = false }) {
  const max = lista[0]?.total ?? 1;
  const contenedor = h('div', { class: 'grafico' });
  const burbuja = h('div', { class: 'burbuja', hidden: true, id: uid('burbuja') });
  const ol = h('ol', { class: 'barras', 'aria-label': `${etiquetaPlural} por categoría, de mayor a menor` });
  const filas = lista.map((c, i) => {
    const nombre = nombreCategoria(c.categoria_id) || 'Sin categoría';
    const q = new URLSearchParams({ mes, categoria: String(c.categoria_id) });
    if (tipo) q.set('tipo', tipo);
    const subs = (c.subs ?? []).filter((s) => s.subcategoria_id);
    const enlace = h('a', {
      class: 'barra-fila', href: `#/movimientos?${q.toString()}`,
      tabindex: i === 0 ? 0 : -1, dataset: { foco: `categoria-${tipo}-${c.categoria_id}` },
    },
    h('span', { class: 'barra-nombre' }, nombre),
    h('span', { class: 'barra-zona' },
      h('span', { class: 'barra', estilo: { '--fraccion': String(c.total / max) } }),
      h('span', { class: 'barra-valor' }, L.pesos(c.total))));
    const mostrar = () => {
      const topSubs = subs.slice(0, 3).map((s) => `${nombreSub(s.subcategoria_id)} ${L.pesos(s.total)}`);
      vaciar(burbuja,
        h('strong', null, nombre), h('br'),
        `${c.n} ${c.n === 1 ? 'movimiento' : 'movimientos'} · ${total > 0 ? porcentaje.format(c.total / total) : '0 %'} del total`,
        topSubs.length ? [h('br'), topSubs.join(' · ')] : null);
      const caja = contenedor.getBoundingClientRect();
      const barra = enlace.querySelector('.barra').getBoundingClientRect();
      const fila = enlace.getBoundingClientRect();
      ubicarBurbuja(burbuja, contenedor, barra.right - caja.left, fila.top - caja.top);
      enlace.setAttribute('aria-describedby', burbuja.id);
    };
    const ocultar = () => {
      burbuja.hidden = true;
      enlace.removeAttribute('aria-describedby');
    };
    enlace.addEventListener('pointerenter', mostrar);
    enlace.addEventListener('pointerleave', () => { if (document.activeElement !== enlace) ocultar(); });
    enlace.addEventListener('focus', mostrar);
    enlace.addEventListener('blur', ocultar);
    return { enlace, subs };
  });

  ol.append(...filas.map(({ enlace, subs }) => h('li', null,
    enlace,
    desplegarSubs && subs.length
      ? h('p', { class: 'sub-linea' }, subs.map((s) => `${nombreSub(s.subcategoria_id)} ${L.pesos(s.total)}`).join(' · '))
      : null)));
  const enlaces = filas.map((x) => x.enlace);
  ol.addEventListener('keydown', (e) => {
    const i = enlaces.indexOf(document.activeElement);
    if (i < 0) return;
    const destino = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: enlaces.length - 1 }[e.key];
    if (destino == null) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(enlaces.length - 1, destino));
    enlaces.forEach((f, k) => f.setAttribute('tabindex', k === j ? '0' : '-1'));
    enlaces[j].focus();
  });
  contenedor.append(ol, burbuja);

  const tabla = h('details', { class: 'tabla-gemela' },
    h('summary', null, 'Ver como tabla'),
    h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Categoría'), h('th', { scope: 'col', class: 'monto' }, 'Total'),
        h('th', { scope: 'col', class: 'monto' }, 'Parte del mes'), h('th', { scope: 'col', class: 'monto' }, 'Movimientos'))),
      h('tbody', null, lista.flatMap((c) => [
        h('tr', null, h('th', { scope: 'row' }, nombreCategoria(c.categoria_id)), h('td', { class: 'monto' }, L.pesos(c.total)),
          h('td', { class: 'monto' }, total > 0 ? porcentaje.format(c.total / total) : '0 %'), h('td', { class: 'monto' }, c.n)),
        ...(c.subs ?? []).filter((s) => s.subcategoria_id).map((s) => h('tr', null,
          h('td', { class: 'suave' }, `  › ${nombreSub(s.subcategoria_id)}`), h('td', { class: 'monto suave' }, L.pesos(s.total)),
          h('td', { class: 'monto suave' }, total > 0 ? porcentaje.format(s.total / total) : '0 %'), h('td'))),
      ])),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Total'), h('td', { class: 'monto' }, L.pesos(total)), h('td'), h('td'))))));
  return [contenedor, tabla];
}

// ------------------------------------------------ análisis profundo (gastos/ingresos)

function seccionProfundidad({ titulo, total, anteriorTotal, n, mayor, porCuenta, mes, tipo, nombreDelMes }) {
  const id = uid('prof');
  const dif = total - anteriorTotal;
  let textoComp;
  if (!anteriorTotal && !total) textoComp = 'Sin datos en estos dos meses';
  else if (!anteriorTotal) textoComp = 'Sin registros el mes pasado';
  else {
    const pct = Math.round((dif / anteriorTotal) * 100);
    const signoPct = pct > 0 ? '+' : '';
    textoComp = dif === 0 ? 'Igual que el mes pasado' : `${L.pesos(dif, { signo: true })} (${signoPct}${pct} %)`;
  }
  const promedio = n > 0 ? Math.round(total / n) : 0;

  return h('section', { class: 'tarjeta seccion', 'aria-labelledby': `${id}-titulo` },
    h('div', { class: 'tarjeta-cabeza' },
      h('h2', { id: `${id}-titulo` }, `${titulo} · ${mayuscula(nombreDelMes)}`),
      h('span', { class: 'suave' }, `${n} ${n === 1 ? 'movimiento' : 'movimientos'}`)),
    h('div', { class: 'profundidad-resumen' },
      kpi('Promedio por movimiento', L.pesos(promedio), n ? `En ${n} ${n === 1 ? 'registro' : 'registros'}` : 'Sin movimientos'),
      kpi('Mayor del mes', mayor ? L.pesos(mayor.monto) : '$0', mayor ? `${mayor.m.detalle} (${L.fechaCorta(mayor.m.fecha)})` : 'Sin registros'),
      kpi('Vs. mes pasado', anteriorTotal ? L.pesos(dif, { signo: true }) : L.pesos(total), anteriorTotal ? textoComp : 'Primer mes con registros')),
    porCuenta.length ? h('div', { class: 'seccion' },
      h('h3', { class: 'subtitulo-prof' }, tipo === 'gasto' ? 'Por cuenta o tarjeta' : 'Por cuenta donde entró'),
      h('table', { class: 'cuentas-tabla' }, h('tbody', null, porCuenta.map((item) => {
        const nombre = item.cuenta_id ? (nombreCuenta(item.cuenta_id) || 'Cuenta') : 'Pagado por otra persona / sin cuenta';
        const parte = total > 0 ? porcentaje.format(item.total / total) : '0 %';
        const href = item.cuenta_id ? `#/movimientos?mes=${mes}&tipo=${tipo}&cuenta=${item.cuenta_id}` : `#/movimientos?mes=${mes}`;
        return h('tr', null,
          h('td', null, h('a', { href }, nombre), h('span', { class: 'tipo' }, `${item.n} ${item.n === 1 ? 'movimiento' : 'movimientos'} · ${parte}`)),
          h('td', { class: 'monto' }, L.pesos(item.total)));
      })))) : null);
}

// --------------------------------------------------- análisis de inversiones

function seccionInversiones({ inv, nombreDelMes }) {
  const id = uid('inv');
  return h('section', { class: 'tarjeta seccion', 'aria-labelledby': `${id}-titulo` },
    h('div', { class: 'tarjeta-cabeza' },
      h('h2', { id: `${id}-titulo` }, `Inversiones · ${mayuscula(nombreDelMes)}`),
      h('a', { href: '#/registrar?tipo=transferencia' }, 'Registrar aporte')),
    h('div', { class: 'profundidad-resumen' },
      kpi('Total aportado', L.pesos(inv.total), inv.cuentas.length === 1 ? inv.cuentas[0].cuenta.nombre : `${inv.cuentas.length} cuentas`),
      kpi(`Aportes en ${nombreDelMes}`, L.pesos(inv.aportesMes), 'Entradas registradas'),
      inv.retirosMes > 0
        ? kpi(`Retiros en ${nombreDelMes}`, L.pesos(inv.retirosMes), `Neto ${L.pesos(inv.netoMes, { signo: true })}`)
        : kpi('Neto del mes', L.pesos(inv.netoMes, { signo: true }), 'Aportes menos retiros')),
    inv.cuentas.length
      ? h('div', { class: 'seccion' },
        h('table', { class: 'cuentas-tabla' }, h('tbody', null, inv.cuentas.map((x) => {
          const parte = inv.total > 0 ? porcentaje.format(x.saldo / inv.total) : '0 %';
          const nota = [
            nombreTipoCuenta(x.cuenta),
            inv.total > 0 ? `${parte} del total` : null,
            x.aportes ? `aportó ${L.pesos(x.aportes)} este mes` : null,
            x.retiros ? `retiró ${L.pesos(x.retiros)}` : null,
          ].filter(Boolean).join(' · ');
          return h('tr', null,
            h('td', null, x.cuenta.nombre, h('span', { class: 'tipo' }, nota)),
            h('td', { class: 'monto' }, L.pesos(x.saldo)));
        }))))
      : h('p', { class: 'vacio' }, 'No tiene cuentas de inversión activas. Puede agregar una en Ajustes.'),
    inv.movimientos.length
      ? h('div', { class: 'seccion' },
        h('h3', { class: 'subtitulo-prof' }, `Movimientos de inversión en ${nombreDelMes}`),
        h('ul', { class: 'movs' }, inv.movimientos.slice(0, 6).map((m) => filaMovimiento(m, { mostrarFecha: true }))))
      : null);
}

// ------------------------------------------------------------------ alertas

function alertas(d, hoy, tarjetas) {
  const lista = [];
  for (const t of tarjetas) {
    if (t.vencido > 0) {
      lista.push(['peligro', 'alerta', `Quedaron sin pagar ${L.pesos(t.vencido)} de ${t.cuenta.nombre}: la fecha límite ya pasó.`, '#/tarjeta', 'Ir a la tarjeta']);
    }
    if (t.proximo.cerrada && t.proximo.pendiente > 0) {
      const faltan = L.diasEntre(hoy, t.proximo.pago);
      lista.push([faltan <= 5 ? 'aviso' : 'info', 'tarjeta',
        `Pague ${L.pesos(t.proximo.pendiente)} de ${t.cuenta.nombre} a más tardar el ${L.fechaLarga(t.proximo.pago)}${faltan === 0 ? ' (hoy)' : faltan === 1 ? ' (mañana)' : ''}.`,
        '#/tarjeta', 'Pagar']);
    }
  }
  const sinInicial = d.cuentas.filter((c) => !c.archivada && c.tipo !== 'inversion' && c.saldo_inicial == null);
  if (sinInicial.length) {
    const nombres = sinInicial.map((c) => c.nombre);
    const texto = nombres.length > 1 ? `${nombres.slice(0, -1).join(', ')} y ${nombres.at(-1)}` : nombres[0];
    lista.push(['info', 'cierre', `Faltan los saldos de partida de ${texto}. Escríbalos en el Cierre del día y desde ahí el programa les lleva la cuenta.`, '#/cierre', 'Ir al cierre']);
  } else if (!d.cierres.some((c) => c.fecha === hoy)) {
    lista.push(['info', 'cierre', 'Aún no ha hecho el cierre de hoy.', '#/cierre', 'Hacer el cierre']);
  }
  const revisar = d.movimientos.filter((m) => m.revisar).length;
  if (revisar) {
    lista.push(['aviso', 'bandera', `Tiene ${revisar} ${revisar === 1 ? 'movimiento marcado' : 'movimientos marcados'} para revisar.`, '#/movimientos?revisar=1', 'Revisarlos']);
  }
  for (const { fijo, fecha } of L.fijosPendientes(d, hoy)) {
    lista.push(['info', 'calendario', `Gasto fijo pendiente: ${fijo.nombre} (se paga el ${L.fechaCorta(fecha)}).`, `#/registrar?fijo=${fijo.id}`, 'Registrar']);
  }
  if (!lista.length) return null;
  return h('ul', { class: 'alertas', 'aria-label': 'Pendientes' }, lista.map(([nivel, ic, texto, href, accion]) => h('li', { class: `alerta ${nivel}` },
    h('span', { class: 'alerta-icono' }, icono(ic)),
    h('p', null, texto),
    h('a', { class: 'boton pequeno', href }, accion))));
}

// --------------------------------------------------- diálogo de personalización

function dialogoPersonalizarInicio(prefActual) {
  const estadoForm = structuredClone(prefActual);
  const checksTarjetas = new Map();
  const checksSecciones = new Map();
  const zonasRadios = {};

  const construirRadio = (clave, leyenda, opciones) => {
    const caja = h('div');
    const pintar = () => {
      vaciar(caja, grupoChips({
        nombre: `pref-${clave}`, leyenda, clase: opciones.length === 4 ? 'segmentos' : 'segmentos auto', valor: estadoForm[clave],
        opciones, alCambiar: (v) => { estadoForm[clave] = v; },
      }));
    };
    pintar();
    zonasRadios[clave] = pintar;
    return caja;
  };

  const aplicarEstado = (plantilla) => {
    estadoForm.enfoque = plantilla.enfoque;
    estadoForm.tarjetas = [...plantilla.tarjetas];
    estadoForm.secciones = [...plantilla.secciones];
    estadoForm.profundidad_gastos = plantilla.profundidad_gastos;
    estadoForm.profundidad_ingresos = plantilla.profundidad_ingresos;
    estadoForm.profundidad_inversiones = plantilla.profundidad_inversiones;
    for (const [k, input] of checksTarjetas) input.checked = estadoForm.tarjetas.includes(k);
    for (const [k, input] of checksSecciones) input.checked = estadoForm.secciones.includes(k);
    Object.values(zonasRadios).forEach((fn) => fn());
  };

  const leerActual = () => JSON.stringify({
    enfoque: estadoForm.enfoque,
    tarjetas: TARJETAS_META.map(([k]) => k).filter((k) => checksTarjetas.get(k)?.checked),
    secciones: SECCIONES_META.map(([k]) => k).filter((k) => checksSecciones.get(k)?.checked),
    profundidad_gastos: estadoForm.profundidad_gastos,
    profundidad_ingresos: estadoForm.profundidad_ingresos,
    profundidad_inversiones: estadoForm.profundidad_inversiones,
  });
  const original = JSON.stringify({
    enfoque: prefActual.enfoque,
    tarjetas: TARJETAS_META.map(([k]) => k).filter((k) => prefActual.tarjetas.includes(k)),
    secciones: SECCIONES_META.map(([k]) => k).filter((k) => prefActual.secciones.includes(k)),
    profundidad_gastos: prefActual.profundidad_gastos,
    profundidad_ingresos: prefActual.profundidad_ingresos,
    profundidad_inversiones: prefActual.profundidad_inversiones,
  });

  const opcionesFlujo = [
    { valor: 'oculto', texto: 'Solo cifra' },
    { valor: 'normal', texto: 'Estándar' },
    { valor: 'profundo', texto: 'Profundo' },
  ];
  const opcionesInv = [
    { valor: 'normal', texto: 'Resumen' },
    { valor: 'profundo', texto: 'Profundo' },
  ];

  const cuerpo = h('div', { class: 'dialogo-campos' },
    h('div', { class: 'campo' },
      h('span', { class: 'etiqueta' }, 'Plantillas rápidas'),
      h('div', { class: 'acciones-campo' }, Object.values(PLANTILLAS).map((pl) => h('button', {
        type: 'button', class: 'boton pequeno',
        onclick: () => aplicarEstado(pl),
      }, pl.nombre))),
      h('p', { class: 'ayuda' }, 'Puede partir de una plantilla y luego ajustar cada opción debajo.')),
    construirRadio('enfoque', 'Vista inicial al abrir', ENFOQUES_META),
    h('fieldset', null,
      h('legend', null, 'Cifras superiores'),
      h('div', { class: 'pref-checks' }, TARJETAS_META.map(([clave, texto]) => {
        const input = h('input', { type: 'checkbox', name: `tarjeta-${clave}`, checked: estadoForm.tarjetas.includes(clave) });
        checksTarjetas.set(clave, input);
        return h('label', { class: 'check' }, input, texto);
      }))),
    h('fieldset', { class: 'dialogo-campos' },
      h('legend', null, 'Qué tan profundo ver cada área'),
      construirRadio('profundidad_gastos', 'Gastos', opcionesFlujo),
      construirRadio('profundidad_ingresos', 'Ingresos', opcionesFlujo),
      construirRadio('profundidad_inversiones', 'Inversiones', opcionesInv)),
    h('fieldset', null,
      h('legend', null, 'Secciones del panel'),
      h('div', { class: 'pref-checks' }, SECCIONES_META.map(([clave, texto]) => {
        const input = h('input', { type: 'checkbox', name: `seccion-${clave}`, checked: estadoForm.secciones.includes(clave) });
        checksSecciones.set(clave, input);
        return h('label', { class: 'check' }, input, texto);
      }))));

  const guardar = h('button', { type: 'submit', class: 'boton primario' }, 'Guardar preferencias');
  const restablecer = h('button', {
    type: 'button', class: 'boton sutil',
    onclick: () => aplicarEstado(PREF_INICIO_DEFECTO),
  }, 'Restablecer');

  const dlg = abrirDialogo({
    titulo: 'Editar panel de Inicio',
    cuerpo,
    izquierda: [restablecer],
    pie: [guardar],
    sucio: () => leerActual() !== original,
    alEnviar: async () => {
      const nuevo = JSON.parse(leerActual());
      guardar.setAttribute('aria-disabled', 'true');
      try {
        await api('PUT', 'config', { inicio: nuevo });
        dlg.cerrar();
        avisar('Preferencias de Inicio guardadas.');
      } catch (e) {
        avisar(e.message, { tipo: 'error' });
      } finally {
        guardar.removeAttribute('aria-disabled');
      }
    },
  });
}

// ------------------------------------------------------------------- vista

function calcularVistaEfectiva(pref) {
  const tSet = new Set(pref.tarjetas);
  const sSet = new Set(pref.secciones);
  if (pref.enfoque === 'gastos') {
    return {
      tarjetas: new Set(['gastos', ...(tSet.has('deuda_tarjetas') ? ['deuda_tarjetas'] : [])]),
      secciones: new Set(['alertas', 'metas', 'ultimos'].filter((s) => sSet.has(s))),
      profGastos: 'profundo',
      profIngresos: 'oculto',
      profInversion: 'oculto',
      filtroMovs: 'gasto',
      soloMetaGasto: true,
    };
  }
  if (pref.enfoque === 'ingresos') {
    return {
      tarjetas: new Set(['ingresos']),
      secciones: new Set(['alertas', 'ultimos'].filter((s) => sSet.has(s))),
      profGastos: 'oculto',
      profIngresos: 'profundo',
      profInversion: 'oculto',
      filtroMovs: 'ingreso',
      soloMetaGasto: false,
    };
  }
  if (pref.enfoque === 'inversiones') {
    return {
      tarjetas: new Set(['invertido', ...(tSet.has('disponible') ? ['disponible'] : []), ...(tSet.has('efectivo') ? ['efectivo'] : [])]),
      secciones: new Set(['saldos', ...(sSet.has('alertas') ? ['alertas'] : [])]),
      profGastos: 'oculto',
      profIngresos: 'oculto',
      profInversion: 'profundo',
      filtroMovs: null,
      soloMetaGasto: false,
    };
  }
  return {
    tarjetas: tSet,
    secciones: sSet,
    profGastos: pref.profundidad_gastos,
    profIngresos: pref.profundidad_ingresos,
    profInversion: pref.profundidad_inversiones,
    filtroMovs: null,
    soloMetaGasto: false,
  };
}

export default {
  render(main, ruta) {
    const hoy = L.hoyISO();
    const pedido = ruta.params.get('mes');
    let mes = pedido && /^\d{4}-\d{2}$/.test(pedido) ? pedido : L.mesDe(hoy);
    const contenido = h('div');
    const enfoqueBox = h('div', { class: 'inicio-barra-enfoque' });
    const nombre = h('span', { class: 'mes-nombre', 'aria-live': 'polite' });
    const anterior = h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Mes anterior', dataset: { foco: 'mes-anterior' } }, icono('izquierda'));
    const siguiente = h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Mes siguiente', dataset: { foco: 'mes-siguiente' } }, icono('derecha'));
    const editarPanel = h('button', {
      type: 'button', class: 'boton pequeno', dataset: { foco: 'editar-panel' },
      onclick: () => dialogoPersonalizarInicio(normalizarPref(estado.datos.config.inicio)),
    }, icono('ajustes', { tam: 16 }), 'Editar panel');
    let deteneres = [];
    const limpiarObservadores = () => {
      deteneres.forEach((fn) => fn());
      deteneres = [];
    };

    const cambiarMes = (n) => {
      mes = L.sumarMeses(mes, n);
      reemplazarConsulta('inicio', new URLSearchParams(mes === L.mesDe(hoy) ? '' : `mes=${mes}`));
      pintar();
    };
    anterior.addEventListener('click', () => cambiarMes(-1));
    siguiente.addEventListener('click', () => cambiarMes(1));

    function pintar() {
      limpiarObservadores();
      const d = estado.datos;
      const pref = normalizarPref(d.config.inicio);
      const vista = calcularVistaEfectiva(pref);
      const r = L.resumenMes(d, mes);
      const rPrev = L.resumenMes(d, L.sumarMeses(mes, -1));
      const inv = L.resumenInversiones(d, mes, hoy);
      const esActual = mes === L.mesDe(hoy);
      const tot = L.totales(d, hoy);
      const per = L.resumenPersonas(d);
      const tarjetas = d.cuentas.filter((c) => c.tipo === 'credito' && !c.archivada).map((c) => L.estadoTarjeta(d, c, hoy));
      const nombreDelMes = L.nombreMes(mes, { anio: false });
      nombre.textContent = mayuscula(L.nombreMes(mes));
      siguiente.setAttribute('aria-disabled', String(mes >= L.mesDe(hoy)));
      const transcurridos = esActual ? Number(hoy.slice(8, 10)) : L.diasDelMes(mes).length;
      const sufijo = esActual ? 'del mes' : `de ${nombreDelMes}`;

      vaciar(enfoqueBox, grupoChips({
        nombre: 'inicio-enfoque',
        leyenda: 'Enfoque del panel',
        leyendaOculta: true,
        clase: 'segmentos inicio-enfoque',
        id: 'inicio-enfoque',
        valor: pref.enfoque,
        opciones: ENFOQUES_META,
        alCambiar: (valor) => {
          api('PUT', 'config', { inicio: { ...pref, enfoque: valor } })
            .catch((e) => avisar(e.message, { tipo: 'error' }));
        },
      }));

      const deudores = [...per.saldos].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
      const acreedores = [...per.saldos].filter(([, s]) => s < 0);
      const hayInversion = d.cuentas.some((c) => c.tipo === 'inversion' && !c.archivada);

      const tiles = [];
      if (vista.tarjetas.has('gastos')) {
        tiles.push(kpi(`Gastos ${sufijo}`, L.pesos(r.gastos), `Promedio diario ${L.pesos(Math.round(r.gastos / Math.max(1, transcurridos)))}`));
      }
      if (vista.tarjetas.has('ingresos')) {
        tiles.push(kpi(`Ingresos ${sufijo}`, L.pesos(r.ingresos), r.ingresosPorCategoria.length
          ? r.ingresosPorCategoria.slice(0, 2).map((x) => `${nombreCategoria(x.categoria_id)} ${L.pesos(x.total)}`).join(' · ') : 'Sin ingresos registrados'));
      }
      if (vista.tarjetas.has('ahorro')) {
        tiles.push(kpi(`Ahorro ${sufijo}`, L.pesos(r.ahorro, { signo: true }), 'Ingresos menos gastos'));
      }
      if (vista.tarjetas.has('disponible')) {
        tiles.push(kpi('Disponible hoy', L.pesos(tot.disponible), 'Cuentas disponibles y efectivo'));
      }
      if (vista.tarjetas.has('efectivo')) {
        tiles.push(kpi('Efectivo', L.pesos(tot.efectivo), 'Lo que tiene en la mano'));
      }
      if (vista.tarjetas.has('me_deben')) {
        tiles.push(kpi('Me deben', L.pesos(per.meDeben), deudores.length
          ? `${deudores.length} ${deudores.length === 1 ? 'persona' : 'personas'}${per.debo ? ` · Usted debe ${L.pesos(per.debo)}` : ''}`
          : per.debo ? `Usted debe ${L.pesos(per.debo)}` : 'Nadie le debe'));
      }
      if (vista.tarjetas.has('deuda_tarjetas')) {
        for (const t of tarjetas) {
          const subTarjeta = t.sinInicial
            ? 'Falta la deuda de partida'
            : t.anteriorPagada
              ? (t.proximo.pendiente > 0
                ? `Pago ${L.fechaCorta(t.anterior.pago)} al día · Siguiente ${L.pesos(t.proximo.pendiente)} el ${L.fechaCorta(t.proximo.pago)}`
                : `Factura del ${L.fechaCorta(t.anterior.pago)} pagada`)
              : t.proximo.pendiente > 0
                ? `Próximo pago ${L.pesos(t.proximo.pendiente)} el ${L.fechaCorta(t.proximo.pago)}`
                : 'Nada pendiente por pagar';
          tiles.push(kpi(`Deuda ${t.cuenta.nombre}`, L.pesos(t.deuda), subTarjeta));
        }
      }
      if (vista.tarjetas.has('invertido') && (tot.invertido || hayInversion || pref.enfoque === 'inversiones')) {
        tiles.push(kpi('Invertido', L.pesos(tot.invertido), 'Solo lo aportado'));
      }
      if (pref.enfoque === 'inversiones') {
        tiles.push(kpi(`Aportes ${sufijo}`, L.pesos(inv.aportesMes), inv.retirosMes > 0 ? `Retiros ${L.pesos(inv.retirosMes)}` : 'Aportes a inversión'));
      }

      const metas = [];
      if (vista.secciones.has('metas')) {
        const tope = d.config.tope_gasto;
        if (tope || vista.tarjetas.has('gastos')) {
          if (tope) {
            const f = r.gastos / tope;
            const [nivel, texto, ic] = f > 1
              ? ['critico', `Pasó el tope por ${L.pesos(r.gastos - tope)}`, 'alerta']
              : f >= 0.8 ? ['serio', `Cerca del tope: quedan ${L.pesos(tope - r.gastos)}`, 'alerta']
                : ['bien', `Va bien: quedan ${L.pesos(tope - r.gastos)}`, 'bien'];
            metas.push(medidor({ titulo: 'Tope de gasto', valor: r.gastos, maximo: tope, cifras: `${L.pesos(r.gastos)} de ${L.pesos(tope)}`, nivel, texto, iconoEstado: ic }));
          } else {
            metas.push(sinMeta('Tope de gasto', 'Sin tope de gasto mensual.'));
          }
        }
        const meta = d.config.meta_ahorro;
        if (!vista.soloMetaGasto && (meta || vista.tarjetas.has('ahorro'))) {
          if (meta) {
            const [nivel, texto, ic] = r.ahorro >= meta
              ? ['bien', 'Meta cumplida', 'bien']
              : r.ahorro < 0 ? ['serio', `Este mes ha gastado ${L.pesos(-r.ahorro)} más de lo que le entró`, 'alerta']
                : ['', `Faltan ${L.pesos(meta - r.ahorro)}`, 'info'];
            metas.push(medidor({ titulo: 'Meta de ahorro', valor: r.ahorro, maximo: meta, cifras: `${L.pesos(r.ahorro)} de ${L.pesos(meta)}`, nivel, texto, iconoEstado: ic }));
          } else {
            metas.push(sinMeta('Meta de ahorro', 'Sin meta de ahorro mensual.'));
          }
        }
        for (const t of tarjetas) {
          if (!t.cupo) continue;
          const f = t.deuda / t.cupo;
          const [nivel, ic] = f > 0.9 ? ['critico', 'alerta'] : f >= 0.7 ? ['serio', 'alerta'] : ['', 'info'];
          metas.push(medidor({
            titulo: `Cupo de ${t.cuenta.nombre}`, valor: t.deuda, maximo: t.cupo, cifras: `${L.pesos(t.deuda)} de ${L.pesos(t.cupo)}`,
            nivel, texto: `Disponible ${L.pesos(Math.max(0, t.disponible))}`, iconoEstado: ic,
          }));
        }
      }

      const cuentasMostrar = d.cuentas.filter((c) => !c.archivada && (pref.enfoque !== 'inversiones' || c.tipo !== 'credito'));
      const filasCuentas = cuentasMostrar.map((c) => {
        const s = tot.saldos.get(c.id) ?? 0;
        let valor;
        if (c.saldo_inicial == null && c.tipo !== 'inversion') valor = h('a', { href: '#/cierre' }, 'Falta el saldo de partida');
        else if (c.tipo === 'credito') valor = `Debe ${L.pesos(L.deudaDe(s))}`;
        else valor = L.pesos(s);
        return h('tr', null, h('td', null, c.nombre, h('span', { class: 'tipo' }, nombreTipoCuenta(c))), h('td', { class: 'monto' }, valor));
      });

      const mostrarMetas = vista.secciones.has('metas') && metas.length > 0;
      const mostrarSaldos = vista.secciones.has('saldos');
      const bloqueSuperior = [];
      if (mostrarMetas) {
        bloqueSuperior.push(h('section', { class: 'tarjeta', 'aria-labelledby': 'metas-titulo' },
          h('h2', { id: 'metas-titulo' }, esActual ? 'Metas del mes' : `Metas de ${nombreDelMes}`),
          h('div', { class: 'medidores' }, metas)));
      }
      if (mostrarSaldos) {
        bloqueSuperior.push(h('section', { class: 'tarjeta', 'aria-labelledby': 'cuentas-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'cuentas-titulo' }, 'Saldos de hoy'), h('a', { href: '#/cierre' }, 'Cierre del día')),
          h('table', { class: 'cuentas-tabla' }, h('tbody', null, filasCuentas,
            h('tr', { class: 'total' }, h('td', null, 'Disponible (cuentas y efectivo)'), h('td', { class: 'monto' }, L.pesos(tot.disponible)))))));
      }

      const bloquesAnalisis = [];
      if (vista.profInversion === 'profundo' && pref.enfoque === 'inversiones') {
        bloquesAnalisis.push(seccionInversiones({ inv, nombreDelMes }));
      }
      if (vista.profGastos !== 'oculto') {
        const diarioGastos = graficoDiario({
          dias: r.porDia, total: r.gastos, mes, hoy, nombrePlural: 'Gastado',
          singular: 'gasto', plural: 'gastos', textoVacio: 'Sin gastos', filtroTipo: 'gasto',
        });
        deteneres.push(diarioGastos.detener);
        bloquesAnalisis.push(
          h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'categorias-gasto-titulo' },
            h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'categorias-gasto-titulo' }, `Gastos por categoría · ${mayuscula(nombreDelMes)}`),
              h('span', { class: 'suave' }, `Total ${L.pesos(r.gastos)}`)),
            r.porCategoria.length
              ? barrasCategorias({ lista: r.porCategoria, total: r.gastos, mes, tipo: 'gasto', etiquetaPlural: 'Gastos', desplegarSubs: vista.profGastos === 'profundo' })
              : h('p', { class: 'vacio' }, 'No hay gastos en este mes.')),
          h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'dias-gasto-titulo' },
            h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'dias-gasto-titulo' }, `Gastos por día · ${mayuscula(nombreDelMes)}`),
              h('span', { class: 'suave' }, 'Toque un día para ver sus movimientos')),
            diarioGastos.elementos));
        if (vista.profGastos === 'profundo') {
          bloquesAnalisis.push(seccionProfundidad({
            titulo: 'Gastos en detalle', total: r.gastos, anteriorTotal: rPrev.gastos, n: r.nGastos,
            mayor: r.mayorGasto, porCuenta: r.gastosPorCuenta, mes, tipo: 'gasto', nombreDelMes,
          }));
        }
      }
      if (vista.profIngresos !== 'oculto') {
        bloquesAnalisis.push(
          h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'categorias-ingreso-titulo' },
            h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'categorias-ingreso-titulo' }, `Ingresos por categoría · ${mayuscula(nombreDelMes)}`),
              h('span', { class: 'suave' }, `Total ${L.pesos(r.ingresos)}`)),
            r.ingresosPorCategoria.length
              ? barrasCategorias({ lista: r.ingresosPorCategoria, total: r.ingresos, mes, tipo: 'ingreso', etiquetaPlural: 'Ingresos' })
              : h('p', { class: 'vacio' }, 'No hay ingresos en este mes.')));
        if (vista.profIngresos === 'profundo') {
          const diarioIngresos = graficoDiario({
            dias: r.ingresosPorDia, total: r.ingresos, mes, hoy, nombrePlural: 'Ingresado',
            singular: 'ingreso', plural: 'ingresos', textoVacio: 'Sin ingresos', filtroTipo: 'ingreso',
          });
          deteneres.push(diarioIngresos.detener);
          bloquesAnalisis.push(
            h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'dias-ingreso-titulo' },
              h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'dias-ingreso-titulo' }, `Ingresos por día · ${mayuscula(nombreDelMes)}`),
                h('span', { class: 'suave' }, 'Toque un día para ver sus movimientos')),
              diarioIngresos.elementos),
            seccionProfundidad({
              titulo: 'Ingresos en detalle', total: r.ingresos, anteriorTotal: rPrev.ingresos, n: r.nIngresos,
              mayor: r.mayorIngreso, porCuenta: r.ingresosPorCuenta, mes, tipo: 'ingreso', nombreDelMes,
            }));
        }
      }
      if (vista.profInversion === 'profundo' && pref.enfoque !== 'inversiones') {
        bloquesAnalisis.push(seccionInversiones({ inv, nombreDelMes }));
      }

      const filtrarUltimos = () => {
        const lista = vista.filtroMovs === 'gasto'
          ? d.movimientos.filter((m) => L.efectos(m).gasto > 0)
          : vista.filtroMovs === 'ingreso'
            ? d.movimientos.filter((m) => L.efectos(m).ingreso > 0)
            : d.movimientos;
        return lista.slice(-8).reverse();
      };
      const ultimos = vista.secciones.has('ultimos') ? filtrarUltimos() : [];
      const mostrarUltimos = vista.secciones.has('ultimos');
      const mostrarPersonas = vista.secciones.has('personas');
      const bloqueInferior = [];
      if (mostrarUltimos) {
        const tituloUltimos = vista.filtroMovs === 'gasto' ? 'Últimos gastos'
          : vista.filtroMovs === 'ingreso' ? 'Últimos ingresos' : 'Últimos movimientos';
        const hrefUltimos = vista.filtroMovs ? `#/movimientos?tipo=${vista.filtroMovs}` : '#/movimientos';
        bloqueInferior.push(h('section', { class: 'tarjeta', 'aria-labelledby': 'ultimos-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'ultimos-titulo' }, tituloUltimos), h('a', { href: hrefUltimos }, 'Ver todos')),
          ultimos.length ? h('ul', { class: 'movs' }, ultimos.map((m) => filaMovimiento(m, { mostrarFecha: true }))) : h('p', { class: 'vacio' }, 'Todavía no hay movimientos.')));
      }
      if (mostrarPersonas) {
        bloqueInferior.push(h('section', { class: 'tarjeta', 'aria-labelledby': 'personas-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'personas-titulo' }, 'Personas'), h('a', { href: '#/personas' }, 'Ver todas')),
          deudores.length || acreedores.length
            ? h('table', { class: 'cuentas-tabla' }, h('tbody', null,
              deudores.slice(0, 6).map(([id, s]) => h('tr', null, h('td', null, h('a', { href: `#/personas/${id}` }, nombrePersona(id)), h('span', { class: 'tipo' }, 'Le debe')), h('td', { class: 'monto' }, L.pesos(s)))),
              acreedores.map(([id, s]) => h('tr', null, h('td', null, h('a', { href: `#/personas/${id}` }, nombrePersona(id)), h('span', { class: 'tipo' }, 'Usted le debe')), h('td', { class: 'monto' }, L.pesos(-s))))))
            : h('p', { class: 'vacio' }, 'Nadie le debe y usted no le debe a nadie.')));
      }

      const alertasEl = vista.secciones.has('alertas') ? alertas(d, hoy, tarjetas) : null;
      const nadaVisible = !alertasEl && !tiles.length && !bloqueSuperior.length && !bloquesAnalisis.length && !bloqueInferior.length;
      vaciar(contenido,
        alertasEl,
        tiles.length ? h('section', { 'aria-label': 'Cifras principales' }, h('div', { class: 'kpis' }, tiles)) : null,
        bloqueSuperior.length
          ? h('div', { class: bloqueSuperior.length > 1 ? 'rejilla rejilla-2' : 'seccion' }, bloqueSuperior)
          : null,
        bloquesAnalisis,
        bloqueInferior.length
          ? h('div', { class: `${bloqueInferior.length > 1 ? 'rejilla rejilla-2 ' : ''}seccion` }, bloqueInferior)
          : null,
        nadaVisible ? h('p', { class: 'vacio' }, 'No hay bloques activos en Inicio. Use «Editar panel» para elegir qué ver.') : null);
    }

    vaciar(main,
      h('div', { class: 'cabecera' },
        h('h1', null, 'Inicio'),
        h('div', { class: 'grupo' },
          h('div', { class: 'mes-selector', role: 'group', 'aria-label': 'Mes' }, anterior, nombre, siguiente),
          editarPanel)),
      enfoqueBox,
      contenido);
    pintar();

    return {
      actualizar: () => {
        const foco = document.activeElement?.dataset?.foco;
        const enEnfoque = document.activeElement?.closest?.('#inicio-enfoque');
        pintar();
        if (enEnfoque) {
          main.querySelector('#inicio-enfoque input:checked')?.focus({ preventScroll: true });
        } else if (foco) {
          main.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
        }
      },
      salir: () => limpiarObservadores(),
    };
  },
};
