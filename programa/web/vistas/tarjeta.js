// Tarjeta de crédito: cuánto debe, cuánto pagar y cuándo, cuotas y el periodo actual.
import {
  h, icono, vaciar, avisar, campoMonto, leerMonto, ponerMonto, grupoChips, mostrarError, limpiarErrores, uid,
} from '../ui.js';
import { estado, api } from '../estado.js';
import { filaMovimiento, editarMovimiento, detallePorDefecto } from '../formulario.js';
import { dialogoCuenta } from './ajustes.js';
import * as L from '../logica.js';

function recordada() {
  try {
    return JSON.parse(localStorage.getItem('ultimo.cuenta.transferencia'));
  } catch {
    return null;
  }
}

function formularioInicial(c, t) {
  const id = uid('inicial');
  const caja = campoMonto({ id, requerido: true, describedby: `${id}-ayuda` });
  const input = caja.querySelector('input');
  const boton = h('button', { type: 'submit', class: 'boton primario' }, 'Guardar deuda de hoy');
  const form = h('form', { class: 'form-linea', novalidate: true },
    h('div', { class: 'campo', dataset: { campo: 'deuda' } }, h('label', { for: id }, 'Deuda total hoy según su banco o extracto'), caja,
      h('p', { class: 'ayuda', id: `${id}-ayuda` }, 'Si no debe nada, escriba 0.')),
    boton);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErrores(form);
    const deuda = leerMonto(input);
    if (deuda == null || deuda < 0) {
      mostrarError(form.querySelector('[data-campo=deuda]'), 'Escriba cuánto debe hoy (0 si no debe nada).');
      input.focus();
      return;
    }
    const hoy = L.hoyISO();
    const registro = L.saldosCuentas(estado.datos, hoy).get(c.id) ?? 0;
    boton.setAttribute('aria-disabled', 'true');
    try {
      await api('POST', 'lote', {
        operaciones: [
          { op: 'actualizar', entidad: 'cuentas', id: c.id, datos: { saldo_inicial: -deuda - registro } },
          { op: 'guardar_cierre', datos: { fecha: hoy, cuenta_id: c.id, saldo_real: -deuda, nota: 'Deuda de partida' } },
        ],
      });
      avisar(`Listo: desde hoy el programa lleva la deuda de ${c.nombre}.`);
    } catch (err) {
      avisar(err.message, { tipo: 'error' });
    } finally {
      boton.removeAttribute('aria-disabled');
    }
  });
  return h('section', { class: 'tarjeta', 'aria-labelledby': `${id}-titulo` },
    h('h2', { id: `${id}-titulo` }, 'Empiece con la deuda de hoy'),
    h('p', null, `Escriba cuánto debe hoy en ${c.nombre}. Desde ahí el programa suma sus compras y resta sus pagos.`),
    form);
}

function formularioPago(c, t) {
  const id = uid('pago');
  const hoy = L.hoyISO();
  const d = estado.datos;
  const origenes = d.cuentas.filter((x) => !x.archivada && (x.tipo === 'banco' || x.tipo === 'efectivo'));
  let origen = origenes.some((x) => x.id === recordada()) ? recordada() : origenes[0]?.id ?? null;
  const sugerido = t.proximo.pendiente || t.deuda || null;
  const caja = campoMonto({ id: `${id}-monto`, valor: sugerido, requerido: true });
  const monto = caja.querySelector('input');
  const fecha = h('input', { type: 'date', id: `${id}-fecha`, value: hoy, min: '2000-01-01', max: '2100-12-31' });
  const boton = h('button', { type: 'submit', class: 'boton primario' }, icono('check', { tam: 18 }), 'Registrar pago');
  const atajos = [];
  if (t.proximo.pendiente > 0) atajos.push(['Lo del próximo pago', t.proximo.pendiente]);
  if (t.deuda > 0 && t.deuda !== t.proximo.pendiente) atajos.push(['Toda la deuda', t.deuda]);
  const form = h('form', { novalidate: true, class: 'form-mov' },
    h('div', { class: 'form-fila' },
      h('div', { class: 'campo', dataset: { campo: 'monto' } }, h('label', { for: `${id}-monto` }, 'Cuánto pagó'), caja,
        atajos.length ? h('div', { class: 'persona-rapida' }, atajos.map(([texto, valor]) => h('button', {
          type: 'button', class: 'boton pequeno', onclick: () => { ponerMonto(monto, valor); monto.focus(); },
        }, `${texto}: ${L.pesos(valor)}`))) : null),
      h('div', { class: 'campo', dataset: { campo: 'fecha' } }, h('label', { for: `${id}-fecha` }, 'Fecha del pago'), fecha)),
    grupoChips({
      nombre: `${id}-origen`, leyenda: '¿Desde qué cuenta pagó?', campo: 'cuenta_id', valor: origen,
      opciones: origenes.map((x) => ({ valor: x.id, texto: x.nombre })),
      alCambiar: (v) => { origen = Number(v); },
    }),
    h('div', { class: 'form-pie' }, boton));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErrores(form);
    const valor = leerMonto(monto);
    if (!(valor > 0)) {
      mostrarError(form.querySelector('[data-campo=monto]'), 'Escriba cuánto pagó.');
      monto.focus();
      return;
    }
    if (!origen) {
      mostrarError(form.querySelector('[data-campo=cuenta_id]'), 'Elija la cuenta.');
      return;
    }
    boton.setAttribute('aria-disabled', 'true');
    localStorage.setItem('ultimo.cuenta.transferencia', JSON.stringify(origen));
    try {
      const r = await api('POST', 'movimientos', {
        tipo: 'transferencia', fecha: fecha.value || hoy, monto: valor, cuenta_id: origen, destino_id: c.id,
        detalle: detallePorDefecto('transferencia', { cuenta: estado.idx.cuentas.get(origen), destino: c }), comentario: '',
      });
      avisar(`Pago registrado: ${L.pesos(valor)}.`, {
        accion: {
          texto: 'Deshacer', icono: 'deshacer',
          alHacer: async () => {
            await api('DELETE', `movimientos/${r.id}`);
            avisar('Se deshizo el pago.');
          },
        },
      });
    } catch (err) {
      avisar(err.message, { tipo: 'error' });
    } finally {
      boton.removeAttribute('aria-disabled');
    }
  });
  return form;
}

const corteElegido = new Map();

function reglaTarjeta(c, t) {
  const mesPago = t.abierta.pagoMismoMes ? 'del mismo mes' : 'del mes siguiente';
  const reglaCorte = t.incluyeDia
    ? `compras del día ${c.dia_corte} cierran el ciclo`
    : `compras del día ${c.dia_corte} abren el nuevo ciclo`;
  return `Corte el día ${c.dia_corte} (${reglaCorte}); pago a más tardar el día ${c.dia_pago} ${mesPago}.`;
}

function formularioExtracto(c, f, { mostrarPagos }) {
  const id = uid('extracto');
  const caja = campoMonto({ id, valor: f.extracto?.valor ?? null, describedby: `${id}-ayuda` });
  const input = caja.querySelector('input');
  input.name = 'valor';
  const guardar = h('button', { type: 'submit', class: 'boton' }, 'Usar este valor');
  const quitar = f.extracto ? h('button', {
    type: 'button', class: 'enlace-boton',
    onclick: async () => {
      try {
        await api('DELETE', `extractos/${f.extracto.id}`);
        avisar('Se volvió al valor calculado.');
      } catch (e) {
        avisar(e.message, { tipo: 'error' });
      }
    },
  }, `Volver al valor calculado (${L.pesos(f.calculado)})`) : null;

  const desdePagos = L.sumarDias(f.hasta, 1);
  const filas = [
    [h('dt', null, 'Ciclo'), h('dd', null, `${L.fechaCorta(f.desde)} – ${L.fechaCorta(f.hasta)} · vence ${L.fechaCorta(f.pago)}`)],
    [h('dt', null, f.extracto ? 'Extracto ingresado' : 'Calculado al corte'),
      h('dd', { class: 'monto' }, L.pesos(f.base), f.extracto ? h('span', { class: 'ayuda-inline' }, ` (calc. ${L.pesos(f.calculado)})`) : null)],
  ];
  if (mostrarPagos || f.pagosDespues > 0) {
    filas.push([
      h('dt', null, `Pagos desde el ${L.fechaCorta(desdePagos)}`),
      h('dd', { class: 'monto' }, f.pagosDespues > 0 ? L.pesos(-f.pagosDespues) : '$0'),
    ]);
  }
  filas.push([
    h('dt', { class: 'total' }, 'Pendiente de este corte'),
    h('dd', { class: `monto total${f.pagada ? ' pagada' : ''}` }, f.pagada ? '$0 · Pagada' : L.pesos(f.pendiente)),
  ]);

  const form = h('form', { novalidate: true },
    h('dl', { class: 'extracto-desglose' }, filas.flat()),
    h('div', { class: 'form-linea' },
      h('div', { class: 'campo', dataset: { campo: 'valor' } },
        h('label', { for: id }, `Valor total del extracto (corte ${L.fechaCorta(f.corte)})`), caja),
      guardar),
    h('p', { class: 'ayuda', id: `${id}-ayuda` }, f.extracto
      ? `Está usando el valor del extracto al cierre. Los pagos hechos después del ${L.fechaCorta(f.hasta)} se descuentan solos. `
      : `Escriba el total que mostró el extracto al cierre (antes de pagos posteriores; los pagos desde el ${L.fechaCorta(desdePagos)} se descuentan solos). El programa calcula ${L.pesos(f.calculado)}.`,
      quitar));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    limpiarErrores(form);
    const valor = leerMonto(input);
    if (valor == null || valor < 0) {
      mostrarError(form.querySelector('[data-campo=valor]'), 'Escriba el valor de la factura.');
      input.focus();
      return;
    }
    guardar.setAttribute('aria-disabled', 'true');
    try {
      await api('PUT', 'extractos', { cuenta_id: c.id, corte: f.corte, valor });
      avisar('Listo: se usa el valor del extracto para este corte.');
    } catch (err) {
      avisar(err.message, { tipo: 'error' });
    } finally {
      guardar.removeAttribute('aria-disabled');
    }
  });
  return form;
}

function panelExtracto(c, t) {
  const mostrarSelector = t.enVentanaPago || t.vencido > 0 || Boolean(t.anterior.extracto);
  const defecto = (t.proximo.cerrada || t.anteriorPagada || t.vencido > 0 || Boolean(t.anterior.extracto)) ? 'anterior' : 'abierta';
  const guardado = corteElegido.get(c.id);
  let elegido = mostrarSelector && guardado && guardado.ref === `${t.anterior.corte}|${t.abierta.corte}` ? guardado.modo : defecto;
  if (!mostrarSelector) elegido = 'abierta';

  const cuerpo = h('div');
  const pintar = () => {
    const f = elegido === 'anterior' ? t.anterior : t.abierta;
    vaciar(cuerpo, formularioExtracto(c, f, { mostrarPagos: elegido === 'anterior' }));
  };
  pintar();

  if (!mostrarSelector) return cuerpo;

  const notaAnterior = t.anterior.pagada
    ? 'Pagada'
    : t.vencido > 0
      ? 'Vencida'
      : `Vence ${L.fechaCorta(t.anterior.pago)}`;
  const selector = grupoChips({
    nombre: uid('corte-sel'),
    leyenda: 'Corte a revisar o ajustar',
    leyendaOculta: true,
    clase: 'segmentos auto extracto-selector',
    valor: elegido,
    opciones: [
      { valor: 'anterior', texto: `Corte ${L.fechaCorta(t.anterior.corte)}`, nota: notaAnterior },
      { valor: 'abierta', texto: `Corte ${L.fechaCorta(t.abierta.corte)}`, nota: 'En curso' },
    ],
    alCambiar: (v) => {
      elegido = v;
      corteElegido.set(c.id, { ref: `${t.anterior.corte}|${t.abierta.corte}`, modo: v });
      pintar();
    },
  });
  return h('div', { class: 'extracto-panel' }, selector, cuerpo);
}

function seccionTarjeta(c, { unica }) {
  const d = estado.datos;
  const hoy = L.hoyISO();
  const t = L.estadoTarjeta(d, c, hoy);
  const p = t.proximo;
  const compras = t.periodo.filter((x) => x.d < 0).reduce((s, x) => s - x.d, 0);
  const pagosPeriodo = t.periodo.filter((x) => x.d > 0).reduce((s, x) => s + x.d, 0);
  const Titulo = unica ? 'h1' : 'h2';
  const fraccion = t.cupo ? Math.min(1, t.deuda / t.cupo) : 0;
  const nivel = fraccion > 0.9 ? 'critico' : fraccion >= 0.7 ? 'serio' : '';

  const encabezado = h('div', { class: 'cabecera' },
    h(Titulo, null, c.nombre),
    h('div', { class: 'grupo' },
      h('button', { type: 'button', class: 'boton', onclick: () => dialogoCuenta(c) }, icono('ajustes', { tam: 18 }), 'Cupo y fechas')));

  if (t.sinInicial) {
    return [encabezado, formularioInicial(c, t),
      h('p', { class: 'ayuda seccion' }, reglaTarjeta(c, t))];
  }

  let textoProximo;
  if (p.cerrada) {
    textoProximo = `Factura del corte del ${L.fechaCorta(p.corte)} (${L.fechaCorta(p.desde)} – ${L.fechaCorta(p.hasta)}). Fecha límite: ${L.fechaLarga(p.pago)}.`;
  } else if (t.anteriorPagada) {
    textoProximo = `Factura del ${L.fechaCorta(t.anterior.corte)} (vence ${L.fechaCorta(t.anterior.pago)}) ya cubierta. Este periodo corta el ${L.fechaCorta(p.corte)} y se paga a más tardar el ${L.fechaLarga(p.pago)}.`;
  } else {
    textoProximo = `Lo que lleva este periodo (${L.fechaCorta(p.desde)} – ${L.fechaCorta(p.hasta)}, corte ${L.fechaCorta(p.corte)}). Se paga a más tardar el ${L.fechaLarga(p.pago)}.`;
  }

  const detalleProximo = p.cerrada && p.pagosDespues > 0
    ? `${p.extracto ? 'Extracto' : 'Al corte'} ${L.pesos(p.base)} − pagos ${L.pesos(p.pagosDespues)}.`
    : p.extracto
      ? 'Usa el valor que usted escribió del extracto.'
      : null;

  return [
    encabezado,
    t.vencido > 0 ? h('ul', { class: 'alertas' }, h('li', { class: 'alerta peligro' }, h('span', { class: 'alerta-icono' }, icono('alerta')),
      h('p', null, `Quedaron ${L.pesos(t.vencido)} sin pagar de la factura anterior: la fecha límite ya pasó.`))) : null,
    h('section', { class: 'tarjeta', 'aria-label': 'Resumen' },
      h('div', { class: 'tarjeta-resumen' },
        h('div', { class: 'dato-grande' }, h('p', { class: 'kpi-titulo' }, 'Deuda total'), h('p', { class: 'valor' }, L.pesos(t.deuda)),
          t.cupo ? h('p', { class: 'ayuda' }, `Cupo ${L.pesos(t.cupo)} · Disponible ${L.pesos(Math.max(0, t.disponible))}`) : null),
        h('div', { class: 'dato-grande' }, h('p', { class: 'kpi-titulo' }, p.pendiente > 0 ? 'Próximo pago' : 'Próximo pago: nada pendiente'),
          h('p', { class: 'valor' }, L.pesos(p.pendiente)), h('p', { class: 'ayuda' }, textoProximo),
          detalleProximo ? h('p', { class: 'ayuda' }, detalleProximo) : null),
        h('div', { class: 'dato-grande' }, h('p', { class: 'kpi-titulo' }, `Periodo ${L.fechaCorta(t.abierta.desde)} – ${L.fechaCorta(t.abierta.hasta)}`),
          h('p', { class: 'valor' }, L.pesos(compras)), h('p', { class: 'ayuda' }, `En compras${pagosPeriodo ? ` · Pagos ${L.pesos(pagosPeriodo)}` : ''}`))),
      t.cupo ? h('div', { class: `medidor seccion ${nivel}`.trim() },
        h('div', { class: 'medidor-cabeza' }, h('h3', { id: `cupo-${c.id}` }, 'Cupo usado'), h('span', { class: 'medidor-cifras' }, `${Math.round(fraccion * 100)} %`)),
        h('div', {
          class: 'pista', role: 'meter', 'aria-labelledby': `cupo-${c.id}`, 'aria-valuemin': 0, 'aria-valuemax': t.cupo,
          'aria-valuenow': Math.min(t.deuda, t.cupo), 'aria-valuetext': `${L.pesos(t.deuda)} de ${L.pesos(t.cupo)}`,
        }, h('div', { class: 'relleno', estilo: { '--p': `${(fraccion * 100).toFixed(1)}%` } }))) : null),
    h('div', { class: 'rejilla rejilla-2' },
      h('section', { class: 'tarjeta', 'aria-labelledby': `pagar-${c.id}` },
        h('h2', { id: `pagar-${c.id}` }, 'Registrar un pago a la tarjeta'),
        formularioPago(c, t)),
      h('section', { class: 'tarjeta', 'aria-labelledby': `factura-${c.id}` },
        h('h2', { id: `factura-${c.id}` }, 'Factura o extracto'),
        panelExtracto(c, t),
        h('p', { class: 'ayuda seccion' }, reglaTarjeta(c, t)))),
    h('section', { class: 'tarjeta seccion', 'aria-labelledby': `cuotas-${c.id}` },
      h('h2', { id: `cuotas-${c.id}` }, 'Compras a cuotas'),
      t.cuotas.length
        ? h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla' },
          h('thead', null, h('tr', null, ['Compra', 'Fecha', 'Total', 'Cuotas', 'Cada cuota', 'Falta por facturar', 'Última cuota', ''].map((x, i) =>
            h('th', { scope: 'col', class: [2, 4, 5].includes(i) ? 'monto' : null }, x)))),
          h('tbody', null, t.cuotas.map((x) => h('tr', null,
            h('td', null, x.m.detalle), h('td', null, L.fechaCorta(x.m.fecha)), h('td', { class: 'monto' }, L.pesos(x.total)),
            h('td', null, `${x.facturadas} de ${x.n}`), h('td', { class: 'monto' }, L.pesos(x.valorCuota)),
            h('td', { class: 'monto' }, L.pesos(x.porFacturar)), h('td', null, L.fechaCorta(x.ultima, { anio: true })),
            h('td', null, h('button', { type: 'button', class: 'boton pequeno', dataset: { foco: `cuota-${x.m.id}` }, onclick: () => editarMovimiento(x.m.id) }, 'Ajustar')))))))
        : h('p', { class: 'vacio' }, 'No hay compras a cuotas. Al registrar un gasto con la tarjeta puede indicar el número de cuotas.')),
    h('section', { class: 'tarjeta seccion', 'aria-labelledby': `periodo-${c.id}` },
      h('h2', { id: `periodo-${c.id}` }, `Movimientos del periodo (${L.fechaCorta(t.abierta.desde)} – ${L.fechaCorta(t.abierta.hasta)})`),
      t.periodo.length
        ? h('ul', { class: 'movs' }, t.periodo.map(({ m }) => filaMovimiento(m, { mostrarFecha: true })))
        : h('p', { class: 'vacio' }, 'No hay movimientos en este periodo.')),
  ];
}

export default {
  render(main) {
    const tarjetas = estado.datos.cuentas.filter((c) => c.tipo === 'credito' && !c.archivada);
    if (!tarjetas.length) {
      vaciar(main, h('h1', null, 'Tarjeta de crédito'), h('p', null, 'No hay tarjetas de crédito activas. ', h('a', { href: '#/ajustes?ir=cuentas' }, 'Agregue una en Ajustes.')));
      return { titulo: 'Tarjeta' };
    }
    vaciar(main, tarjetas.map((c, i) => h('div', { class: i ? 'seccion' : null }, seccionTarjeta(c, { unica: tarjetas.length === 1 }))));
    if (tarjetas.length > 1) main.prepend(h('h1', null, 'Tarjetas de crédito'));
    return { titulo: tarjetas.length === 1 ? tarjetas[0].nombre : 'Tarjetas' };
  },
};
