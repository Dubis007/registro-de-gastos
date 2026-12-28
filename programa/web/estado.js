// Datos en memoria y conversación con el servidor local o con IndexedDB (modo PWA).
import { indexar } from './logica.js';
import { obtenerAlmacen, ErrorLocal, APP } from './almacen.js';

export class ErrorApi extends Error {
  constructor(mensaje, campo = null, estado = 0) {
    super(mensaje);
    this.campo = campo;
    this.estado = estado;
  }
}

export const estado = { datos: null, idx: null };
const oyentes = new Set();
let modo = null; // 'servidor' | 'local'

export const esModoServidor = () => modo === 'servidor';

export function alCambiar(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

function fijar(datos) {
  estado.datos = datos;
  estado.idx = {
    tipos_cuenta: indexar(datos.tipos_cuenta ?? []),
    cuentas: indexar(datos.cuentas),
    categorias: indexar(datos.categorias),
    subcategorias: indexar(datos.subcategorias),
    personas: indexar(datos.personas),
    fijos: indexar(datos.fijos),
    movimientos: indexar(datos.movimientos),
  };
  for (const fn of [...oyentes]) {
    try {
      fn(datos);
    } catch (e) {
      console.error(e);
    }
  }
}

async function detectarModo() {
  if (modo) return modo;
  const esLocalhost = location.protocol === 'http:'
    && (location.hostname === '127.0.0.1' || location.hostname === 'localhost');
  if (!esLocalhost) {
    modo = 'local';
    return modo;
  }
  try {
    const r = await fetch('/api/ping', { cache: 'no-store' });
    if (r.ok) {
      const json = await r.json().catch(() => null);
      if (json?.app === APP) {
        modo = 'servidor';
        return modo;
      }
    }
  } catch {
    /* sin servidor Python: usar IndexedDB */
  }
  modo = 'local';
  return modo;
}

async function pedir(metodo, ruta, cuerpo) {
  await detectarModo();
  if (modo === 'local') {
    try {
      const almacen = await obtenerAlmacen();
      return await almacen.atender(metodo, ruta, cuerpo);
    } catch (e) {
      if (e instanceof ErrorLocal) throw new ErrorApi(e.message, e.campo, e.estado);
      throw new ErrorApi(e?.message ?? 'No se pudo guardar en este dispositivo.');
    }
  }

  let r;
  try {
    r = await fetch(`/api/${ruta}`, {
      method: metodo,
      headers: cuerpo !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
      cache: 'no-store',
    });
  } catch {
    dispatchEvent(new CustomEvent('sin-conexion'));
    throw new ErrorApi('No hay conexión con el programa. Ábralo otra vez para continuar.');
  }
  let json = null;
  try {
    json = await r.json();
  } catch {
    json = null;
  }
  if (!r.ok) throw new ErrorApi(json?.error ?? `El programa respondió con un error (${r.status}).`, json?.campo ?? null, r.status);
  return json;
}

export async function cargar() {
  const datos = await pedir('GET', 'datos');
  fijar(datos);
  return datos;
}

// Para ajustes que no deben volver a pintar la pantalla (la apariencia).
export function enviar(metodo, ruta, cuerpo) {
  return pedir(metodo, ruta, cuerpo);
}

// Cambia algo en el servidor o en la base local; la respuesta trae todos los datos ya actualizados.
export async function api(metodo, ruta, cuerpo) {
  const json = await pedir(metodo, ruta, cuerpo);
  if (json?.datos) fijar(json.datos);
  return json;
}

export function marcaTiempoArchivo(d = new Date()) {
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}_${dos(d.getHours())}${dos(d.getMinutes())}${dos(d.getSeconds())}`;
}

export function descargarArchivo(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.style.display = 'none';
  document.body.append(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 1500);
}

export function construirRespaldo(datos = estado.datos) {
  return {
    formato: APP,
    version: 1,
    exportado: new Date().toISOString(),
    datos,
  };
}

export const TIPO_CUENTA_BASE = {
  banco: 'Cuenta disponible',
  efectivo: 'Efectivo',
  credito: 'Tarjeta de crédito',
  inversion: 'Inversión / reserva',
};

// Nombres para mostrar.
export const nombreCuenta = (id) => estado.idx.cuentas.get(id)?.nombre ?? '';
export const nombreTipoCuenta = (cuenta) => {
  if (!cuenta) return '';
  return estado.idx?.tipos_cuenta?.get(cuenta.tipo_id)?.nombre ?? TIPO_CUENTA_BASE[cuenta.tipo] ?? cuenta.tipo ?? '';
};
export const nombreCategoria = (id) => estado.idx.categorias.get(id)?.nombre ?? '';
export const nombreSub = (id) => estado.idx.subcategorias.get(id)?.nombre ?? '';
export const nombrePersona = (id) => estado.idx.personas.get(id)?.nombre ?? '';

export function categoriaPorClave(tipo, clave) {
  return estado.datos.categorias.find((c) => c.tipo === tipo && c.clave === clave) ?? null;
}
