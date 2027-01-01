// Almacenamiento local del navegador (IndexedDB) con las mismas reglas que programa/bd.py.
// Permite usar la aplicación 100 % sin servidor ni internet en Android, iPhone o escritorio.
import { hoyISO } from './logica.js';

export const APP = 'registroDEgastos';
export const VERSION = '1.0';
const MAX_MONTO = 10 ** 12;
const TIPOS_CUENTA = new Set(['banco', 'efectivo', 'credito', 'inversion']);
const TIPOS_CON_CUOTAS = new Set(['gasto', 'presto', 'encargo']);
const CLAVES_CONFIG = new Set(['tope_gasto', 'meta_ahorro', 'apariencia', 'inicio']);
const TARJETAS_INICIO = ['gastos', 'ingresos', 'ahorro', 'disponible', 'efectivo', 'me_deben', 'deuda_tarjetas', 'invertido'];
const SECCIONES_INICIO = ['alertas', 'metas', 'saldos', 'ultimos', 'personas'];
const ENFOQUES_INICIO = new Set(['todo', 'gastos', 'ingresos', 'inversiones']);
const PROFUNDIDAD_FLUJO = new Set(['oculto', 'normal', 'profundo']);
const PROFUNDIDAD_INVERSION = new Set(['normal', 'profundo']);
const TEMAS_APARIENCIA = new Set(['sistema', 'claro', 'oscuro']);
const TABLAS = ['cuentas', 'categorias', 'subcategorias', 'personas', 'fijos', 'movimientos', 'cierres', 'extractos'];

export const TIPOS_CUENTA_INICIALES = [
  ['Banco o billetera digital', 'banco'],
  ['Ahorros', 'banco'],
  ['Efectivo', 'efectivo'],
  ['Tarjeta de crédito', 'credito'],
  ['Inversión', 'inversion'],
];

const REGLAS = {
  gasto:         { cuenta: true,  destino: false, persona: false, cat: 'gasto' },
  ingreso:       { cuenta: true,  destino: false, persona: false, cat: 'ingreso' },
  transferencia: { cuenta: true,  destino: true,  persona: false, cat: null },
  presto:        { cuenta: true,  destino: false, persona: true,  cat: null },
  encargo:       { cuenta: true,  destino: false, persona: true,  cat: null },
  pago_deuda:    { cuenta: true,  destino: false, persona: true,  cat: null },
  cobro:         { cuenta: true,  destino: false, persona: true,  cat: null },
  me_presto:     { cuenta: true,  destino: false, persona: true,  cat: null },
  pagado_por:    { cuenta: false, destino: false, persona: true,  cat: 'gasto' },
  deuda_me_debe: { cuenta: false, destino: false, persona: true,  cat: null },
  deuda_le_debo: { cuenta: false, destino: false, persona: true,  cat: null },
  perdono:       { cuenta: false, destino: false, persona: true,  cat: 'gasto' },
  me_perdonan:   { cuenta: false, destino: false, persona: true,  cat: 'ingreso' },
};

export const CUENTAS_INICIALES = [
  ['Cuenta bancaria', 'banco', 'Cuenta principal de ahorros o corriente.', null, null, null],
  ['Billetera digital', 'banco', '', null, null, null],
  ['Efectivo', 'efectivo', '', null, null, null],
  ['Tarjeta de crédito', 'credito', '', null, 15, 5],
  ['Inversión', 'inversion', 'Portafolio de inversión: solo se registra lo que se le aporta, no las ganancias.', null, null, null],
];

export const CATEGORIAS_INICIALES = [
  ['gasto', 'Alimentación', null, ['Restaurantes', 'Snacks y café', 'Supermercado']],
  ['gasto', 'Transporte', null, ['Parqueadero', 'Combustible', 'Mantenimiento', 'Taxi / app', 'Transporte público']],
  ['gasto', 'Vivienda', null, []],
  ['gasto', 'Servicios', null, []],
  ['gasto', 'Salud', null, ['Consultas', 'Medicamentos']],
  ['gasto', 'Entretenimiento', null, ['Salidas', 'Ocio']],
  ['gasto', 'Compras y ropa', null, []],
  ['gasto', 'Educación', null, []],
  ['gasto', 'Suscripciones', null, []],
  ['gasto', 'Bancos', 'bancos', ['Cuota de manejo', 'Intereses', 'Comisiones']],
  ['gasto', 'Regalos', 'regalos', []],
  ['gasto', 'Familia', null, []],
  ['gasto', 'Otros', 'otros', []],
  ['ingreso', 'Salario', null, []],
  ['ingreso', 'Trabajos y ventas', null, []],
  ['ingreso', 'Regalos recibidos', 'regalos', []],
  ['ingreso', 'Otros', 'otros', []],
];

export class ErrorLocal extends Error {
  constructor(mensaje, campo = null, estado = 400) {
    super(mensaje);
    this.campo = campo;
    this.estado = estado;
  }
}

function ahoraLocal() {
  const d = new Date();
  const dos = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`;
}

function esObjeto(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function validarObjeto(v) {
  if (!esObjeto(v)) throw new ErrorLocal('Los datos enviados no son válidos.');
  return v;
}

function validarFecha(valor, campo = 'fecha') {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
    throw new ErrorLocal('La fecha no es válida.', campo);
  }
  const [y, m, d] = valor.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new ErrorLocal('La fecha no es válida.', campo);
  }
  if (y < 2000 || y > 2100) {
    throw new ErrorLocal('La fecha está fuera de rango.', campo);
  }
  return valor;
}

function validarEntero(valor, campo, minimo = null, maximo = null, nulo = false) {
  if (valor === null || valor === undefined || valor === '') {
    if (nulo) return null;
    throw new ErrorLocal('Falta este dato.', campo);
  }
  if (typeof valor !== 'number' || !Number.isFinite(valor) || !Number.isInteger(valor)) {
    throw new ErrorLocal('Debe ser un número entero.', campo);
  }
  if (minimo !== null && valor < minimo) {
    throw new ErrorLocal(`Debe ser mayor o igual a ${minimo}.`, campo);
  }
  if (maximo !== null && valor > maximo) {
    throw new ErrorLocal(`Debe ser menor o igual a ${maximo}.`, campo);
  }
  return valor;
}

function validarTexto(valor, campo, maximo, requerido = false) {
  const texto = valor == null ? '' : valor;
  if (typeof texto !== 'string') throw new ErrorLocal('El texto no es válido.', campo);
  const limpio = texto.trim();
  if (requerido && !limpio) throw new ErrorLocal('Este dato es obligatorio.', campo);
  if (limpio.length > maximo) throw new ErrorLocal(`Máximo ${maximo} caracteres.`, campo);
  return limpio;
}

function sembrarTiposCuenta(s) {
  const porBase = new Map();
  TIPOS_CUENTA_INICIALES.forEach(([nombre, base], idx) => {
    const id = s.sigId.tipos_cuenta++;
    s.datos.tipos_cuenta.push({ id, nombre, base, orden: idx + 1 });
    if (!porBase.has(base)) porBase.set(base, id);
  });
  return porBase;
}

function migrarV2(s) {
  let cambio = false;
  if (!s.sigId.tipos_cuenta) {
    s.sigId.tipos_cuenta = 1;
    cambio = true;
  }
  if (!Array.isArray(s.datos.tipos_cuenta)) {
    s.datos.tipos_cuenta = [];
    cambio = true;
  }
  const porBase = new Map();
  if (!s.datos.tipos_cuenta.length) {
    for (const [k, v] of sembrarTiposCuenta(s)) porBase.set(k, v);
    cambio = true;
  } else {
    for (const t of s.datos.tipos_cuenta) {
      if (!porBase.has(t.base)) porBase.set(t.base, t.id);
      if (t.id >= s.sigId.tipos_cuenta) s.sigId.tipos_cuenta = t.id + 1;
    }
  }
  for (const c of s.datos.cuentas ?? []) {
    if (c.tipo_id == null) {
      c.tipo_id = porBase.get(c.tipo) ?? null;
      cambio = true;
    }
    if (typeof c.corte_incluye_dia !== 'boolean') {
      c.corte_incluye_dia = Boolean(c.corte_incluye_dia);
      cambio = true;
    }
  }
  if (s.datos.config && !('inicio' in s.datos.config)) {
    s.datos.config.inicio = null;
    cambio = true;
  }
  if ((s.versionEsquema ?? 1) < 3) {
    s.versionEsquema = 3;
    cambio = true;
  }
  return cambio;
}

function sembrar(hoy) {
  const s = {
    versionEsquema: 3,
    sigId: { tipos_cuenta: 1, cuentas: 1, categorias: 1, subcategorias: 1, personas: 1, fijos: 1, movimientos: 1, cierres: 1, extractos: 1 },
    datos: {
      tipos_cuenta: [],
      cuentas: [],
      categorias: [],
      subcategorias: [],
      personas: [],
      fijos: [],
      movimientos: [],
      cierres: [],
      extractos: [],
      config: { tope_gasto: null, meta_ahorro: null, apariencia: null, inicio: null },
    },
  };
  const porBase = sembrarTiposCuenta(s);
  CUENTAS_INICIALES.forEach(([nombre, tipo, nota, cupo, dia_corte, dia_pago], idx) => {
    s.datos.cuentas.push({
      id: s.sigId.cuentas++, nombre, tipo, tipo_id: porBase.get(tipo) ?? null, inicio: hoy, saldo_inicial: null, cupo, dia_corte, dia_pago,
      corte_incluye_dia: false, nota, orden: idx + 1, archivada: false,
    });
  });
  CATEGORIAS_INICIALES.forEach(([tipo, nombre, clave, subs], idx) => {
    const cid = s.sigId.categorias++;
    s.datos.categorias.push({ id: cid, nombre, tipo, clave, orden: idx + 1, archivada: false });
    subs.forEach((sub, j) => {
      s.datos.subcategorias.push({ id: s.sigId.subcategorias++, categoria_id: cid, nombre: sub, orden: j + 1 });
    });
  });
  return s;
}

function compararTexto(a, b) {
  const la = a.toLowerCase();
  const lb = b.toLowerCase();
  return la < lb ? -1 : la > lb ? 1 : 0;
}

function ordenarDatos(d) {
  d.tipos_cuenta.sort((a, b) => (a.orden - b.orden) || (a.id - b.id));
  d.cuentas.sort((a, b) => (Number(a.archivada) - Number(b.archivada)) || (a.orden - b.orden) || (a.id - b.id));
  d.categorias.sort((a, b) => compararTexto(a.tipo, b.tipo) || (Number(a.archivada) - Number(b.archivada)) || (a.orden - b.orden) || (a.id - b.id));
  d.subcategorias.sort((a, b) => (a.categoria_id - b.categoria_id) || (a.orden - b.orden) || (a.id - b.id));
  d.personas.sort((a, b) => compararTexto(a.nombre, b.nombre) || (a.id - b.id));
  d.fijos.sort((a, b) => (a.orden - b.orden) || (a.id - b.id));
  d.movimientos.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.id - b.id));
  d.cierres.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : a.cuenta_id - b.cuenta_id));
  d.extractos.sort((a, b) => (a.cuenta_id - b.cuenta_id) || (a.corte < b.corte ? -1 : a.corte > b.corte ? 1 : 0));
  return d;
}

export class Almacen {
  constructor(persistencia, hoy = hoyISO) {
    this.persistencia = persistencia;
    this.hoy = hoy;
    this._estado = null;
    this._cola = Promise.resolve();
  }

  async iniciar() {
    if (this._estado) return this._estado;
    let guardado = await this.persistencia.cargar();
    if (!guardado) {
      guardado = sembrar(this.hoy());
      await this.persistencia.guardar(guardado);
    } else if (migrarV2(guardado)) {
      await this.persistencia.guardar(guardado);
    }
    this._estado = guardado;
    return this._estado;
  }

  _encolar(fn) {
    const tarea = this._cola.then(fn, fn);
    this._cola = tarea.catch(() => {});
    return tarea;
  }

  _existe(d, tabla, valor, campo, mensaje) {
    const id = validarEntero(valor, campo, 1);
    const fila = d[tabla].find((x) => x.id === id);
    if (!fila) throw new ErrorLocal(mensaje, campo);
    return fila;
  }

  _cuenta(d, valor, campo) {
    if (valor === null || valor === undefined || valor === '') throw new ErrorLocal('Elija la cuenta.', campo);
    return this._existe(d, 'cuentas', valor, campo, 'La cuenta no existe.');
  }

  _categoria(d, valor, tipo, campo = 'categoria_id') {
    if (valor === null || valor === undefined || valor === '') throw new ErrorLocal('Elija la categoría.', campo);
    const fila = this._existe(d, 'categorias', valor, campo, 'La categoría no existe.');
    if (fila.tipo !== tipo) throw new ErrorLocal('La categoría no corresponde a este tipo de movimiento.', campo);
    return fila.id;
  }

  _subcategoria(d, valor, categoriaId, campo = 'subcategoria_id') {
    if (valor === null || valor === undefined || valor === '') return null;
    const fila = this._existe(d, 'subcategorias', valor, campo, 'La subcategoría no existe.');
    if (fila.categoria_id !== categoriaId) throw new ErrorLocal('La subcategoría no pertenece a esa categoría.', campo);
    return fila.id;
  }

  _persona(s, valorId, nombre, campo) {
    const d = s.datos;
    if (valorId !== null && valorId !== undefined && valorId !== '') {
      const pid = validarEntero(valorId, campo, 1);
      if (!d.personas.some((p) => p.id === pid)) throw new ErrorLocal('La persona no existe.', campo);
      return pid;
    }
    const limpio = validarTexto(nombre, campo, 80);
    if (!limpio) return null;
    const existente = d.personas.find((p) => p.nombre.toLowerCase() === limpio.toLowerCase());
    if (existente) {
      if (existente.archivada) existente.archivada = false;
      return existente.id;
    }
    const id = s.sigId.personas++;
    d.personas.push({ id, nombre: limpio, nota: '', archivada: false });
    return id;
  }

  _normalizarMovimiento(s, entrada) {
    const d = s.datos;
    const x = validarObjeto(entrada);
    const tipo = x.tipo;
    const regla = REGLAS[tipo];
    if (!regla) throw new ErrorLocal('El tipo de movimiento no es válido.', 'tipo');

    const m = {
      tipo,
      fecha: validarFecha(x.fecha),
      monto: validarEntero(x.monto, 'monto', 1, MAX_MONTO),
    };
    const cuenta = regla.cuenta ? this._cuenta(d, x.cuenta_id, 'cuenta_id') : null;
    m.cuenta_id = cuenta ? cuenta.id : null;

    if (regla.destino) {
      const destino = this._cuenta(d, x.destino_id, 'destino_id');
      if (destino.id === m.cuenta_id) throw new ErrorLocal('La cuenta de origen y la de destino deben ser distintas.', 'destino_id');
      m.destino_id = destino.id;
    } else {
      m.destino_id = null;
    }

    if (regla.persona) {
      m.persona_id = this._persona(s, x.persona_id, x.persona_nombre, 'persona');
      if (m.persona_id == null) throw new ErrorLocal('Escriba el nombre de la persona.', 'persona');
    } else {
      m.persona_id = null;
    }

    if (regla.cat) {
      m.categoria_id = this._categoria(d, x.categoria_id, regla.cat);
      m.subcategoria_id = this._subcategoria(d, x.subcategoria_id, m.categoria_id);
    } else {
      m.categoria_id = null;
      m.subcategoria_id = null;
    }

    m.detalle = validarTexto(x.detalle, 'detalle', 200, true);
    m.comentario = validarTexto(x.comentario, 'comentario', 2000);
    m.revisar = Boolean(x.revisar);
    const cuotas = validarEntero(x.cuotas || 1, 'cuotas', 1, 48);
    if (cuotas > 1 && !(TIPOS_CON_CUOTAS.has(tipo) && cuenta && cuenta.tipo === 'credito')) {
      throw new ErrorLocal('Las cuotas solo aplican a compras con tarjeta de crédito.', 'cuotas');
    }
    m.cuotas = cuotas;
    const fijo = x.fijo_id;
    m.fijo_id = (fijo === null || fijo === undefined || fijo === '')
      ? null
      : this._existe(d, 'fijos', fijo, 'fijo_id', 'El gasto fijo no existe.').id;

    const partes = [];
    const lista = x.partes ?? [];
    if (Array.isArray(lista) ? lista.length > 0 : Boolean(lista)) {
      if (tipo !== 'gasto') throw new ErrorLocal('Solo un gasto se puede compartir con otras personas.', 'partes');
      if (!Array.isArray(lista) || lista.length > 30) throw new ErrorLocal('Las partes del gasto compartido no son válidas.', 'partes');
      const vistos = new Set();
      let suma = 0;
      lista.forEach((p, i) => {
        validarObjeto(p);
        const pid = this._persona(s, p.persona_id, p.persona_nombre, `partes.${i}.persona`);
        if (pid == null) throw new ErrorLocal('Falta el nombre de una persona del gasto compartido.', `partes.${i}.persona`);
        if (vistos.has(pid)) throw new ErrorLocal('Hay una persona repetida en el gasto compartido.', `partes.${i}.persona`);
        vistos.add(pid);
        const monto = validarEntero(p.monto, `partes.${i}.monto`, 1, MAX_MONTO);
        suma += monto;
        partes.push({ persona_id: pid, monto });
      });
      if (suma > m.monto) throw new ErrorLocal('Las partes de las otras personas suman más que el gasto.', 'partes');
    }
    m.partes = partes;
    return m;
  }

  _crearMovimiento(s, entrada) {
    const m = this._normalizarMovimiento(s, entrada);
    const id = s.sigId.movimientos++;
    s.datos.movimientos.push({ id, ...m, creado: ahoraLocal(), editado: null });
    return id;
  }

  _actualizarMovimiento(s, midRaw, entrada) {
    const mid = validarEntero(midRaw, 'id', 1);
    const actual = s.datos.movimientos.find((x) => x.id === mid);
    if (!actual) throw new ErrorLocal('El movimiento ya no existe.', null, 404);
    const m = this._normalizarMovimiento(s, entrada);
    Object.assign(actual, m, { editado: ahoraLocal() });
    return mid;
  }

  _borrarMovimiento(s, midRaw) {
    const mid = validarEntero(midRaw, 'id', 1);
    const idx = s.datos.movimientos.findIndex((x) => x.id === mid);
    if (idx < 0) throw new ErrorLocal('El movimiento ya no existe.', null, 404);
    s.datos.movimientos.splice(idx, 1);
    return mid;
  }

  _valTiposCuenta(d, entrada, actual) {
    const base = entrada.base;
    if (!TIPOS_CUENTA.has(base)) throw new ErrorLocal('El funcionamiento elegido no es válido.', 'base');
    if (actual && base !== actual.base && d.cuentas.some((c) => c.tipo_id === actual.id)) {
      throw new ErrorLocal('Este tipo ya tiene cuentas asignadas: puede cambiarle el nombre, pero no cómo funciona.', 'base');
    }
    const nombre = validarTexto(entrada.nombre, 'nombre', 40, true);
    const choca = d.tipos_cuenta.some((t) => t.nombre.toLowerCase() === nombre.toLowerCase() && (!actual || t.id !== actual.id));
    if (choca) throw new ErrorLocal('Ya existe un tipo de cuenta con ese nombre.', 'nombre', 409);
    return {
      nombre,
      base,
      orden: validarEntero(entrada.orden || 0, 'orden', -1000000, 1000000),
    };
  }

  _valCuentas(d, entrada, actual) {
    let tipoId = entrada.tipo_id;
    if (actual && tipoId === actual.tipo_id && entrada.tipo && entrada.tipo !== actual.tipo) {
      tipoId = null;
    }
    let tipo;
    if (tipoId !== null && tipoId !== undefined && tipoId !== '') {
      const filaTipo = this._existe(d, 'tipos_cuenta', tipoId, 'tipo_id', 'El tipo de cuenta no existe.');
      tipoId = filaTipo.id;
      tipo = filaTipo.base;
    } else {
      tipo = entrada.tipo;
      if (!TIPOS_CUENTA.has(tipo)) throw new ErrorLocal('El tipo de cuenta no es válido.', 'tipo');
      if (actual && actual.tipo_id != null && actual.tipo === tipo) {
        tipoId = actual.tipo_id;
      } else {
        const filaTipo = d.tipos_cuenta.find((t) => t.base === tipo);
        tipoId = filaTipo ? filaTipo.id : null;
      }
    }
    if (actual && tipo !== actual.tipo && d.movimientos.some((m) => m.cuenta_id === actual.id || m.destino_id === actual.id)) {
      throw new ErrorLocal('No se puede cambiar el tipo de una cuenta que ya tiene movimientos.', 'tipo');
    }
    const v = {
      nombre: validarTexto(entrada.nombre, 'nombre', 60, true),
      tipo,
      tipo_id: tipoId,
      inicio: validarFecha(entrada.inicio, 'inicio'),
      saldo_inicial: validarEntero(entrada.saldo_inicial, 'saldo_inicial', -MAX_MONTO, MAX_MONTO, true),
      cupo: null,
      dia_corte: null,
      dia_pago: null,
      corte_incluye_dia: false,
      nota: validarTexto(entrada.nota, 'nota', 300),
      orden: validarEntero(entrada.orden || 0, 'orden', -1000000, 1000000),
      archivada: Boolean(entrada.archivada),
    };
    if (tipo === 'credito') {
      v.cupo = validarEntero(entrada.cupo, 'cupo', 0, MAX_MONTO, true);
      v.dia_corte = validarEntero(entrada.dia_corte, 'dia_corte', 1, 31);
      v.dia_pago = validarEntero(entrada.dia_pago, 'dia_pago', 1, 31);
      v.corte_incluye_dia = Boolean(entrada.corte_incluye_dia);
    }
    return v;
  }

  _valCategorias(d, entrada, actual) {
    const tipo = actual ? actual.tipo : entrada.tipo;
    if (tipo !== 'gasto' && tipo !== 'ingreso') throw new ErrorLocal('El tipo de categoría no es válido.', 'tipo');
    if (actual && actual.clave && entrada.archivada) {
      throw new ErrorLocal('El programa usa esta categoría: puede cambiarle el nombre, pero no archivarla.', 'archivada');
    }
    return {
      nombre: validarTexto(entrada.nombre, 'nombre', 40, true),
      tipo,
      clave: actual ? actual.clave : null,
      orden: validarEntero(entrada.orden || 0, 'orden', -1000000, 1000000),
      archivada: Boolean(entrada.archivada),
    };
  }

  _valSubcategorias(d, entrada, actual) {
    const cat = this._existe(d, 'categorias', entrada.categoria_id, 'categoria_id', 'La categoría no existe.');
    if (actual && actual.categoria_id !== cat.id) {
      throw new ErrorLocal('Una subcategoría no se puede pasar a otra categoría.', 'categoria_id');
    }
    return {
      categoria_id: cat.id,
      nombre: validarTexto(entrada.nombre, 'nombre', 40, true),
      orden: validarEntero(entrada.orden || 0, 'orden', -1000000, 1000000),
    };
  }

  _valPersonas(d, entrada, actual) {
    const nombre = validarTexto(entrada.nombre, 'nombre', 80, true);
    const choca = d.personas.some((p) => p.nombre.toLowerCase() === nombre.toLowerCase() && (!actual || p.id !== actual.id));
    if (choca) throw new ErrorLocal('Ya existe una persona con ese nombre.', 'nombre', 409);
    return {
      nombre,
      nota: validarTexto(entrada.nota, 'nota', 300),
      archivada: Boolean(entrada.archivada),
    };
  }

  _valFijos(d, entrada) {
    const tipo = entrada.tipo || 'gasto';
    if (tipo !== 'gasto' && tipo !== 'ingreso') throw new ErrorLocal('El tipo no es válido.', 'tipo');
    const cuenta = entrada.cuenta_id;
    const categoria = entrada.categoria_id;
    const v = {
      nombre: validarTexto(entrada.nombre, 'nombre', 60, true),
      tipo,
      monto: validarEntero(entrada.monto, 'monto', 1, MAX_MONTO, true),
      cuenta_id: (cuenta === null || cuenta === undefined || cuenta === '') ? null : this._cuenta(d, cuenta, 'cuenta_id').id,
      categoria_id: (categoria === null || categoria === undefined || categoria === '') ? null : this._categoria(d, categoria, tipo),
      detalle: validarTexto(entrada.detalle, 'detalle', 200),
      dia_mes: validarEntero(entrada.dia_mes, 'dia_mes', 1, 31, true),
      orden: validarEntero(entrada.orden || 0, 'orden', -1000000, 1000000),
    };
    v.subcategoria_id = v.categoria_id === null ? null : this._subcategoria(d, entrada.subcategoria_id, v.categoria_id);
    return v;
  }

  _guardarEntidad(s, entidad, eid, entrada) {
    const d = s.datos;
    validarObjeto(entrada);
    const validadores = {
      tipos_cuenta: (x, act) => this._valTiposCuenta(d, x, act),
      cuentas: (x, act) => this._valCuentas(d, x, act),
      categorias: (x, act) => this._valCategorias(d, x, act),
      subcategorias: (x, act) => this._valSubcategorias(d, x, act),
      personas: (x, act) => this._valPersonas(d, x, act),
      fijos: (x, act) => this._valFijos(d, x, act),
    };
    const validar = validadores[entidad];
    if (!validar) throw new ErrorLocal('No encontrado.', null, 404);
    let actual = null;
    let mezcla = entrada;
    if (eid !== null) {
      actual = this._existe(d, entidad, eid, 'id', 'El registro ya no existe.');
      mezcla = { ...actual, ...entrada };
    }
    const v = validar(mezcla, actual);
    if (!actual) {
      const id = s.sigId[entidad]++;
      d[entidad].push({ id, ...v });
      return id;
    }
    Object.assign(actual, v);
    return actual.id;
  }

  _borrarEntidad(s, entidad, eidRaw) {
    const mensajesUso = {
      tipos_cuenta: 'Este tipo está en uso por una o más cuentas. Cambie el tipo de esas cuentas primero.',
      cuentas: 'Esta cuenta tiene movimientos. Puede archivarla en vez de borrarla.',
      categorias: 'Esta categoría tiene movimientos. Puede archivarla en vez de borrarla.',
      subcategorias: null,
      personas: 'Esta persona tiene movimientos. Puede archivarla en vez de borrarla.',
      fijos: null,
    };
    if (!(entidad in mensajesUso)) throw new ErrorLocal('No encontrado.', null, 404);
    const eid = validarEntero(eidRaw, 'id', 1);
    const d = s.datos;
    const idx = d[entidad].findIndex((x) => x.id === eid);
    if (idx < 0) throw new ErrorLocal('El registro ya no existe.', null, 404);

    if (entidad === 'tipos_cuenta') {
      if (d.tipos_cuenta.length <= 1) {
        throw new ErrorLocal('Debe quedar al menos un tipo de cuenta.', null, 409);
      }
      if (d.cuentas.some((c) => c.tipo_id === eid)) {
        throw new ErrorLocal(mensajesUso.tipos_cuenta, null, 409);
      }
    } else if (entidad === 'cuentas') {
      if (d.movimientos.some((m) => m.cuenta_id === eid || m.destino_id === eid)) {
        throw new ErrorLocal(mensajesUso.cuentas, null, 409);
      }
      d.cierres = d.cierres.filter((c) => c.cuenta_id !== eid);
      d.extractos = d.extractos.filter((e) => e.cuenta_id !== eid);
      d.fijos.forEach((f) => { if (f.cuenta_id === eid) f.cuenta_id = null; });
    } else if (entidad === 'categorias') {
      if (d.categorias[idx].clave) {
        throw new ErrorLocal('El programa usa esta categoría: puede cambiarle el nombre, pero no borrarla.', null, 409);
      }
      if (d.movimientos.some((m) => m.categoria_id === eid)) {
        throw new ErrorLocal(mensajesUso.categorias, null, 409);
      }
      const subsIds = new Set(d.subcategorias.filter((sub) => sub.categoria_id === eid).map((sub) => sub.id));
      d.subcategorias = d.subcategorias.filter((sub) => sub.categoria_id !== eid);
      d.fijos.forEach((f) => {
        if (f.categoria_id === eid) f.categoria_id = null;
        if (subsIds.has(f.subcategoria_id)) f.subcategoria_id = null;
      });
    } else if (entidad === 'subcategorias') {
      d.movimientos.forEach((m) => { if (m.subcategoria_id === eid) m.subcategoria_id = null; });
      d.fijos.forEach((f) => { if (f.subcategoria_id === eid) f.subcategoria_id = null; });
    } else if (entidad === 'personas') {
      if (d.movimientos.some((m) => m.persona_id === eid || (m.partes ?? []).some((p) => p.persona_id === eid))) {
        throw new ErrorLocal(mensajesUso.personas, null, 409);
      }
    } else if (entidad === 'fijos') {
      d.movimientos.forEach((m) => { if (m.fijo_id === eid) m.fijo_id = null; });
    }
    d[entidad].splice(idx, 1);
    return eid;
  }

  _guardarCierre(s, entrada) {
    const x = validarObjeto(entrada);
    const fecha = validarFecha(x.fecha);
    const cuenta = this._cuenta(s.datos, x.cuenta_id, 'cuenta_id');
    const saldoReal = validarEntero(x.saldo_real, 'saldo_real', -MAX_MONTO, MAX_MONTO);
    const nota = validarTexto(x.nota, 'nota', 300);
    const actual = s.datos.cierres.find((c) => c.fecha === fecha && c.cuenta_id === cuenta.id);
    if (actual) {
      actual.saldo_real = saldoReal;
      actual.nota = nota;
      return actual.id;
    }
    const id = s.sigId.cierres++;
    s.datos.cierres.push({ id, fecha, cuenta_id: cuenta.id, saldo_real: saldoReal, nota });
    return id;
  }

  _guardarExtracto(s, entrada) {
    const x = validarObjeto(entrada);
    const cuenta = this._cuenta(s.datos, x.cuenta_id, 'cuenta_id');
    if (cuenta.tipo !== 'credito') throw new ErrorLocal('Los extractos solo aplican a tarjetas de crédito.', 'cuenta_id');
    const corte = validarFecha(x.corte, 'corte');
    const valor = validarEntero(x.valor, 'valor', 0, MAX_MONTO);
    const actual = s.datos.extractos.find((e) => e.cuenta_id === cuenta.id && e.corte === corte);
    if (actual) {
      actual.valor = valor;
      return actual.id;
    }
    const id = s.sigId.extractos++;
    s.datos.extractos.push({ id, cuenta_id: cuenta.id, corte, valor });
    return id;
  }

  _borrarPorId(s, tabla, eidRaw) {
    const eid = validarEntero(eidRaw, 'id', 1);
    const idx = s.datos[tabla].findIndex((x) => x.id === eid);
    if (idx < 0) throw new ErrorLocal('El registro ya no existe.', null, 404);
    s.datos[tabla].splice(idx, 1);
    return eid;
  }

  _validarListaClave(valor, validas) {
    if (!Array.isArray(valor)) throw new ErrorLocal('La preferencia de inicio no es válida.', 'inicio');
    const permitidas = new Set(validas);
    const salida = [];
    const vistos = new Set();
    for (const item of valor) {
      if (typeof item !== 'string' || !permitidas.has(item)) {
        throw new ErrorLocal('La preferencia de inicio no es válida.', 'inicio');
      }
      if (!vistos.has(item)) {
        vistos.add(item);
        salida.push(item);
      }
    }
    return salida;
  }

  _validarInicio(valor) {
    validarObjeto(valor);
    const enfoque = valor.enfoque ?? 'todo';
    const pg = valor.profundidad_gastos ?? 'normal';
    const pi = valor.profundidad_ingresos ?? 'oculto';
    const pinv = valor.profundidad_inversiones ?? 'normal';
    if (!ENFOQUES_INICIO.has(enfoque)) throw new ErrorLocal('El enfoque de inicio no es válido.', 'inicio');
    if (!PROFUNDIDAD_FLUJO.has(pg) || !PROFUNDIDAD_FLUJO.has(pi) || !PROFUNDIDAD_INVERSION.has(pinv)) {
      throw new ErrorLocal('La profundidad de inicio no es válida.', 'inicio');
    }
    const tarjetas = valor.tarjetas === undefined
      ? [...TARJETAS_INICIO]
      : this._validarListaClave(valor.tarjetas, TARJETAS_INICIO);
    const secciones = valor.secciones === undefined
      ? [...SECCIONES_INICIO]
      : this._validarListaClave(valor.secciones, SECCIONES_INICIO);
    return {
      enfoque,
      tarjetas,
      secciones,
      profundidad_gastos: pg,
      profundidad_ingresos: pi,
      profundidad_inversiones: pinv,
    };
  }

  _guardarConfig(s, entrada) {
    const x = validarObjeto(entrada);
    for (const [clave, valor] of Object.entries(x)) {
      if (!CLAVES_CONFIG.has(clave)) throw new ErrorLocal(`Ajuste desconocido: ${clave}.`, clave);
      if (clave === 'tope_gasto' || clave === 'meta_ahorro') {
        s.datos.config[clave] = validarEntero(valor, clave, 0, MAX_MONTO, true);
      } else if (clave === 'apariencia') {
        if (valor === null) {
          s.datos.config.apariencia = null;
          continue;
        }
        validarObjeto(valor);
        const ap = {};
        for (const k of ['claridad', 'intensidad']) {
          const n = valor[k];
          if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > 1) {
            throw new ErrorLocal('El ajuste de apariencia no es válido.', clave);
          }
          ap[k] = Math.round(n * 1000) / 1000;
        }
        const tema = valor.tema ?? 'sistema';
        if (!TEMAS_APARIENCIA.has(tema)) throw new ErrorLocal('El ajuste de apariencia no es válido.', clave);
        ap.tema = tema;
        s.datos.config.apariencia = ap;
      } else {
        s.datos.config.inicio = valor === null ? null : this._validarInicio(valor);
      }
    }
  }

  _lote(s, operaciones) {
    if (!Array.isArray(operaciones) || !operaciones.length || operaciones.length > 300) {
      throw new ErrorLocal('La lista de operaciones no es válida.');
    }
    const ids = [];
    operaciones.forEach((op, i) => {
      validarObjeto(op);
      const nombre = op.op;
      const datos = op.datos ?? {};
      if (nombre === 'crear_movimiento') ids.push(this._crearMovimiento(s, datos));
      else if (nombre === 'actualizar_movimiento') ids.push(this._actualizarMovimiento(s, op.id, datos));
      else if (nombre === 'borrar_movimiento') ids.push(this._borrarMovimiento(s, op.id));
      else if (nombre === 'guardar_cierre') ids.push(this._guardarCierre(s, datos));
      else if (nombre === 'borrar_cierre') ids.push(this._borrarPorId(s, 'cierres', op.id));
      else if (nombre === 'guardar_extracto') ids.push(this._guardarExtracto(s, datos));
      else if (nombre === 'actualizar') ids.push(this._guardarEntidad(s, op.entidad, validarEntero(op.id, 'id', 1), datos));
      else throw new ErrorLocal(`La operación ${i + 1} no es válida.`);
    });
    return ids;
  }

  _importar(carga) {
    validarObjeto(carga);
    if (carga.formato !== APP || carga.version !== 1) {
      throw new ErrorLocal('El archivo no es una copia de seguridad válida de Registro de gastos.');
    }
    const datos = validarObjeto(carga.datos);
    if (datos.tipos_cuenta !== undefined && !Array.isArray(datos.tipos_cuenta)) {
      throw new ErrorLocal('La copia de seguridad no contiene una lista válida en "tipos_cuenta".', 'tipos_cuenta');
    }
    for (const k of TABLAS) {
      if (!Array.isArray(datos[k])) {
        throw new ErrorLocal(`La copia de seguridad no contiene una lista válida en "${k}".`, k);
      }
    }
    const config = datos.config ?? {};
    validarObjeto(config);

    const nuevo = {
      versionEsquema: 3,
      sigId: { tipos_cuenta: 1, cuentas: 1, categorias: 1, subcategorias: 1, personas: 1, fijos: 1, movimientos: 1, cierres: 1, extractos: 1 },
      datos: {
        tipos_cuenta: [],
        cuentas: [],
        categorias: [],
        subcategorias: [],
        personas: [],
        fijos: [],
        movimientos: [],
        cierres: [],
        extractos: [],
        config: { tope_gasto: null, meta_ahorro: null, apariencia: null, inicio: null },
      },
    };

    const registrarId = (tabla, idRaw, campo) => {
      const id = validarEntero(idRaw, campo, 1);
      if (nuevo.datos[tabla].some((r) => r.id === id)) {
        throw new ErrorLocal('La copia de seguridad tiene registros duplicados o inconsistentes.');
      }
      if (id >= nuevo.sigId[tabla]) nuevo.sigId[tabla] = id + 1;
      return id;
    };

    if (datos.tipos_cuenta?.length) {
      for (const x of datos.tipos_cuenta) {
        validarObjeto(x);
        const id = registrarId('tipos_cuenta', x.id, 'tipos_cuenta.id');
        nuevo.datos.tipos_cuenta.push({ id, ...this._valTiposCuenta(nuevo.datos, x, null) });
      }
    } else {
      sembrarTiposCuenta(nuevo);
    }

    for (const x of datos.cuentas) {
      validarObjeto(x);
      const id = registrarId('cuentas', x.id, 'cuentas.id');
      nuevo.datos.cuentas.push({ id, ...this._valCuentas(nuevo.datos, x, null) });
    }
    const clavesUsadas = new Set();
    for (const x of datos.categorias) {
      validarObjeto(x);
      const id = registrarId('categorias', x.id, 'categorias.id');
      const v = this._valCategorias(nuevo.datos, x, null);
      const clave = x.clave ?? null;
      if (clave !== null && !['bancos', 'regalos', 'otros'].includes(clave)) {
        throw new ErrorLocal('Una categoría de la copia tiene una clave no válida.', 'categorias');
      }
      if (clave !== null) {
        const llave = `${v.tipo}:${clave}`;
        if (clavesUsadas.has(llave)) throw new ErrorLocal('La copia de seguridad tiene registros duplicados o inconsistentes.');
        clavesUsadas.add(llave);
      }
      nuevo.datos.categorias.push({ id, ...v, clave });
    }
    for (const x of datos.subcategorias) {
      validarObjeto(x);
      const id = registrarId('subcategorias', x.id, 'subcategorias.id');
      nuevo.datos.subcategorias.push({ id, ...this._valSubcategorias(nuevo.datos, x, null) });
    }
    for (const x of datos.personas) {
      validarObjeto(x);
      const id = registrarId('personas', x.id, 'personas.id');
      nuevo.datos.personas.push({ id, ...this._valPersonas(nuevo.datos, x, null) });
    }
    for (const x of datos.fijos) {
      validarObjeto(x);
      const id = registrarId('fijos', x.id, 'fijos.id');
      nuevo.datos.fijos.push({ id, ...this._valFijos(nuevo.datos, x) });
    }
    for (const x of datos.movimientos) {
      validarObjeto(x);
      const id = registrarId('movimientos', x.id, 'movimientos.id');
      const m = this._normalizarMovimiento(nuevo, x);
      const creado = typeof x.creado === 'string' && x.creado.trim() ? x.creado : ahoraLocal();
      const editado = typeof x.editado === 'string' && x.editado.trim() ? x.editado : null;
      nuevo.datos.movimientos.push({ id, ...m, creado, editado });
    }
    const cierresUnicos = new Set();
    for (const x of datos.cierres) {
      validarObjeto(x);
      const id = registrarId('cierres', x.id, 'cierres.id');
      const fecha = validarFecha(x.fecha);
      const cuenta = this._cuenta(nuevo.datos, x.cuenta_id, 'cuenta_id');
      const saldoReal = validarEntero(x.saldo_real, 'saldo_real', -MAX_MONTO, MAX_MONTO);
      const nota = validarTexto(x.nota, 'nota', 300);
      const llave = `${fecha}:${cuenta.id}`;
      if (cierresUnicos.has(llave)) throw new ErrorLocal('La copia de seguridad tiene registros duplicados o inconsistentes.');
      cierresUnicos.add(llave);
      nuevo.datos.cierres.push({ id, fecha, cuenta_id: cuenta.id, saldo_real: saldoReal, nota });
    }
    const extractosUnicos = new Set();
    for (const x of datos.extractos) {
      validarObjeto(x);
      const id = registrarId('extractos', x.id, 'extractos.id');
      const cuenta = this._cuenta(nuevo.datos, x.cuenta_id, 'cuenta_id');
      if (cuenta.tipo !== 'credito') throw new ErrorLocal('Los extractos solo aplican a tarjetas de crédito.', 'extractos');
      const corte = validarFecha(x.corte, 'corte');
      const valor = validarEntero(x.valor, 'valor', 0, MAX_MONTO);
      const llave = `${cuenta.id}:${corte}`;
      if (extractosUnicos.has(llave)) throw new ErrorLocal('La copia de seguridad tiene registros duplicados o inconsistentes.');
      extractosUnicos.add(llave);
      nuevo.datos.extractos.push({ id, cuenta_id: cuenta.id, corte, valor });
    }
    this._guardarConfig(nuevo, config);
    ordenarDatos(nuevo.datos);
    return nuevo;
  }

  _idRuta(texto) {
    if (!/^\d{1,12}$/.test(texto)) throw new ErrorLocal('No encontrado.', null, 404);
    return Number(texto);
  }

  atender(metodo, ruta, cuerpo) {
    return this._encolar(async () => {
      await this.iniciar();
      const partes = ruta.split('/').filter(Boolean);
      if (metodo === 'GET') {
        if (partes.length === 1 && partes[0] === 'ping') return { app: APP, version: VERSION };
        if (partes.length === 1 && partes[0] === 'datos') {
          return structuredClone(ordenarDatos(this._estado.datos));
        }
        throw new ErrorLocal('No encontrado.', null, 404);
      }

      const recurso = partes[0] ?? '';
      const n = partes.length;
      const clon = structuredClone(this._estado);
      const respuesta = { ok: true };

      if (recurso === 'movimientos') {
        if (n === 1 && metodo === 'POST') respuesta.id = this._crearMovimiento(clon, cuerpo);
        else if (n === 2 && metodo === 'PUT') respuesta.id = this._actualizarMovimiento(clon, this._idRuta(partes[1]), cuerpo);
        else if (n === 2 && metodo === 'DELETE') respuesta.id = this._borrarMovimiento(clon, this._idRuta(partes[1]));
        else throw new ErrorLocal('Método no permitido.', null, 405);
      } else if (['tipos_cuenta', 'cuentas', 'categorias', 'subcategorias', 'personas', 'fijos'].includes(recurso)) {
        if (n === 1 && metodo === 'POST') respuesta.id = this._guardarEntidad(clon, recurso, null, cuerpo);
        else if (n === 2 && metodo === 'PUT') respuesta.id = this._guardarEntidad(clon, recurso, this._idRuta(partes[1]), cuerpo);
        else if (n === 2 && metodo === 'DELETE') respuesta.id = this._borrarEntidad(clon, recurso, this._idRuta(partes[1]));
        else throw new ErrorLocal('Método no permitido.', null, 405);
      } else if (recurso === 'cierres' || recurso === 'extractos') {
        if (n === 1 && metodo === 'PUT') {
          respuesta.id = recurso === 'cierres' ? this._guardarCierre(clon, cuerpo) : this._guardarExtracto(clon, cuerpo);
        } else if (n === 2 && metodo === 'DELETE') {
          respuesta.id = this._borrarPorId(clon, recurso, this._idRuta(partes[1]));
        } else {
          throw new ErrorLocal('Método no permitido.', null, 405);
        }
      } else if (recurso === 'config' && n === 1 && metodo === 'PUT') {
        this._guardarConfig(clon, cuerpo);
      } else if (recurso === 'lote' && n === 1 && metodo === 'POST') {
        validarObjeto(cuerpo);
        respuesta.ids = this._lote(clon, cuerpo.operaciones);
      } else if (recurso === 'importar' && n === 1 && metodo === 'POST') {
        const importado = this._importar(cuerpo);
        await this.persistencia.guardar(importado);
        this._estado = importado;
        respuesta.datos = structuredClone(importado.datos);
        return respuesta;
      } else {
        throw new ErrorLocal('No encontrado.', null, 404);
      }

      ordenarDatos(clon.datos);
      await this.persistencia.guardar(clon);
      this._estado = clon;
      respuesta.datos = structuredClone(clon.datos);
      return respuesta;
    });
  }
}

function persistenciaIndexedDB() {
  const NOMBRE = 'registroDEgastos_db';
  const STORE = 'estado';
  const CLAVE = 'principal';

  const abrir = () => new Promise((resolver, rechazar) => {
    if (typeof indexedDB === 'undefined') {
      rechazar(new Error('Este navegador no admite almacenamiento local IndexedDB.'));
      return;
    }
    const req = indexedDB.open(NOMBRE, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolver(req.result);
    req.onerror = () => rechazar(req.error ?? new Error('No se pudo abrir la base local.'));
  });

  return {
    async cargar() {
      const db = await abrir();
      try {
        return await new Promise((resolver, rechazar) => {
          const tx = db.transaction(STORE, 'readonly');
          const req = tx.objectStore(STORE).get(CLAVE);
          req.onsuccess = () => resolver(req.result ?? null);
          req.onerror = () => rechazar(req.error);
        });
      } finally {
        db.close();
      }
    },
    async guardar(valor) {
      const db = await abrir();
      try {
        await new Promise((resolver, rechazar) => {
          const tx = db.transaction(STORE, 'readwrite');
          tx.objectStore(STORE).put(valor, CLAVE);
          tx.oncomplete = () => resolver();
          tx.onerror = () => rechazar(tx.error ?? new Error('No se pudieron guardar los datos locales.'));
          tx.onabort = () => rechazar(tx.error ?? new Error('Se canceló el guardado local.'));
        });
      } finally {
        db.close();
      }
    },
  };
}

let instancia = null;

export async function obtenerAlmacen() {
  if (!instancia) {
    instancia = new Almacen(persistenciaIndexedDB());
    await instancia.iniciar();
    try {
      navigator.storage?.persist?.().catch(() => {});
    } catch {
      /* opcional */
    }
  }
  return instancia;
}
