// Datos en memoria y conversación con el servidor local.
import { indexar } from './logica.js';

export class ErrorApi extends Error {
  constructor(mensaje, campo = null, estado = 0) {
    super(mensaje);
    this.campo = campo;
    this.estado = estado;
  }
}

export const estado = { datos: null, idx: null };
const oyentes = new Set();

export function alCambiar(fn) {
  oyentes.add(fn);
  return () => oyentes.delete(fn);
}

function fijar(datos) {
  estado.datos = datos;
  estado.idx = {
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

async function pedir(metodo, ruta, cuerpo) {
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
    throw new ErrorApi('No hay conexión con el programa. Ábralo otra vez con el acceso directo "Abrir registro de gastos".');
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

// Cambia algo en el servidor; la respuesta trae todos los datos ya actualizados.
export async function api(metodo, ruta, cuerpo) {
  const json = await pedir(metodo, ruta, cuerpo);
  if (json?.datos) fijar(json.datos);
  return json;
}

// Nombres para mostrar.
export const nombreCuenta = (id) => estado.idx.cuentas.get(id)?.nombre ?? '';
export const nombreCategoria = (id) => estado.idx.categorias.get(id)?.nombre ?? '';
export const nombreSub = (id) => estado.idx.subcategorias.get(id)?.nombre ?? '';
export const nombrePersona = (id) => estado.idx.personas.get(id)?.nombre ?? '';

export function categoriaPorClave(tipo, clave) {
  return estado.datos.categorias.find((c) => c.tipo === tipo && c.clave === clave) ?? null;
}
