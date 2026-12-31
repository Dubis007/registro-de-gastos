// Arranque: menú, rutas, atajos de teclado, apariencia y conexión con el servidor.
import { h, icono, vaciar } from './ui.js';
import { estado, cargar, alCambiar, enviar, esModoServidor } from './estado.js';
import { leerRuta } from './ruta.js';
import { atajosActivos } from './atajos.js';
import * as L from './logica.js';
import inicio from './vistas/inicio.js';
import registrar from './vistas/registrar.js';
import movimientos from './vistas/movimientos.js';
import personas from './vistas/personas.js';
import tarjeta from './vistas/tarjeta.js';
import cierre from './vistas/cierre.js';
import ajustes from './vistas/ajustes.js';

export const SECCIONES = [
  { ruta: 'inicio', texto: 'Inicio', icono: 'inicio', atajo: 'i', vista: inicio },
  { ruta: 'registrar', texto: 'Registrar', icono: 'registrar', atajo: 'r', vista: registrar },
  { ruta: 'movimientos', texto: 'Movimientos', icono: 'movimientos', atajo: 'm', vista: movimientos },
  { ruta: 'personas', texto: 'Personas', icono: 'personas', atajo: 'p', vista: personas },
  { ruta: 'tarjeta', texto: 'Tarjeta', icono: 'tarjeta', atajo: 't', vista: tarjeta },
  { ruta: 'cierre', texto: 'Cierre del día', icono: 'cierre', atajo: 'c', vista: cierre },
  { ruta: 'ajustes', texto: 'Ajustes', icono: 'ajustes', atajo: 'a', vista: ajustes },
];

const main = document.getElementById('contenido');
let actual = null;

// ------------------------------------------------------------------- menú

function pintarMenu() {
  const menu = document.getElementById('menu');
  vaciar(menu, SECCIONES.map((s) => h('li', null, h('a', { href: `#/${s.ruta}`, dataset: { ruta: s.ruta } },
    icono(s.icono), h('span', null, s.texto),
    h('kbd', { class: 'atajo', 'aria-hidden': 'true' }, s.atajo.toUpperCase())))));
  for (const el of document.querySelectorAll('[data-icono]')) el.replaceChildren(icono(el.dataset.icono));
}

function marcarMenu(seccion) {
  for (const a of document.querySelectorAll('#menu a')) {
    if (a.dataset.ruta === seccion.ruta) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
}

function actualizarHoy() {
  const p = document.getElementById('hoy-texto');
  const texto = L.fechaLarga(L.hoyISO(), { anio: true });
  p.textContent = `${texto[0].toUpperCase()}${texto.slice(1)}`;
}

// ------------------------------------------------------------------ rutas

function claveFoco() {
  const a = document.activeElement;
  if (!a || !main.contains(a)) return null;
  if (a.dataset?.foco) return { foco: a.dataset.foco };
  if (a.id) return { id: a.id };
  return null;
}

function restaurarFoco(clave) {
  if (!clave) return;
  const el = clave.foco
    ? main.querySelector(`[data-foco="${CSS.escape(clave.foco)}"]`)
    : document.getElementById(clave.id);
  el?.focus({ preventScroll: true });
}

function mostrar({ porNavegacion }) {
  if (!estado.datos) return;
  const ruta = leerRuta();
  const seccion = SECCIONES.find((s) => s.ruta === ruta.nombre) ?? SECCIONES[0];
  const scroll = window.scrollY;
  const foco = porNavegacion ? null : claveFoco();
  actual?.control?.salir?.();
  marcarMenu(seccion);
  main.replaceChildren();
  let control = {};
  try {
    control = seccion.vista.render(main, ruta) ?? {};
  } catch (e) {
    console.error(e);
    vaciar(main, h('h1', null, 'Algo salió mal'), h('p', null, 'No se pudo mostrar esta sección. Los datos están a salvo.'),
      h('p', { class: 'suave' }, String(e?.message ?? e)));
  }
  actual = { seccion, control };
  document.title = `${control.titulo ?? seccion.texto} · Registro de gastos`;
  actualizarHoy();
  if (porNavegacion) {
    window.scrollTo(0, 0);
    if (control.enfocar) control.enfocar();
    else {
      const titulo = main.querySelector('h1');
      if (titulo) {
        titulo.tabIndex = -1;
        titulo.focus({ preventScroll: true });
      }
    }
  } else {
    window.scrollTo(0, scroll);
    restaurarFoco(foco);
  }
}

function alCambiarDatos() {
  if (!actual) return;
  if (actual.control.actualizar) actual.control.actualizar();
  else mostrar({ porNavegacion: false });
}

// ---------------------------------------------------------------- atajos

function iniciarAtajos() {
  document.documentElement.classList.toggle('atajos-apagados', !atajosActivos());
  document.addEventListener('keydown', (e) => {
    if (!atajosActivos() || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.isComposing || e.repeat) return;
    if (document.querySelector('dialog[open]')) return;
    const t = e.target;
    if (t instanceof Element && t.closest('input, textarea, select, [contenteditable]')) return;
    const seccion = SECCIONES.find((s) => s.atajo === e.key.toLowerCase());
    if (!seccion) return;
    e.preventDefault();
    location.hash = `#/${seccion.ruta}`;
  });
}

// ------------------------------------------------------------ apariencia

const APARIENCIA_INICIAL = { tema: 'sistema', claridad: 0.5, intensidad: 0.5 };
const TEMAS_VALIDOS = new Set(['sistema', 'claro', 'oscuro']);
const PALABRAS = {
  claridad: (v) => (v < 34 ? 'suave' : v < 67 ? 'media' : 'clara'),
  intensidad: (v) => (v < 34 ? 'baja' : v < 67 ? 'media' : 'alta'),
};
const consultaOscuro = matchMedia('(prefers-color-scheme: dark)');

function normalizarApariencia(x) {
  const base = x && typeof x === 'object' ? x : {};
  return {
    tema: TEMAS_VALIDOS.has(base.tema) ? base.tema : 'sistema',
    claridad: typeof base.claridad === 'number' ? base.claridad : 0.5,
    intensidad: typeof base.intensidad === 'number' ? base.intensidad : 0.5,
  };
}

function leerApariencia() {
  try {
    const a = JSON.parse(localStorage.getItem('apariencia') ?? 'null');
    if (a && typeof a.claridad === 'number' && typeof a.intensidad === 'number') return normalizarApariencia(a);
  } catch {
    /* nada guardado */
  }
  return null;
}

function esOscuroActivo(tema) {
  return tema === 'oscuro' || (tema === 'sistema' && consultaOscuro.matches);
}

function aplicarApariencia(a) {
  const r = document.documentElement.style;
  r.setProperty('--claridad', String(a.claridad));
  r.setProperty('--intensidad', String(a.intensidad));
  const esquema = a.tema === 'oscuro' ? 'dark' : a.tema === 'claro' ? 'light' : 'light dark';
  const metaEsquema = document.querySelector('meta[name="color-scheme"]');
  if (metaEsquema) metaEsquema.setAttribute('content', esquema);
  const oscuro = esOscuroActivo(a.tema);
  const metaTema = document.querySelector('meta[name="theme-color"]');
  if (metaTema) metaTema.setAttribute('content', oscuro ? '#212522' : '#4f7565');
  const hueco = document.querySelector('#apariencia-boton .icono-hueco');
  if (hueco) hueco.replaceChildren(icono(oscuro ? 'luna' : 'sol'));
  const estadoTema = document.getElementById('tema-estado');
  if (estadoTema) {
    estadoTema.textContent = a.tema === 'sistema'
      ? `Sigue el tema del dispositivo (actualmente ${consultaOscuro.matches ? 'oscuro' : 'claro'}).`
      : a.tema === 'oscuro' ? 'Modo oscuro activado siempre.' : 'Modo claro activado siempre.';
  }
}

let temporizadorApariencia = null;
function guardarApariencia(a) {
  try {
    localStorage.setItem('apariencia', JSON.stringify(a));
  } catch {
    /* sin espacio */
  }
  clearTimeout(temporizadorApariencia);
  temporizadorApariencia = setTimeout(() => {
    enviar('PUT', 'config', { apariencia: a }).catch(() => {});
  }, 800);
}

function iniciarApariencia() {
  let a = leerApariencia() ?? normalizarApariencia(estado.datos.config.apariencia);
  aplicarApariencia(a);
  if (!leerApariencia()) localStorage.setItem('apariencia', JSON.stringify(a));

  const radiosTema = [...document.querySelectorAll('input[name="apariencia-tema"]')];
  const pintarTema = () => {
    for (const r of radiosTema) r.checked = r.value === a.tema;
  };
  pintarTema();
  for (const radio of radiosTema) {
    radio.addEventListener('change', () => {
      if (!radio.checked) return;
      a.tema = radio.value;
      aplicarApariencia(a);
      guardarApariencia(a);
    });
  }

  const controles = ['claridad', 'intensidad'].map((clave) => {
    const input = document.getElementById(clave);
    const salida = document.getElementById(`${clave}-valor`);
    const pintar = () => {
      const v = Number(input.value);
      const palabra = PALABRAS[clave](v);
      salida.textContent = `${palabra[0].toUpperCase()}${palabra.slice(1)} (${v})`;
      input.setAttribute('aria-valuetext', `${v} de 100, ${palabra}`);
      input.style.setProperty('--valor', String(v));
      input.style.setProperty('--min', input.min);
      input.style.setProperty('--max', input.max);
    };
    input.value = String(Math.round(a[clave] * 100));
    pintar();
    input.addEventListener('input', () => {
      a[clave] = Number(input.value) / 100;
      aplicarApariencia(a);
      guardarApariencia(a);
      pintar();
    });
    return { input, pintar, clave };
  });
  const aplicarEstado = (nuevo) => {
    a = normalizarApariencia(nuevo ?? APARIENCIA_INICIAL);
    pintarTema();
    for (const c of controles) {
      c.input.value = String(Math.round(a[c.clave] * 100));
      c.pintar();
    }
    aplicarApariencia(a);
    try {
      localStorage.setItem('apariencia', JSON.stringify(a));
    } catch {
      /* sin espacio */
    }
  };
  document.getElementById('apariencia-restablecer').addEventListener('click', () => {
    aplicarEstado(APARIENCIA_INICIAL);
    guardarApariencia(a);
  });
  addEventListener('apariencia-actualizada', (e) => {
    aplicarEstado(e.detail);
  });
  addEventListener('storage', (e) => {
    if (e.key === 'apariencia' && e.newValue) {
      try {
        aplicarEstado(JSON.parse(e.newValue));
      } catch {
        /* valor inválido */
      }
    }
  });
  consultaOscuro.addEventListener('change', () => {
    if (a.tema === 'sistema') aplicarApariencia(a);
  });
  const panel = document.getElementById('apariencia');
  panel.addEventListener('toggle', (e) => {
    if (e.newState === 'open') {
      const activo = radiosTema.find((r) => r.checked) ?? controles[0].input;
      activo.focus();
    }
  });
}

// ------------------------------------------------------------- conexión

function avisoSinConexion() {
  if (document.querySelector('.sin-conexion')) return;
  const reintentar = h('button', { type: 'button', class: 'boton pequeno' }, 'Reintentar');
  const barra = h('div', { class: 'sin-conexion', role: 'alert' },
    icono('alerta'),
    h('p', null, 'Se perdió la conexión con el programa. Si lo cerró, ábralo otra vez para continuar.'),
    reintentar);
  reintentar.addEventListener('click', async () => {
    try {
      await cargar();
      barra.remove();
    } catch {
      /* sigue sin conexión */
    }
  });
  main.before(barra);
}

// ---------------------------------------------------------------- arranque

// Un botón ocupado (mientras guarda) lleva aria-disabled en vez de disabled: así no pierde el foco.
// Aquí se ignoran sus clics y los envíos de su formulario hasta que termine.
function iniciarBotonesOcupados() {
  const ocupado = (el) => el instanceof Element && !!el.closest('[aria-disabled="true"]');
  document.addEventListener('click', (e) => {
    if (ocupado(e.target)) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
  document.addEventListener('submit', (e) => {
    if (ocupado(e.submitter) || e.target.querySelector('[type="submit"][aria-disabled="true"]')) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);
}

async function arrancar() {
  iniciarBotonesOcupados();
  pintarMenu();
  iniciarAtajos();
  actualizarHoy();
  addEventListener('sin-conexion', avisoSinConexion);
  try {
    await cargar();
  } catch (e) {
    vaciar(main, h('h1', null, 'No se pudieron cargar sus datos'), h('p', null, e.message),
      h('p', null, h('button', { type: 'button', class: 'boton', onclick: () => location.reload() }, 'Reintentar')));
    return;
  }
  iniciarApariencia();
  if ('serviceWorker' in navigator) {
    if (esModoServidor()) {
      navigator.serviceWorker.getRegistrations()
        .then((regs) => regs.forEach((r) => r.unregister()))
        .catch(() => {});
    } else {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }
  setInterval(actualizarHoy, 60_000);
  if (!location.hash) history.replaceState(null, '', '#/inicio');
  alCambiar(alCambiarDatos);
  addEventListener('hashchange', () => mostrar({ porNavegacion: true }));
  mostrar({ porNavegacion: true });
}

arrancar();
