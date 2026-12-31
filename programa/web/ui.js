// Piezas de pantalla reutilizables. Todo el texto entra con textContent (nunca HTML armado a mano).
import { formatearMiles, parsearMonto, MENOS } from './logica.js';

// ---------------------------------------------------------------- elementos

function aplicar(el, props) {
  if (!props) return;
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.setAttribute('class', v);
    else if (k === 'estilo') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'indeterminate') el[k] = v;
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
}

function anexar(el, hijos) {
  for (const x of hijos.flat(Infinity)) {
    if (x == null || x === false || x === true) continue;
    el.append(x instanceof Node ? x : String(x));
  }
}

export function h(etiqueta, props, ...hijos) {
  const el = document.createElement(etiqueta);
  aplicar(el, props);
  anexar(el, hijos);
  return el;
}

const NS = 'http://www.w3.org/2000/svg';
export function svg(etiqueta, props, ...hijos) {
  const el = document.createElementNS(NS, etiqueta);
  aplicar(el, props);
  anexar(el, hijos);
  return el;
}

let contador = 0;
export const uid = (prefijo = 'e') => `${prefijo}-${++contador}`;

export function vaciar(el, ...hijos) {
  el.replaceChildren();
  anexar(el, hijos);
  return el;
}

// ------------------------------------------------------------------ íconos

const ICONOS = {
  inicio: [['path', { d: 'M3.5 11 12 4l8.5 7' }], ['path', { d: 'M5.5 9.5V20h13V9.5' }], ['path', { d: 'M10 20v-5.5h4V20' }]],
  registrar: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'M12 8v8M8 12h8' }]],
  movimientos: [['path', { d: 'M9 6.5h11M9 12h11M9 17.5h11' }], ['circle', { cx: 4.75, cy: 6.5, r: 1.1, fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: 4.75, cy: 12, r: 1.1, fill: 'currentColor', stroke: 'none' }], ['circle', { cx: 4.75, cy: 17.5, r: 1.1, fill: 'currentColor', stroke: 'none' }]],
  personas: [['circle', { cx: 9, cy: 8.5, r: 3.25 }], ['path', { d: 'M3 19.5c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5' }],
    ['path', { d: 'M15.5 5.3a3.25 3.25 0 0 1 0 6.4' }], ['path', { d: 'M17.5 14.4c2 .7 3.5 2.6 3.5 5.1' }]],
  tarjeta: [['rect', { x: 3, y: 5.5, width: 18, height: 13, rx: 2.5 }], ['path', { d: 'M3 10h18M7 14.5h3.5' }]],
  cierre: [['rect', { x: 5, y: 4.5, width: 14, height: 16, rx: 2 }], ['path', { d: 'M9 3.5h6v2.5H9z' }], ['path', { d: 'm9 13 2.2 2.2L15.5 11' }]],
  ajustes: [['path', { d: 'M4 7.5h9M17 7.5h3M4 16.5h3M11 16.5h9' }], ['circle', { cx: 15, cy: 7.5, r: 2 }], ['circle', { cx: 9, cy: 16.5, r: 2 }]],
  sol: [['circle', { cx: 12, cy: 12, r: 3.75 }], ['path', { d: 'M12 3v1.75M12 19.25V21M5.6 5.6l1.25 1.25M17.15 17.15l1.25 1.25M3 12h1.75M19.25 12H21M5.6 18.4l1.25-1.25M17.15 6.85l1.25-1.25' }]],
  luna: [['path', { d: 'M20.5 14.5A8.5 8.5 0 0 1 9.5 3.5a8.5 8.5 0 1 0 11 11z' }]],
  cerrar: [['path', { d: 'M6.5 6.5l11 11M17.5 6.5l-11 11' }]],
  editar: [['path', { d: 'M4.5 19.5h3.75L19 8.75 15.25 5 4.5 15.75z' }], ['path', { d: 'm13.5 6.75 3.75 3.75' }]],
  borrar: [['path', { d: 'M4.5 7h15M10 11v6M14 11v6' }], ['path', { d: 'm6.5 7 .8 12.5a1.5 1.5 0 0 0 1.5 1.5h6.4a1.5 1.5 0 0 0 1.5-1.5L17.5 7' }], ['path', { d: 'M9.5 7V4.5h5V7' }]],
  deshacer: [['path', { d: 'M9 14.5 4.5 10 9 5.5' }], ['path', { d: 'M4.5 10H15a4.5 4.5 0 0 1 0 9h-4' }]],
  izquierda: [['path', { d: 'm14.5 6-6 6 6 6' }]],
  derecha: [['path', { d: 'm9.5 6 6 6-6 6' }]],
  alerta: [['path', { d: 'M12 4 2.75 19.5h18.5z' }], ['path', { d: 'M12 10v4' }], ['circle', { cx: 12, cy: 16.75, r: 0.9, fill: 'currentColor', stroke: 'none' }]],
  info: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'M12 11v5.5' }], ['circle', { cx: 12, cy: 8, r: 0.9, fill: 'currentColor', stroke: 'none' }]],
  check: [['path', { d: 'm5 12.5 4.5 4.5L19 7.5' }]],
  bien: [['circle', { cx: 12, cy: 12, r: 8.5 }], ['path', { d: 'm8.25 12.25 2.5 2.5 5-5' }]],
  bandera: [['path', { d: 'M5.5 20.5V4' }], ['path', { d: 'M5.5 4.5h11l-2 3.75 2 3.75h-11' }]],
  descargar: [['path', { d: 'M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14' }]],
  carpeta: [['path', { d: 'M3.5 7.5A2 2 0 0 1 5.5 5.5h3.75l2 2h7.25a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z' }]],
  respaldo: [['ellipse', { cx: 12, cy: 6, rx: 7, ry: 2.75 }], ['path', { d: 'M5 6v12c0 1.5 3.1 2.75 7 2.75S19 19.5 19 18V6' }], ['path', { d: 'M5 12c0 1.5 3.1 2.75 7 2.75S19 13.5 19 12' }]],
  buscar: [['circle', { cx: 10.75, cy: 10.75, r: 6 }], ['path', { d: 'm19.5 19.5-4.25-4.25' }]],
  mas: [['path', { d: 'M12 5v14M5 12h14' }]],
  persona: [['circle', { cx: 12, cy: 8.25, r: 3.75 }], ['path', { d: 'M4.75 20c0-3.9 3.25-6.5 7.25-6.5s7.25 2.6 7.25 6.5' }]],
  banco: [['path', { d: 'M3.5 9.5 12 4.5l8.5 5' }], ['path', { d: 'M5.5 10v7.5M10 10v7.5M14 10v7.5M18.5 10v7.5M3.5 20h17' }]],
  efectivo: [['rect', { x: 2.75, y: 6.5, width: 18.5, height: 11, rx: 2 }], ['circle', { cx: 12, cy: 12, r: 2.5 }], ['path', { d: 'M6.25 9.75v.01M17.75 14.25v.01' }]],
  inversion: [['path', { d: 'm3.5 16.5 5.5-5.5 4 4 7.5-7.5' }], ['path', { d: 'M15 7.5h5.5V13' }]],
  transferencia: [['path', { d: 'M4.5 8h14m-3.5-3.5L18.5 8 15 11.5' }], ['path', { d: 'M19.5 16h-14m3.5 3.5L5.5 16 9 12.5' }]],
  gasto: [['path', { d: 'M7 17 17 7' }], ['path', { d: 'M9 7h8v8' }]],
  ingreso: [['path', { d: 'M17 7 7 17' }], ['path', { d: 'M15 17H7V9' }]],
  apagar: [['path', { d: 'M12 3.5V12' }], ['path', { d: 'M6.6 6.9a7.5 7.5 0 1 0 10.8 0' }]],
  calendario: [['rect', { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2 }], ['path', { d: 'M3.5 9.75h17M8 3v4M16 3v4' }]],
  tabla: [['rect', { x: 3.5, y: 4.5, width: 17, height: 15, rx: 2 }], ['path', { d: 'M3.5 9.5h17M3.5 14.5h17M9.5 4.5v15' }]],
  comentario: [['path', { d: 'M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5A1.5 1.5 0 0 1 19 17h-8l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z' }]],
  dividir: [['circle', { cx: 12, cy: 6.5, r: 1.4, fill: 'currentColor', stroke: 'none' }], ['path', { d: 'M5 12h14' }], ['circle', { cx: 12, cy: 17.5, r: 1.4, fill: 'currentColor', stroke: 'none' }]],
};

export function icono(nombre, { tam = 20, clase, etiqueta } = {}) {
  const partes = ICONOS[nombre] ?? ICONOS.info;
  const el = svg('svg', {
    viewBox: '0 0 24 24', width: tam, height: tam, fill: 'none', stroke: 'currentColor',
    'stroke-width': 1.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', class: clase,
    'aria-hidden': etiqueta ? null : 'true', role: etiqueta ? 'img' : null, 'aria-label': etiqueta ?? null,
    focusable: 'false',
  });
  for (const [tag, attrs] of partes) el.append(svg(tag, attrs));
  return el;
}

export function iconoCuenta(tipo) {
  return { banco: 'banco', efectivo: 'efectivo', credito: 'tarjeta', inversion: 'inversion' }[tipo] ?? 'banco';
}

// ----------------------------------------------------------- campo de dinero

export function textoMonto(n, { negativo = false } = {}) {
  if (n == null || Number.isNaN(n)) return '';
  const s = formatearMiles(Math.abs(n));
  return negativo && n < 0 ? `${MENOS}${s}` : s;
}

function reformatear(input, negativo) {
  const v = input.value;
  const pos = input.selectionStart ?? v.length;
  const digitosAntes = v.slice(0, pos).replace(/\D/g, '').length;
  const esNegativo = negativo && /^\s*\$?\s*[-−–]/.test(v);
  let digitos = v.replace(/\D/g, '');
  const ceros = digitos.length - digitos.replace(/^0+(?=\d)/, '').length;
  digitos = digitos.slice(ceros, ceros + 13);
  let nuevo = digitos ? formatearMiles(Number(digitos)) : '';
  if (esNegativo) nuevo = MENOS + nuevo;
  if (nuevo === v) return;
  const objetivo = Math.max(0, digitosAntes - ceros);
  let p = esNegativo ? 1 : 0;
  if (objetivo > 0) {
    let cuenta = 0;
    for (let i = 0; i < nuevo.length; i++) {
      if (/\d/.test(nuevo[i]) && ++cuenta === objetivo) {
        p = i + 1;
        break;
      }
    }
  }
  input.value = nuevo;
  if (document.activeElement === input) input.setSelectionRange(p, p);
}

// Campo de pesos con puntos de miles mientras se escribe. Lea el valor con leerMonto().
export function campoMonto({ id, nombre, valor = null, negativo = false, pequeno = false, requerido = false,
  describedby, etiqueta, placeholder, alCambiar, enter = 'next' } = {}) {
  const input = h('input', {
    type: 'text', id, name: nombre, class: 'monto', inputmode: negativo ? 'text' : 'numeric',
    autocomplete: 'off', spellcheck: 'false', enterkeyhint: enter, required: requerido,
    'aria-describedby': describedby, 'aria-label': etiqueta, placeholder,
  });
  input.dataset.negativo = negativo ? 'si' : 'no';
  input.value = textoMonto(valor, { negativo });
  input.addEventListener('input', () => {
    reformatear(input, negativo);
    alCambiar?.(leerMonto(input));
  });
  input.addEventListener('paste', (e) => {
    const texto = e.clipboardData?.getData('text');
    const n = parsearMonto(texto, { negativo });
    if (n == null) return;
    e.preventDefault();
    input.value = textoMonto(n, { negativo });
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  return h('div', { class: `monto-caja${pequeno ? ' pequena' : ''}` }, input);
}

export function leerMonto(input) {
  return parsearMonto(input.value, { negativo: input.dataset.negativo === 'si' });
}

export function ponerMonto(input, n) {
  input.value = textoMonto(n, { negativo: input.dataset.negativo === 'si' });
}

// ------------------------------------------------------------ fichas (radios)

// Grupo de opciones como fichas. Son radios nativos: flechas para moverse, espacio para elegir.
export function grupoChips({ nombre, leyenda, opciones, valor, alCambiar, clase = '', leyendaOculta = false, campo, id }) {
  const fs = h('fieldset', { class: `chips ${clase}`.trim(), id, dataset: campo ? { campo } : undefined });
  fs.append(h('legend', { class: leyendaOculta ? 'solo-lectores' : null }, leyenda));
  const lista = h('div', { class: 'chips-lista' });
  for (const op of opciones) {
    const input = h('input', {
      type: 'radio', name: nombre, value: String(op.valor), class: 'solo-lectores',
      checked: valor != null && String(op.valor) === String(valor),
    });
    input.addEventListener('change', () => {
      if (input.checked) alCambiar?.(op.valor);
    });
    lista.append(h('label', { class: 'chip', title: op.titulo },
      input,
      h('span', null, icono('check', { tam: 16, clase: 'chip-marca' }), op.texto,
        op.nota ? h('span', { class: 'chip-nota' }, op.nota) : null)));
  }
  fs.append(lista);
  return fs;
}

// --------------------------------------------------------------- errores

export function mostrarError(contenedor, mensaje) {
  if (!contenedor) return null;
  let p = contenedor.querySelector(':scope > .error');
  if (!p) {
    p = h('p', { class: 'error', id: uid('error') });
    contenedor.append(p);
  }
  vaciar(p, icono('alerta', { tam: 16 }), h('span', null, mensaje));
  const objetivo = contenedor.matches('fieldset') ? contenedor : contenedor.querySelector('input, select, textarea');
  if (objetivo) {
    const previo = (objetivo.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== p.id);
    objetivo.setAttribute('aria-describedby', [...previo, p.id].join(' '));
    if (!contenedor.matches('fieldset')) objetivo.setAttribute('aria-invalid', 'true');
  }
  return p;
}

export function limpiarError(contenedor) {
  const p = contenedor?.querySelector(':scope > .error');
  if (!p) return;
  for (const el of contenedor.querySelectorAll('[aria-describedby]')) {
    const resto = el.getAttribute('aria-describedby').split(' ').filter((x) => x && x !== p.id);
    if (resto.length) el.setAttribute('aria-describedby', resto.join(' '));
    else el.removeAttribute('aria-describedby');
  }
  if (contenedor.matches('fieldset')) {
    const resto = (contenedor.getAttribute('aria-describedby') ?? '').split(' ').filter((x) => x && x !== p.id);
    if (resto.length) contenedor.setAttribute('aria-describedby', resto.join(' '));
    else contenedor.removeAttribute('aria-describedby');
  }
  contenedor.querySelectorAll('[aria-invalid]').forEach((el) => el.removeAttribute('aria-invalid'));
  p.remove();
}

export function limpiarErrores(raiz) {
  raiz.querySelectorAll('.error').forEach((p) => limpiarError(p.parentElement));
}

export function enfocarCampo(contenedor) {
  if (!contenedor) return;
  const el = contenedor.matches('fieldset')
    ? contenedor.querySelector('input:checked') ?? contenedor.querySelector('input')
    : contenedor.querySelector('input, select, textarea, button');
  el?.focus();
}

// ---------------------------------------------------------------- anuncios

export function anunciar(texto) {
  if (typeof document.ariaNotify === 'function') {
    document.ariaNotify(texto);
    return;
  }
  const region = document.getElementById('anuncio');
  if (!region) return;
  region.textContent = '';
  requestAnimationFrame(() => {
    region.textContent = texto;
  });
}

// ------------------------------------------------------------------ avisos

const pendientes = [];
const hayModal = () => !!document.querySelector('dialog:modal');

function contenedorAvisos() {
  return document.getElementById('avisos');
}

// Aviso que no tapa el trabajo: se cierra solo, salvo mientras el mouse o el foco están encima.
export function avisar(texto, { tipo = 'ok', accion = null, duracion } = {}) {
  if (hayModal()) {
    pendientes.push([texto, { tipo, accion, duracion }]);
    return;
  }
  const caja = contenedorAvisos();
  if (!caja) return;
  const tiempo = duracion ?? (accion ? 10000 : tipo === 'error' ? 9000 : 5000);
  const aviso = h('div', { class: `aviso${tipo === 'error' ? ' error' : ''}` });
  let temporizador = null;
  let restante = tiempo;
  let inicio = 0;
  let cerrado = false;

  const cerrar = () => {
    if (cerrado) return;
    cerrado = true;
    clearTimeout(temporizador);
    const teniaFoco = aviso.contains(document.activeElement);
    aviso.classList.add('saliendo');
    const quitar = () => {
      aviso.remove();
      if (!caja.children.length && caja.matches(':popover-open')) caja.hidePopover();
      if (teniaFoco) document.getElementById('contenido')?.focus({ preventScroll: true });
    };
    const reducido = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducido) quitar();
    else setTimeout(quitar, 220);
  };
  const correr = () => {
    if (cerrado) return;
    inicio = Date.now();
    clearTimeout(temporizador);
    temporizador = setTimeout(cerrar, restante);
  };
  const pausar = () => {
    clearTimeout(temporizador);
    restante = Math.max(1500, restante - (Date.now() - inicio));
  };

  const acciones = h('div', { class: 'aviso-acciones' });
  if (accion) {
    acciones.append(h('button', {
      type: 'button', class: 'boton pequeno',
      onclick: async () => {
        cerrar();
        try {
          await accion.alHacer();
        } catch (e) {
          avisar(e.message ?? 'No se pudo completar la acción.', { tipo: 'error' });
        }
      },
    }, accion.icono ? icono(accion.icono, { tam: 18 }) : null, accion.texto));
  }
  aviso.append(
    h('span', { class: 'aviso-icono' }, icono(tipo === 'error' ? 'alerta' : 'bien')),
    h('p', { class: 'aviso-texto' }, texto),
    h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Cerrar aviso', onclick: cerrar }, icono('cerrar', { tam: 18 })),
  );
  if (accion) aviso.append(acciones);
  aviso.addEventListener('pointerenter', pausar);
  aviso.addEventListener('pointerleave', () => {
    if (!aviso.contains(document.activeElement)) correr();
  });
  aviso.addEventListener('focusin', pausar);
  aviso.addEventListener('focusout', (e) => {
    if (!aviso.contains(e.relatedTarget) && !aviso.matches(':hover')) correr();
  });

  while (caja.children.length >= 3) caja.firstElementChild.remove();
  caja.append(aviso);
  if (!caja.matches(':popover-open')) caja.showPopover();
  anunciar(accion ? `${texto} Hay acciones disponibles.` : texto);
  correr();
}

function soltarPendientes() {
  while (pendientes.length && !hayModal()) avisar(...pendientes.shift());
}

// ----------------------------------------------------------------- diálogos

// Diálogo modal nativo. `sucio()` dice si hay cambios sin guardar: entonces Esc o Cancelar
// muestran "Descartar cambios" en vez de cerrar de una.
export function abrirDialogo({ titulo, cuerpo, pie, angosto = false, alEnviar, alCerrar, sucio = () => false,
  formulario = true, metodoDialogo = false, botonCancelar = 'Cancelar', izquierda = null, cerrarX = true } = {}) {
  const id = uid('dialogo');
  const origen = document.activeElement;
  const claveFoco = origen?.dataset?.foco ?? null;
  const dlg = h('dialog', { class: `dialogo${angosto ? ' angosto' : ''}`, 'aria-labelledby': `${id}-titulo`, closedby: 'closerequest' });
  const avisoCambios = h('p', { class: 'aviso-cambios', id: `${id}-cambios` }, 'Tiene cambios sin guardar.');
  const descartar = h('button', {
    type: 'button', class: 'boton reservado', 'aria-describedby': `${id}-cambios`, tabindex: -1,
    onclick: () => { forzar = true; dlg.close(''); },
  }, 'Descartar cambios');
  let forzar = false;
  let avisoVisible = false;

  const mostrarDescartar = () => {
    avisoVisible = true;
    avisoCambios.classList.add('visible');
    descartar.classList.remove('reservado');
    descartar.removeAttribute('tabindex');
    descartar.focus();
  };
  const pedirCierre = () => {
    if (typeof dlg.requestClose === 'function') {
      dlg.requestClose('');
      return;
    }
    if (!forzar && sucio() && !avisoVisible) mostrarDescartar();
    else dlg.close('');
  };
  dlg.addEventListener('cancel', (e) => {
    if (!forzar && sucio() && !avisoVisible) {
      e.preventDefault();
      mostrarDescartar();
    }
  });

  const cabeza = h('div', { class: 'dialogo-cabeza' },
    h('h1', { id: `${id}-titulo` }, titulo),
    cerrarX ? h('button', { type: 'button', class: 'icono-boton', 'aria-label': 'Cerrar', onclick: pedirCierre }, icono('cerrar')) : null);
  const zonaCuerpo = h('div', { class: 'dialogo-cuerpo' }, cuerpo);
  const zonaPie = h('div', { class: 'dialogo-pie' });
  if (izquierda) zonaPie.append(h('div', { class: 'izquierda' }, izquierda));
  if (formulario && !metodoDialogo) {
    zonaPie.append(avisoCambios, descartar,
      h('button', { type: 'button', class: 'boton', onclick: pedirCierre }, botonCancelar));
  }
  anexar(zonaPie, [pie ?? []]);

  let contenedor = dlg;
  if (formulario) {
    const form = h('form', { class: 'dialogo-form', novalidate: true, method: metodoDialogo ? 'dialog' : null });
    if (!metodoDialogo) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        alEnviar?.(e);
      });
    }
    dlg.append(form);
    contenedor = form;
  }
  contenedor.append(cabeza, zonaCuerpo, zonaPie);

  dlg.addEventListener('close', () => {
    const valor = dlg.returnValue;
    dlg.returnValue = '';
    dlg.remove();
    alCerrar?.(valor);
    requestAnimationFrame(() => {
      const activo = document.activeElement;
      if (!activo || activo === document.body) {
        const destino = origen?.isConnected ? origen
          : claveFoco ? document.querySelector(`[data-foco="${CSS.escape(claveFoco)}"]`) : null;
        (destino ?? document.getElementById('contenido'))?.focus({ preventScroll: !!destino });
      }
      soltarPendientes();
    });
  });

  document.body.append(dlg);
  dlg.showModal();
  if (!dlg.querySelector('[autofocus]')) {
    const primero = zonaCuerpo.querySelector('input:not([type=hidden]):not([type=radio]), select, textarea, input[type=radio]:checked, button');
    primero?.focus();
  }
  return {
    dlg, cuerpo: zonaCuerpo, pie: zonaPie,
    cerrar: (valor = '') => { forzar = true; dlg.close(valor); },
  };
}

export function confirmar({ titulo, mensaje, aceptar = 'Aceptar', cancelar = 'Cancelar', peligro = false }) {
  return new Promise((resolver) => {
    abrirDialogo({
      titulo, angosto: true, metodoDialogo: true, cerrarX: false,
      cuerpo: (Array.isArray(mensaje) ? mensaje : [mensaje]).map((x) => (x instanceof Node ? x : h('p', null, x))),
      pie: [
        h('button', { type: 'submit', value: 'no', class: 'boton', autofocus: true }, cancelar),
        h('button', { type: 'submit', value: 'si', class: `boton ${peligro ? 'peligro' : 'primario'}` }, aceptar),
      ],
      alCerrar: (v) => resolver(v === 'si'),
    });
  });
}

// ----------------------------------------------------------------- varios

export function campo({ etiqueta, id, control, ayuda, opcional = false, clase = '', campo: nombreCampo }) {
  const idAyuda = ayuda ? `${id}-ayuda` : null;
  if (idAyuda && control instanceof Element) {
    const objetivo = control.matches('input, select, textarea') ? control : control.querySelector('input, select, textarea');
    if (objetivo) {
      const previo = objetivo.getAttribute('aria-describedby');
      objetivo.setAttribute('aria-describedby', previo ? `${previo} ${idAyuda}` : idAyuda);
    }
  }
  return h('div', { class: `campo ${clase}`.trim(), dataset: nombreCampo ? { campo: nombreCampo } : undefined },
    h('label', { for: id }, etiqueta, opcional ? h('span', { class: 'opcional' }, ' (opcional)') : null),
    control,
    ayuda ? h('p', { class: 'ayuda', id: idAyuda }, ayuda) : null);
}

export function opcionesSelect(select, opciones, valor) {
  select.replaceChildren(...opciones.map((o) => h('option', { value: String(o.valor), selected: String(o.valor) === String(valor ?? '') }, o.texto)));
  return select;
}

// Lista de sugerencias para un campo de texto.
export function listaDatos(id, valores) {
  return h('datalist', { id }, valores.map((v) => h('option', { value: v })));
}

export function enlaceBoton(texto, href, { clase = 'boton', iconoNombre } = {}) {
  return h('a', { class: clase, href }, iconoNombre ? icono(iconoNombre, { tam: 18 }) : null, texto);
}
