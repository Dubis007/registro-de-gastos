"""Servidor local del Registro de gastos.

Lo abre el acceso directo "Abrir registro de gastos" con pythonw (sin ventana negra).
Si el programa ya está abierto, solo vuelve a mostrar la ventana.

Opciones para pruebas:
    python servidor.py --raiz <carpeta> --puerto 8790 --prueba
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import logging
import logging.handlers
import os
import re
import socket
import socketserver
import subprocess
import sys
import threading
import time
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

PROGRAMA = Path(__file__).resolve().parent
if str(PROGRAMA) not in sys.path:
    sys.path.insert(0, str(PROGRAMA))

import bd  # noqa: E402
import excel  # noqa: E402

APP = 'registroDEgastos'
VERSION = '1.0'
RAIZ = PROGRAMA.parent
WEB = PROGRAMA / 'web'


def _huella_codigo():
    h = hashlib.sha256()
    for nombre in ('servidor.py', 'bd.py', 'excel.py'):
        ruta = PROGRAMA / nombre
        if ruta.is_file():
            h.update(ruta.read_bytes())
    return h.hexdigest()[:16]


HUELLA = _huella_codigo()
PUERTO = 8740
LIMITE = 1 << 20
LIMITE_EXPORTAR = 16 << 20
ENTIDADES = ('tipos_cuenta', 'cuentas', 'categorias', 'subcategorias', 'personas', 'fijos')
ESTATICOS = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.png': 'image/png',
    '.woff2': 'font/woff2',
    '.webmanifest': 'application/manifest+json; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
}
CSP = ("default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; "
       "connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; "
       "form-action 'self'; frame-ancestors 'none'")
_EXPORTE = re.compile(r'^registro_[0-9_-]+\.xlsx$')

log = logging.getLogger('registro')


class Aplicacion:
    def __init__(self, raiz: Path, prueba=False):
        self.raiz = raiz
        self.datos_dir = raiz / 'datos'
        self.respaldos = raiz / 'respaldos'
        self.exportes = raiz / 'exportes'
        self.prueba = prueba
        self.base = bd.Base(self.datos_dir / 'gastos.db')
        self._ultimo_respaldo = None
        self._lock = threading.Lock()

    def respaldo_diario(self):
        hoy = dt.date.today().isoformat()
        with self._lock:
            if self._ultimo_respaldo != hoy:
                self.base.respaldo_automatico(self.respaldos, hoy)
                self._ultimo_respaldo = hoy

    def respaldo_manual(self):
        nombre = f'gastos_manual_{dt.datetime.now():%Y-%m-%d_%H%M%S}.db'
        self.base.respaldar(self.respaldos, nombre)
        return nombre

    def exportar(self, cuerpo):
        if not isinstance(cuerpo, dict):
            raise bd.ErrorDatos('Los datos para exportar no son válidos.')
        try:
            contenido = excel.crear_xlsx(cuerpo.get('hojas'))
        except ValueError as e:
            raise bd.ErrorDatos(str(e)) from None
        self.exportes.mkdir(parents=True, exist_ok=True)
        nombre = f'registro_{dt.datetime.now():%Y-%m-%d_%H%M%S}.xlsx'
        (self.exportes / nombre).write_bytes(contenido)
        return nombre

    def abrir(self, cuerpo):
        """Abre en Windows una carpeta del programa o un archivo exportado."""
        if not isinstance(cuerpo, dict):
            raise bd.ErrorDatos('Petición no válida.')
        que = cuerpo.get('que')
        if que == 'respaldos':
            ruta = self.respaldos
        elif que == 'exportes':
            ruta = self.exportes
        elif que == 'exporte':
            nombre = cuerpo.get('archivo')
            if not isinstance(nombre, str) or not _EXPORTE.match(nombre):
                raise bd.ErrorDatos('Archivo no válido.')
            ruta = self.exportes / nombre
        else:
            raise bd.ErrorDatos('Petición no válida.')
        if not ruta.exists():
            if que == 'exporte':
                raise bd.ErrorDatos('El archivo ya no existe.', estado=404)
            ruta.mkdir(parents=True, exist_ok=True)
        if not self.prueba and hasattr(os, 'startfile'):
            os.startfile(str(ruta))  # noqa: S606 (ruta fija del programa)


class Servidor(ThreadingHTTPServer):
    allow_reuse_address = False  # en Windows permitiría que dos programas usen el mismo puerto
    daemon_threads = True

    def server_bind(self):
        if hasattr(socket, 'SO_EXCLUSIVEADDRUSE'):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        # No se llama a HTTPServer.server_bind: busca el nombre del equipo y puede tardar segundos.
        socketserver.TCPServer.server_bind(self)
        self.server_name = '127.0.0.1'
        self.server_port = self.server_address[1]


class Manejador(BaseHTTPRequestHandler):
    server_version = 'RegistroDeGastos/' + VERSION
    sys_version = ''
    protocol_version = 'HTTP/1.1'

    def log_message(self, formato, *args):  # pythonw no tiene consola
        pass

    def log_error(self, formato, *args):
        log.warning('%s', formato % args)

    def do_GET(self):
        self._atender('GET')

    def do_POST(self):
        self._atender('POST')

    def do_PUT(self):
        self._atender('PUT')

    def do_DELETE(self):
        self._atender('DELETE')

    # -------------------------------------------------------------- respuesta

    def _responder(self, estado, cuerpo: bytes, tipo, extra=None):
        self.send_response(estado)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(cuerpo)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'no-referrer')
        self.send_header('Cross-Origin-Opener-Policy', 'same-origin')
        self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        if estado >= 400:
            self.close_connection = True
            self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(cuerpo)

    def _json(self, estado, datos):
        cuerpo = json.dumps(datos, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
        self._responder(estado, cuerpo, 'application/json; charset=utf-8', {'Cache-Control': 'no-store'})

    def _error(self, estado, mensaje, campo=None):
        self._json(estado, {'error': mensaje, 'campo': campo})

    # ------------------------------------------------------------- seguridad

    def _puerto(self):
        return self.server.server_address[1]

    def _host_valido(self):
        p = self._puerto()
        return self.headers.get('Host', '') in (f'127.0.0.1:{p}', f'localhost:{p}')

    def _origen_valido(self):
        p = self._puerto()
        return self.headers.get('Origin') in (f'http://127.0.0.1:{p}', f'http://localhost:{p}')

    def _cuerpo(self, limite):
        if self.headers.get('Transfer-Encoding'):
            raise bd.ErrorDatos('Petición no válida.', estado=411)
        largo = self.headers.get('Content-Length', '0').strip() or '0'
        if not largo.isdigit():
            raise bd.ErrorDatos('Petición no válida.')
        largo = int(largo)
        if largo > limite:
            raise bd.ErrorDatos('Los datos enviados son demasiado grandes.', estado=413)
        if largo == 0:
            return None
        tipo = self.headers.get('Content-Type', '').split(';')[0].strip().lower()
        if tipo != 'application/json':
            raise bd.ErrorDatos('Los datos deben enviarse como JSON.', estado=415)
        crudo = self.rfile.read(largo)
        try:
            return json.loads(crudo.decode('utf-8'))
        except (UnicodeDecodeError, ValueError):
            raise bd.ErrorDatos('Los datos enviados no son JSON válido.') from None

    # --------------------------------------------------------------- atención

    def _atender(self, metodo):
        try:
            if not self._host_valido():
                return self._error(403, 'Acceso no permitido.')
            ruta = unquote(urlsplit(self.path).path)
            if ruta.startswith('/api/'):
                if metodo != 'GET' and not self._origen_valido():
                    return self._error(403, 'Acceso no permitido.')
                return self._api(metodo, [p for p in ruta[5:].split('/') if p])
            if metodo != 'GET':
                return self._error(405, 'Método no permitido.')
            return self._estatico(ruta)
        except bd.ErrorDatos as e:
            self._error(e.estado, e.mensaje, e.campo)
        except (ConnectionError, TimeoutError):
            self.close_connection = True
        except Exception:
            log.exception('Error atendiendo %s %s', metodo, self.path)
            try:
                self._error(500, 'Ocurrió un error inesperado. Los detalles quedaron en datos\\registro.log.')
            except OSError:
                self.close_connection = True

    def _estatico(self, ruta):
        if ruta in ('', '/'):
            ruta = '/index.html'
        if '\x00' in ruta or '\\' in ruta or ':' in ruta:
            return self._error(404, 'No encontrado.')
        try:
            destino = (WEB / ruta.lstrip('/')).resolve()
        except (OSError, ValueError):
            return self._error(404, 'No encontrado.')
        tipo = ESTATICOS.get(destino.suffix.lower())
        if WEB not in destino.parents or not tipo or not destino.is_file():
            return self._error(404, 'No encontrado.')
        extra = {'Cache-Control': 'no-cache'}
        if destino.suffix.lower() == '.html':
            extra['Content-Security-Policy'] = CSP
        self._responder(200, destino.read_bytes(), tipo, extra)

    def _id(self, texto):
        if not texto.isdigit() or len(texto) > 12:
            raise bd.ErrorDatos('No encontrado.', estado=404)
        return int(texto)

    def _api(self, metodo, partes):
        app = self.server.app
        base = app.base
        if metodo == 'GET':
            if partes == ['ping']:
                return self._json(200, {'app': APP, 'version': VERSION, 'huella': HUELLA})
            if partes == ['datos']:
                return self._json(200, base.datos())
            return self._error(404, 'No encontrado.')

        cuerpo = self._cuerpo(LIMITE_EXPORTAR if partes in (['exportar'], ['importar']) else LIMITE)
        n = len(partes)
        recurso = partes[0] if partes else ''
        respuesta = {'ok': True}

        if recurso == 'apagar' and n == 1 and metodo == 'POST':
            self._json(200, respuesta)
            threading.Thread(target=self.server.shutdown, daemon=True).start()
            return None
        if recurso == 'respaldo' and n == 1 and metodo == 'POST':
            respuesta['archivo'] = app.respaldo_manual()
            return self._json(200, respuesta)
        if recurso == 'exportar' and n == 1 and metodo == 'POST':
            respuesta['archivo'] = app.exportar(cuerpo)
            return self._json(200, respuesta)
        if recurso == 'abrir' and n == 1 and metodo == 'POST':
            app.abrir(cuerpo)
            return self._json(200, respuesta)

        app.respaldo_diario()  # copia del día anterior antes del primer cambio del día
        if recurso == 'movimientos':
            if n == 1 and metodo == 'POST':
                respuesta['id'] = base.crear_movimiento(cuerpo)
            elif n == 2 and metodo == 'PUT':
                respuesta['id'] = base.actualizar_movimiento(self._id(partes[1]), cuerpo)
            elif n == 2 and metodo == 'DELETE':
                respuesta['id'] = base.borrar_movimiento(self._id(partes[1]))
            else:
                return self._error(405, 'Método no permitido.')
        elif recurso in ENTIDADES:
            if n == 1 and metodo == 'POST':
                respuesta['id'] = base.crear(recurso, cuerpo)
            elif n == 2 and metodo == 'PUT':
                respuesta['id'] = base.actualizar(recurso, self._id(partes[1]), cuerpo)
            elif n == 2 and metodo == 'DELETE':
                respuesta['id'] = base.borrar(recurso, self._id(partes[1]))
            else:
                return self._error(405, 'Método no permitido.')
        elif recurso in ('cierres', 'extractos'):
            guardar = base.guardar_cierre if recurso == 'cierres' else base.guardar_extracto
            borrar = base.borrar_cierre if recurso == 'cierres' else base.borrar_extracto
            if n == 1 and metodo == 'PUT':
                respuesta['id'] = guardar(cuerpo)
            elif n == 2 and metodo == 'DELETE':
                respuesta['id'] = borrar(self._id(partes[1]))
            else:
                return self._error(405, 'Método no permitido.')
        elif recurso == 'config' and n == 1 and metodo == 'PUT':
            base.guardar_config(cuerpo)
        elif recurso == 'importar' and n == 1 and metodo == 'POST':
            nombre = f'gastos_antes_importar_{dt.datetime.now():%Y-%m-%d_%H%M%S}.db'
            app.base.respaldar(app.respaldos, nombre)
            base.importar(cuerpo)
            respuesta['respaldo_previo'] = nombre
        elif recurso == 'lote' and n == 1 and metodo == 'POST':
            if not isinstance(cuerpo, dict):
                raise bd.ErrorDatos('La lista de operaciones no es válida.')
            respuesta['ids'] = base.lote(cuerpo.get('operaciones'))
        else:
            return self._error(404, 'No encontrado.')
        log.info('%s /api/%s', metodo, '/'.join(partes))
        respuesta['datos'] = base.datos()
        return self._json(200, respuesta)


# ------------------------------------------------------------------ arranque

def configurar_registro(carpeta: Path):
    carpeta.mkdir(parents=True, exist_ok=True)
    manejador = logging.handlers.RotatingFileHandler(
        carpeta / 'registro.log', maxBytes=1_000_000, backupCount=2, encoding='utf-8')
    manejador.setFormatter(logging.Formatter('%(asctime)s %(levelname)s %(message)s'))
    log.addHandler(manejador)
    log.setLevel(logging.INFO)
    if sys.stdout is None:  # pythonw
        sys.stdout = open(os.devnull, 'w', encoding='utf-8')  # noqa: SIM115
    if sys.stderr is None:
        sys.stderr = open(os.devnull, 'w', encoding='utf-8')  # noqa: SIM115

    def sin_capturar(tipo, valor, traza):
        log.critical('Error no controlado', exc_info=(tipo, valor, traza))
    sys.excepthook = sin_capturar


def instancia_activa(info: Path):
    """Si ya hay un servidor de este programa corriendo con la misma versión de código, devuelve su puerto.
    Si el código en disco cambió, cierra la instancia anterior para arrancar la nueva."""
    try:
        puerto = int(json.loads(info.read_text(encoding='utf-8'))['puerto'])
    except (OSError, ValueError, KeyError, TypeError):
        return None
    abridor = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with abridor.open(f'http://127.0.0.1:{puerto}/api/ping', timeout=2) as r:
            ping = json.load(r)
    except (OSError, ValueError):
        return None
    if ping.get('app') != APP:
        return None
    if ping.get('huella') == HUELLA:
        return puerto
    # El código del servidor cambió desde que arrancó la instancia previa: apagarla limpiamente.
    log.info('Reiniciando servidor desactualizado en el puerto %s', puerto)
    req = urllib.request.Request(
        f'http://127.0.0.1:{puerto}/api/apagar',
        data=b'{}',
        method='POST',
        headers={
            'Content-Type': 'application/json',
            'Origin': f'http://127.0.0.1:{puerto}',
        },
    )
    try:
        with abridor.open(req, timeout=3):
            pass
    except OSError:
        pass
    limite = time.monotonic() + 5
    while time.monotonic() < limite:
        try:
            with abridor.open(f'http://127.0.0.1:{puerto}/api/ping', timeout=0.5):
                time.sleep(0.1)
        except OSError:
            break
    return None


def crear_servidor(puerto_inicial):
    ultimo = None
    for puerto in range(puerto_inicial, puerto_inicial + 30):
        try:
            return Servidor(('127.0.0.1', puerto), Manejador)
        except OSError as e:
            ultimo = e
    raise SystemExit(f'No se encontró un puerto libre: {ultimo}')


def navegador_predeterminado():
    """Ruta del navegador predeterminado si es Chrome, Edge o Brave (admiten ventana de aplicación)."""
    if sys.platform != 'win32':
        return None
    try:
        import winreg
        clave = r'Software\Microsoft\Windows\Shell\Associations\UrlAssociations\http\UserChoice'
        with winreg.OpenKey(winreg.HKEY_CURRENT_USER, clave) as k:
            progid = winreg.QueryValueEx(k, 'ProgId')[0]
        if not progid.startswith(('Chrome', 'MSEdge', 'Brave')):
            return None
        with winreg.OpenKey(winreg.HKEY_CLASSES_ROOT, progid + r'\shell\open\command') as k:
            comando = winreg.QueryValueEx(k, '')[0]
    except OSError:
        return None
    m = re.match(r'\s*"([^"]+?\.exe)"', comando) or re.match(r'\s*(\S+?\.exe)', comando)
    if m and Path(m.group(1)).is_file():
        return m.group(1)
    return None


def abrir_ventana(url):
    exe = navegador_predeterminado()
    if exe:
        try:
            banderas = getattr(subprocess, 'DETACHED_PROCESS', 0) | getattr(subprocess, 'CREATE_NEW_PROCESS_GROUP', 0)
            subprocess.Popen([exe, f'--app={url}', '--window-size=1360,900'],  # noqa: S603
                             close_fds=True, creationflags=banderas)
            return
        except OSError:
            log.warning('No se pudo abrir %s; se usa el navegador por defecto.', exe)
    webbrowser.open(url)


def main(argv=None):
    p = argparse.ArgumentParser(description='Registro de gastos')
    p.add_argument('--raiz', help='carpeta con datos/, respaldos/ y exportes/')
    p.add_argument('--puerto', type=int, default=PUERTO)
    p.add_argument('--prueba', action='store_true', help='no abre ventanas ni carpetas')
    args = p.parse_args(argv)

    raiz = Path(args.raiz).resolve() if args.raiz else RAIZ
    configurar_registro(raiz / 'datos')
    info = raiz / 'datos' / 'servidor.json'

    puerto = instancia_activa(info)
    if puerto:
        if not args.prueba:
            abrir_ventana(f'http://127.0.0.1:{puerto}/')
        return

    app = Aplicacion(raiz, prueba=args.prueba)
    app.respaldo_diario()
    servidor = crear_servidor(args.puerto)
    servidor.app = app
    puerto = servidor.server_address[1]
    info.write_text(json.dumps({'puerto': puerto, 'pid': os.getpid()}), encoding='utf-8')
    log.info('Programa abierto en el puerto %s', puerto)
    if not args.prueba:
        abrir_ventana(f'http://127.0.0.1:{puerto}/')
    try:
        servidor.serve_forever(poll_interval=0.5)
    except KeyboardInterrupt:
        pass
    finally:
        servidor.server_close()
        app.base.cerrar()
        try:
            if json.loads(info.read_text(encoding='utf-8')).get('pid') == os.getpid():
                info.unlink()
        except (OSError, ValueError):
            pass
        log.info('Programa cerrado')


if __name__ == '__main__':
    main()
