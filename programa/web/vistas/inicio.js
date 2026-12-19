// Inicio: cifras del mes, metas, saldos, gastos por categoría y por día.
import { h, svg, icono, vaciar, anunciar, uid } from '../ui.js';
import { estado, nombreCategoria, nombreSub, nombrePersona } from '../estado.js';
import { filaMovimiento } from '../formulario.js';
import { reemplazarConsulta } from '../ruta.js';
import * as L from '../logica.js';

const porcentaje = new Intl.NumberFormat('es-CO', { style: 'percent', maximumFractionDigits: 0 });
const mayuscula = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : t);
const TIPO_CUENTA = { banco: 'Banco', efectivo: 'Efectivo', credito: 'Tarjeta de crédito', inversion: 'Inversión' };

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
// Devuelve [tope, divisiones]: entre 2 y 5 divisiones de 1, 2, 2,5 o 5 por potencia de 10.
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

function graficoDiario(resumen, hoy) {
  const contenedor = h('div', { class: 'grafico' });
  const burbuja = h('div', { class: 'burbuja', hidden: true, id: uid('burbuja') });
  const dias = resumen.porDia;
  const esActual = resumen.mes === L.mesDe(hoy);
  const transcurridos = esActual ? Number(hoy.slice(8, 10)) : dias.length;
  const promedio = Math.round(resumen.gastos / Math.max(1, transcurridos));
  let activo = -1;
  let geometria = null;
  let observador = null;

  const textoDia = (i) => {
    const d = dias[i];
    const fecha = `${L.diaSemana(d.fecha)} ${L.fechaCorta(d.fecha)}`;
    const valor = d.total > 0 ? `${L.pesos(d.total)} en ${d.n} ${d.n === 1 ? 'gasto' : 'gastos'}` : 'Sin gastos';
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
  const abrirDia = (i) => { location.hash = `#/movimientos?dia=${dias[i].fecha}`; };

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
      'aria-label': `Gastos por día de ${L.nombreMes(resumen.mes)}. Promedio ${L.pesos(promedio)} por día. Use las flechas para recorrer los días.`,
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
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Día'), h('th', { scope: 'col', class: 'monto' }, 'Gastado'), h('th', { scope: 'col', class: 'monto' }, 'Gastos'))),
      h('tbody', null, dias.filter((d) => d.total > 0).map((d) => h('tr', null,
        h('td', null, mayuscula(L.fechaLarga(d.fecha))), h('td', { class: 'monto' }, L.pesos(d.total)), h('td', { class: 'monto' }, d.n)))),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Promedio por día'), h('td', { class: 'monto' }, L.pesos(promedio)), h('td'))))));

  return { elementos: [contenedor, tabla], detener: () => observador?.disconnect() };
}

// --------------------------------------------------------- barras por categoría

function barrasCategorias(resumen) {
  const total = resumen.gastos;
  const max = resumen.porCategoria[0]?.total ?? 1;
  const contenedor = h('div', { class: 'grafico' });
  const burbuja = h('div', { class: 'burbuja', hidden: true, id: uid('burbuja') });
  const lista = h('ol', { class: 'barras', 'aria-label': 'Gastos por categoría, de mayor a menor' });
  const filas = resumen.porCategoria.map((c, i) => {
    const nombre = nombreCategoria(c.categoria_id) || 'Sin categoría';
    const enlace = h('a', {
      class: 'barra-fila', href: `#/movimientos?mes=${resumen.mes}&categoria=${c.categoria_id}`,
      tabindex: i === 0 ? 0 : -1, dataset: { foco: `categoria-${c.categoria_id}` },
    },
    h('span', { class: 'barra-nombre' }, nombre),
    h('span', { class: 'barra-zona' },
      h('span', { class: 'barra', estilo: { '--fraccion': String(c.total / max) } }),
      h('span', { class: 'barra-valor' }, L.pesos(c.total))));
    const mostrar = () => {
      const subs = c.subs.filter((s) => s.subcategoria_id).slice(0, 3).map((s) => `${nombreSub(s.subcategoria_id)} ${L.pesos(s.total)}`);
      vaciar(burbuja,
        h('strong', null, nombre), h('br'),
        `${c.n} ${c.n === 1 ? 'movimiento' : 'movimientos'} · ${porcentaje.format(c.total / total)} de los gastos`,
        subs.length ? [h('br'), subs.join(' · ')] : null);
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
    return enlace;
  });
  lista.append(...filas.map((f) => h('li', null, f)));
  lista.addEventListener('keydown', (e) => {
    const i = filas.indexOf(document.activeElement);
    if (i < 0) return;
    const destino = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: filas.length - 1 }[e.key];
    if (destino == null) return;
    e.preventDefault();
    const j = Math.max(0, Math.min(filas.length - 1, destino));
    filas.forEach((f, k) => f.setAttribute('tabindex', k === j ? '0' : '-1'));
    filas[j].focus();
  });
  contenedor.append(lista, burbuja);

  const tabla = h('details', { class: 'tabla-gemela' },
    h('summary', null, 'Ver como tabla'),
    h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla' },
      h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Categoría'), h('th', { scope: 'col', class: 'monto' }, 'Gastado'),
        h('th', { scope: 'col', class: 'monto' }, 'Parte del mes'), h('th', { scope: 'col', class: 'monto' }, 'Movimientos'))),
      h('tbody', null, resumen.porCategoria.flatMap((c) => [
        h('tr', null, h('th', { scope: 'row' }, nombreCategoria(c.categoria_id)), h('td', { class: 'monto' }, L.pesos(c.total)),
          h('td', { class: 'monto' }, porcentaje.format(c.total / total)), h('td', { class: 'monto' }, c.n)),
        ...c.subs.filter((s) => s.subcategoria_id).map((s) => h('tr', null,
          h('td', { class: 'suave' }, `  › ${nombreSub(s.subcategoria_id)}`), h('td', { class: 'monto suave' }, L.pesos(s.total)),
          h('td', { class: 'monto suave' }, porcentaje.format(s.total / total)), h('td'))),
      ])),
      h('tfoot', null, h('tr', null, h('th', { scope: 'row' }, 'Total'), h('td', { class: 'monto' }, L.pesos(total)), h('td'), h('td'))))));
  return [contenedor, tabla];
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

// ------------------------------------------------------------------- vista

export default {
  render(main, ruta) {
    const hoy = L.hoyISO();
    const pedido = ruta.params.get('mes');
    let mes = pedido && /^\d{4}-\d{2}$/.test(pedido) ? pedido : L.mesDe(hoy);
    const contenido = h('div');
    const nombre = h('span', { class: 'mes-nombre', 'aria-live': 'polite' });
    const anterior = h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Mes anterior', dataset: { foco: 'mes-anterior' } }, icono('izquierda'));
    const siguiente = h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Mes siguiente', dataset: { foco: 'mes-siguiente' } }, icono('derecha'));
    let detener = () => {};

    const cambiarMes = (n) => {
      mes = L.sumarMeses(mes, n);
      reemplazarConsulta('inicio', new URLSearchParams(mes === L.mesDe(hoy) ? '' : `mes=${mes}`));
      pintar();
    };
    anterior.addEventListener('click', () => cambiarMes(-1));
    siguiente.addEventListener('click', () => cambiarMes(1));

    function pintar() {
      detener();
      const d = estado.datos;
      const r = L.resumenMes(d, mes);
      const esActual = mes === L.mesDe(hoy);
      const tot = L.totales(d, hoy);
      const per = L.resumenPersonas(d);
      const tarjetas = d.cuentas.filter((c) => c.tipo === 'credito' && !c.archivada).map((c) => L.estadoTarjeta(d, c, hoy));
      const nombreDelMes = L.nombreMes(mes, { anio: false });
      nombre.textContent = mayuscula(L.nombreMes(mes));
      siguiente.setAttribute('aria-disabled', String(mes >= L.mesDe(hoy)));
      const transcurridos = esActual ? Number(hoy.slice(8, 10)) : L.diasDelMes(mes).length;
      const sufijo = esActual ? 'del mes' : `de ${nombreDelMes}`;

      const deudores = [...per.saldos].filter(([, s]) => s > 0).sort((a, b) => b[1] - a[1]);
      const acreedores = [...per.saldos].filter(([, s]) => s < 0);

      const tiles = [
        kpi(`Gastos ${sufijo}`, L.pesos(r.gastos), `Promedio diario ${L.pesos(Math.round(r.gastos / Math.max(1, transcurridos)))}`),
        kpi(`Ingresos ${sufijo}`, L.pesos(r.ingresos), r.ingresosPorCategoria.length
          ? r.ingresosPorCategoria.slice(0, 2).map((x) => `${nombreCategoria(x.categoria_id)} ${L.pesos(x.total)}`).join(' · ') : 'Sin ingresos registrados'),
        kpi(`Ahorro ${sufijo}`, L.pesos(r.ahorro, { signo: true }), 'Ingresos menos gastos'),
        kpi('Disponible hoy', L.pesos(tot.disponible), 'Bancos y efectivo'),
        kpi('Efectivo', L.pesos(tot.efectivo), 'Lo que tiene en la mano'),
        kpi('Me deben', L.pesos(per.meDeben), deudores.length
          ? `${deudores.length} ${deudores.length === 1 ? 'persona' : 'personas'}${per.debo ? ` · Usted debe ${L.pesos(per.debo)}` : ''}`
          : per.debo ? `Usted debe ${L.pesos(per.debo)}` : 'Nadie le debe'),
        ...tarjetas.map((t) => kpi(`Deuda ${t.cuenta.nombre}`, L.pesos(t.deuda), t.sinInicial
          ? 'Falta la deuda de partida'
          : t.proximo.pendiente > 0 ? `Próximo pago ${L.pesos(t.proximo.pendiente)} el ${L.fechaCorta(t.proximo.pago)}` : 'Nada pendiente por pagar')),
        tot.invertido ? kpi('Invertido', L.pesos(tot.invertido), 'Solo lo aportado') : null,
      ];

      const metas = [];
      const tope = d.config.tope_gasto;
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
      const meta = d.config.meta_ahorro;
      if (meta) {
        const [nivel, texto, ic] = r.ahorro >= meta
          ? ['bien', 'Meta cumplida', 'bien']
          : r.ahorro < 0 ? ['serio', `Este mes ha gastado ${L.pesos(-r.ahorro)} más de lo que le entró`, 'alerta']
            : ['', `Faltan ${L.pesos(meta - r.ahorro)}`, 'info'];
        metas.push(medidor({ titulo: 'Meta de ahorro', valor: r.ahorro, maximo: meta, cifras: `${L.pesos(r.ahorro)} de ${L.pesos(meta)}`, nivel, texto, iconoEstado: ic }));
      } else {
        metas.push(sinMeta('Meta de ahorro', 'Sin meta de ahorro mensual.'));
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

      const filasCuentas = d.cuentas.filter((c) => !c.archivada).map((c) => {
        const s = tot.saldos.get(c.id) ?? 0;
        let valor;
        if (c.saldo_inicial == null && c.tipo !== 'inversion') valor = h('a', { href: '#/cierre' }, 'Falta el saldo de partida');
        else if (c.tipo === 'credito') valor = `Debe ${L.pesos(L.deudaDe(s))}`;
        else valor = L.pesos(s);
        return h('tr', null, h('td', null, c.nombre, h('span', { class: 'tipo' }, TIPO_CUENTA[c.tipo])), h('td', { class: 'monto' }, valor));
      });

      const diario = graficoDiario(r, hoy);
      detener = diario.detener;
      const ultimos = d.movimientos.slice(-8).reverse();

      vaciar(contenido,
        alertas(d, hoy, tarjetas),
        h('section', { 'aria-label': 'Cifras principales' }, h('div', { class: 'kpis' }, tiles)),
        h('div', { class: 'rejilla rejilla-2' },
          h('section', { class: 'tarjeta', 'aria-labelledby': 'metas-titulo' },
            h('h2', { id: 'metas-titulo' }, esActual ? 'Metas del mes' : `Metas de ${nombreDelMes}`),
            h('div', { class: 'medidores' }, metas)),
          h('section', { class: 'tarjeta', 'aria-labelledby': 'cuentas-titulo' },
            h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'cuentas-titulo' }, 'Saldos de hoy'), h('a', { href: '#/cierre' }, 'Cierre del día')),
            h('table', { class: 'cuentas-tabla' }, h('tbody', null, filasCuentas,
              h('tr', { class: 'total' }, h('td', null, 'Disponible (bancos y efectivo)'), h('td', { class: 'monto' }, L.pesos(tot.disponible))))))),
        h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'categorias-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'categorias-titulo' }, `Gastos por categoría · ${mayuscula(nombreDelMes)}`),
            h('span', { class: 'suave' }, `Total ${L.pesos(r.gastos)}`)),
          r.porCategoria.length ? barrasCategorias(r) : h('p', { class: 'vacio' }, 'No hay gastos en este mes.')),
        h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'dias-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'dias-titulo' }, `Gastos por día · ${mayuscula(nombreDelMes)}`),
            h('span', { class: 'suave' }, 'Toque un día para ver sus movimientos')),
          diario.elementos),
        h('div', { class: 'rejilla rejilla-2 seccion' },
          h('section', { class: 'tarjeta', 'aria-labelledby': 'ultimos-titulo' },
            h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'ultimos-titulo' }, 'Últimos movimientos'), h('a', { href: '#/movimientos' }, 'Ver todos')),
            ultimos.length ? h('ul', { class: 'movs' }, ultimos.map((m) => filaMovimiento(m, { mostrarFecha: true }))) : h('p', { class: 'vacio' }, 'Todavía no hay movimientos.')),
          h('section', { class: 'tarjeta', 'aria-labelledby': 'personas-titulo' },
            h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'personas-titulo' }, 'Personas'), h('a', { href: '#/personas' }, 'Ver todas')),
            deudores.length || acreedores.length
              ? h('table', { class: 'cuentas-tabla' }, h('tbody', null,
                deudores.slice(0, 6).map(([id, s]) => h('tr', null, h('td', null, h('a', { href: `#/personas/${id}` }, nombrePersona(id)), h('span', { class: 'tipo' }, 'Le debe')), h('td', { class: 'monto' }, L.pesos(s)))),
                acreedores.map(([id, s]) => h('tr', null, h('td', null, h('a', { href: `#/personas/${id}` }, nombrePersona(id)), h('span', { class: 'tipo' }, 'Usted le debe')), h('td', { class: 'monto' }, L.pesos(-s))))))
              : h('p', { class: 'vacio' }, 'Nadie le debe y usted no le debe a nadie.'))));
    }

    vaciar(main,
      h('div', { class: 'cabecera' },
        h('h1', null, 'Inicio'),
        h('div', { class: 'mes-selector', role: 'group', 'aria-label': 'Mes' }, anterior, nombre, siguiente)),
      contenido);
    pintar();

    return {
      actualizar: () => {
        const foco = document.activeElement?.dataset?.foco;
        pintar();
        if (foco) main.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
      },
      salir: () => detener(),
    };
  },
};
