// Movimientos: búsqueda, filtros y lista por día.
import { h, icono, vaciar, opcionesSelect } from '../ui.js';
import { estado, nombreCuenta, nombreCategoria, nombreSub, nombrePersona } from '../estado.js';
import { filaMovimiento, claseDe } from '../formulario.js';
import { reemplazarConsulta } from '../ruta.js';
import { exportarExcel } from '../exportar.js';
import * as L from '../logica.js';

const mayuscula = (t) => (t ? `${t[0].toUpperCase()}${t.slice(1)}` : t);

function textoBuscable(m) {
  return L.normalizar([
    m.detalle, m.comentario, nombrePersona(m.persona_id), nombreCategoria(m.categoria_id), nombreSub(m.subcategoria_id),
    nombreCuenta(m.cuenta_id), nombreCuenta(m.destino_id), L.TIPOS[m.tipo]?.nombre,
    ...(m.partes ?? []).map((p) => nombrePersona(p.persona_id)),
  ].filter(Boolean).join(' '));
}

export default {
  render(main, ruta) {
    const p = ruta.params;
    const hoy = L.hoyISO();
    const dia = /^\d{4}-\d{2}-\d{2}$/.test(p.get('dia') ?? '') ? p.get('dia') : '';
    const f = {
      q: p.get('q') ?? '',
      mes: p.get('mes') ?? (dia ? L.mesDe(dia) : p.get('revisar') || p.get('persona') ? 'todos' : L.mesDe(hoy)),
      dia,
      tipo: p.get('tipo') ?? '',
      cuenta: p.get('cuenta') ?? '',
      categoria: p.get('categoria') ?? '',
      persona: p.get('persona') ?? '',
      revisar: p.get('revisar') === '1',
    };
    let limite = 150;

    const guardarFiltros = () => {
      const q = new URLSearchParams();
      if (f.q) q.set('q', f.q);
      if (f.dia) q.set('dia', f.dia);
      else if (f.mes !== L.mesDe(hoy)) q.set('mes', f.mes);
      for (const k of ['tipo', 'cuenta', 'categoria', 'persona']) if (f[k]) q.set(k, f[k]);
      if (f.revisar) q.set('revisar', '1');
      reemplazarConsulta('movimientos', q);
    };

    // -------------------------------------------------------- filtros
    const buscar = h('input', { type: 'search', id: 'filtro-q', value: f.q, placeholder: 'Detalle, persona, comentario, monto…', autocomplete: 'off' });
    const mesSel = h('select', { id: 'filtro-mes' });
    const tipoSel = h('select', { id: 'filtro-tipo' });
    const cuentaSel = h('select', { id: 'filtro-cuenta' });
    const catSel = h('select', { id: 'filtro-categoria' });
    const personaSel = h('select', { id: 'filtro-persona' });
    const revisar = h('input', { type: 'checkbox', id: 'filtro-revisar', checked: f.revisar });
    const quitar = h('button', { type: 'button', class: 'boton sutil', id: 'filtro-quitar' }, 'Quitar filtros');
    const diaChip = h('p', { class: 'ayuda' });

    function llenarSelects() {
      const d = estado.datos;
      opcionesSelect(mesSel, [{ valor: 'todos', texto: 'Todos los meses' },
        ...L.mesesConMovimientos(d, hoy).map((m) => ({ valor: m, texto: mayuscula(L.nombreMes(m)) }))], f.mes);
      opcionesSelect(tipoSel, [{ valor: '', texto: 'Todos' }, { valor: 'gasto', texto: 'Gastos' }, { valor: 'ingreso', texto: 'Ingresos' },
        { valor: 'transferencia', texto: 'Entre mis cuentas' }, { valor: 'persona', texto: 'Con personas' }], f.tipo);
      opcionesSelect(cuentaSel, [{ valor: '', texto: 'Todas' }, ...d.cuentas.map((c) => ({ valor: c.id, texto: c.nombre }))], f.cuenta);
      catSel.replaceChildren(h('option', { value: '' }, 'Todas'),
        ...['gasto', 'ingreso'].map((t) => h('optgroup', { label: t === 'gasto' ? 'De gasto' : 'De ingreso' },
          d.categorias.filter((c) => c.tipo === t).map((c) => h('option', { value: String(c.id), selected: String(c.id) === f.categoria }, c.nombre)))));
      opcionesSelect(personaSel, [{ valor: '', texto: 'Todas' }, ...d.personas.map((x) => ({ valor: x.id, texto: x.nombre }))], f.persona);
    }
    llenarSelects();

    let espera = null;
    buscar.addEventListener('input', () => {
      clearTimeout(espera);
      espera = setTimeout(() => {
        f.q = buscar.value.trim();
        limite = 150;
        guardarFiltros();
        pintarResultados();
      }, 150);
    });
    const alCambiarSelect = (sel, clave) => sel.addEventListener('change', () => {
      f[clave] = sel.value;
      if (clave === 'mes') f.dia = '';
      limite = 150;
      guardarFiltros();
      pintarResultados();
    });
    alCambiarSelect(mesSel, 'mes');
    alCambiarSelect(tipoSel, 'tipo');
    alCambiarSelect(cuentaSel, 'cuenta');
    alCambiarSelect(catSel, 'categoria');
    alCambiarSelect(personaSel, 'persona');
    revisar.addEventListener('change', () => {
      f.revisar = revisar.checked;
      guardarFiltros();
      pintarResultados();
    });
    quitar.addEventListener('click', () => {
      Object.assign(f, { q: '', mes: L.mesDe(hoy), dia: '', tipo: '', cuenta: '', categoria: '', persona: '', revisar: false });
      buscar.value = '';
      revisar.checked = false;
      llenarSelects();
      guardarFiltros();
      pintarResultados();
      buscar.focus();
    });

    const filtros = h('search', { class: 'tarjeta filtros', 'aria-label': 'Filtrar movimientos' },
      h('form', { onsubmit: (e) => e.preventDefault() },
        h('div', { class: 'campo buscar' }, h('label', { for: 'filtro-q' }, 'Buscar'), buscar),
        h('div', { class: 'campo' }, h('label', { for: 'filtro-mes' }, 'Mes'), mesSel),
        h('div', { class: 'campo' }, h('label', { for: 'filtro-tipo' }, 'Tipo'), tipoSel),
        h('div', { class: 'campo' }, h('label', { for: 'filtro-cuenta' }, 'Cuenta'), cuentaSel),
        h('div', { class: 'campo' }, h('label', { for: 'filtro-categoria' }, 'Categoría'), catSel),
        h('div', { class: 'campo' }, h('label', { for: 'filtro-persona' }, 'Persona'), personaSel),
        h('label', { class: 'check', for: 'filtro-revisar' }, revisar, 'Solo por revisar'),
        quitar),
      diaChip);

    // ------------------------------------------------------ resultados
    const resumen = h('p', { class: 'resumen-filtro', 'aria-live': 'polite' });
    const resultados = h('div');

    function filtrar() {
      const d = estado.datos;
      const q = L.normalizar(f.q);
      const digitos = f.q.replace(/\D/g, '');
      const soloNumero = digitos && /^[\d.\s$]+$/.test(f.q);
      return d.movimientos.filter((m) => {
        if (f.dia) {
          if (m.fecha !== f.dia) return false;
        } else if (f.mes !== 'todos' && L.mesDe(m.fecha) !== f.mes) return false;
        if (f.tipo && claseDe(m.tipo) !== f.tipo) return false;
        if (f.cuenta && m.cuenta_id !== Number(f.cuenta) && m.destino_id !== Number(f.cuenta)) return false;
        if (f.categoria && m.categoria_id !== Number(f.categoria)) return false;
        if (f.persona && m.persona_id !== Number(f.persona) && !(m.partes ?? []).some((x) => x.persona_id === Number(f.persona))) return false;
        if (f.revisar && !m.revisar) return false;
        if (q) {
          if (soloNumero) return String(m.monto).includes(digitos);
          return textoBuscable(m).includes(q);
        }
        return true;
      });
    }

    function pintarResultados() {
      const lista = filtrar().reverse();
      let gastos = 0;
      let ingresos = 0;
      for (const m of lista) {
        const e = L.efectos(m);
        gastos += e.gasto;
        ingresos += e.ingreso;
      }
      const activos = f.q || f.dia || f.tipo || f.cuenta || f.categoria || f.persona || f.revisar || f.mes !== L.mesDe(hoy);
      quitar.hidden = !activos;
      vaciar(diaChip, f.dia ? [`Mostrando solo el ${L.fechaLarga(f.dia)}. `, h('button', {
        type: 'button', class: 'enlace-boton',
        onclick: () => { f.mes = L.mesDe(f.dia); f.dia = ''; guardarFiltros(); llenarSelects(); pintarResultados(); mesSel.focus(); },
      }, 'Ver todo el mes')] : null);
      resumen.textContent = lista.length
        ? `${lista.length} ${lista.length === 1 ? 'movimiento' : 'movimientos'} · Gastos ${L.pesos(gastos)} · Ingresos ${L.pesos(ingresos)}`
        : 'No hay movimientos con estos filtros.';

      const visibles = lista.slice(0, limite);
      const porDia = new Map();
      for (const m of visibles) {
        if (!porDia.has(m.fecha)) porDia.set(m.fecha, []);
        porDia.get(m.fecha).push(m);
      }
      const bloques = [...porDia].map(([fecha, movs]) => {
        const gastoDia = movs.reduce((s, m) => s + L.efectos(m).gasto, 0);
        return h('section', { class: 'dia', 'aria-label': mayuscula(L.fechaLarga(fecha, { anio: true })) },
          h('div', { class: 'dia-cabeza' },
            h('h2', null, mayuscula(L.fechaRelativa(fecha, hoy))),
            h('p', null, gastoDia ? `Gastos ${L.pesos(gastoDia)}` : '')),
          h('ul', { class: 'movs' }, movs.map((m) => filaMovimiento(m))));
      });
      vaciar(resultados, bloques,
        lista.length > limite ? h('p', { class: 'seccion' }, h('button', {
          type: 'button', class: 'boton',
          onclick: () => { limite += 300; pintarResultados(); },
        }, `Mostrar más (faltan ${lista.length - limite})`)) : null);
    }

    vaciar(main,
      h('div', { class: 'cabecera' },
        h('h1', null, 'Movimientos'),
        h('div', { class: 'grupo' },
          h('a', { class: 'boton', href: '#/registrar' }, icono('registrar', { tam: 18 }), 'Registrar'),
          h('button', { type: 'button', class: 'boton', onclick: () => exportarExcel() }, icono('tabla', { tam: 18 }), 'Exportar a Excel'))),
      filtros, resumen, h('div', { class: 'tarjeta' }, resultados));
    pintarResultados();

    return {
      actualizar: () => {
        llenarSelects();
        const foco = document.activeElement?.dataset?.foco;
        pintarResultados();
        if (foco) main.querySelector(`[data-foco="${CSS.escape(foco)}"]`)?.focus({ preventScroll: true });
      },
    };
  },
};
