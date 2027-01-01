"""Pruebas del servidor: se levanta una copia en una carpeta temporal y se le hacen peticiones reales.

Uso (desde la carpeta programa):
    python -m unittest pruebas.test_api -v
"""
from __future__ import annotations

import datetime as dt
import http.client
import json
import shutil
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import unittest
import zipfile
from pathlib import Path
from xml.etree import ElementTree

PROGRAMA = Path(__file__).resolve().parent.parent
HOY = dt.date.today().isoformat()


def puerto_libre():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class PruebasServidor(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.raiz = Path(tempfile.mkdtemp(prefix='registro_prueba_'))
        cls.proceso = subprocess.Popen(
            [sys.executable, str(PROGRAMA / 'servidor.py'), '--raiz', str(cls.raiz),
             '--puerto', str(puerto_libre()), '--prueba'],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        info = cls.raiz / 'datos' / 'servidor.json'
        limite = time.monotonic() + 20
        cls.puerto = None
        while time.monotonic() < limite:
            try:
                cls.puerto = json.loads(info.read_text(encoding='utf-8'))['puerto']
                break
            except (OSError, ValueError, KeyError):
                time.sleep(0.1)
        if cls.puerto is None:
            cls.proceso.kill()
            raise RuntimeError('El servidor de prueba no arrancó.')
        cls.datos = cls.pedir('GET', '/api/datos')[2]

    @classmethod
    def tearDownClass(cls):
        try:
            cls.pedir('POST', '/api/apagar', {})
            cls.proceso.wait(timeout=10)
        except Exception:  # noqa: BLE001
            cls.proceso.kill()
            cls.proceso.wait(timeout=10)
        shutil.rmtree(cls.raiz, ignore_errors=True)

    # ------------------------------------------------------------ ayudas

    @classmethod
    def pedir(cls, metodo, ruta, cuerpo=None, *, host=None, origen=True, tipo='application/json', crudo=None):
        con = http.client.HTTPConnection('127.0.0.1', cls.puerto, timeout=15)
        try:
            cabeceras = {'Host': host or f'127.0.0.1:{cls.puerto}'}
            if origen is True:
                cabeceras['Origin'] = f'http://127.0.0.1:{cls.puerto}'
            elif origen:
                cabeceras['Origin'] = origen
            datos = crudo
            if cuerpo is not None:
                datos = json.dumps(cuerpo).encode('utf-8')
            if datos is not None:
                cabeceras['Content-Type'] = tipo
            con.request(metodo, ruta, body=datos, headers=cabeceras)
            r = con.getresponse()
            contenido = r.read()
            if r.getheader('Content-Type', '').startswith('application/json'):
                contenido = json.loads(contenido.decode('utf-8'))
            return r.status, r, contenido
        finally:
            con.close()

    def cuenta(self, nombre):
        return next(c['id'] for c in self.datos['cuentas'] if c['nombre'] == nombre)

    def categoria(self, nombre, tipo='gasto'):
        return next(c['id'] for c in self.datos['categorias'] if c['nombre'] == nombre and c['tipo'] == tipo)

    def gasto(self, **cambios):
        base = {'tipo': 'gasto', 'fecha': HOY, 'monto': 15000, 'cuenta_id': self.cuenta('Cuenta bancaria'),
                'categoria_id': self.categoria('Alimentación'), 'detalle': 'Almuerzo'}
        base.update(cambios)
        return base

    def crear(self, carga):
        estado, _, r = self.pedir('POST', '/api/movimientos', carga)
        self.assertEqual(estado, 200, r)
        return r

    def error(self, metodo, ruta, cuerpo, estado_esperado=400, campo=None):
        estado, _, r = self.pedir(metodo, ruta, cuerpo)
        self.assertEqual(estado, estado_esperado, r)
        self.assertIn('error', r)
        if campo:
            self.assertEqual(r.get('campo'), campo, r)
        return r

    def contar_movimientos(self):
        return len(self.pedir('GET', '/api/datos')[2]['movimientos'])

    # -------------------------------------------------------- lectura y página

    def test_ping_y_datos(self):
        estado, r, ping = self.pedir('GET', '/api/ping')
        self.assertEqual(estado, 200)
        self.assertEqual(ping['app'], 'registroDEgastos')
        self.assertTrue(isinstance(ping.get('huella'), str) and len(ping['huella']) == 16)
        self.assertEqual(r.getheader('X-Content-Type-Options'), 'nosniff')
        estado, r, d = self.pedir('GET', '/api/datos')
        self.assertEqual(estado, 200)
        self.assertEqual(r.getheader('Cache-Control'), 'no-store')
        for clave in ('tipos_cuenta', 'cuentas', 'categorias', 'subcategorias', 'personas', 'movimientos', 'cierres', 'fijos'):
            self.assertIn(clave, d)
        tipos = {t['nombre'] for t in d['tipos_cuenta']}
        self.assertTrue({'Banco o billetera digital', 'Ahorros', 'Efectivo', 'Tarjeta de crédito', 'Inversión'} <= tipos, tipos)
        nombres = {c['nombre'] for c in d['cuentas']}
        self.assertTrue({'Cuenta bancaria', 'Billetera digital', 'Efectivo', 'Tarjeta de crédito', 'Inversión'} <= nombres, nombres)
        self.assertEqual(self.datos['movimientos'], [])
        self.assertEqual(self.datos['personas'], [])
        self.assertEqual(self.datos['fijos'], [])

    def test_pagina_con_politica_de_seguridad(self):
        estado, r, html = self.pedir('GET', '/')
        self.assertEqual(estado, 200)
        self.assertTrue(r.getheader('Content-Type').startswith('text/html'))
        csp = r.getheader('Content-Security-Policy') or ''
        self.assertIn("script-src 'self'", csp)
        self.assertIn("frame-ancestors 'none'", csp)
        self.assertEqual(r.getheader('X-Frame-Options'), 'DENY')
        self.assertIn(b'<html', html)
        estado, r, _ = self.pedir('GET', '/estilos.css')
        self.assertEqual(estado, 200)
        self.assertTrue(r.getheader('Content-Type').startswith('text/css'))

    # ---------------------------------------------------------------- seguridad

    def test_rechaza_otro_host(self):
        for host in ('evil.example', f'evil.example:{self.puerto}', '127.0.0.1', f'127.0.0.1.nip.io:{self.puerto}'):
            with self.subTest(host=host):
                estado, _, _ = self.pedir('GET', '/api/datos', host=host)
                self.assertEqual(estado, 403)
        estado, _, _ = self.pedir('GET', '/api/datos', host=f'localhost:{self.puerto}')
        self.assertEqual(estado, 200)

    def test_rechaza_cambios_sin_origen_propio(self):
        antes = self.contar_movimientos()
        for origen in (False, 'http://evil.example', f'http://evil.example:{self.puerto}', 'null'):
            with self.subTest(origen=origen):
                estado, _, _ = self.pedir('POST', '/api/movimientos', self.gasto(), origen=origen)
                self.assertEqual(estado, 403)
        self.assertEqual(self.contar_movimientos(), antes)

    def test_solo_acepta_json(self):
        estado, _, r = self.pedir('POST', '/api/movimientos', crudo=json.dumps(self.gasto()).encode(), tipo='text/plain')
        self.assertEqual(estado, 415, r)
        estado, _, r = self.pedir('POST', '/api/movimientos', crudo=b'{no es json', tipo='application/json')
        self.assertEqual(estado, 400, r)

    def test_rechaza_cuerpos_grandes_y_por_partes(self):
        con = http.client.HTTPConnection('127.0.0.1', self.puerto, timeout=15)
        try:
            con.putrequest('POST', '/api/movimientos', skip_host=True)
            con.putheader('Host', f'127.0.0.1:{self.puerto}')
            con.putheader('Origin', f'http://127.0.0.1:{self.puerto}')
            con.putheader('Content-Type', 'application/json')
            con.putheader('Content-Length', str((1 << 20) + 1))
            con.endheaders()
            self.assertEqual(con.getresponse().status, 413)
        finally:
            con.close()
        con = http.client.HTTPConnection('127.0.0.1', self.puerto, timeout=15)
        try:
            con.putrequest('POST', '/api/movimientos', skip_host=True)
            con.putheader('Host', f'127.0.0.1:{self.puerto}')
            con.putheader('Origin', f'http://127.0.0.1:{self.puerto}')
            con.putheader('Content-Type', 'application/json')
            con.putheader('Transfer-Encoding', 'chunked')
            con.endheaders()
            self.assertEqual(con.getresponse().status, 411)
        finally:
            con.close()

    def test_no_sirve_archivos_fuera_de_la_web(self):
        for ruta in ('/../datos/gastos.db', '/%2e%2e/servidor.py', '/..%5cservidor.py', '/servidor.py',
                     '/../bd.py', '/%2e%2e%2f%2e%2e%2fdatos/gastos.db', '/C:/Windows/win.ini', '/index.html%00.js',
                     '/vistas/../../bd.py'):
            with self.subTest(ruta=ruta):
                estado, _, _ = self.pedir('GET', ruta)
                self.assertEqual(estado, 404)

    def test_metodos_y_rutas_no_validos(self):
        self.assertEqual(self.pedir('DELETE', '/api/movimientos', {})[0], 405)
        self.assertEqual(self.pedir('PUT', '/index.html', {})[0], 405)
        self.assertEqual(self.pedir('PUT', '/api/movimientos/abc', self.gasto())[0], 404)
        self.assertEqual(self.pedir('PUT', '/api/movimientos/99999999', self.gasto())[0], 404)
        self.assertEqual(self.pedir('POST', '/api/desconocido', {})[0], 404)
        self.assertEqual(self.pedir('GET', '/api/desconocido')[0], 404)

    # ------------------------------------------------------------ movimientos

    def test_crear_editar_y_borrar_movimiento(self):
        r = self.crear(self.gasto(detalle='Almuerzo de prueba', comentario='Con el equipo'))
        mid = r['id']
        m = next(x for x in r['datos']['movimientos'] if x['id'] == mid)
        self.assertEqual((m['monto'], m['detalle'], m['comentario']), (15000, 'Almuerzo de prueba', 'Con el equipo'))
        self.assertTrue(m['creado'])
        self.assertIsNone(m['editado'])
        estado, _, r = self.pedir('PUT', f'/api/movimientos/{mid}', self.gasto(monto=16000, detalle='Almuerzo de prueba'))
        self.assertEqual(estado, 200, r)
        m = next(x for x in r['datos']['movimientos'] if x['id'] == mid)
        self.assertEqual(m['monto'], 16000)
        self.assertTrue(m['editado'])
        estado, _, r = self.pedir('DELETE', f'/api/movimientos/{mid}')
        self.assertEqual(estado, 200, r)
        self.assertFalse(any(x['id'] == mid for x in r['datos']['movimientos']))
        self.assertEqual(self.pedir('DELETE', f'/api/movimientos/{mid}')[0], 404)

    def test_validaciones_de_movimientos(self):
        banco = self.cuenta('Cuenta bancaria')
        tarjeta = self.cuenta('Tarjeta de crédito')
        casos = [
            ({**self.gasto(), 'categoria_id': None}, 'categoria_id'),
            ({**self.gasto(), 'cuenta_id': None}, 'cuenta_id'),
            ({**self.gasto(), 'detalle': '   '}, 'detalle'),
            ({**self.gasto(), 'monto': 0}, 'monto'),
            ({**self.gasto(), 'monto': -5}, 'monto'),
            ({**self.gasto(), 'monto': 12.5}, 'monto'),
            ({**self.gasto(), 'monto': '15000'}, 'monto'),
            ({**self.gasto(), 'fecha': '2026-02-30'}, 'fecha'),
            ({**self.gasto(), 'tipo': 'regalo'}, 'tipo'),
            ({**self.gasto(), 'categoria_id': self.categoria('Salario', 'ingreso')}, 'categoria_id'),
            ({**self.gasto(), 'cuotas': 3}, 'cuotas'),
            ({**self.gasto(monto=10000), 'partes': [{'persona_nombre': 'Ana', 'monto': 20000}]}, 'partes'),
            ({**self.gasto(), 'partes': [{'persona_nombre': 'Ana', 'monto': 1}, {'persona_nombre': 'ana', 'monto': 1}]},
             'partes.1.persona'),
            ({'tipo': 'transferencia', 'fecha': HOY, 'monto': 1000, 'cuenta_id': banco, 'destino_id': banco,
              'detalle': 'Pasar plata'}, 'destino_id'),
            ({'tipo': 'presto', 'fecha': HOY, 'monto': 1000, 'cuenta_id': banco, 'detalle': 'Préstamo'}, 'persona'),
            ({'tipo': 'ingreso', 'fecha': HOY, 'monto': 1000, 'cuenta_id': banco, 'detalle': 'Pago',
              'categoria_id': self.categoria('Salario', 'ingreso'), 'partes': [{'persona_nombre': 'Ana', 'monto': 1}]},
             'partes'),
        ]
        antes = self.contar_movimientos()
        for carga, campo in casos:
            with self.subTest(campo=campo, carga=carga):
                self.error('POST', '/api/movimientos', carga, campo=campo)
        self.assertEqual(self.contar_movimientos(), antes)
        # Las cuotas sí valen en la tarjeta de crédito.
        r = self.crear(self.gasto(cuenta_id=tarjeta, cuotas=3, monto=90000, detalle='Zapatos'))
        self.pedir('DELETE', f"/api/movimientos/{r['id']}")

    def test_personas_por_nombre_y_gasto_compartido(self):
        banco = self.cuenta('Cuenta bancaria')
        r = self.crear({'tipo': 'presto', 'fecha': HOY, 'monto': 50000, 'cuenta_id': banco,
                        'persona_nombre': 'Persona de Prueba', 'detalle': 'Préstamo'})
        persona = next(p for p in r['datos']['personas'] if p['nombre'] == 'Persona de Prueba')
        # Escrito con otras mayúsculas, es la misma persona.
        r = self.crear({'tipo': 'cobro', 'fecha': HOY, 'monto': 20000, 'cuenta_id': banco,
                        'persona_nombre': 'persona de prueba', 'detalle': 'Abono'})
        self.assertEqual(sum(1 for p in r['datos']['personas'] if p['nombre'].lower() == 'persona de prueba'), 1)
        m = next(x for x in r['datos']['movimientos'] if x['id'] == r['id'])
        self.assertEqual(m['persona_id'], persona['id'])
        r = self.crear(self.gasto(monto=60000, detalle='Comida compartida',
                                  partes=[{'persona_id': persona['id'], 'monto': 20000}, {'persona_nombre': 'Otra Persona', 'monto': 20000}]))
        m = next(x for x in r['datos']['movimientos'] if x['id'] == r['id'])
        self.assertEqual(sorted(p['monto'] for p in m['partes']), [20000, 20000])
        # Una persona con movimientos no se puede borrar.
        self.assertEqual(self.pedir('DELETE', f"/api/personas/{persona['id']}")[0], 409)

    # ------------------------------------------------------------------ lote

    def test_lote_es_todo_o_nada(self):
        antes = self.contar_movimientos()
        estado, _, r = self.pedir('POST', '/api/lote', {'operaciones': [
            {'op': 'crear_movimiento', 'datos': self.gasto(detalle='Primero')},
            {'op': 'crear_movimiento', 'datos': {**self.gasto(), 'categoria_id': None}},
        ]})
        self.assertEqual(estado, 400, r)
        self.assertEqual(self.contar_movimientos(), antes)
        self.assertEqual(self.pedir('POST', '/api/lote', {'operaciones': [{'op': 'borrar_todo'}]})[0], 400)
        self.assertEqual(self.pedir('POST', '/api/lote', {'operaciones': []})[0], 400)
        self.assertEqual(self.pedir('POST', '/api/lote', {'operaciones': [{'op': 'actualizar', 'entidad': 'sqlite_master',
                                                                           'id': 1, 'datos': {}}]})[0], 404)
        estado, _, r = self.pedir('POST', '/api/lote', {'operaciones': [
            {'op': 'crear_movimiento', 'datos': self.gasto(detalle='Uno')},
            {'op': 'guardar_cierre', 'datos': {'fecha': HOY, 'cuenta_id': self.cuenta('Efectivo'), 'saldo_real': 0}},
        ]})
        self.assertEqual(estado, 200, r)
        self.assertEqual(len(r['ids']), 2)
        self.assertEqual(self.contar_movimientos(), antes + 1)

    # ------------------------------------------------ cierres, extractos, ajustes

    def test_cierres_y_extractos(self):
        billetera = self.cuenta('Billetera digital')
        estado, _, r = self.pedir('PUT', '/api/cierres', {'fecha': HOY, 'cuenta_id': billetera, 'saldo_real': 1000})
        self.assertEqual(estado, 200, r)
        cid = r['id']
        estado, _, r = self.pedir('PUT', '/api/cierres', {'fecha': HOY, 'cuenta_id': billetera, 'saldo_real': 2000})
        self.assertEqual(r['id'], cid)  # el mismo día y cuenta se reemplaza
        cierre = next(x for x in r['datos']['cierres'] if x['id'] == cid)
        self.assertEqual(cierre['saldo_real'], 2000)
        self.assertEqual(self.pedir('DELETE', f'/api/cierres/{cid}')[0], 200)
        self.assertEqual(self.pedir('DELETE', f'/api/cierres/{cid}')[0], 404)
        self.error('PUT', '/api/extractos', {'cuenta_id': billetera, 'corte': '2026-12-25', 'valor': 1000}, campo='cuenta_id')
        tarjeta = self.cuenta('Tarjeta de crédito')
        estado, _, r = self.pedir('PUT', '/api/extractos', {'cuenta_id': tarjeta, 'corte': '2026-12-25', 'valor': 90000})
        self.assertEqual(estado, 200, r)
        self.assertEqual(self.pedir('DELETE', f"/api/extractos/{r['id']}")[0], 200)

    def test_ajustes(self):
        estado, _, r = self.pedir('PUT', '/api/config', {'tope_gasto': 1500000, 'meta_ahorro': 400000})
        self.assertEqual(estado, 200, r)
        self.error('PUT', '/api/config', {'otra_cosa': 1}, campo='otra_cosa')
        self.error('PUT', '/api/config', {'apariencia': {'claridad': 2, 'intensidad': 0.5}}, campo='apariencia')
        self.error('PUT', '/api/config', {'apariencia': {'tema': 'neon', 'claridad': 0.5, 'intensidad': 0.5}}, campo='apariencia')
        estado, _, r = self.pedir('PUT', '/api/config', {'apariencia': {'tema': 'oscuro', 'claridad': 0.4, 'intensidad': 0.7}})
        self.assertEqual(estado, 200, r)
        self.assertEqual(r['datos']['config']['apariencia'], {'claridad': 0.4, 'intensidad': 0.7, 'tema': 'oscuro'})
        self.error('PUT', '/api/config', {'tope_gasto': -1}, campo='tope_gasto')

        # Preferencias personalizables de Inicio.
        pref = {
            'enfoque': 'ingresos',
            'tarjetas': ['ingresos', 'invertido'],
            'secciones': ['saldos'],
            'profundidad_gastos': 'oculto',
            'profundidad_ingresos': 'profundo',
            'profundidad_inversiones': 'profundo',
        }
        estado, _, r = self.pedir('PUT', '/api/config', {'inicio': pref})
        self.assertEqual(estado, 200, r)
        self.assertEqual(r['datos']['config']['inicio'], pref)
        self.error('PUT', '/api/config', {'inicio': {'enfoque': 'otra'}}, campo='inicio')
        self.error('PUT', '/api/config', {'inicio': {'tarjetas': ['invalida']}}, campo='inicio')
        self.error('PUT', '/api/config', {'inicio': {'profundidad_ingresos': 'extrema'}}, campo='inicio')
        estado, _, r = self.pedir('PUT', '/api/config', {'inicio': None})
        self.assertEqual(estado, 200, r)
        self.assertIsNone(r['datos']['config']['inicio'])

    def test_categorias_del_programa_no_se_borran(self):
        otros = next(c for c in self.datos['categorias'] if c['clave'] == 'otros' and c['tipo'] == 'gasto')
        self.assertEqual(self.pedir('DELETE', f"/api/categorias/{otros['id']}")[0], 409)
        self.error('PUT', f"/api/categorias/{otros['id']}", {'archivada': True})
        estado, _, r = self.pedir('PUT', f"/api/categorias/{otros['id']}", {'nombre': 'Otros gastos'})
        self.assertEqual(estado, 200, r)
        self.pedir('PUT', f"/api/categorias/{otros['id']}", {'nombre': 'Otros'})

    def test_cuenta_con_movimientos_no_cambia_de_tipo(self):
        efectivo = self.cuenta('Efectivo')
        self.crear(self.gasto(cuenta_id=efectivo, detalle='Café'))
        self.error('PUT', f'/api/cuentas/{efectivo}', {'tipo': 'credito'}, campo='tipo')
        self.assertEqual(self.pedir('DELETE', f'/api/cuentas/{efectivo}')[0], 409)

    # -------------------------------------------------- Excel, copias y carpetas

    def test_exportar_excel(self):
        hojas = [{'nombre': 'Movimientos', 'columnas': [
            {'titulo': 'Fecha', 'tipo': 'fecha', 'ancho': 12}, {'titulo': 'Detalle', 'tipo': 'texto', 'ancho': 30},
            {'titulo': 'Monto', 'tipo': 'moneda', 'ancho': 14}],
            'filas': [['2026-12-18', '=HYPERLINK("http://evil.example")', 15000], ['2026-12-17', 'Tinto <café> & "pan"', 2500]]}]
        estado, _, r = self.pedir('POST', '/api/exportar', {'hojas': hojas})
        self.assertEqual(estado, 200, r)
        archivo = self.raiz / 'exportes' / r['archivo']
        self.assertTrue(archivo.is_file())
        with zipfile.ZipFile(archivo) as z:
            self.assertIsNone(z.testzip())
            nombres = set(z.namelist())
            self.assertTrue({'[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml'} <= nombres, nombres)
            for nombre in nombres:
                if nombre.endswith('.xml') or nombre.endswith('.rels'):
                    ElementTree.fromstring(z.read(nombre))  # XML bien formado
            hoja = z.read('xl/worksheets/sheet1.xml').decode('utf-8')
            todo = ''.join(z.read(n).decode('utf-8') for n in nombres if n.endswith('.xml'))
        self.assertNotIn('<f>', hoja)  # un texto que empieza con = no se vuelve fórmula
        self.assertIn('Tinto &lt;café&gt; &amp;', todo)
        for malas in ([], [{'nombre': 'x' * 40, 'columnas': [], 'filas': []}],
                      [{'nombre': 'A', 'columnas': [{'titulo': 'A', 'tipo': 'otra', 'ancho': 10}], 'filas': []}],
                      [{'nombre': 'A', 'columnas': [{'titulo': 'A', 'tipo': 'texto', 'ancho': 10}], 'filas': [[{'x': 1}]]}],
                      [{'nombre': f'H{i}', 'columnas': [], 'filas': []} for i in range(13)]):
            with self.subTest(hojas=str(malas)[:60]):
                self.assertEqual(self.pedir('POST', '/api/exportar', {'hojas': malas})[0], 400)

    def test_copias_de_respaldo(self):
        self.crear(self.gasto(detalle='Para la copia'))
        auto = self.raiz / 'respaldos' / f'gastos_auto_{HOY}.db'
        self.assertTrue(auto.is_file())
        estado, _, r = self.pedir('POST', '/api/respaldo', {})
        self.assertEqual(estado, 200, r)
        copia = self.raiz / 'respaldos' / r['archivo']
        con = sqlite3.connect(str(copia))
        try:
            self.assertEqual(con.execute('PRAGMA integrity_check').fetchone()[0], 'ok')
            self.assertGreaterEqual(con.execute('SELECT count(*) FROM movimientos').fetchone()[0], 1)
        finally:
            con.close()

    def test_abrir_solo_carpetas_y_archivos_del_programa(self):
        self.assertEqual(self.pedir('POST', '/api/abrir', {'que': 'respaldos'})[0], 200)
        self.assertEqual(self.pedir('POST', '/api/abrir', {'que': 'exportes'})[0], 200)
        for archivo in ('../datos/gastos.db', '..\\datos\\gastos.db', 'C:\\Windows\\notepad.exe', 'registro_1.xlsx\x00.exe',
                        'otro.xlsx', None, 5):
            with self.subTest(archivo=archivo):
                self.assertEqual(self.pedir('POST', '/api/abrir', {'que': 'exporte', 'archivo': archivo})[0], 400)
        self.assertEqual(self.pedir('POST', '/api/abrir', {'que': 'exporte', 'archivo': 'registro_2000-01-01_000000.xlsx'})[0], 404)
        self.assertEqual(self.pedir('POST', '/api/abrir', {'que': 'sistema'})[0], 400)

    def test_archivos_pwa(self):
        estado, r, cuerpo = self.pedir('GET', '/manifest.webmanifest')
        self.assertEqual(estado, 200)
        self.assertIn('manifest', r.getheader('Content-Type'))
        manifest = json.loads(cuerpo.decode('utf-8'))
        self.assertEqual(manifest['display'], 'standalone')
        for ruta, tipo in (('/sw.js', 'text/javascript'), ('/icono-192.png', 'image/png'),
                           ('/icono-512.png', 'image/png'), ('/apple-touch-icon.png', 'image/png')):
            with self.subTest(ruta=ruta):
                est, resp, _ = self.pedir('GET', ruta)
                self.assertEqual(est, 200)
                self.assertTrue(resp.getheader('Content-Type').startswith(tipo))

    def test_importar_copia_json(self):
        r = self.crear(self.gasto(detalle='Antes de exportar'))
        mid = r['id']
        datos_exportados = self.pedir('GET', '/api/datos')[2]
        copia = {'formato': 'registroDEgastos', 'version': 1, 'exportado': '2026-12-21T10:00:00Z', 'datos': datos_exportados}

        # Se borra el movimiento y luego se restaura desde la copia JSON.
        self.assertEqual(self.pedir('DELETE', f'/api/movimientos/{mid}')[0], 200)
        estado, _, resp = self.pedir('POST', '/api/importar', copia)
        self.assertEqual(estado, 200, resp)
        self.assertTrue((self.raiz / 'respaldos' / resp['respaldo_previo']).is_file())
        self.assertTrue(any(m['id'] == mid and m['detalle'] == 'Antes de exportar' for m in resp['datos']['movimientos']))

        # Una copia inválida o rota no borra los datos actuales.
        antes = self.contar_movimientos()
        self.error('POST', '/api/importar', {'formato': 'otro', 'version': 1, 'datos': datos_exportados})
        roto = json.loads(json.dumps(copia))
        roto['datos']['movimientos'][0]['cuenta_id'] = 999999
        self.error('POST', '/api/importar', roto)
        self.assertEqual(self.contar_movimientos(), antes)

    def test_tipos_de_cuenta_personalizados_y_migracion_v1(self):
        # Crear tipo personalizado y evitar duplicados (sin importar mayúsculas).
        estado, _, r = self.pedir('POST', '/api/tipos_cuenta', {'nombre': 'Bolsillo', 'base': 'banco'})
        self.assertEqual(estado, 200, r)
        tid = r['id']
        self.error('POST', '/api/tipos_cuenta', {'nombre': 'bolsillo', 'base': 'banco'}, estado_esperado=409, campo='nombre')

        # Crear cuenta con ese tipo personalizado.
        estado, _, rc = self.pedir('POST', '/api/cuentas', {
            'nombre': 'Ahorro viaje', 'tipo_id': tid, 'inicio': HOY, 'saldo_inicial': 50000,
        })
        self.assertEqual(estado, 200, rc)
        cid = rc['id']
        cuenta = next(c for c in rc['datos']['cuentas'] if c['id'] == cid)
        self.assertEqual((cuenta['tipo'], cuenta['tipo_id']), ('banco', tid))

        # Un tipo en uso se puede renombrar, pero no cambiar su comportamiento ni borrarse.
        estado, _, r2 = self.pedir('PUT', f'/api/tipos_cuenta/{tid}', {'nombre': 'Bolsillo meta'})
        self.assertEqual(estado, 200, r2)
        self.error('PUT', f'/api/tipos_cuenta/{tid}', {'base': 'inversion'}, campo='base')
        self.assertEqual(self.pedir('DELETE', f'/api/tipos_cuenta/{tid}')[0], 409)

        # Una cuenta con movimientos puede pasar a otro tipo con la misma base (ej. Ahorros), pero no a crédito.
        mov_r = self.crear(self.gasto(cuenta_id=cid, detalle='Retiro viaje'))
        ahorros_id = next(t['id'] for t in r2['datos']['tipos_cuenta'] if t['nombre'] == 'Ahorros')
        credito_id = next(t['id'] for t in r2['datos']['tipos_cuenta'] if t['base'] == 'credito')
        estado, _, r3 = self.pedir('PUT', f'/api/cuentas/{cid}', {'tipo_id': ahorros_id})
        self.assertEqual(estado, 200, r3)
        self.error('PUT', f'/api/cuentas/{cid}', {'tipo_id': credito_id}, campo='tipo')

        # Ahora que Bolsillo meta no tiene cuentas, se puede borrar.
        self.assertEqual(self.pedir('DELETE', f'/api/tipos_cuenta/{tid}')[0], 200)
        self.pedir('DELETE', f"/api/movimientos/{mov_r['id']}")
        self.pedir('DELETE', f'/api/cuentas/{cid}')

        # Migración automática de una base SQLite v1 (sin tabla tipos_cuenta ni columna tipo_id).
        import sys
        if str(PROGRAMA) not in sys.path:
            sys.path.insert(0, str(PROGRAMA))
        import bd
        ruta_v1 = self.raiz / 'migrar_v1.db'
        con = sqlite3.connect(str(ruta_v1))
        try:
            con.executescript("""
                CREATE TABLE cuentas (
                    id INTEGER PRIMARY KEY, nombre TEXT NOT NULL,
                    tipo TEXT NOT NULL CHECK (tipo IN ('banco', 'efectivo', 'credito', 'inversion')),
                    inicio TEXT NOT NULL, saldo_inicial INTEGER, cupo INTEGER, dia_corte INTEGER,
                    dia_pago INTEGER, nota TEXT NOT NULL DEFAULT '', orden INTEGER NOT NULL DEFAULT 0,
                    archivada INTEGER NOT NULL DEFAULT 0
                );
                INSERT INTO cuentas (id, nombre, tipo, inicio) VALUES (1, 'Mi banco', 'banco', '2026-12-01');
                PRAGMA user_version = 1;
            """)
            con.commit()
        finally:
            con.close()
        base_v2 = bd.Base(ruta_v1)
        try:
            d = base_v2.datos()
            self.assertEqual(len(d['tipos_cuenta']), 5)
            self.assertIsNotNone(d['cuentas'][0]['tipo_id'])
            self.assertIs(d['cuentas'][0]['corte_incluye_dia'], False)
        finally:
            base_v2.cerrar()

    def test_corte_incluye_dia_en_tarjeta_y_respaldo(self):
        tarjeta_id = self.cuenta('Tarjeta de crédito')
        d0 = self.pedir('GET', '/api/datos')[2]
        t0 = next(c for c in d0['cuentas'] if c['id'] == tarjeta_id)
        self.assertIs(t0['corte_incluye_dia'], False)

        estado, _, r = self.pedir('PUT', f'/api/cuentas/{tarjeta_id}', {
            'dia_corte': 25, 'dia_pago': 14, 'corte_incluye_dia': True,
        })
        self.assertEqual(estado, 200, r)
        t1 = next(c for c in r['datos']['cuentas'] if c['id'] == tarjeta_id)
        self.assertTrue(t1['corte_incluye_dia'])

        copia = {'formato': 'registroDEgastos', 'version': 1, 'exportado': '2027-01-01T12:00:00Z', 'datos': r['datos']}
        self.pedir('PUT', f'/api/cuentas/{tarjeta_id}', {'corte_incluye_dia': False})
        estado, _, rest = self.pedir('POST', '/api/importar', copia)
        self.assertEqual(estado, 200, rest)
        t2 = next(c for c in rest['datos']['cuentas'] if c['id'] == tarjeta_id)
        self.assertTrue(t2['corte_incluye_dia'])

        # Restaura la tarjeta inicial del servidor compartido de pruebas.
        self.pedir('PUT', f'/api/cuentas/{tarjeta_id}', {'dia_corte': 15, 'dia_pago': 5, 'corte_incluye_dia': False})


if __name__ == '__main__':
    unittest.main()
