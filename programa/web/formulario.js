// Formulario de movimiento: se usa en Registrar y en el diálogo de edición.
import {
  h, icono, campoMonto, ponerMonto, grupoChips, mostrarError, limpiarError, limpiarErrores,
  enfocarCampo, avisar, abrirDialogo, confirmar, uid, vaciar,
} from './ui.js';
import { estado, api, nombreCuenta, nombrePersona, categoriaPorClave } from './estado.js';
import * as L from './logica.js';

export const CLASES = [
  { valor: 'gasto', texto: 'Gasto' },
  { valor: 'ingreso', texto: 'Ingreso' },
  { valor: 'transferencia', texto: 'Entre mis cuentas' },
  { valor: 'persona', texto: 'Con una persona' },
];

export const GRUPOS_PERSONA = [
  { titulo: 'Salió plata de mis cuentas', tipos: ['presto', 'encargo', 'pago_deuda'] },
  { titulo: 'Entró plata a mis cuentas', tipos: ['cobro', 'me_presto'] },
  { titulo: 'Sin mover mis cuentas', tipos: ['pagado_por', 'deuda_me_debe', 'deuda_le_debo', 'perdono', 'me_perdonan'] },
];

export const claseDe = (tipo) => (['gasto', 'ingreso', 'transferencia'].includes(tipo) ? tipo : 'persona');
const necesitaCuenta = (tipo) => !!L.TIPOS[tipo]?.cuenta;

const recuerdo = {
  leer(clave) {
    try {
      return JSON.parse(localStorage.getItem(`ultimo.${clave}`));
    } catch {
      return null;
    }
  },
  guardar(clave, valor) {
    try {
      localStorage.setItem(`ultimo.${clave}`, JSON.stringify(valor));
    } catch {
      /* sin espacio: no importa */
    }
  },
};

export function buscarPersona(texto) {
  const t = L.normalizar(String(texto ?? '').trim());
  if (!t) return null;
  return estado.datos.personas.find((p) => L.normalizar(p.nombre) === t) ?? null;
}

// Cuentas que se pueden elegir para cada tipo de movimiento.
export function cuentasPara(tipo, incluir = []) {
  const todas = estado.datos.cuentas.filter((c) => !c.archivada || incluir.includes(c.id));
  if (tipo === 'transferencia') return todas;
  if (!necesitaCuenta(tipo)) return [];
  if (L.TIPOS[tipo].cuenta === 'sale') return todas.filter((c) => c.tipo !== 'inversion');
  if (tipo === 'ingreso') return todas.filter((c) => c.tipo !== 'inversion');
  return todas.filter((c) => c.tipo === 'banco' || c.tipo === 'efectivo');
}

// '2026-12-18 16:45:12' → 'viernes 18 de diciembre a las 4:45 p. m.'
function cuando(t) {
  if (!t) return '';
  const hora = new Date(t.replace(' ', 'T')).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
  const anio = t.slice(0, 4) !== L.hoyISO().slice(0, 4);
  return `${L.fechaLarga(t.slice(0, 10), { anio })} a las ${hora}`;
}

function nombreTarjeta(c) {
  const corto = c.nombre.replace(/tarjeta de cr[eé]dito/i, '').trim();
  return corto ? `la tarjeta ${corto}` : c.nombre;
}

export function detallePorDefecto(tipo, { persona = '', cuenta = null, destino = null } = {}) {
  const n = persona.trim() || 'la persona';
  switch (tipo) {
    case 'transferencia':
      if (destino?.tipo === 'credito') return `Pago de ${nombreTarjeta(destino)}`;
      if (destino?.tipo === 'inversion') return `Aporte a ${destino.nombre}`;
      if (destino?.tipo === 'efectivo' && cuenta) return `Retiro de ${cuenta.nombre}`;
      if (cuenta && destino) return `De ${cuenta.nombre} a ${destino.nombre}`;
      return 'Movimiento entre mis cuentas';
    case 'presto': return `Préstamo a ${n}`;
    case 'encargo': return `Encargo para ${n}`;
    case 'pago_deuda': return `Pago a ${n}`;
    case 'cobro': return `Pago de ${n}`;
    case 'me_presto': return `Préstamo de ${n}`;
    case 'pagado_por': return `${n} pagó por mí`;
    case 'deuda_me_debe': return `Deuda anterior de ${n}`;
    case 'deuda_le_debo': return `Lo que le debía a ${n}`;
    case 'perdono': return `Le perdoné la deuda a ${n}`;
    case 'me_perdonan': return `${n} me perdonó la deuda`;
    default: return '';
  }
}

const LEYENDA_CUENTA = {
  gasto: '¿Con qué pagó?',
  ingreso: '¿A qué cuenta entró?',
  transferencia: 'Sale de',
  presto: '¿De dónde salió la plata?',
  encargo: '¿Con qué pagó?',
  pago_deuda: '¿De dónde salió la plata?',
  cobro: '¿Dónde recibió la plata?',
  me_presto: '¿Dónde recibió la plata?',
};

function frasePersona(nombre, saldo) {
  if (saldo > 0) return `${nombre} le debe ${L.pesos(saldo)}.`;
  if (saldo < 0) return `Usted le debe a ${nombre} ${L.pesos(-saldo)}.`;
  return `${nombre} está a paz y salvo.`;
}

// ------------------------------------------------------------- formulario

// opciones: movimiento (para editar), inicial (valores para uno nuevo), fijarPersona (oculta el campo persona).
export function formularioMovimiento({ movimiento = null, inicial = {}, fijarPersona = false } = {}) {
  const fid = uid('mov');
  const hoy = L.hoyISO();
  const d = () => estado.datos;
  let cambiado = false;

  const nuevoEstado = (base = {}) => {
    const tipo = base.tipo ?? 'gasto';
    return {
      tipo,
      tipoPersona: claseDe(tipo) === 'persona' ? tipo : 'presto',
      fecha: base.fecha ?? hoy,
      monto: base.monto ?? null,
      cuenta_id: base.cuenta_id ?? null,
      destino_id: base.destino_id ?? null,
      personaTexto: base.persona_id ? nombrePersona(base.persona_id) : (base.personaTexto ?? ''),
      categoria_id: base.categoria_id ?? null,
      subcategoria_id: base.subcategoria_id ?? null,
      detalle: base.detalle ?? '',
      comentario: base.comentario ?? '',
      compartido: (base.partes ?? []).length > 0,
      partes: (base.partes ?? []).map((p) => ({ id: uid('parte'), texto: p.persona_id ? nombrePersona(p.persona_id) : (p.texto ?? ''), monto: p.monto ?? null })),
      cuotas: base.cuotas ?? 1,
      revisar: !!base.revisar,
      fijo_id: base.fijo_id ?? null,
      catManual: !!movimiento || base.categoria_id != null,
      cuentaManual: !!movimiento || base.cuenta_id != null,
    };
  };

  let st = nuevoEstado(movimiento ?? inicial);
  const clase = () => claseDe(st.tipo);
  const T = () => L.TIPOS[st.tipo];
  const tipoCat = () => T().cat ?? null;
  const incluirCuentas = () => (movimiento ? [movimiento.cuenta_id, movimiento.destino_id].filter(Boolean) : []);

  // Ajusta cuenta, categoría y demás cuando cambia el tipo.
  function normalizar() {
    const permitidas = cuentasPara(st.tipo, incluirCuentas());
    if (necesitaCuenta(st.tipo) || st.tipo === 'transferencia') {
      if (!permitidas.some((c) => c.id === st.cuenta_id)) {
        const recordada = recuerdo.leer(`cuenta.${st.tipo}`);
        st.cuenta_id = permitidas.some((c) => c.id === recordada) ? recordada : permitidas[0]?.id ?? null;
      }
    }
    if (st.tipo === 'transferencia') {
      if (st.destino_id === st.cuenta_id || !permitidas.some((c) => c.id === st.destino_id)) {
        const recordado = recuerdo.leer('destino');
        st.destino_id = recordado && recordado !== st.cuenta_id && permitidas.some((c) => c.id === recordado) ? recordado : null;
      }
    }
    const tc = tipoCat();
    const cat = estado.idx.categorias.get(st.categoria_id);
    if (!tc) {
      st.categoria_id = null;
      st.subcategoria_id = null;
    } else if (!cat || cat.tipo !== tc) {
      st.categoria_id = null;
      st.subcategoria_id = null;
      st.catManual = false;
    }
    if (!st.categoria_id && (st.tipo === 'perdono' || st.tipo === 'me_perdonan')) {
      st.categoria_id = categoriaPorClave(st.tipo === 'perdono' ? 'gasto' : 'ingreso', 'regalos')?.id ?? null;
    }
    if (st.subcategoria_id && estado.idx.subcategorias.get(st.subcategoria_id)?.categoria_id !== st.categoria_id) {
      st.subcategoria_id = null;
    }
    if (!L.TIPOS_CON_CUOTAS.includes(st.tipo) || estado.idx.cuentas.get(st.cuenta_id)?.tipo !== 'credito') st.cuotas = 1;
    if (st.tipo !== 'gasto' && st.tipo !== 'ingreso') st.fijo_id = null;
  }
  normalizar();

  // ------------------------------------------------------------ zonas
  const z = {
    clase: h('div'),
    tipoPersona: h('div'),
    persona: h('div'),
    montoFecha: h('div'),
    detalle: h('div'),
    categoria: h('div'),
    sub: h('div'),
    cuenta: h('div'),
    destino: h('div'),
    cuotas: h('div'),
    fecha: h('div', { class: 'fila-fecha' }),
    partes: h('div'),
    comentario: h('div'),
    revisar: h('div'),
  };
  // Monto y «¿Qué fue?» van juntos arriba: lo más común es escribir esos dos y guardar.
  // La fecha (casi siempre hoy) va después de la cuenta para no recorrerla con Tab cada vez.
  const elemento = h('div', { class: 'form-mov' },
    z.clase, z.tipoPersona, z.persona,
    h('div', { class: 'form-fila' }, z.montoFecha, z.detalle),
    z.categoria, z.sub, z.cuenta, z.destino, z.cuotas, z.fecha, z.partes, z.comentario, z.revisar);
  elemento.addEventListener('input', () => { cambiado = true; });
  elemento.addEventListener('change', () => { cambiado = true; });

  const refs = {};

  function pintarClase() {
    vaciar(z.clase, grupoChips({
      nombre: `${fid}-clase`, leyenda: 'Tipo de movimiento', leyendaOculta: true, clase: 'segmentos', campo: 'tipo',
      opciones: CLASES, valor: clase(),
      alCambiar: (v) => {
        st.tipo = v === 'persona' ? st.tipoPersona : v;
        normalizar();
        repintar('tipoPersona', 'persona', 'detalle', 'categoria', 'sub', 'cuenta', 'destino', 'cuotas', 'partes');
      },
    }));
    z.clase.hidden = fijarPersona;
  }

  function pintarTipoPersona() {
    z.tipoPersona.hidden = clase() !== 'persona';
    if (z.tipoPersona.hidden) return vaciar(z.tipoPersona);
    const fs = h('fieldset', { class: 'chips grupo-ops', dataset: { campo: 'tipo_persona' } }, h('legend', null, '¿Qué pasó?'));
    for (const g of GRUPOS_PERSONA) {
      const lista = h('div', { class: 'chips-lista' });
      for (const t of g.tipos) {
        const input = h('input', { type: 'radio', name: `${fid}-tipo`, value: t, class: 'solo-lectores', checked: st.tipo === t });
        input.addEventListener('change', () => {
          if (!input.checked) return;
          st.tipo = t;
          st.tipoPersona = t;
          normalizar();
          repintar('persona', 'detalle', 'categoria', 'sub', 'cuenta', 'destino', 'cuotas');
        });
        lista.append(h('label', { class: 'chip' }, input, h('span', null, icono('check', { tam: 16, clase: 'chip-marca' }), L.TIPOS[t].nombre)));
      }
      fs.append(h('div', null, h('h3', null, g.titulo), lista));
    }
    vaciar(z.tipoPersona, fs);
  }

  function infoPersona() {
    const p = buscarPersona(st.personaTexto);
    const nombre = st.personaTexto.trim();
    if (!nombre) return 'Escriba el nombre o elija una de la lista.';
    if (!p) return `${nombre} es una persona nueva: se agrega al guardar.`;
    const saldos = L.saldosPersonas(d());
    let saldo = saldos.get(p.id) ?? 0;
    let texto = frasePersona(p.nombre, saldo);
    if (st.monto > 0) {
      if (movimiento) for (const [id, x] of L.efectos(movimiento).personas) if (id === p.id) saldo -= x;
      const despues = saldo + T().persona * st.monto;
      const ahora = movimiento ? '' : texto;
      const frase = despues > 0 ? `le debería ${L.pesos(despues)}` : despues < 0 ? `usted le debería ${L.pesos(-despues)}` : 'quedarían a paz y salvo';
      texto = `${ahora} Con este movimiento ${frase}.`.trim();
    }
    return texto;
  }

  function pintarPersona() {
    z.persona.hidden = clase() !== 'persona' || fijarPersona;
    if (clase() !== 'persona') return vaciar(z.persona);
    const id = `${fid}-persona`;
    const lista = `${fid}-personas`;
    const input = h('input', {
      type: 'text', id, list: lista, autocomplete: 'off', value: st.personaTexto, maxlength: 80,
      'aria-describedby': `${id}-info`, enterkeyhint: 'next',
    });
    const info = h('p', { class: 'ayuda', id: `${id}-info` }, infoPersona());
    input.addEventListener('input', () => {
      st.personaTexto = input.value;
      info.textContent = infoPersona();
      actualizarDetallePlaceholder();
      limpiarError(input.closest('.campo'));
    });
    refs.persona = input;
    refs.personaInfo = info;
    const saldos = L.saldosPersonas(d());
    const rapidas = d().personas
      .filter((p) => !p.archivada)
      .sort((a, b) => Math.abs(saldos.get(b.id) ?? 0) - Math.abs(saldos.get(a.id) ?? 0) || a.nombre.localeCompare(b.nombre))
      .slice(0, 8);
    vaciar(z.persona, h('div', { class: 'campo', dataset: { campo: 'persona' } },
      h('label', { for: id }, 'Persona'),
      input,
      h('datalist', { id: lista }, d().personas.filter((p) => !p.archivada).map((p) => h('option', { value: p.nombre }))),
      rapidas.length ? h('div', { class: 'persona-rapida', role: 'group', 'aria-label': 'Personas frecuentes' },
        rapidas.map((p) => h('button', {
          type: 'button', class: 'boton pequeno',
          onclick: () => {
            input.value = p.nombre;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
          },
        }, p.nombre))) : null,
      info));
  }

  function pintarMontoFecha() {
    const idMonto = `${fid}-monto`;
    const idFecha = `${fid}-fecha`;
    const caja = campoMonto({
      id: idMonto, valor: st.monto, requerido: true, describedby: `${idMonto}-ayuda`,
      alCambiar: (n) => {
        st.monto = n;
        actualizarAyudas();
        limpiarError(caja.closest('.campo'));
      },
    });
    refs.monto = caja.querySelector('input');
    refs.montoAyuda = h('p', { class: 'ayuda', id: `${idMonto}-ayuda` });
    const fecha = h('input', { type: 'date', id: idFecha, value: st.fecha, min: '2000-01-01', max: '2100-12-31', required: true, 'aria-describedby': `${idFecha}-ayuda` });
    const ayudaFecha = h('p', { class: 'ayuda', id: `${idFecha}-ayuda` });
    const ponerFecha = (f) => {
      fecha.value = f;
      fecha.dispatchEvent(new Event('input', { bubbles: true }));
    };
    const textoFecha = () => {
      const rel = st.fecha ? L.fechaRelativa(st.fecha, L.hoyISO()) : '';
      ayudaFecha.textContent = rel === 'hoy' ? 'Hoy' : rel ? `${rel[0].toUpperCase()}${rel.slice(1)}` : '';
    };
    fecha.addEventListener('input', () => {
      st.fecha = fecha.value;
      textoFecha();
      actualizarAyudas();
      limpiarError(fecha.closest('.campo'));
    });
    refs.fecha = fecha;
    textoFecha();
    vaciar(z.montoFecha,
      h('div', { class: 'campo', dataset: { campo: 'monto' } },
        h('label', { for: idMonto }, 'Monto'), caja, refs.montoAyuda));
    vaciar(z.fecha,
      h('div', { class: 'campo', dataset: { campo: 'fecha' } },
        h('label', { for: idFecha }, 'Fecha'),
        h('div', { class: 'fecha-botones' }, fecha,
          h('button', { type: 'button', class: 'boton pequeno', onclick: () => ponerFecha(L.hoyISO()) }, 'Hoy'),
          h('button', { type: 'button', class: 'boton pequeno', onclick: () => ponerFecha(L.sumarDias(L.hoyISO(), -1)) }, 'Ayer')),
        ayudaFecha));
  }

  function sugerencias() {
    if (st.tipo !== 'gasto' && st.tipo !== 'ingreso') return [];
    return L.sugerenciasDetalle(d()).filter((s) => s.tipo === st.tipo).slice(0, 300);
  }

  function actualizarDetallePlaceholder() {
    if (!refs.detalle) return;
    const def = detallePorDefecto(st.tipo, {
      persona: st.personaTexto, cuenta: estado.idx.cuentas.get(st.cuenta_id), destino: estado.idx.cuentas.get(st.destino_id),
    });
    refs.detalle.placeholder = def || (st.tipo === 'ingreso' ? 'Ej.: Pago de nómina' : 'Ej.: Almuerzo, Parqueadero, Mercado');
    refs.detalleAyuda.textContent = def ? 'Si lo deja vacío se guarda como aparece en gris.' : 'Qué fue exactamente.';
  }

  function pintarDetalle() {
    const id = `${fid}-detalle`;
    const lista = `${fid}-sugerencias`;
    const sug = sugerencias();
    const input = h('input', {
      type: 'text', id, list: sug.length ? lista : null, autocomplete: 'off', value: st.detalle, maxlength: 200,
      'aria-describedby': `${id}-ayuda`, enterkeyhint: 'next',
    });
    refs.detalle = input;
    refs.detalleAyuda = h('p', { class: 'ayuda', id: `${id}-ayuda` });
    input.addEventListener('input', () => {
      st.detalle = input.value;
      limpiarError(input.closest('.campo'));
      const s = sug.find((x) => x.detalle.toLowerCase() === input.value.trim().toLowerCase());
      if (s) {
        let repintarCat = false;
        if (!st.catManual && s.categoria_id && estado.idx.categorias.get(s.categoria_id)?.tipo === tipoCat()) {
          st.categoria_id = s.categoria_id;
          st.subcategoria_id = s.subcategoria_id;
          repintarCat = true;
        }
        if (!st.cuentaManual && s.cuenta_id && cuentasPara(st.tipo).some((c) => c.id === s.cuenta_id) && s.cuenta_id !== st.cuenta_id) {
          st.cuenta_id = s.cuenta_id;
          normalizar();
          repintar('cuenta', 'destino', 'cuotas');
        }
        if (repintarCat) repintar('categoria', 'sub');
      }
    });
    const fijo = st.fijo_id ? estado.idx.fijos.get(st.fijo_id) : null;
    vaciar(z.detalle, h('div', { class: 'campo', dataset: { campo: 'detalle' } },
      h('label', { for: id }, '¿Qué fue?'),
      input,
      sug.length ? h('datalist', { id: lista }, sug.map((s) => h('option', { value: s.detalle }))) : null,
      refs.detalleAyuda,
      fijo ? h('p', { class: 'ayuda' }, `Se registra como el gasto fijo «${fijo.nombre}». `,
        h('button', { type: 'button', class: 'enlace-boton', onclick: () => { st.fijo_id = null; cambiado = true; repintar('detalle'); } }, 'No es un gasto fijo')) : null));
    actualizarDetallePlaceholder();
  }

  function pintarCategoria() {
    const tc = tipoCat();
    z.categoria.hidden = !tc;
    if (!tc) return vaciar(z.categoria);
    const cats = d().categorias.filter((c) => c.tipo === tc && (!c.archivada || c.id === st.categoria_id));
    vaciar(z.categoria, grupoChips({
      nombre: `${fid}-categoria`, leyenda: 'Categoría', campo: 'categoria_id',
      opciones: cats.map((c) => ({ valor: c.id, texto: c.nombre })), valor: st.categoria_id,
      alCambiar: (v) => {
        st.categoria_id = Number(v);
        st.subcategoria_id = null;
        st.catManual = true;
        limpiarError(z.categoria.querySelector('fieldset'));
        repintar('sub');
      },
    }));
  }

  function pintarSub() {
    const subs = st.categoria_id ? d().subcategorias.filter((s) => s.categoria_id === st.categoria_id) : [];
    z.sub.hidden = !tipoCat() || !subs.length;
    if (z.sub.hidden) return vaciar(z.sub);
    vaciar(z.sub, grupoChips({
      nombre: `${fid}-sub`, leyenda: 'Subcategoría (opcional)', campo: 'subcategoria_id',
      opciones: [{ valor: '', texto: 'Ninguna' }, ...subs.map((s) => ({ valor: s.id, texto: s.nombre }))],
      valor: st.subcategoria_id ?? '',
      alCambiar: (v) => { st.subcategoria_id = v === '' ? null : Number(v); },
    }));
  }

  function textoSaldo() {
    const c = estado.idx.cuentas.get(st.cuenta_id);
    if (!c) return '';
    if (st.fecha && st.fecha < c.inicio) {
      return `El registro de ${c.nombre} empieza el ${L.fechaCorta(c.inicio)}: un movimiento de antes no cambia su saldo.`;
    }
    if (c.saldo_inicial == null) return `${c.nombre} aún no tiene saldo inicial: regístrelo en Cierre del día.`;
    let saldo = L.saldosCuentas(d()).get(c.id) ?? 0;
    if (movimiento && movimiento.fecha >= c.inicio) saldo -= L.efectoEnCuenta(movimiento, c.id);
    const ahora = c.tipo === 'credito' ? `Deuda actual: ${L.pesos(L.deudaDe(saldo))}` : `Saldo actual: ${L.pesos(saldo)}`;
    if (!(st.monto > 0)) return `${ahora}.`;
    const despues = saldo + L.efectoEnCuenta({ tipo: st.tipo, monto: st.monto, cuenta_id: st.cuenta_id, destino_id: st.destino_id }, c.id);
    return c.tipo === 'credito'
      ? `${ahora}. Quedaría en ${L.pesos(L.deudaDe(despues))}.`
      : `${ahora}. Quedaría en ${L.pesos(despues)}.`;
  }

  function pintarCuenta() {
    const usa = necesitaCuenta(st.tipo) || st.tipo === 'transferencia';
    z.cuenta.hidden = !usa;
    if (!usa) return vaciar(z.cuenta);
    const cuentas = cuentasPara(st.tipo, incluirCuentas());
    refs.saldo = h('p', { class: 'ayuda', 'aria-live': 'polite' }, textoSaldo());
    vaciar(z.cuenta, grupoChips({
      nombre: `${fid}-cuenta`, leyenda: LEYENDA_CUENTA[st.tipo] ?? 'Cuenta', campo: 'cuenta_id',
      opciones: cuentas.map((c) => ({ valor: c.id, texto: c.nombre })), valor: st.cuenta_id,
      alCambiar: (v) => {
        st.cuenta_id = Number(v);
        st.cuentaManual = true;
        normalizar();
        limpiarError(z.cuenta.querySelector('fieldset'));
        refs.saldo.textContent = textoSaldo();
        repintar('destino', 'cuotas');
        actualizarDetallePlaceholder();
      },
    }), refs.saldo);
  }

  function pintarDestino() {
    z.destino.hidden = st.tipo !== 'transferencia';
    if (z.destino.hidden) return vaciar(z.destino);
    const cuentas = cuentasPara('transferencia', incluirCuentas()).filter((c) => c.id !== st.cuenta_id);
    vaciar(z.destino, grupoChips({
      nombre: `${fid}-destino`, leyenda: 'Entra a', campo: 'destino_id',
      opciones: cuentas.map((c) => ({ valor: c.id, texto: c.nombre })), valor: st.destino_id,
      alCambiar: (v) => {
        st.destino_id = Number(v);
        limpiarError(z.destino.querySelector('fieldset'));
        actualizarDetallePlaceholder();
      },
    }));
  }

  function pintarCuotas() {
    const aplica = L.TIPOS_CON_CUOTAS.includes(st.tipo) && estado.idx.cuentas.get(st.cuenta_id)?.tipo === 'credito';
    z.cuotas.hidden = !aplica;
    if (!aplica) return vaciar(z.cuotas);
    const id = `${fid}-cuotas`;
    const input = h('input', { type: 'number', id, min: 1, max: 48, step: 1, inputmode: 'numeric', value: st.cuotas, 'aria-describedby': `${id}-ayuda` });
    refs.cuotasAyuda = h('p', { class: 'ayuda', id: `${id}-ayuda` });
    input.addEventListener('input', () => {
      st.cuotas = Number(input.value) || 1;
      actualizarAyudas();
      limpiarError(input.closest('.campo'));
    });
    vaciar(z.cuotas, h('div', { class: 'form-fila' }, h('div', { class: 'campo', dataset: { campo: 'cuotas' } },
      h('label', { for: id }, 'Número de cuotas'), input, refs.cuotasAyuda)));
    actualizarAyudas();
  }

  function sumaPartes() {
    return st.partes.reduce((s, p) => s + (p.monto > 0 ? p.monto : 0), 0);
  }

  function pintarPartes() {
    z.partes.hidden = st.tipo !== 'gasto';
    if (z.partes.hidden) return vaciar(z.partes);
    const id = `${fid}-compartido`;
    const check = h('input', { type: 'checkbox', id, checked: st.compartido });
    check.addEventListener('change', () => {
      st.compartido = check.checked;
      if (st.compartido && !st.partes.length) st.partes.push({ id: uid('parte'), texto: '', monto: null });
      pintarPartes();
      if (st.compartido) z.partes.querySelector('.parte-fila input')?.focus();
      else z.partes.querySelector(`#${id}`)?.focus();
    });
    const partes = [h('label', { class: 'check', for: id }, check, 'Gasto compartido: otras personas me deben una parte')];
    if (st.compartido) {
      const lista = `${fid}-partes-personas`;
      const suParte = h('p', { 'aria-live': 'polite' });
      const actualizarSuParte = () => {
        const resto = (st.monto ?? 0) - sumaPartes();
        suParte.textContent = st.monto > 0
          ? resto >= 0 ? `Su parte: ${L.pesos(resto)}. Los demás le deben ${L.pesos(sumaPartes())}.` : `Las partes suman ${L.pesos(-resto)} más que el gasto.`
          : 'Escriba primero el monto total.';
      };
      refs.actualizarSuParte = actualizarSuParte;
      const filas = st.partes.map((p, i) => {
        const idP = `${p.id}-persona`;
        const idM = `${p.id}-monto`;
        const persona = h('input', { type: 'text', id: idP, list: lista, autocomplete: 'off', value: p.texto, maxlength: 80 });
        persona.addEventListener('input', () => {
          p.texto = persona.value;
          limpiarError(persona.closest('.campo'));
        });
        const caja = campoMonto({
          id: idM, valor: p.monto, pequeno: true,
          alCambiar: (n) => {
            p.monto = n;
            actualizarSuParte();
            limpiarError(caja.closest('.campo'));
          },
        });
        return h('div', { class: 'parte-fila' },
          h('div', { class: 'campo', dataset: { campo: `partes.${i}.persona` } }, h('label', { for: idP, class: 'solo-lectores' }, `Persona ${i + 1}`), persona),
          h('div', { class: 'campo', dataset: { campo: `partes.${i}.monto` } }, h('label', { for: idM, class: 'solo-lectores' }, `Lo que le toca a la persona ${i + 1}`), caja),
          h('button', {
            type: 'button', class: 'icono-boton', 'aria-label': `Quitar persona ${i + 1}`,
            onclick: () => {
              st.partes.splice(i, 1);
              if (!st.partes.length) st.compartido = false;
              cambiado = true;
              pintarPartes();
              z.partes.querySelector('.parte-fila input, input[type=checkbox]')?.focus();
            },
          }, icono('cerrar', { tam: 18 })));
      });
      const caja = h('div', { class: 'partes', dataset: { campo: 'partes' } },
        h('p', { class: 'ayuda' }, 'Escriba quién y cuánto le toca a cada uno. Esa parte queda como deuda de esa persona con usted.'),
        filas,
        h('datalist', { id: lista }, d().personas.filter((p) => !p.archivada).map((p) => h('option', { value: p.nombre }))),
        h('div', { class: 'partes-pie' },
          h('button', {
            type: 'button', class: 'boton pequeno',
            onclick: () => {
              st.partes.push({ id: uid('parte'), texto: '', monto: null });
              cambiado = true;
              pintarPartes();
              const inputs = z.partes.querySelectorAll('.parte-fila input[type=text]:not(.monto)');
              inputs[inputs.length - 1]?.focus();
            },
          }, icono('mas', { tam: 18 }), 'Agregar persona'),
          h('button', {
            type: 'button', class: 'boton pequeno',
            onclick: () => {
              if (!(st.monto > 0)) {
                mostrarError(z.montoFecha.querySelector('[data-campo=monto]'), 'Escriba primero el monto total.');
                refs.monto.focus();
                return;
              }
              const cada = Math.round(st.monto / (st.partes.length + 1));
              for (const p of st.partes) p.monto = cada;
              cambiado = true;
              z.partes.querySelectorAll('.parte-fila input.monto').forEach((inp) => ponerMonto(inp, cada));
              actualizarSuParte();
            },
          }, icono('dividir', { tam: 18 }), 'Dividir en partes iguales')),
        suParte);
      partes.push(caja);
      actualizarSuParte();
    }
    vaciar(z.partes, partes);
  }

  function pintarComentario() {
    const id = `${fid}-comentario`;
    const area = h('textarea', { id, rows: 2, maxlength: 2000, placeholder: 'Para qué fue, con quién, cualquier nota.' });
    area.value = st.comentario;
    area.addEventListener('input', () => { st.comentario = area.value; });
    vaciar(z.comentario, h('div', { class: 'campo', dataset: { campo: 'comentario' } },
      h('label', { for: id }, 'Comentario', h('span', { class: 'opcional' }, ' (opcional)')), area));
  }

  function pintarRevisar() {
    const id = `${fid}-revisar`;
    const check = h('input', { type: 'checkbox', id, checked: st.revisar });
    check.addEventListener('change', () => { st.revisar = check.checked; });
    vaciar(z.revisar, h('label', { class: 'check', for: id }, check, 'Marcar para revisar después'));
  }

  function actualizarAyudas() {
    if (refs.saldo) refs.saldo.textContent = textoSaldo();
    if (refs.personaInfo) refs.personaInfo.textContent = infoPersona();
    if (refs.cuotasAyuda) {
      refs.cuotasAyuda.textContent = st.cuotas > 1 && st.monto > 0
        ? `Cada cuota: unos ${L.pesos(Math.round(st.monto / st.cuotas))} al mes, sin intereses.`
        : 'Déjelo en 1 si es de contado.';
    }
    refs.actualizarSuParte?.();
    if (refs.montoAyuda) {
      refs.montoAyuda.textContent = st.tipo === 'gasto' && st.compartido && st.monto > 0
        ? 'El total que se pagó, incluida la parte de los demás.'
        : '';
    }
  }

  const pintores = {
    clase: pintarClase, tipoPersona: pintarTipoPersona, persona: pintarPersona, montoFecha: pintarMontoFecha,
    detalle: pintarDetalle, categoria: pintarCategoria, sub: pintarSub, cuenta: pintarCuenta, destino: pintarDestino,
    cuotas: pintarCuotas, partes: pintarPartes, comentario: pintarComentario, revisar: pintarRevisar,
  };
  function repintar(...zonas) {
    for (const n of zonas) pintores[n]();
    actualizarAyudas();
  }
  function pintarTodo() {
    repintar(...Object.keys(pintores));
  }
  pintarTodo();

  // ------------------------------------------------------------ guardar

  function construir() {
    const t = T();
    const carga = {
      tipo: st.tipo, fecha: st.fecha, monto: st.monto,
      detalle: st.detalle.trim() || detallePorDefecto(st.tipo, {
        persona: st.personaTexto, cuenta: estado.idx.cuentas.get(st.cuenta_id), destino: estado.idx.cuentas.get(st.destino_id),
      }),
      comentario: st.comentario.trim(), revisar: st.revisar, cuotas: 1, fijo_id: st.fijo_id, partes: [],
    };
    if (t.cuenta) carga.cuenta_id = st.cuenta_id;
    if (t.destino) carga.destino_id = st.destino_id;
    if (t.persona) {
      const p = buscarPersona(st.personaTexto);
      if (p) carga.persona_id = p.id;
      else carga.persona_nombre = st.personaTexto.trim();
    }
    if (t.cat) {
      carga.categoria_id = st.categoria_id;
      carga.subcategoria_id = st.subcategoria_id ?? null;
    }
    if (!z.cuotas.hidden) carga.cuotas = st.cuotas;
    if (st.tipo === 'gasto' && st.compartido) {
      carga.partes = st.partes
        .filter((p) => p.texto.trim() || p.monto)
        .map((p) => {
          const per = buscarPersona(p.texto);
          return per ? { persona_id: per.id, monto: p.monto } : { persona_nombre: p.texto.trim(), monto: p.monto };
        });
    }
    return carga;
  }

  function validar(carga) {
    const t = L.TIPOS[carga.tipo];
    const e = [];
    if (!carga.fecha) e.push(['fecha', 'Elija la fecha.']);
    if (!(carga.monto > 0)) e.push(['monto', 'Escriba un monto mayor que cero.']);
    if (t.persona && !carga.persona_id && !carga.persona_nombre) e.push(['persona', 'Escriba el nombre de la persona.']);
    if (t.cat && !carga.categoria_id) e.push(['categoria_id', 'Elija la categoría.']);
    if ('cuenta_id' in carga && !carga.cuenta_id) e.push(['cuenta_id', 'Elija la cuenta.']);
    if ('destino_id' in carga && !carga.destino_id) e.push(['destino_id', 'Elija a qué cuenta entra la plata.']);
    if (!carga.detalle) e.push(['detalle', 'Escriba qué fue. Por ejemplo: Almuerzo, Parqueadero.']);
    if (!Number.isInteger(carga.cuotas) || carga.cuotas < 1 || carga.cuotas > 48) e.push(['cuotas', 'Escriba un número de cuotas entre 1 y 48.']);
    const vistos = new Set();
    carga.partes.forEach((p, i) => {
      const nombre = (p.persona_nombre ?? nombrePersona(p.persona_id)).toLowerCase();
      if (!nombre) e.push([`partes.${i}.persona`, 'Escriba el nombre.']);
      else if (vistos.has(nombre)) e.push([`partes.${i}.persona`, 'Esta persona está repetida.']);
      vistos.add(nombre);
      if (!(p.monto > 0)) e.push([`partes.${i}.monto`, 'Escriba cuánto le toca.']);
    });
    if (carga.monto > 0 && carga.partes.reduce((s, p) => s + (p.monto > 0 ? p.monto : 0), 0) > carga.monto) {
      e.push(['partes', 'Las partes de los demás suman más que el gasto.']);
    }
    return e;
  }

  function zonaDe(nombreCampo) {
    if (!nombreCampo) return null;
    const alias = { persona_id: 'persona', persona_nombre: 'persona' };
    const n = alias[nombreCampo] ?? nombreCampo;
    return elemento.querySelector(`[data-campo="${CSS.escape(n)}"]`);
  }

  async function guardar() {
    limpiarErrores(elemento);
    const carga = construir();
    const errores = validar(carga);
    if (errores.length) {
      for (const [c, msg] of errores) mostrarError(zonaDe(c), msg);
      enfocarCampo(zonaDe(errores[0][0]));
      return null;
    }
    // Se recuerda antes de enviar: al responder el servidor, la pantalla se vuelve a pintar con lo recordado.
    if (carga.cuenta_id) recuerdo.guardar(`cuenta.${carga.tipo}`, carga.cuenta_id);
    if (carga.destino_id) recuerdo.guardar('destino', carga.destino_id);
    try {
      const r = movimiento
        ? await api('PUT', `movimientos/${movimiento.id}`, carga)
        : await api('POST', 'movimientos', carga);
      cambiado = false;
      return { id: r.id, carga };
    } catch (err) {
      const zona = zonaDe(err.campo?.replace(/^partes\.(\d+)\.persona$/, 'partes.$1.persona'));
      if (zona) {
        mostrarError(zona, err.message);
        enfocarCampo(zona);
      } else {
        avisar(err.message, { tipo: 'error' });
      }
      return null;
    }
  }

  // Deja el formulario listo para otro movimiento, conservando tipo, fecha y cuenta.
  function reiniciar() {
    const conservar = { tipo: st.tipo, fecha: st.fecha, cuenta_id: st.cuenta_id, destino_id: st.destino_id };
    st = nuevoEstado(conservar);
    st.cuentaManual = false;
    st.tipoPersona = clase() === 'persona' ? st.tipo : 'presto';
    if (fijarPersona) st.personaTexto = inicial.persona_id ? nombrePersona(inicial.persona_id) : '';
    normalizar();
    pintarTodo();
    cambiado = false;
  }

  function aplicarFijo(f) {
    st.tipo = f.tipo;
    st.categoria_id = f.categoria_id;
    st.subcategoria_id = f.subcategoria_id;
    st.catManual = !!f.categoria_id;
    st.detalle = f.detalle || f.nombre;
    if (f.cuenta_id) {
      st.cuenta_id = f.cuenta_id;
      st.cuentaManual = true;
    }
    if (f.monto) st.monto = f.monto;
    st.fijo_id = f.id;
    normalizar();
    pintarTodo();
    cambiado = true;
    refs.monto.focus();
    refs.monto.select();
  }

  return {
    elemento,
    guardar,
    reiniciar,
    aplicarFijo,
    sucio: () => cambiado,
    enfocar: () => (clase() === 'persona' && !st.personaTexto && !fijarPersona ? refs.persona : refs.monto)?.focus(),
    estado: () => st,
    refrescar: () => {
      normalizar();
      pintarTodo();
    },
  };
}

// ------------------------------------------------------------- edición

export function textoMovimiento(m) {
  return `${m.detalle} (${L.pesos(m.monto)})`;
}

export function editarMovimiento(id) {
  const m = estado.idx.movimientos.get(id);
  if (!m) {
    avisar('Ese movimiento ya no existe.', { tipo: 'error' });
    return;
  }
  const anterior = structuredClone(m);
  const f = formularioMovimiento({ movimiento: m });
  const guardarBtn = h('button', { type: 'submit', class: 'boton primario' }, 'Guardar cambios');

  async function borrar() {
    const ok = await confirmar({
      titulo: '¿Borrar este movimiento?',
      mensaje: [`${m.detalle}, ${L.pesos(m.monto)}, del ${L.fechaLarga(m.fecha)}.`, 'Podrá deshacerlo justo después.'],
      aceptar: 'Borrar', peligro: true,
    });
    if (!ok) return;
    try {
      await api('DELETE', `movimientos/${id}`);
    } catch (e) {
      avisar(e.message, { tipo: 'error' });
      return;
    }
    dialogo.cerrar();
    avisar(`Movimiento borrado: ${textoMovimiento(anterior)}.`, {
      accion: {
        texto: 'Deshacer', icono: 'deshacer',
        alHacer: async () => {
          await api('POST', 'movimientos', L.aCarga(anterior));
          avisar('Movimiento restaurado.');
        },
      },
    });
  }

  const dialogo = abrirDialogo({
    titulo: 'Editar movimiento',
    cuerpo: [
      h('p', { class: 'ayuda' }, `Registrado el ${cuando(m.creado)}${m.editado ? `; editado el ${cuando(m.editado)}` : ''}.`),
      f.elemento,
    ],
    izquierda: [
      h('button', { type: 'button', class: 'boton peligro', onclick: borrar }, icono('borrar', { tam: 18 }), 'Borrar'),
      h('a', { class: 'boton', href: `#/registrar?copiar=${id}`, onclick: () => dialogo.cerrar() }, 'Duplicar'),
    ],
    pie: [guardarBtn],
    sucio: () => f.sucio(),
    alEnviar: async () => {
      guardarBtn.setAttribute('aria-disabled', 'true');
      const r = await f.guardar();
      guardarBtn.removeAttribute('aria-disabled');
      if (!r) return;
      dialogo.cerrar();
      avisar(`Cambios guardados: ${r.carga.detalle}.`, {
        accion: {
          texto: 'Deshacer', icono: 'deshacer',
          alHacer: async () => {
            await api('PUT', `movimientos/${id}`, L.aCarga(anterior));
            avisar('Se deshicieron los cambios.');
          },
        },
      });
    },
  });
}

// --------------------------------------------------------- descripciones

export function describirMovimiento(m) {
  const idx = estado.idx;
  const partes = [];
  const t = L.TIPOS[m.tipo];
  if (m.tipo === 'gasto' || m.tipo === 'ingreso') {
    const cat = idx.categorias.get(m.categoria_id)?.nombre ?? '';
    const sub = idx.subcategorias.get(m.subcategoria_id)?.nombre;
    partes.push(sub ? `${cat} › ${sub}` : cat);
  } else if (m.tipo === 'transferencia') {
    partes.push('Entre mis cuentas');
  } else {
    partes.push(`${t.nombre}: ${nombrePersona(m.persona_id)}`);
    if (t.cat) {
      const cat = idx.categorias.get(m.categoria_id)?.nombre;
      if (cat) partes.push(cat);
    }
  }
  if (m.tipo === 'transferencia') partes.push(`${nombreCuenta(m.cuenta_id)} → ${nombreCuenta(m.destino_id)}`);
  else if (m.cuenta_id) partes.push(nombreCuenta(m.cuenta_id));
  return partes.filter(Boolean);
}

// Signo y clase del monto según lo que hizo con sus cuentas.
export function montoMovimiento(m) {
  const t = L.TIPOS[m.tipo];
  if (m.tipo === 'gasto' || m.tipo === 'pagado_por' || m.tipo === 'perdono') return { texto: L.pesos(-m.monto), clase: 'gasto-texto' };
  if (m.tipo === 'ingreso' || m.tipo === 'me_perdonan') return { texto: L.pesos(m.monto, { signo: true }), clase: 'ingreso-texto' };
  if (m.tipo === 'transferencia') return { texto: L.pesos(m.monto), clase: 'suave' };
  if (t.cuenta === 'sale') return { texto: L.pesos(-m.monto), clase: '' };
  if (t.cuenta === 'entra') return { texto: L.pesos(m.monto, { signo: true }), clase: '' };
  return { texto: L.pesos(m.monto), clase: 'suave' };
}

export function iconoMovimiento(m) {
  if (m.tipo === 'gasto') return 'gasto';
  if (m.tipo === 'ingreso') return 'ingreso';
  if (m.tipo === 'transferencia') {
    const destino = estado.idx.cuentas.get(m.destino_id)?.tipo;
    return destino === 'credito' ? 'tarjeta' : destino === 'inversion' ? 'inversion' : 'transferencia';
  }
  return 'persona';
}

// Fila de la lista de movimientos (botón que abre la edición).
export function filaMovimiento(m, { mostrarFecha = false } = {}) {
  const monto = montoMovimiento(m);
  const meta = describirMovimiento(m);
  const propio = m.tipo === 'gasto' && m.partes?.length ? m.monto - m.partes.reduce((s, p) => s + p.monto, 0) : null;
  const insignias = [];
  if (m.revisar) insignias.push(h('span', { class: 'insignia revisar' }, icono('bandera', { tam: 14 }), 'Por revisar'));
  if (m.cuotas > 1) insignias.push(h('span', { class: 'insignia' }, `${m.cuotas} cuotas`));
  if (m.partes?.length) insignias.push(h('span', { class: 'insignia' }, `Compartido con ${m.partes.map((p) => nombrePersona(p.persona_id)).join(', ')}`));
  if (m.comentario) insignias.push(h('span', { class: 'insignia', title: m.comentario }, icono('comentario', { tam: 14 }), 'Comentario'));
  return h('li', { class: 'mov' }, h('button', {
    type: 'button', class: 'mov-boton', dataset: { foco: `mov-${m.id}` },
    onclick: () => editarMovimiento(m.id),
  },
  h('span', { class: 'mov-icono' }, icono(iconoMovimiento(m), { tam: 18 })),
  h('span', { class: 'mov-texto' },
    h('span', { class: 'mov-detalle' }, m.detalle),
    h('span', { class: 'mov-meta' }, mostrarFecha ? h('span', null, L.fechaCorta(m.fecha)) : null, meta.map((x) => h('span', null, x)), insignias),
    m.comentario ? h('span', { class: 'solo-lectores' }, `Comentario: ${m.comentario}`) : null),
  h('span', { class: `mov-monto ${monto.clase}` }, monto.texto,
    propio != null ? h('span', { class: 'sub' }, `Su parte ${L.pesos(propio)}`) : null)));
}
