"""Base de datos del Registro de gastos: un solo archivo SQLite.

Todas las escrituras pasan por aquí y se validan aquí, aunque la pantalla
ya las haya validado antes. Los montos son números enteros sin decimales.
"""
from __future__ import annotations

import datetime as dt
import json
import re
import sqlite3
import threading
from contextlib import contextmanager
from pathlib import Path

VERSION_ESQUEMA = 3
MAX_MONTO = 10 ** 12

ESQUEMA = """
CREATE TABLE IF NOT EXISTS tipos_cuenta (
    id     INTEGER PRIMARY KEY,
    nombre TEXT    NOT NULL,
    base   TEXT    NOT NULL CHECK (base IN ('banco', 'efectivo', 'credito', 'inversion')),
    orden  INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS tipos_cuenta_nombre ON tipos_cuenta (nombre COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS cuentas (
    id            INTEGER PRIMARY KEY,
    nombre        TEXT    NOT NULL,
    tipo          TEXT    NOT NULL CHECK (tipo IN ('banco', 'efectivo', 'credito', 'inversion')),
    tipo_id       INTEGER REFERENCES tipos_cuenta (id),
    inicio        TEXT    NOT NULL,
    saldo_inicial INTEGER,
    cupo          INTEGER,
    dia_corte     INTEGER,
    dia_pago      INTEGER,
    corte_incluye_dia INTEGER NOT NULL DEFAULT 0,
    nota          TEXT    NOT NULL DEFAULT '',
    orden         INTEGER NOT NULL DEFAULT 0,
    archivada     INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS categorias (
    id        INTEGER PRIMARY KEY,
    nombre    TEXT    NOT NULL,
    tipo      TEXT    NOT NULL CHECK (tipo IN ('gasto', 'ingreso')),
    clave     TEXT,
    orden     INTEGER NOT NULL DEFAULT 0,
    archivada INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS categorias_clave ON categorias (tipo, clave) WHERE clave IS NOT NULL;
CREATE TABLE IF NOT EXISTS subcategorias (
    id           INTEGER PRIMARY KEY,
    categoria_id INTEGER NOT NULL REFERENCES categorias (id) ON DELETE CASCADE,
    nombre       TEXT    NOT NULL,
    orden        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS personas (
    id        INTEGER PRIMARY KEY,
    nombre    TEXT    NOT NULL,
    nota      TEXT    NOT NULL DEFAULT '',
    archivada INTEGER NOT NULL DEFAULT 0
);
CREATE UNIQUE INDEX IF NOT EXISTS personas_nombre ON personas (nombre COLLATE NOCASE);
CREATE TABLE IF NOT EXISTS fijos (
    id              INTEGER PRIMARY KEY,
    nombre          TEXT    NOT NULL,
    tipo            TEXT    NOT NULL DEFAULT 'gasto' CHECK (tipo IN ('gasto', 'ingreso')),
    monto           INTEGER,
    cuenta_id       INTEGER REFERENCES cuentas (id) ON DELETE SET NULL,
    categoria_id    INTEGER REFERENCES categorias (id) ON DELETE SET NULL,
    subcategoria_id INTEGER REFERENCES subcategorias (id) ON DELETE SET NULL,
    detalle         TEXT    NOT NULL DEFAULT '',
    dia_mes         INTEGER,
    orden           INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS movimientos (
    id              INTEGER PRIMARY KEY,
    fecha           TEXT    NOT NULL,
    tipo            TEXT    NOT NULL,
    monto           INTEGER NOT NULL CHECK (monto > 0),
    cuenta_id       INTEGER REFERENCES cuentas (id),
    destino_id      INTEGER REFERENCES cuentas (id),
    persona_id      INTEGER REFERENCES personas (id),
    categoria_id    INTEGER REFERENCES categorias (id),
    subcategoria_id INTEGER REFERENCES subcategorias (id) ON DELETE SET NULL,
    detalle         TEXT    NOT NULL,
    comentario      TEXT    NOT NULL DEFAULT '',
    cuotas          INTEGER NOT NULL DEFAULT 1,
    revisar         INTEGER NOT NULL DEFAULT 0,
    fijo_id         INTEGER REFERENCES fijos (id) ON DELETE SET NULL,
    creado          TEXT    NOT NULL DEFAULT (datetime('now', 'localtime')),
    editado         TEXT
);
CREATE INDEX IF NOT EXISTS movimientos_fecha ON movimientos (fecha, id);
CREATE TABLE IF NOT EXISTS partes (
    id            INTEGER PRIMARY KEY,
    movimiento_id INTEGER NOT NULL REFERENCES movimientos (id) ON DELETE CASCADE,
    persona_id    INTEGER NOT NULL REFERENCES personas (id),
    monto         INTEGER NOT NULL CHECK (monto > 0)
);
CREATE TABLE IF NOT EXISTS cierres (
    id         INTEGER PRIMARY KEY,
    fecha      TEXT    NOT NULL,
    cuenta_id  INTEGER NOT NULL REFERENCES cuentas (id) ON DELETE CASCADE,
    saldo_real INTEGER NOT NULL,
    nota       TEXT    NOT NULL DEFAULT '',
    UNIQUE (fecha, cuenta_id)
);
CREATE TABLE IF NOT EXISTS extractos (
    id        INTEGER PRIMARY KEY,
    cuenta_id INTEGER NOT NULL REFERENCES cuentas (id) ON DELETE CASCADE,
    corte     TEXT    NOT NULL,
    valor     INTEGER NOT NULL CHECK (valor >= 0),
    UNIQUE (cuenta_id, corte)
);
CREATE TABLE IF NOT EXISTS config (
    clave TEXT PRIMARY KEY,
    valor TEXT NOT NULL
);
"""

TIPOS_CUENTA = ('banco', 'efectivo', 'credito', 'inversion')

TIPOS_CUENTA_INICIALES = [
    # nombre, base
    ('Banco o billetera digital', 'banco'),
    ('Ahorros', 'banco'),
    ('Efectivo', 'efectivo'),
    ('Tarjeta de crédito', 'credito'),
    ('Inversión', 'inversion'),
]

# Qué exige cada tipo de movimiento. El efecto sobre saldos se calcula en la
# pantalla (web/logica.js); aquí solo se valida la forma del dato.
REGLAS = {
    'gasto':         dict(cuenta=True,  destino=False, persona=False, cat='gasto'),
    'ingreso':       dict(cuenta=True,  destino=False, persona=False, cat='ingreso'),
    'transferencia': dict(cuenta=True,  destino=True,  persona=False, cat=None),
    'presto':        dict(cuenta=True,  destino=False, persona=True,  cat=None),
    'encargo':       dict(cuenta=True,  destino=False, persona=True,  cat=None),
    'pago_deuda':    dict(cuenta=True,  destino=False, persona=True,  cat=None),
    'cobro':         dict(cuenta=True,  destino=False, persona=True,  cat=None),
    'me_presto':     dict(cuenta=True,  destino=False, persona=True,  cat=None),
    'pagado_por':    dict(cuenta=False, destino=False, persona=True,  cat='gasto'),
    'deuda_me_debe': dict(cuenta=False, destino=False, persona=True,  cat=None),
    'deuda_le_debo': dict(cuenta=False, destino=False, persona=True,  cat=None),
    'perdono':       dict(cuenta=False, destino=False, persona=True,  cat='gasto'),
    'me_perdonan':   dict(cuenta=False, destino=False, persona=True,  cat='ingreso'),
}
TIPOS_CON_CUOTAS = ('gasto', 'presto', 'encargo')

CUENTAS_INICIALES = [
    # nombre, tipo, nota, cupo, dia_corte, dia_pago
    ('Cuenta bancaria', 'banco', 'Cuenta principal de ahorros o corriente.', None, None, None),
    ('Billetera digital', 'banco', '', None, None, None),
    ('Efectivo', 'efectivo', '', None, None, None),
    ('Tarjeta de crédito', 'credito', '', None, 15, 5),
    ('Inversión', 'inversion',
     'Portafolio de inversión: solo se registra lo que se le aporta, no las ganancias.', None, None, None),
]

CATEGORIAS_INICIALES = [
    # tipo, nombre, clave, subcategorías
    ('gasto', 'Alimentación', None, ['Restaurantes', 'Snacks y café', 'Supermercado']),
    ('gasto', 'Transporte', None, ['Parqueadero', 'Combustible', 'Mantenimiento', 'Taxi / app', 'Transporte público']),
    ('gasto', 'Vivienda', None, []),
    ('gasto', 'Servicios', None, []),
    ('gasto', 'Salud', None, ['Consultas', 'Medicamentos']),
    ('gasto', 'Entretenimiento', None, ['Salidas', 'Ocio']),
    ('gasto', 'Compras y ropa', None, []),
    ('gasto', 'Educación', None, []),
    ('gasto', 'Suscripciones', None, []),
    ('gasto', 'Bancos', 'bancos', ['Cuota de manejo', 'Intereses', 'Comisiones']),
    ('gasto', 'Regalos', 'regalos', []),
    ('gasto', 'Familia', None, []),
    ('gasto', 'Otros', 'otros', []),
    ('ingreso', 'Salario', None, []),
    ('ingreso', 'Trabajos y ventas', None, []),
    ('ingreso', 'Regalos recibidos', 'regalos', []),
    ('ingreso', 'Otros', 'otros', []),
]

FIJOS_INICIALES = []

CLAVES_CONFIG = ('tope_gasto', 'meta_ahorro', 'apariencia', 'inicio')
TARJETAS_INICIO = ('gastos', 'ingresos', 'ahorro', 'disponible', 'efectivo', 'me_deben', 'deuda_tarjetas', 'invertido')
SECCIONES_INICIO = ('alertas', 'metas', 'saldos', 'ultimos', 'personas')
ENFOQUES_INICIO = ('todo', 'gastos', 'ingresos', 'inversiones')
PROFUNDIDAD_FLUJO = ('oculto', 'normal', 'profundo')
PROFUNDIDAD_INVERSION = ('normal', 'profundo')
TEMAS_APARIENCIA = ('sistema', 'claro', 'oscuro')

_FECHA_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


class ErrorDatos(Exception):
    """Error que se le muestra a la persona (mensaje en español)."""

    def __init__(self, mensaje, campo=None, estado=400):
        super().__init__(mensaje)
        self.mensaje = mensaje
        self.campo = campo
        self.estado = estado


# ---------------------------------------------------------------- validación

def _fecha(valor, campo='fecha'):
    if not isinstance(valor, str) or not _FECHA_RE.match(valor):
        raise ErrorDatos('La fecha no es válida.', campo)
    try:
        d = dt.date.fromisoformat(valor)
    except ValueError:
        raise ErrorDatos('La fecha no es válida.', campo) from None
    if not 2000 <= d.year <= 2100:
        raise ErrorDatos('La fecha está fuera de rango.', campo)
    return valor


def _entero(valor, campo, minimo=None, maximo=None, nulo=False):
    if valor is None or valor == '':
        if nulo:
            return None
        raise ErrorDatos('Falta este dato.', campo)
    if isinstance(valor, float) and valor.is_integer():
        valor = int(valor)
    if isinstance(valor, bool) or not isinstance(valor, int):
        raise ErrorDatos('Debe ser un número entero.', campo)
    if minimo is not None and valor < minimo:
        raise ErrorDatos(f'Debe ser mayor o igual a {minimo}.', campo)
    if maximo is not None and valor > maximo:
        raise ErrorDatos(f'Debe ser menor o igual a {maximo}.', campo)
    return valor


def _texto(valor, campo, maximo, requerido=False):
    if valor is None:
        valor = ''
    if not isinstance(valor, str):
        raise ErrorDatos('El texto no es válido.', campo)
    valor = valor.strip()
    if requerido and not valor:
        raise ErrorDatos('Este dato es obligatorio.', campo)
    if len(valor) > maximo:
        raise ErrorDatos(f'Máximo {maximo} caracteres.', campo)
    return valor


def _objeto(d):
    if not isinstance(d, dict):
        raise ErrorDatos('Los datos enviados no son válidos.')
    return d


class Base:
    def __init__(self, ruta, hoy=None):
        self.ruta = Path(ruta).resolve()
        self.ruta.parent.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.con = sqlite3.connect(str(self.ruta), check_same_thread=False, isolation_level=None)
        self.con.row_factory = sqlite3.Row
        self.con.execute('PRAGMA foreign_keys = ON')
        self.con.executescript(ESQUEMA)
        version = self.con.execute('PRAGMA user_version').fetchone()[0]
        if version == 0:
            with self.transaccion() as c:
                if not c.execute('SELECT 1 FROM cuentas LIMIT 1').fetchone():
                    self._sembrar(c, hoy or dt.date.today().isoformat())
                else:
                    self._migrar_v2(c)
                    self._migrar_v3(c)
                c.execute(f'PRAGMA user_version = {VERSION_ESQUEMA}')
        elif version < VERSION_ESQUEMA:
            with self.transaccion() as c:
                if version < 2:
                    self._migrar_v2(c)
                if version < 3:
                    self._migrar_v3(c)
                c.execute(f'PRAGMA user_version = {VERSION_ESQUEMA}')

    def cerrar(self):
        with self.lock:
            self.con.close()

    @contextmanager
    def transaccion(self):
        with self.lock:
            self.con.execute('BEGIN IMMEDIATE')
            try:
                yield self.con
            except BaseException:
                self.con.execute('ROLLBACK')
                raise
            self.con.execute('COMMIT')

    def _sembrar_tipos_cuenta(self, c):
        por_base = {}
        for orden, (nombre, base) in enumerate(TIPOS_CUENTA_INICIALES, 1):
            tid = c.execute(
                'INSERT INTO tipos_cuenta (nombre, base, orden) VALUES (?, ?, ?)',
                (nombre, base, orden)).lastrowid
            por_base.setdefault(base, tid)
        return por_base

    def _migrar_v2(self, c):
        cols = {r['name'] for r in c.execute('PRAGMA table_info(cuentas)')}
        if 'tipo_id' not in cols:
            c.execute('ALTER TABLE cuentas ADD COLUMN tipo_id INTEGER REFERENCES tipos_cuenta (id)')
        filas = list(c.execute('SELECT id, base FROM tipos_cuenta ORDER BY orden, id'))
        if not filas:
            por_base = self._sembrar_tipos_cuenta(c)
        else:
            por_base = {}
            for f in filas:
                por_base.setdefault(f['base'], f['id'])
        for base, tid in por_base.items():
            c.execute('UPDATE cuentas SET tipo_id = ? WHERE tipo_id IS NULL AND tipo = ?', (tid, base))

    def _migrar_v3(self, c):
        cols = {r['name'] for r in c.execute('PRAGMA table_info(cuentas)')}
        if 'corte_incluye_dia' not in cols:
            c.execute('ALTER TABLE cuentas ADD COLUMN corte_incluye_dia INTEGER NOT NULL DEFAULT 0')

    def _sembrar(self, c, hoy):
        por_base = self._sembrar_tipos_cuenta(c)
        for orden, (nombre, tipo, nota, cupo, corte, pago) in enumerate(CUENTAS_INICIALES, 1):
            c.execute(
                'INSERT INTO cuentas (nombre, tipo, tipo_id, inicio, saldo_inicial, cupo, dia_corte, dia_pago, nota, orden)'
                ' VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)',
                (nombre, tipo, por_base.get(tipo), hoy, cupo, corte, pago, nota, orden))
        for orden, (tipo, nombre, clave, subs) in enumerate(CATEGORIAS_INICIALES, 1):
            cid = c.execute('INSERT INTO categorias (nombre, tipo, clave, orden) VALUES (?, ?, ?, ?)',
                            (nombre, tipo, clave, orden)).lastrowid
            for i, sub in enumerate(subs, 1):
                c.execute('INSERT INTO subcategorias (categoria_id, nombre, orden) VALUES (?, ?, ?)',
                          (cid, sub, i))
        for orden, (nombre, cat, sub) in enumerate(FIJOS_INICIALES, 1):
            fila = c.execute(
                'SELECT c.id AS cid, s.id AS sid FROM categorias c'
                ' LEFT JOIN subcategorias s ON s.categoria_id = c.id AND s.nombre = ?'
                " WHERE c.nombre = ? AND c.tipo = 'gasto'", (sub, cat)).fetchone()
            c.execute('INSERT INTO fijos (nombre, tipo, categoria_id, subcategoria_id, detalle, orden)'
                      " VALUES (?, 'gasto', ?, ?, ?, ?)",
                      (nombre, fila['cid'] if fila else None, fila['sid'] if fila else None, nombre, orden))

    # ------------------------------------------------------------- lectura

    def datos(self):
        with self.lock:
            c = self.con
            filas = lambda sql: [dict(r) for r in c.execute(sql)]  # noqa: E731
            tipos_cuenta = filas('SELECT * FROM tipos_cuenta ORDER BY orden, id')
            cuentas = filas('SELECT * FROM cuentas ORDER BY archivada, orden, id')
            categorias = filas('SELECT * FROM categorias ORDER BY tipo, archivada, orden, id')
            subcategorias = filas('SELECT * FROM subcategorias ORDER BY categoria_id, orden, id')
            personas = filas('SELECT * FROM personas ORDER BY nombre COLLATE NOCASE')
            fijos = filas('SELECT * FROM fijos ORDER BY orden, id')
            movimientos = filas('SELECT * FROM movimientos ORDER BY fecha, id')
            partes = filas('SELECT * FROM partes ORDER BY id')
            cierres = filas('SELECT * FROM cierres ORDER BY fecha, cuenta_id')
            extractos = filas('SELECT * FROM extractos ORDER BY cuenta_id, corte')
            config = {r['clave']: r['valor'] for r in c.execute('SELECT clave, valor FROM config')}
        por_mov = {}
        for p in partes:
            por_mov.setdefault(p['movimiento_id'], []).append(
                {'persona_id': p['persona_id'], 'monto': p['monto']})
        for m in movimientos:
            m['partes'] = por_mov.get(m['id'], [])
            m['revisar'] = bool(m['revisar'])
        for x in cuentas:
            x['corte_incluye_dia'] = bool(x['corte_incluye_dia'])
        for x in cuentas + categorias + personas:
            x['archivada'] = bool(x['archivada'])
        return {
            'tipos_cuenta': tipos_cuenta,
            'cuentas': cuentas,
            'categorias': categorias,
            'subcategorias': subcategorias,
            'personas': personas,
            'fijos': fijos,
            'movimientos': movimientos,
            'cierres': cierres,
            'extractos': extractos,
            'config': self._config_publica(config),
        }

    @staticmethod
    def _config_publica(config):
        def entero(clave):
            v = config.get(clave, '')
            return int(v) if v.lstrip('-').isdigit() else None
        apariencia = None
        if config.get('apariencia'):
            try:
                apariencia = json.loads(config['apariencia'])
            except ValueError:
                apariencia = None
        inicio = None
        if config.get('inicio'):
            try:
                inicio = json.loads(config['inicio'])
            except ValueError:
                inicio = None
        return {'tope_gasto': entero('tope_gasto'), 'meta_ahorro': entero('meta_ahorro'),
                'apariencia': apariencia, 'inicio': inicio}

    # --------------------------------------------------------- referencias

    @staticmethod
    def _existe(c, tabla, valor, campo, mensaje):
        vid = _entero(valor, campo, 1)
        fila = c.execute(f'SELECT * FROM {tabla} WHERE id = ?', (vid,)).fetchone()
        if not fila:
            raise ErrorDatos(mensaje, campo)
        return fila

    def _cuenta(self, c, valor, campo):
        if valor in (None, ''):
            raise ErrorDatos('Elija la cuenta.', campo)
        return self._existe(c, 'cuentas', valor, campo, 'La cuenta no existe.')

    def _categoria(self, c, valor, tipo, campo='categoria_id'):
        if valor in (None, ''):
            raise ErrorDatos('Elija la categoría.', campo)
        fila = self._existe(c, 'categorias', valor, campo, 'La categoría no existe.')
        if fila['tipo'] != tipo:
            raise ErrorDatos('La categoría no corresponde a este tipo de movimiento.', campo)
        return fila['id']

    def _subcategoria(self, c, valor, categoria_id, campo='subcategoria_id'):
        if valor in (None, ''):
            return None
        fila = self._existe(c, 'subcategorias', valor, campo, 'La subcategoría no existe.')
        if fila['categoria_id'] != categoria_id:
            raise ErrorDatos('La subcategoría no pertenece a esa categoría.', campo)
        return fila['id']

    @staticmethod
    def _persona(c, valor_id, nombre, campo):
        """Devuelve el id de la persona; si llega solo el nombre, la crea."""
        if valor_id not in (None, ''):
            pid = _entero(valor_id, campo, 1)
            if not c.execute('SELECT 1 FROM personas WHERE id = ?', (pid,)).fetchone():
                raise ErrorDatos('La persona no existe.', campo)
            return pid
        nombre = _texto(nombre, campo, 80)
        if not nombre:
            return None
        fila = c.execute('SELECT id, archivada FROM personas WHERE nombre = ? COLLATE NOCASE',
                         (nombre,)).fetchone()
        if fila:
            if fila['archivada']:
                c.execute('UPDATE personas SET archivada = 0 WHERE id = ?', (fila['id'],))
            return fila['id']
        return c.execute('INSERT INTO personas (nombre) VALUES (?)', (nombre,)).lastrowid

    # ---------------------------------------------------------- movimientos

    def _normalizar_movimiento(self, c, d):
        _objeto(d)
        tipo = d.get('tipo')
        if tipo not in REGLAS:
            raise ErrorDatos('El tipo de movimiento no es válido.', 'tipo')
        regla = REGLAS[tipo]
        m = {'tipo': tipo, 'fecha': _fecha(d.get('fecha')),
             'monto': _entero(d.get('monto'), 'monto', 1, MAX_MONTO)}
        cuenta = self._cuenta(c, d.get('cuenta_id'), 'cuenta_id') if regla['cuenta'] else None
        m['cuenta_id'] = cuenta['id'] if cuenta else None
        if regla['destino']:
            destino = self._cuenta(c, d.get('destino_id'), 'destino_id')
            if destino['id'] == m['cuenta_id']:
                raise ErrorDatos('La cuenta de origen y la de destino deben ser distintas.', 'destino_id')
            m['destino_id'] = destino['id']
        else:
            m['destino_id'] = None
        if regla['persona']:
            m['persona_id'] = self._persona(c, d.get('persona_id'), d.get('persona_nombre'), 'persona')
            if m['persona_id'] is None:
                raise ErrorDatos('Escriba el nombre de la persona.', 'persona')
        else:
            m['persona_id'] = None
        if regla['cat']:
            m['categoria_id'] = self._categoria(c, d.get('categoria_id'), regla['cat'])
            m['subcategoria_id'] = self._subcategoria(c, d.get('subcategoria_id'), m['categoria_id'])
        else:
            m['categoria_id'] = m['subcategoria_id'] = None
        m['detalle'] = _texto(d.get('detalle'), 'detalle', 200, requerido=True)
        m['comentario'] = _texto(d.get('comentario'), 'comentario', 2000)
        m['revisar'] = 1 if d.get('revisar') else 0
        cuotas = _entero(d.get('cuotas') or 1, 'cuotas', 1, 48)
        if cuotas > 1 and not (tipo in TIPOS_CON_CUOTAS and cuenta and cuenta['tipo'] == 'credito'):
            raise ErrorDatos('Las cuotas solo aplican a compras con tarjeta de crédito.', 'cuotas')
        m['cuotas'] = cuotas
        fijo = d.get('fijo_id')
        m['fijo_id'] = None if fijo in (None, '') else self._existe(
            c, 'fijos', fijo, 'fijo_id', 'El gasto fijo no existe.')['id']

        partes = []
        lista = d.get('partes') or []
        if lista:
            if tipo != 'gasto':
                raise ErrorDatos('Solo un gasto se puede compartir con otras personas.', 'partes')
            if not isinstance(lista, list) or len(lista) > 30:
                raise ErrorDatos('Las partes del gasto compartido no son válidas.', 'partes')
            vistos = set()
            for i, p in enumerate(lista):
                _objeto(p)
                pid = self._persona(c, p.get('persona_id'), p.get('persona_nombre'), f'partes.{i}.persona')
                if pid is None:
                    raise ErrorDatos('Falta el nombre de una persona del gasto compartido.', f'partes.{i}.persona')
                if pid in vistos:
                    raise ErrorDatos('Hay una persona repetida en el gasto compartido.', f'partes.{i}.persona')
                vistos.add(pid)
                partes.append((pid, _entero(p.get('monto'), f'partes.{i}.monto', 1, MAX_MONTO)))
            if sum(x[1] for x in partes) > m['monto']:
                raise ErrorDatos('Las partes de las otras personas suman más que el gasto.', 'partes')
        return m, partes

    _COLS_MOV = ('fecha', 'tipo', 'monto', 'cuenta_id', 'destino_id', 'persona_id', 'categoria_id',
                 'subcategoria_id', 'detalle', 'comentario', 'cuotas', 'revisar', 'fijo_id')

    def _crear_movimiento(self, c, d):
        m, partes = self._normalizar_movimiento(c, d)
        cols = ', '.join(self._COLS_MOV)
        marcas = ', '.join('?' for _ in self._COLS_MOV)
        mid = c.execute(f'INSERT INTO movimientos ({cols}) VALUES ({marcas})',
                        [m[k] for k in self._COLS_MOV]).lastrowid
        c.executemany('INSERT INTO partes (movimiento_id, persona_id, monto) VALUES (?, ?, ?)',
                      [(mid, pid, monto) for pid, monto in partes])
        return mid

    def _actualizar_movimiento(self, c, mid, d):
        mid = _entero(mid, 'id', 1)
        if not c.execute('SELECT 1 FROM movimientos WHERE id = ?', (mid,)).fetchone():
            raise ErrorDatos('El movimiento ya no existe.', estado=404)
        m, partes = self._normalizar_movimiento(c, d)
        asignaciones = ', '.join(f'{k} = ?' for k in self._COLS_MOV)
        c.execute(f"UPDATE movimientos SET {asignaciones}, editado = datetime('now', 'localtime') WHERE id = ?",
                  [m[k] for k in self._COLS_MOV] + [mid])
        c.execute('DELETE FROM partes WHERE movimiento_id = ?', (mid,))
        c.executemany('INSERT INTO partes (movimiento_id, persona_id, monto) VALUES (?, ?, ?)',
                      [(mid, pid, monto) for pid, monto in partes])
        return mid

    def _borrar_movimiento(self, c, mid):
        mid = _entero(mid, 'id', 1)
        if c.execute('DELETE FROM movimientos WHERE id = ?', (mid,)).rowcount == 0:
            raise ErrorDatos('El movimiento ya no existe.', estado=404)
        return mid

    def crear_movimiento(self, d):
        with self.transaccion() as c:
            return self._crear_movimiento(c, d)

    def actualizar_movimiento(self, mid, d):
        with self.transaccion() as c:
            return self._actualizar_movimiento(c, mid, d)

    def borrar_movimiento(self, mid):
        with self.transaccion() as c:
            return self._borrar_movimiento(c, mid)

    # --------------------------------------------- cuentas, categorías, etc.

    def _val_tipos_cuenta(self, c, d, actual):
        base = d.get('base')
        if base not in TIPOS_CUENTA:
            raise ErrorDatos('El funcionamiento elegido no es válido.', 'base')
        if actual and base != actual['base'] and c.execute(
                'SELECT 1 FROM cuentas WHERE tipo_id = ? LIMIT 1', (actual['id'],)).fetchone():
            raise ErrorDatos(
                'Este tipo ya tiene cuentas asignadas: puede cambiarle el nombre, pero no cómo funciona.',
                'base')
        return {
            'nombre': _texto(d.get('nombre'), 'nombre', 40, requerido=True),
            'base': base,
            'orden': _entero(d.get('orden') or 0, 'orden', -10 ** 6, 10 ** 6),
        }

    def _val_cuentas(self, c, d, actual):
        tipo_id = d.get('tipo_id')
        if actual and tipo_id == actual['tipo_id'] and d.get('tipo') not in (None, '', actual['tipo']):
            tipo_id = None
        if tipo_id not in (None, ''):
            fila_tipo = self._existe(c, 'tipos_cuenta', tipo_id, 'tipo_id', 'El tipo de cuenta no existe.')
            tipo_id = fila_tipo['id']
            tipo = fila_tipo['base']
        else:
            tipo = d.get('tipo')
            if tipo not in TIPOS_CUENTA:
                raise ErrorDatos('El tipo de cuenta no es válido.', 'tipo')
            if actual and actual['tipo_id'] is not None and actual['tipo'] == tipo:
                tipo_id = actual['tipo_id']
            else:
                fila_tipo = c.execute(
                    'SELECT id FROM tipos_cuenta WHERE base = ? ORDER BY orden, id LIMIT 1', (tipo,)).fetchone()
                tipo_id = fila_tipo['id'] if fila_tipo else None
        if actual and tipo != actual['tipo'] and c.execute(
                'SELECT 1 FROM movimientos WHERE cuenta_id = ? OR destino_id = ? LIMIT 1',
                (actual['id'], actual['id'])).fetchone():
            raise ErrorDatos('No se puede cambiar el tipo de una cuenta que ya tiene movimientos.', 'tipo')
        v = {
            'nombre': _texto(d.get('nombre'), 'nombre', 60, requerido=True),
            'tipo': tipo,
            'tipo_id': tipo_id,
            'inicio': _fecha(d.get('inicio'), 'inicio'),
            'saldo_inicial': _entero(d.get('saldo_inicial'), 'saldo_inicial', -MAX_MONTO, MAX_MONTO, nulo=True),
            'cupo': None, 'dia_corte': None, 'dia_pago': None, 'corte_incluye_dia': 0,
            'nota': _texto(d.get('nota'), 'nota', 300),
            'orden': _entero(d.get('orden') or 0, 'orden', -10 ** 6, 10 ** 6),
            'archivada': 1 if d.get('archivada') else 0,
        }
        if tipo == 'credito':
            v['cupo'] = _entero(d.get('cupo'), 'cupo', 0, MAX_MONTO, nulo=True)
            v['dia_corte'] = _entero(d.get('dia_corte'), 'dia_corte', 1, 31)
            v['dia_pago'] = _entero(d.get('dia_pago'), 'dia_pago', 1, 31)
            v['corte_incluye_dia'] = 1 if d.get('corte_incluye_dia') else 0
        return v

    def _val_categorias(self, c, d, actual):
        tipo = actual['tipo'] if actual else d.get('tipo')
        if tipo not in ('gasto', 'ingreso'):
            raise ErrorDatos('El tipo de categoría no es válido.', 'tipo')
        if actual and actual['clave'] and d.get('archivada'):
            raise ErrorDatos('El programa usa esta categoría: puede cambiarle el nombre, pero no archivarla.',
                             'archivada')
        return {
            'nombre': _texto(d.get('nombre'), 'nombre', 40, requerido=True),
            'tipo': tipo,
            'orden': _entero(d.get('orden') or 0, 'orden', -10 ** 6, 10 ** 6),
            'archivada': 1 if d.get('archivada') else 0,
        }

    def _val_subcategorias(self, c, d, actual):
        categoria = self._existe(c, 'categorias', d.get('categoria_id'), 'categoria_id',
                                 'La categoría no existe.')
        if actual and actual['categoria_id'] != categoria['id']:
            raise ErrorDatos('Una subcategoría no se puede pasar a otra categoría.', 'categoria_id')
        return {
            'categoria_id': categoria['id'],
            'nombre': _texto(d.get('nombre'), 'nombre', 40, requerido=True),
            'orden': _entero(d.get('orden') or 0, 'orden', -10 ** 6, 10 ** 6),
        }

    def _val_personas(self, c, d, actual):
        return {
            'nombre': _texto(d.get('nombre'), 'nombre', 80, requerido=True),
            'nota': _texto(d.get('nota'), 'nota', 300),
            'archivada': 1 if d.get('archivada') else 0,
        }

    def _val_fijos(self, c, d, actual):
        tipo = d.get('tipo') or 'gasto'
        if tipo not in ('gasto', 'ingreso'):
            raise ErrorDatos('El tipo no es válido.', 'tipo')
        cuenta = d.get('cuenta_id')
        categoria = d.get('categoria_id')
        v = {
            'nombre': _texto(d.get('nombre'), 'nombre', 60, requerido=True),
            'tipo': tipo,
            'monto': _entero(d.get('monto'), 'monto', 1, MAX_MONTO, nulo=True),
            'cuenta_id': None if cuenta in (None, '') else self._cuenta(c, cuenta, 'cuenta_id')['id'],
            'categoria_id': None if categoria in (None, '') else self._categoria(c, categoria, tipo),
            'detalle': _texto(d.get('detalle'), 'detalle', 200),
            'dia_mes': _entero(d.get('dia_mes'), 'dia_mes', 1, 31, nulo=True),
            'orden': _entero(d.get('orden') or 0, 'orden', -10 ** 6, 10 ** 6),
        }
        v['subcategoria_id'] = (None if v['categoria_id'] is None
                                else self._subcategoria(c, d.get('subcategoria_id'), v['categoria_id']))
        return v

    ENTIDADES = {
        'tipos_cuenta': 'Este tipo está en uso por una o más cuentas. Cambie el tipo de esas cuentas primero.',
        'cuentas': 'Esta cuenta tiene movimientos. Puede archivarla en vez de borrarla.',
        'categorias': 'Esta categoría tiene movimientos. Puede archivarla en vez de borrarla.',
        'subcategorias': None,
        'personas': 'Esta persona tiene movimientos. Puede archivarla en vez de borrarla.',
        'fijos': None,
    }
    _DUPLICADO = {
        'tipos_cuenta': 'Ya existe un tipo de cuenta con ese nombre.',
        'personas': 'Ya existe una persona con ese nombre.',
    }

    def _entidad(self, entidad):
        if entidad not in self.ENTIDADES:
            raise ErrorDatos('No encontrado.', estado=404)
        return getattr(self, f'_val_{entidad}')

    def _guardar_entidad(self, c, entidad, eid, d):
        validar = self._entidad(entidad)
        _objeto(d)
        actual = None
        if eid is not None:
            actual = self._existe(c, entidad, eid, 'id', 'El registro ya no existe.')
            d = {**dict(actual), **d}
        v = validar(c, d, actual)
        try:
            if actual is None:
                cols = ', '.join(v)
                return c.execute(f'INSERT INTO {entidad} ({cols}) VALUES ({", ".join("?" for _ in v)})',
                                 list(v.values())).lastrowid
            c.execute(f'UPDATE {entidad} SET {", ".join(f"{k} = ?" for k in v)} WHERE id = ?',
                      list(v.values()) + [actual['id']])
            return actual['id']
        except sqlite3.IntegrityError:
            raise ErrorDatos(self._DUPLICADO.get(entidad, 'El dato choca con otro registro.'),
                             'nombre', 409) from None

    def crear(self, entidad, d):
        with self.transaccion() as c:
            return self._guardar_entidad(c, entidad, None, d)

    def actualizar(self, entidad, eid, d):
        with self.transaccion() as c:
            return self._guardar_entidad(c, entidad, eid, d)

    def borrar(self, entidad, eid):
        self._entidad(entidad)
        eid = _entero(eid, 'id', 1)
        try:
            with self.transaccion() as c:
                if entidad == 'tipos_cuenta':
                    if c.execute('SELECT count(*) FROM tipos_cuenta').fetchone()[0] <= 1:
                        raise ErrorDatos('Debe quedar al menos un tipo de cuenta.', estado=409)
                if entidad == 'categorias':
                    fila = c.execute('SELECT clave FROM categorias WHERE id = ?', (eid,)).fetchone()
                    if fila and fila['clave']:
                        raise ErrorDatos('El programa usa esta categoría: puede cambiarle el nombre, '
                                         'pero no borrarla.', estado=409)
                if c.execute(f'DELETE FROM {entidad} WHERE id = ?', (eid,)).rowcount == 0:
                    raise ErrorDatos('El registro ya no existe.', estado=404)
        except sqlite3.IntegrityError:
            raise ErrorDatos(self.ENTIDADES[entidad] or 'No se puede borrar: está en uso.',
                             estado=409) from None
        return eid

    # -------------------------------------------------- cierres y extractos

    def _guardar_cierre(self, c, d):
        _objeto(d)
        fecha = _fecha(d.get('fecha'))
        cuenta = self._cuenta(c, d.get('cuenta_id'), 'cuenta_id')
        saldo = _entero(d.get('saldo_real'), 'saldo_real', -MAX_MONTO, MAX_MONTO)
        nota = _texto(d.get('nota'), 'nota', 300)
        c.execute('INSERT INTO cierres (fecha, cuenta_id, saldo_real, nota) VALUES (?, ?, ?, ?)'
                  ' ON CONFLICT (fecha, cuenta_id) DO UPDATE SET saldo_real = excluded.saldo_real,'
                  ' nota = excluded.nota', (fecha, cuenta['id'], saldo, nota))
        return c.execute('SELECT id FROM cierres WHERE fecha = ? AND cuenta_id = ?',
                         (fecha, cuenta['id'])).fetchone()['id']

    def _borrar_por_id(self, c, tabla, eid):
        eid = _entero(eid, 'id', 1)
        if c.execute(f'DELETE FROM {tabla} WHERE id = ?', (eid,)).rowcount == 0:
            raise ErrorDatos('El registro ya no existe.', estado=404)
        return eid

    def _guardar_extracto(self, c, d):
        _objeto(d)
        cuenta = self._cuenta(c, d.get('cuenta_id'), 'cuenta_id')
        if cuenta['tipo'] != 'credito':
            raise ErrorDatos('Los extractos solo aplican a tarjetas de crédito.', 'cuenta_id')
        corte = _fecha(d.get('corte'), 'corte')
        valor = _entero(d.get('valor'), 'valor', 0, MAX_MONTO)
        c.execute('INSERT INTO extractos (cuenta_id, corte, valor) VALUES (?, ?, ?)'
                  ' ON CONFLICT (cuenta_id, corte) DO UPDATE SET valor = excluded.valor',
                  (cuenta['id'], corte, valor))
        return c.execute('SELECT id FROM extractos WHERE cuenta_id = ? AND corte = ?',
                         (cuenta['id'], corte)).fetchone()['id']

    def guardar_cierre(self, d):
        with self.transaccion() as c:
            return self._guardar_cierre(c, d)

    def borrar_cierre(self, eid):
        with self.transaccion() as c:
            return self._borrar_por_id(c, 'cierres', eid)

    def guardar_extracto(self, d):
        with self.transaccion() as c:
            return self._guardar_extracto(c, d)

    def borrar_extracto(self, eid):
        with self.transaccion() as c:
            return self._borrar_por_id(c, 'extractos', eid)

    # --------------------------------------------------------------- ajustes

    def _validar_lista_clave(self, valor, validas, campo):
        if not isinstance(valor, list):
            raise ErrorDatos('La preferencia de inicio no es válida.', campo)
        salida = []
        vistos = set()
        for item in valor:
            if not isinstance(item, str) or item not in validas:
                raise ErrorDatos('La preferencia de inicio no es válida.', campo)
            if item not in vistos:
                vistos.add(item)
                salida.append(item)
        return salida

    def _validar_inicio(self, valor):
        _objeto(valor)
        enfoque = valor.get('enfoque', 'todo')
        if enfoque not in ENFOQUES_INICIO:
            raise ErrorDatos('El enfoque de inicio no es válido.', 'inicio')
        pg = valor.get('profundidad_gastos', 'normal')
        pi = valor.get('profundidad_ingresos', 'oculto')
        pinv = valor.get('profundidad_inversiones', 'normal')
        if pg not in PROFUNDIDAD_FLUJO or pi not in PROFUNDIDAD_FLUJO or pinv not in PROFUNDIDAD_INVERSION:
            raise ErrorDatos('La profundidad de inicio no es válida.', 'inicio')
        tarjetas = (list(TARJETAS_INICIO) if 'tarjetas' not in valor
                    else self._validar_lista_clave(valor['tarjetas'], TARJETAS_INICIO, 'inicio'))
        secciones = (list(SECCIONES_INICIO) if 'secciones' not in valor
                     else self._validar_lista_clave(valor['secciones'], SECCIONES_INICIO, 'inicio'))
        return {
            'enfoque': enfoque,
            'tarjetas': tarjetas,
            'secciones': secciones,
            'profundidad_gastos': pg,
            'profundidad_ingresos': pi,
            'profundidad_inversiones': pinv,
        }

    def _guardar_config_en(self, c, d):
        _objeto(d)
        for clave, valor in d.items():
            if clave not in CLAVES_CONFIG:
                raise ErrorDatos(f'Ajuste desconocido: {clave}.', clave)
            if clave in ('tope_gasto', 'meta_ahorro'):
                v = _entero(valor, clave, 0, MAX_MONTO, nulo=True)
                texto = '' if v is None else str(v)
            elif clave == 'apariencia':
                if valor is None:
                    c.execute('DELETE FROM config WHERE clave = ?', (clave,))
                    continue
                _objeto(valor)
                ap = {}
                for k in ('claridad', 'intensidad'):
                    x = valor.get(k)
                    if isinstance(x, bool) or not isinstance(x, (int, float)) or not 0 <= x <= 1:
                        raise ErrorDatos('El ajuste de apariencia no es válido.', clave)
                    ap[k] = round(float(x), 3)
                tema = valor.get('tema', 'sistema')
                if tema not in TEMAS_APARIENCIA:
                    raise ErrorDatos('El ajuste de apariencia no es válido.', clave)
                ap['tema'] = tema
                texto = json.dumps(ap)
            else:
                if valor is None:
                    c.execute('DELETE FROM config WHERE clave = ?', (clave,))
                    continue
                texto = json.dumps(self._validar_inicio(valor))
            c.execute('INSERT INTO config (clave, valor) VALUES (?, ?)'
                      ' ON CONFLICT (clave) DO UPDATE SET valor = excluded.valor', (clave, texto))

    def guardar_config(self, d):
        with self.transaccion() as c:
            self._guardar_config_en(c, d)

    # ----------------------------------------------------- importar respaldo

    @staticmethod
    def _lista(d, clave):
        v = d.get(clave)
        if not isinstance(v, list):
            raise ErrorDatos(f'La copia de seguridad no contiene una lista válida en "{clave}".', clave)
        return v

    def importar(self, carga):
        """Reemplaza toda la base con una copia JSON exportada desde PC o móvil."""
        _objeto(carga)
        if carga.get('formato') != 'registroDEgastos' or carga.get('version') != 1:
            raise ErrorDatos('El archivo no es una copia de seguridad válida de Registro de gastos.')
        datos = _objeto(carga.get('datos'))
        tipos_cuenta = datos.get('tipos_cuenta')
        if tipos_cuenta is not None and not isinstance(tipos_cuenta, list):
            raise ErrorDatos('La copia de seguridad no contiene una lista válida en "tipos_cuenta".', 'tipos_cuenta')
        cuentas = self._lista(datos, 'cuentas')
        categorias = self._lista(datos, 'categorias')
        subcategorias = self._lista(datos, 'subcategorias')
        personas = self._lista(datos, 'personas')
        fijos = self._lista(datos, 'fijos')
        movimientos = self._lista(datos, 'movimientos')
        cierres = self._lista(datos, 'cierres')
        extractos = self._lista(datos, 'extractos')
        config = datos.get('config') or {}
        _objeto(config)

        with self.transaccion() as c:
            for tabla in ('partes', 'movimientos', 'cierres', 'extractos', 'fijos',
                          'subcategorias', 'personas', 'categorias', 'cuentas', 'tipos_cuenta', 'config'):
                c.execute(f'DELETE FROM {tabla}')

            try:
                if tipos_cuenta:
                    for x in tipos_cuenta:
                        _objeto(x)
                        tid = _entero(x.get('id'), 'tipos_cuenta.id', 1)
                        v = self._val_tipos_cuenta(c, x, None)
                        c.execute('INSERT INTO tipos_cuenta (id, nombre, base, orden) VALUES (?, ?, ?, ?)',
                                  (tid, v['nombre'], v['base'], v['orden']))
                else:
                    self._sembrar_tipos_cuenta(c)

                for x in cuentas:
                    _objeto(x)
                    cid = _entero(x.get('id'), 'cuentas.id', 1)
                    v = self._val_cuentas(c, x, None)
                    c.execute(
                        'INSERT INTO cuentas (id, nombre, tipo, tipo_id, inicio, saldo_inicial, cupo, dia_corte, dia_pago, corte_incluye_dia, nota, orden, archivada)'
                        ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        (cid, v['nombre'], v['tipo'], v['tipo_id'], v['inicio'], v['saldo_inicial'], v['cupo'],
                         v['dia_corte'], v['dia_pago'], v['corte_incluye_dia'], v['nota'], v['orden'], v['archivada']))

                for x in categorias:
                    _objeto(x)
                    cat_id = _entero(x.get('id'), 'categorias.id', 1)
                    v = self._val_categorias(c, x, None)
                    clave = x.get('clave')
                    if clave is not None and clave not in ('bancos', 'regalos', 'otros'):
                        raise ErrorDatos('Una categoría de la copia tiene una clave no válida.', 'categorias')
                    c.execute(
                        'INSERT INTO categorias (id, nombre, tipo, clave, orden, archivada)'
                        ' VALUES (?, ?, ?, ?, ?, ?)',
                        (cat_id, v['nombre'], v['tipo'], clave, v['orden'], v['archivada']))

                for x in subcategorias:
                    _objeto(x)
                    sid = _entero(x.get('id'), 'subcategorias.id', 1)
                    v = self._val_subcategorias(c, x, None)
                    c.execute('INSERT INTO subcategorias (id, categoria_id, nombre, orden) VALUES (?, ?, ?, ?)',
                              (sid, v['categoria_id'], v['nombre'], v['orden']))

                for x in personas:
                    _objeto(x)
                    pid = _entero(x.get('id'), 'personas.id', 1)
                    v = self._val_personas(c, x, None)
                    c.execute('INSERT INTO personas (id, nombre, nota, archivada) VALUES (?, ?, ?, ?)',
                              (pid, v['nombre'], v['nota'], v['archivada']))

                for x in fijos:
                    _objeto(x)
                    fid = _entero(x.get('id'), 'fijos.id', 1)
                    v = self._val_fijos(c, x, None)
                    c.execute(
                        'INSERT INTO fijos (id, nombre, tipo, monto, cuenta_id, categoria_id, subcategoria_id, detalle, dia_mes, orden)'
                        ' VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                        (fid, v['nombre'], v['tipo'], v['monto'], v['cuenta_id'], v['categoria_id'],
                         v['subcategoria_id'], v['detalle'], v['dia_mes'], v['orden']))

                for x in movimientos:
                    _objeto(x)
                    mid = _entero(x.get('id'), 'movimientos.id', 1)
                    m, partes = self._normalizar_movimiento(c, x)
                    creado = x.get('creado')
                    if not isinstance(creado, str) or not creado.strip():
                        creado = dt.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
                    editado = x.get('editado') if isinstance(x.get('editado'), str) and x.get('editado').strip() else None
                    cols = ', '.join(self._COLS_MOV)
                    marcas = ', '.join('?' for _ in self._COLS_MOV)
                    c.execute(
                        f'INSERT INTO movimientos (id, {cols}, creado, editado) VALUES (?, {marcas}, ?, ?)',
                        [mid] + [m[k] for k in self._COLS_MOV] + [creado, editado])
                    c.executemany(
                        'INSERT INTO partes (movimiento_id, persona_id, monto) VALUES (?, ?, ?)',
                        [(mid, pid, monto) for pid, monto in partes])

                for x in cierres:
                    _objeto(x)
                    cid = _entero(x.get('id'), 'cierres.id', 1)
                    fecha = _fecha(x.get('fecha'))
                    cuenta = self._cuenta(c, x.get('cuenta_id'), 'cuenta_id')
                    saldo = _entero(x.get('saldo_real'), 'saldo_real', -MAX_MONTO, MAX_MONTO)
                    nota = _texto(x.get('nota'), 'nota', 300)
                    c.execute('INSERT INTO cierres (id, fecha, cuenta_id, saldo_real, nota) VALUES (?, ?, ?, ?, ?)',
                              (cid, fecha, cuenta['id'], saldo, nota))

                for x in extractos:
                    _objeto(x)
                    eid = _entero(x.get('id'), 'extractos.id', 1)
                    cuenta = self._cuenta(c, x.get('cuenta_id'), 'cuenta_id')
                    if cuenta['tipo'] != 'credito':
                        raise ErrorDatos('Los extractos solo aplican a tarjetas de crédito.', 'extractos')
                    corte = _fecha(x.get('corte'), 'corte')
                    valor = _entero(x.get('valor'), 'valor', 0, MAX_MONTO)
                    c.execute('INSERT INTO extractos (id, cuenta_id, corte, valor) VALUES (?, ?, ?, ?)',
                              (eid, cuenta['id'], corte, valor))

                self._guardar_config_en(c, config)
            except sqlite3.IntegrityError:
                raise ErrorDatos('La copia de seguridad tiene registros duplicados o inconsistentes.') from None

    # ------------------------------------------------------------------ lote

    def lote(self, operaciones):
        """Varias operaciones en una sola transacción: o se hacen todas o ninguna."""
        if not isinstance(operaciones, list) or not operaciones or len(operaciones) > 300:
            raise ErrorDatos('La lista de operaciones no es válida.')
        ids = []
        with self.transaccion() as c:
            for i, op in enumerate(operaciones, 1):
                _objeto(op)
                nombre = op.get('op')
                datos = op.get('datos') or {}
                if nombre == 'crear_movimiento':
                    ids.append(self._crear_movimiento(c, datos))
                elif nombre == 'actualizar_movimiento':
                    ids.append(self._actualizar_movimiento(c, op.get('id'), datos))
                elif nombre == 'borrar_movimiento':
                    ids.append(self._borrar_movimiento(c, op.get('id')))
                elif nombre == 'guardar_cierre':
                    ids.append(self._guardar_cierre(c, datos))
                elif nombre == 'borrar_cierre':
                    ids.append(self._borrar_por_id(c, 'cierres', op.get('id')))
                elif nombre == 'guardar_extracto':
                    ids.append(self._guardar_extracto(c, datos))
                elif nombre == 'actualizar':
                    entidad = op.get('entidad')
                    self._entidad(entidad)
                    ids.append(self._guardar_entidad(c, entidad, _entero(op.get('id'), 'id', 1), datos))
                else:
                    raise ErrorDatos(f'La operación {i} no es válida.')
        return ids

    # -------------------------------------------------------------- respaldos

    def respaldar(self, carpeta, nombre):
        carpeta = Path(carpeta)
        carpeta.mkdir(parents=True, exist_ok=True)
        destino = carpeta / nombre
        with self.lock:
            copia = sqlite3.connect(str(destino))
            try:
                self.con.backup(copia)
            finally:
                copia.close()
        return destino

    def respaldo_automatico(self, carpeta, hoy=None, conservar=30):
        hoy = hoy or dt.date.today().isoformat()
        carpeta = Path(carpeta)
        nombre = f'gastos_auto_{hoy}.db'
        if not (carpeta / nombre).exists():
            self.respaldar(carpeta, nombre)
        autos = sorted(carpeta.glob('gastos_auto_*.db'))
        for viejo in autos[:-conservar]:
            viejo.unlink(missing_ok=True)
        return carpeta / nombre
