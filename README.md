# Registro de gastos

Aplicación de finanzas personales **100 % local y privada** para registrar gastos, ingresos, transferencias, préstamos, gastos compartidos y tarjetas de crédito directamente en tu computador.

No necesita internet, no usa servicios en la nube y **no requiere instalar librerías externas**: funciona únicamente con Python 3 (librería estándar) y un navegador web moderno.

> **Privacidad y datos iniciales:** este repositorio se entrega **sin ningún dato personal**. La primera vez que abres la aplicación se crea automáticamente una base de datos vacía en `datos/gastos.db` con cuentas y categorías base editables.

---

## Características principales

- **Registro rápido (`R`)**: gastos, ingresos, transferencias entre cuentas y movimientos con otras personas (préstamos, encargos, abonos, gastos compartidos y condonaciones).
- **Resumen mensual (`I`)**: total gastado e ingresado en el mes, ahorro, disponible en bancos y efectivo, deudas pendientes, tope de gasto mensual y meta de ahorro.
- **Movimientos (`M`)**: historial filtrable por mes, día, cuenta, categoría, persona o texto de búsqueda, con edición y borrado con opción de deshacer.
- **Personas (`P`)**: control claro de quién te debe, a quién le debes y el historial completo de cada persona.
- **Tarjeta de crédito (`T`)**: seguimiento de deuda total, cupo disponible, fecha de corte y pago, compras a cuotas y ajuste manual con el valor real del extracto.
- **Cierre del día (`C`)**: compara el saldo calculado contra el saldo real de tus cuentas y efectivo para detectar diferencias al instante.
- **Gastos fijos**: accesos rápidos en **Registrar** para llenar en un clic pagos recurrentes (arriendo, internet, suscripciones, etc.).
- **Copias de seguridad y Excel**: respaldo automático diario (se conservan las últimas 30 copias), respaldos manuales y exportación de toda tu información a un archivo `.xlsx`.
- **Apariencia adaptable**: controles de claridad e intensidad desde el menú lateral y atajos de teclado opcionales.

> **Nota sobre los montos:** la aplicación maneja los valores como **números enteros sin decimales** (por ejemplo, `15000` o `15.000`).

---

## Requisitos

1. **Python 3.9 o superior** (incluye `sqlite3` en la librería estándar).
   - Puedes comprobar si ya lo tienes abriendo una terminal y ejecutando:
     - En Windows: `py --version` o `python --version`
     - En macOS / Linux: `python3 --version`
   - Si no está instalado, descárgalo desde [python.org/downloads](https://www.python.org/downloads/). **En Windows**, marca la casilla **"Add python.exe to PATH"** durante la instalación.
2. **Un navegador web moderno**: Chrome, Edge, Brave, Firefox o Safari.

No necesitas `pip install`, Node.js ni bases de datos externas para usar la aplicación.

---

## Cómo ejecutarla en local (paso a paso)

### Paso 1: Descargar el proyecto

**Opción A — Con Git:**

```bash
git clone https://github.com/dubis007/registro-de-gastos.git
cd registro-de-gastos
```

**Opción B — Sin Git (descarga directa):**

1. En la página del repositorio en GitHub, haz clic en el botón verde **Code → Download ZIP**.
2. Descomprime el archivo en la carpeta donde quieras guardar tus datos (por ejemplo, en `Documentos`).

### Paso 2: Iniciar la aplicación

#### En Windows (forma rápida)

- Haz doble clic en `programa\iniciar.bat`.
- Se abrirá una ventana de consola (útil para ver errores si los hay) y el navegador cargará la aplicación automáticamente en `http://127.0.0.1:8740/`.

También puedes iniciarla desde PowerShell o Símbolo del sistema en la carpeta del proyecto:

```powershell
py -3 programa\servidor.py
```

#### En Windows (acceso directo sin ventana negra — opcional)

1. Haz doble clic en `programa\crear_acceso_directo.bat`.
2. El script detecta Python automáticamente, crea **Abrir registro de gastos** en la carpeta del proyecto y te pregunta si también quieres una copia en el Escritorio.
3. A partir de ese momento puedes abrir la app con doble clic en **Abrir registro de gastos** (si usas Chrome, Edge o Brave como navegador predeterminado, se abrirá como una ventana de aplicación independiente).

#### En macOS y Linux

Desde la carpeta raíz del proyecto, ejecuta:

```bash
python3 programa/servidor.py
```

Se iniciará el servidor local en `http://127.0.0.1:8740/` y se abrirá automáticamente en tu navegador. (Si el puerto `8740` está ocupado, buscará el siguiente puerto libre entre `8740` y `8769`.)

---

## Primeros pasos dentro de la aplicación

1. Ve a **Ajustes** (tecla `A`) y personaliza:
   - **Metas del mes**: tope de gasto y meta de ahorro.
   - **Cuentas**: renombra, agrega o archiva cuentas según lo que uses. Si tienes tarjeta de crédito, configura su cupo, día de corte y día de pago.
   - **Categorías y subcategorías**: ajústalas a tus hábitos. *(Las categorías internas como `Otros`, `Regalos` y `Bancos` se pueden renombrar, pero no borrar ni archivar.)*
   - **Gastos fijos**: crea accesos rápidos para tus pagos recurrentes.
2. Ingresa tu **saldo real inicial** desde **Ajustes → Cuentas** o haciendo tu primer **Cierre del día** (`C`).
3. Empieza a registrar tus movimientos desde **Registrar** (`R`).

---

## Cómo cerrar el programa

- Si solo cierras la ventana del navegador o de la app, el servidor local queda esperando en segundo plano.
- Para apagarlo por completo, ve a **Ajustes → Cerrar el programa** (o presiona `Ctrl + C` si lo iniciaste desde una terminal).

---

## Dónde se guardan tus datos y copias de seguridad

Todo queda almacenado localmente en tu computador (estas carpetas están excluidas en `.gitignore`):

| Ruta | Contenido |
| --- | --- |
| `datos/gastos.db` | Base de datos SQLite con toda tu información. **No la borres ni la muevas.** |
| `datos/registro.log` | Registro de eventos y errores del servidor. |
| `datos/servidor.json` | Puerto y proceso del servidor mientras está activo. |
| `respaldos/` | Copias automáticas diarias (`gastos_auto_AAAA-MM-DD.db`, se guardan las últimas 30) y copias manuales. |
| `exportes/` | Archivos Excel (`.xlsx`) generados desde **Ajustes → Exportar todo a Excel**. |

### Cómo restaurar una copia de seguridad

1. Cierra la aplicación por completo desde **Ajustes → Cerrar el programa**.
2. Guarda una copia aparte de tu `datos/gastos.db` actual por precaución.
3. Copia el archivo `.db` que quieras recuperar desde `respaldos/` hacia la carpeta `datos/` y cámbiale el nombre a `gastos.db`.
4. Vuelve a abrir la aplicación.

---

## Estructura del proyecto

```text
registro-de-gastos/
├── programa/
│   ├── servidor.py                 # Servidor HTTP local (solo librería estándar)
│   ├── bd.py                       # Esquema SQLite, validaciones y datos base
│   ├── excel.py                    # Generador de archivos .xlsx sin librerías externas
│   ├── iniciar.bat                 # Arranque rápido en Windows (con consola)
│   ├── crear_acceso_directo.bat    # Crea acceso directo sin consola en Windows
│   ├── icono.ico                   # Icono para Windows
│   ├── web/                        # Interfaz web (HTML, CSS y JS con módulos ES)
│   └── pruebas/                    # Pruebas automatizadas (Python y Node.js)
├── LEEME.txt                       # Guía rápida en texto plano
├── LICENSE                         # Licencia MIT
├── README.md                       # Esta documentación
├── .gitignore                      # Excluye datos personales, respaldos y temporales
│
│   (Generadas localmente al usar la app; no se suben a Git)
├── datos/                          # Base de datos SQLite y logs
├── respaldos/                      # Copias automáticas y manuales
└── exportes/                       # Archivos Excel exportados
```

---

## Solución de problemas

- **En Windows aparece «No se encontró Python 3»:** instala Python 3 desde [python.org/downloads](https://www.python.org/downloads/) y marca **"Add python.exe to PATH"**. Luego reinicia la terminal o vuelve a ejecutar `programa\iniciar.bat`.
- **En macOS / Linux aparece `command not found: python`:** usa `python3 programa/servidor.py`.
- **La aplicación no abre o se cierra sola:** ejecútala desde `programa\iniciar.bat` (Windows) o desde una terminal (`python3 programa/servidor.py`) para ver el error en pantalla, y revisa `datos/registro.log`.
- **Ya había una instancia abierta:** volver a abrir el programa solo abre una ventana apuntando al servidor ya activo. Si necesitas reiniciarlo, apágalo primero desde **Ajustes → Cerrar el programa**.
- **Los botones de «Abrir carpeta» en Ajustes:** están pensados para abrir el Explorador de archivos en Windows; en macOS o Linux puedes abrir directamente las carpetas `respaldos/` y `exportes/`.

---

## Seguridad y privacidad local

- El servidor solo acepta conexiones locales en `127.0.0.1` (nunca se expone a internet ni a tu red local).
- Verifica cabeceras `Host` y `Origin` en cada escritura para bloquear peticiones desde otros sitios web.
- Sirve la interfaz con una política `Content-Security-Policy` restrictiva (`default-src 'self'`).
- Al exportar a Excel, las celdas de texto se escriben como texto literal (`inlineStr`) para evitar ejecución de fórmulas.

---

## Pruebas automatizadas (opcional, para desarrollo)

Las pruebas usan carpetas temporales y no modifican tus datos reales:

```bash
cd programa

# Pruebas del servidor y la base de datos (Python 3)
python -m unittest pruebas.test_api -v
# (en macOS/Linux: python3 -m unittest pruebas.test_api -v)

# Pruebas de la lógica de cálculo (requiere Node.js 18+)
node --test pruebas/logica.test.mjs
```

---

## Licencia

Este proyecto se distribuye bajo la [Licencia MIT](LICENSE).
