// Registrar: el formulario rápido, los gastos fijos y lo registrado hoy.
import { h, icono, vaciar, avisar } from '../ui.js';
import { estado, api } from '../estado.js';
import { formularioMovimiento, filaMovimiento } from '../formulario.js';
import * as L from '../logica.js';

let borrador = null; // conserva lo escrito si se va a otra sección y vuelve

function inicialDesde(params) {
  const inicial = {};
  const copiar = Number(params.get('copiar'));
  if (copiar) {
    const m = estado.idx.movimientos.get(copiar);
    if (m) Object.assign(inicial, L.aCarga(m), { fecha: L.hoyISO(), revisar: false });
  }
  const tipo = params.get('tipo');
  if (tipo && L.TIPOS[tipo]) inicial.tipo = tipo;
  for (const [param, campo] of [['persona', 'persona_id'], ['cuenta', 'cuenta_id'], ['destino', 'destino_id']]) {
    const v = Number(params.get(param));
    if (v) inicial[campo] = v;
  }
  const monto = Number(params.get('monto'));
  if (monto > 0) inicial.monto = Math.round(monto);
  return inicial;
}

export default {
  render(main, ruta) {
    const clave = ruta.consulta;
    let f;
    if (borrador && borrador.clave === clave && borrador.f.sucio()) {
      f = borrador.f;
    } else {
      f = formularioMovimiento({ inicial: inicialDesde(ruta.params) });
      borrador = { f, clave };
      const fijo = estado.idx.fijos.get(Number(ruta.params.get('fijo')));
      if (fijo) f.aplicarFijo(fijo);
    }

    const boton = h('button', { type: 'submit', class: 'boton primario' }, icono('check', { tam: 18 }), 'Guardar');
    const form = h('form', { novalidate: true, 'aria-labelledby': 'registrar-titulo' }, f.elemento,
      h('div', { class: 'form-pie' }, boton,
        h('button', { type: 'button', class: 'boton sutil', onclick: () => { f.reiniciar(); f.enfocar(); } }, 'Limpiar'),
        h('p', { class: 'ayuda separa ayuda-teclado' }, 'Enter o Ctrl+Enter para guardar')));
    let guardando = false;
    form.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        form.requestSubmit();
      }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (guardando) return;
      guardando = true;
      boton.setAttribute('aria-disabled', 'true');
      const r = await f.guardar();
      guardando = false;
      boton.removeAttribute('aria-disabled');
      if (!r) return;
      avisar(`Guardado: ${r.carga.detalle}, ${L.pesos(r.carga.monto)}.`, {
        accion: {
          texto: 'Deshacer', icono: 'deshacer',
          alHacer: async () => {
            await api('DELETE', `movimientos/${r.id}`);
            avisar('Se deshizo el registro.');
          },
        },
      });
      f.reiniciar();
      history.replaceState(null, '', '#/registrar');
      borrador = { f, clave: '' };
      f.enfocar();
    });

    const lado = h('aside', { class: 'lado', 'aria-label': 'Resumen de hoy' });
    const pintarLado = () => {
      const d = estado.datos;
      const hoy = L.hoyISO();
      const deHoy = d.movimientos.filter((m) => m.fecha === hoy).reverse();
      const gastoHoy = deHoy.reduce((s, m) => s + L.efectos(m).gasto, 0);
      const saldos = L.saldosCuentas(d, hoy);
      const pendientes = new Set(L.fijosPendientes(d, hoy).map((x) => x.fijo.id));
      vaciar(lado,
        d.fijos.length ? h('section', { class: 'tarjeta', 'aria-labelledby': 'fijos-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'fijos-titulo' }, 'Gastos fijos'),
            h('a', { href: '#/ajustes?ir=fijos' }, 'Editar')),
          h('div', { class: 'fijos-botones' }, d.fijos.map((x) => h('button', {
            type: 'button', class: 'boton pequeno',
            onclick: () => f.aplicarFijo(x),
          }, x.nombre, pendientes.has(x.id) ? h('span', { class: 'insignia revisar' }, 'Pendiente') : null))),
          h('p', { class: 'ayuda' }, 'Llenan el formulario; usted revisa el monto y guarda.')) : null,
        h('section', { class: 'tarjeta', 'aria-labelledby': 'hoy-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'hoy-titulo' }, 'Registrado hoy'),
            h('span', { class: 'suave' }, deHoy.length ? `Gastó ${L.pesos(gastoHoy)}` : '')),
          deHoy.length
            ? h('ul', { class: 'movs' }, deHoy.map((m) => filaMovimiento(m)))
            : h('p', { class: 'vacio' }, 'Aún no ha registrado nada hoy.')),
        h('section', { class: 'tarjeta', 'aria-labelledby': 'saldos-titulo' },
          h('div', { class: 'tarjeta-cabeza' }, h('h2', { id: 'saldos-titulo' }, 'Saldos'), h('a', { href: '#/cierre' }, 'Cierre del día')),
          h('ul', { class: 'saldo-lista' }, d.cuentas.filter((c) => !c.archivada).map((c) => {
            const s = saldos.get(c.id) ?? 0;
            const valor = c.saldo_inicial == null && c.tipo !== 'inversion'
              ? h('span', { class: 'suave' }, 'sin saldo inicial')
              : h('span', { class: 'numero' }, c.tipo === 'credito' ? `debe ${L.pesos(L.deudaDe(s))}` : L.pesos(s));
            return h('li', null, h('span', null, c.nombre), valor);
          }))));
    };
    pintarLado();

    vaciar(main,
      h('div', { class: 'cabecera' },
        h('h1', { id: 'registrar-titulo' }, 'Registrar'),
        h('p', { class: 'suave' }, `${L.fechaLarga(L.hoyISO())[0].toUpperCase()}${L.fechaLarga(L.hoyISO()).slice(1)}`)),
      h('div', { class: 'registrar' }, h('section', { class: 'tarjeta' }, form), lado));

    return {
      enfocar: () => f.enfocar(),
      actualizar: () => {
        pintarLado();
        if (!form.contains(document.activeElement) && !f.sucio()) f.refrescar();
      },
    };
  },
};
