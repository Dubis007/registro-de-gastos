// Personas: quién le debe, a quién le debe, abonos y el historial de cada una.
import { h, icono, vaciar, avisar, abrirDialogo, confirmar, campo, mostrarError, limpiarErrores, enfocarCampo, uid } from '../ui.js';
import { estado, api, nombreCuenta, nombreCategoria } from '../estado.js';
import { formularioMovimiento, editarMovimiento } from '../formulario.js';
import * as L from '../logica.js';

const cuantas = (n) => `${n} ${n === 1 ? 'persona' : 'personas'}`;

function fraseSaldo(s) {
  if (s > 0) return { titulo: 'Le debe a usted', valor: L.pesos(s) };
  if (s < 0) return { titulo: 'Usted le debe', valor: L.pesos(-s) };
  return { titulo: 'A paz y salvo', valor: '$0' };
}

export function dialogoPersona(persona = null) {
  const id = uid('persona');
  const nombre = h('input', { type: 'text', id: `${id}-nombre`, maxlength: 80, required: true, autocomplete: 'off', value: persona?.nombre ?? '' });
  const nota = h('textarea', { id: `${id}-nota`, maxlength: 300, rows: 2 });
  nota.value = persona?.nota ?? '';
  const archivada = h('input', { type: 'checkbox', id: `${id}-archivada`, checked: !!persona?.archivada });
  const inicial = JSON.stringify([nombre.value, nota.value, archivada.checked]);
  const guardar = h('button', { type: 'submit', class: 'boton primario' }, persona ? 'Guardar cambios' : 'Agregar');
  const cuerpo = h('div', { class: 'dialogo-campos' },
    campo({ etiqueta: 'Nombre', id: `${id}-nombre`, control: nombre, campo: 'nombre' }),
    campo({ etiqueta: 'Nota', id: `${id}-nota`, control: nota, opcional: true, ayuda: 'Por ejemplo: compañero de trabajo, cuenta o teléfono.' }),
    persona ? h('label', { class: 'check', for: `${id}-archivada` }, archivada, 'Archivar (no aparece en las listas para elegir)') : null);
  const d = abrirDialogo({
    titulo: persona ? `Editar a ${persona.nombre}` : 'Agregar persona',
    angosto: true, cuerpo, pie: [guardar],
    sucio: () => JSON.stringify([nombre.value, nota.value, archivada.checked]) !== inicial,
    alEnviar: async () => {
      limpiarErrores(cuerpo);
      if (!nombre.value.trim()) {
        mostrarError(nombre.closest('.campo'), 'Escriba el nombre.');
        nombre.focus();
        return;
      }
      guardar.setAttribute('aria-disabled', 'true');
      try {
        const datos = { nombre: nombre.value.trim(), nota: nota.value.trim(), archivada: archivada.checked };
        const r = persona ? await api('PUT', `personas/${persona.id}`, datos) : await api('POST', 'personas', datos);
        d.cerrar();
        avisar(persona ? 'Cambios guardados.' : `Se agregó a ${datos.nombre}.`);
        if (!persona) location.hash = `#/personas/${r.id}`;
      } catch (e) {
        const zona = cuerpo.querySelector(`[data-campo="${e.campo}"]`);
        if (zona) {
          mostrarError(zona, e.message);
          enfocarCampo(zona);
        } else avisar(e.message, { tipo: 'error' });
      } finally {
        guardar.removeAttribute('aria-disabled');
      }
    },
  });
}

function ficha(p, saldo, ultimo) {
  const f = fraseSaldo(saldo);
  return h('article', { class: 'tarjeta ficha', 'aria-labelledby': `ficha-${p.id}` },
    h('a', { class: 'ficha-nombre', id: `ficha-${p.id}`, href: `#/personas/${p.id}`, dataset: { foco: `persona-${p.id}` } }, p.nombre),
    h('p', null, h('span', { class: 'suave' }, `${f.titulo}: `), h('span', { class: 'ficha-saldo' }, f.valor)),
    ultimo ? h('p', { class: 'ayuda' }, `Último: ${L.fechaCorta(ultimo.fecha)} · ${ultimo.detalle}`) : h('p', { class: 'ayuda' }, 'Sin movimientos todavía.'),
    h('div', { class: 'ficha-acciones' },
      saldo > 0 ? h('a', { class: 'boton pequeno', href: `#/personas/${p.id}?registrar=cobro` }, 'Me pagó o abonó') : null,
      saldo < 0 ? h('a', { class: 'boton pequeno', href: `#/personas/${p.id}?registrar=pago_deuda` }, 'Le pagué') : null,
      h('a', { class: 'boton pequeno sutil', href: `#/personas/${p.id}` }, 'Ver historial')));
}

function lista(main) {
  const d = estado.datos;
  const { saldos, meDeben, debo } = L.resumenPersonas(d);
  const ultimos = new Map();
  for (const m of d.movimientos) {
    for (const [id] of L.efectos(m).personas) ultimos.set(id, m);
  }
  const activas = d.personas.filter((p) => !p.archivada);
  const pendientes = activas.filter((p) => (saldos.get(p.id) ?? 0) !== 0)
    .sort((a, b) => (saldos.get(b.id) ?? 0) - (saldos.get(a.id) ?? 0));
  const alDia = activas.filter((p) => (saldos.get(p.id) ?? 0) === 0);
  const archivadas = d.personas.filter((p) => p.archivada);
  const fichas = (ps) => h('div', { class: 'fichas' }, ps.map((p) => ficha(p, saldos.get(p.id) ?? 0, ultimos.get(p.id))));

  vaciar(main,
    h('div', { class: 'cabecera' },
      h('h1', null, 'Personas'),
      h('div', { class: 'grupo' },
        h('a', { class: 'boton', href: '#/registrar?tipo=presto' }, 'Registrar préstamo o pago'),
        h('button', { type: 'button', class: 'boton primario', onclick: () => dialogoPersona() }, icono('mas', { tam: 18 }), 'Agregar persona'))),
    h('div', { class: 'personas-totales' },
      h('div', { class: 'kpi' }, h('p', { class: 'kpi-titulo' }, 'Le deben'), h('p', { class: 'kpi-valor' }, L.pesos(meDeben)),
        h('p', { class: 'kpi-nota' }, cuantas(pendientes.filter((p) => saldos.get(p.id) > 0).length))),
      h('div', { class: 'kpi' }, h('p', { class: 'kpi-titulo' }, 'Usted debe'), h('p', { class: 'kpi-valor' }, L.pesos(debo)),
        h('p', { class: 'kpi-nota' }, debo ? cuantas(pendientes.filter((p) => saldos.get(p.id) < 0).length) : 'No le debe a nadie'))),
    h('section', { 'aria-labelledby': 'pendientes-titulo' },
      h('h2', { id: 'pendientes-titulo', class: 'solo-lectores' }, 'Con cuentas pendientes'),
      pendientes.length ? fichas(pendientes) : h('p', { class: 'vacio' }, 'Nadie le debe y usted no le debe a nadie.')),
    alDia.length ? h('details', { class: 'grupo-personas' }, h('summary', null, `A paz y salvo (${alDia.length})`), fichas(alDia)) : null,
    archivadas.length ? h('details', { class: 'grupo-personas' }, h('summary', null, `Archivadas (${archivadas.length})`), fichas(archivadas)) : null);
}

function detalle(main, id, ruta) {
  const d = estado.datos;
  const p = estado.idx.personas.get(id);
  if (!p) {
    vaciar(main, h('p', { class: 'migas' }, h('a', { href: '#/personas' }, '← Personas')), h('h1', null, 'Esta persona ya no existe'));
    return {};
  }
  const historial = L.historialPersona(d, id);
  const saldo = historial.at(-1)?.saldo ?? 0;
  const f = fraseSaldo(saldo);
  const pedido = ruta.params.get('registrar');
  const tipoInicial = L.TIPOS[pedido]?.persona ? pedido : saldo > 0 ? 'cobro' : saldo < 0 ? 'pago_deuda' : 'presto';
  const montoInicial = (tipoInicial === 'cobro' && saldo > 0) || (tipoInicial === 'pago_deuda' && saldo < 0) ? Math.abs(saldo) : null;
  const form = formularioMovimiento({ inicial: { tipo: tipoInicial, persona_id: id, monto: montoInicial }, fijarPersona: true });
  const guardar = h('button', { type: 'submit', class: 'boton primario', id: 'persona-guardar' }, icono('check', { tam: 18 }), 'Guardar');
  const formulario = h('form', { novalidate: true, 'aria-labelledby': 'registrar-persona' }, form.elemento,
    h('div', { class: 'form-pie' }, guardar, montoInicial ? h('p', { class: 'ayuda' }, 'El monto trae la deuda completa: cámbielo si fue un abono.') : null));
  formulario.addEventListener('submit', async (e) => {
    e.preventDefault();
    guardar.setAttribute('aria-disabled', 'true');
    const r = await form.guardar();
    guardar.removeAttribute('aria-disabled');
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
  });

  const borrar = async () => {
    const ok = await confirmar({ titulo: `¿Borrar a ${p.nombre}?`, mensaje: 'Solo se puede borrar una persona sin movimientos.', aceptar: 'Borrar', peligro: true });
    if (!ok) return;
    try {
      await api('DELETE', `personas/${id}`);
      avisar(`Se borró a ${p.nombre}.`);
      location.hash = '#/personas';
    } catch (e) {
      avisar(e.message, { tipo: 'error' });
    }
  };

  const filas = historial.slice().reverse().map(({ m, delta, saldo: s }) => {
    const esParte = m.tipo === 'gasto';
    const que = esParte ? 'Su parte de un gasto compartido' : L.TIPOS[m.tipo].nombre;
    const medio = m.tipo === 'transferencia' ? '' : m.cuenta_id ? nombreCuenta(m.cuenta_id) : L.TIPOS[m.tipo].cat ? nombreCategoria(m.categoria_id) : '—';
    return h('tr', null,
      h('td', null, L.fechaCorta(m.fecha, { anio: m.fecha.slice(0, 4) !== L.hoyISO().slice(0, 4) })),
      h('td', null, h('button', { type: 'button', class: 'enlace-boton', dataset: { foco: `mov-${m.id}` }, onclick: () => editarMovimiento(m.id) }, m.detalle),
        h('span', { class: 'ayuda' }, h('br'), que),
        m.comentario ? h('span', { class: 'ayuda' }, h('br'), m.comentario) : null),
      h('td', null, medio),
      h('td', { class: 'monto' }, L.pesos(delta, { signo: true })),
      h('td', { class: 'monto' }, s > 0 ? `Le debe ${L.pesos(s)}` : s < 0 ? `Usted debe ${L.pesos(-s)}` : '$0'));
  });

  vaciar(main,
    h('p', { class: 'migas' }, h('a', { href: '#/personas' }, '← Personas')),
    h('div', { class: 'cabecera' },
      h('h1', null, p.nombre, p.archivada ? h('span', { class: 'insignia' }, 'Archivada') : null),
      h('div', { class: 'grupo' },
        h('button', { type: 'button', class: 'boton', onclick: () => dialogoPersona(p) }, icono('editar', { tam: 18 }), 'Editar'),
        historial.length ? null : h('button', { type: 'button', class: 'boton peligro', onclick: borrar }, icono('borrar', { tam: 18 }), 'Borrar'))),
    h('div', { class: 'rejilla rejilla-2' },
      h('section', { class: 'tarjeta', 'aria-labelledby': 'saldo-titulo' },
        h('h2', { id: 'saldo-titulo' }, f.titulo),
        h('p', { class: 'saldo-grande' }, f.valor),
        p.nota ? h('p', { class: 'suave' }, p.nota) : null,
        h('p', { class: 'ayuda' }, `${historial.length} ${historial.length === 1 ? 'movimiento' : 'movimientos'} con ${p.nombre}.`)),
      h('section', { class: 'tarjeta', 'aria-labelledby': 'registrar-persona' },
        h('h2', { id: 'registrar-persona' }, `Registrar con ${p.nombre}`),
        formulario)),
    h('section', { class: 'tarjeta seccion', 'aria-labelledby': 'historial-titulo' },
      h('h2', { id: 'historial-titulo' }, 'Historial'),
      historial.length
        ? h('div', { class: 'tabla-contenedor' }, h('table', { class: 'tabla' },
          h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Fecha'), h('th', { scope: 'col' }, 'Detalle'), h('th', { scope: 'col' }, 'Cuenta'),
            h('th', { scope: 'col', class: 'monto' }, 'Cambio'), h('th', { scope: 'col', class: 'monto' }, 'Cómo queda'))),
          h('tbody', null, filas)))
        : h('p', { class: 'vacio' }, 'Todavía no hay movimientos con esta persona.'),
      h('p', { class: 'ayuda' }, 'En «Cambio», el signo más es plata que le queda debiendo a usted; el menos, lo que le pagó o lo que usted le quedó debiendo.')));

  return {
    titulo: p.nombre,
    enfocar: pedido ? () => form.enfocar() : undefined,
  };
}

export default {
  render(main, ruta) {
    const id = Number(ruta.partes[0]);
    if (id) return detalle(main, id, ruta);
    lista(main);
    return {};
  },
};
