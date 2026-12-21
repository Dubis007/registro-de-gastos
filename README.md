# Registro de gastos

Aplicación de finanzas personales **100 % local y privada** para registrar gastos, ingresos, transferencias, préstamos, gastos compartidos y tarjetas de crédito directamente en tu **computador o celular (Android e iPhone)**.

No necesita internet, no usa servicios en la nube y **no requiere instalar librerías externas**: funciona en PC con Python 3 (librería estándar) y en celulares como aplicación web instalable (**PWA**) usando almacenamiento local del dispositivo (`IndexedDB`).

> **Privacidad y datos iniciales:** este repositorio se entrega **sin ningún dato personal**. La primera vez que abres la aplicación se crea automáticamente una base vacía en tu equipo o teléfono con cuentas y categorías base editables.

---

## Características principales

- **Registro rápido (`R`)**: gastos, ingresos, transferencias entre cuentas y movimientos con otras personas (préstamos, encargos, abonos, gastos compartidos y condonaciones).
- **Resumen mensual (`I`)**: total gastado e ingresado en el mes, ahorro, disponible en bancos y efectivo, deudas pendientes, tope de gasto mensual y meta de ahorro.
- **Movimientos (`M`)**: historial filtrable por mes, día, cuenta, categoría, persona o texto de búsqueda, con edición y borrado con opción de deshacer.
- **Personas (`P`)**: control claro de quién te debe, a quién le debes y el historial completo de cada persona.
- **Tarjeta de crédito (`T`)**: seguimiento de deuda total, cupo disponible, fecha de corte y pago, compras a cuotas y ajuste manual con el valor real del extracto.
- **Cierre del día (`C`)**: compara el saldo calculado contra el saldo real de tus cuentas y efectivo para detectar diferencias al instante.
- **Gastos fijos**: accesos rápidos en **Registrar** para llenar en un clic pagos recurrentes (arriendo, internet, suscripciones, etc.).
- **Copias de seguridad y Excel**:
  - **En computador (SQLite)**: respaldo automático diario (últimos 30 días), copias `.db`, copias portables `.json` y exportación a Excel `.xlsx`.
  - **En celular / navegador (PWA)**: funcionamiento sin internet, descarga directa de Excel `.xlsx` y descarga/restauración de copias portables `.json` (compatibles también con la versión de PC).
- **Apariencia adaptable**: controles de claridad e intensidad desde el menú lateral.

> **Nota sobre los montos:** la aplicación maneja los valores como **números enteros sin decimales** (por ejemplo, `15000` o `15.000`).

---

## Opción 1: Usar en celular (Android e iPhone — PWA)

La forma más sencilla para que cualquier persona la use en su teléfono (sin archivos `.apk` ni tiendas de aplicaciones) es abrir el enlace publicado con **GitHub Pages**:

`https://dubis007.github.io/registro-de-gastos/`

*(Para activar ese enlace por primera vez en el repositorio de GitHub, ve a **Settings → Pages → Build and deployment → Source** y selecciona **GitHub Actions**).*

### Instalar en Android (Chrome / Edge / Brave)

1. Abre el enlace en **Chrome** (o Edge/Brave).
2. Toca el menú de los tres puntos (**⋮**) y elige **Instalar aplicación** o **Agregar a pantalla de inicio**.
3. Quedará instalada con su propio icono, en pantalla completa y funcionará **incluso sin internet**.

### Instalar en iPhone / iPad (Safari)

1. Abre el enlace en **Safari**.
2. Toca el botón **Compartir** (cuadro con flecha hacia arriba).
3. Baja y elige **Agregar a inicio** (*Add to Home Screen*) → **Agregar**.
4. Ábrela desde el nuevo icono en tu pantalla de inicio; los datos quedan guardados en tu dispositivo y funciona sin conexión.

> **Importante en celulares:** como los datos viven dentro del teléfono sin usar la nube, te recomendamos ir a **Ajustes → Copias de seguridad y Excel → Descargar copia (`.json`)** de vez en cuando (y antes de cambiar de celular o borrar datos del navegador). Puedes restaurar esa misma copia `.json` en cualquier teléfono o computador.

---

## Opción 2: Usar en computador (PC — paso a paso)

### Requisitos

1. **Python 3.9 o superior** (incluye `sqlite3` en la librería estándar).
   - Comprueba si lo tienes en una terminal:
     - Windows: `py --version` o `python --version`
     - macOS / Linux: `python3 --version`
   - Si no está instalado, descárgalo desde [python.org/downloads](https://www.python.org/downloads/). **En Windows**, marca la casilla **"Add python.exe to PATH"** durante la instalación.
2. **Un navegador web moderno**: Chrome, Edge, Brave, Firefox o Safari.

No necesitas `pip install`, Node.js ni bases de datos externas para usar la aplicación.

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

1. Ve a **Ajustes** (`A` en PC) y personaliza:
   - **Metas del mes**: tope de gasto y meta de ahorro.
   - **Cuentas**: renombra, agrega o archiva cuentas según lo que uses. Si tienes tarjeta de crédito, configura su cupo, día de corte y día de pago.
   - **Categorías y subcategorías**: ajústalas a tus hábitos. *(Las categorías internas como `Otros`, `Regalos` y `Bancos` se pueden renombrar, pero no borrar ni archivar.)*
   - **Gastos fijos**: crea accesos rápidos para tus pagos recurrentes.
2. Ingresa tu **saldo real inicial** desde **Ajustes → Cuentas** o haciendo tu primer **Cierre del día** (`C`).
3. Empieza a registrar tus movimientos desde **Registrar** (`R`).

---

## Cómo cerrar el programa (en PC)

- Si solo cierras la ventana del navegador o de la app, el servidor local queda esperando en segundo plano.
- Para apagarlo por completo, ve a **Ajustes → Cerrar el programa** (o presiona `Ctrl + C` si lo iniciaste desde una terminal).

---

## Copias de seguridad y migración entre PC y celular

### En computador (`SQLite`)

| Ruta | Contenido |
| --- | --- |
| `datos/gastos.db` | Base de datos SQLite con toda tu información. **No la borres ni la muevas.** |
| `datos/registro.log` | Registro de eventos y errores del servidor. |
| `datos/servidor.json` | Puerto y proceso del servidor mientras está activo. |
| `respaldos/` | Copias automáticas diarias (`gastos_auto_AAAA-MM-DD.db`, se guardan las últimas 30) y copias manuales. |
| `exportes/` | Archivos Excel (`.xlsx`) generados desde **Ajustes → Exportar todo a Excel**. |

Para restaurar una copia `.db` en PC:

1. Cierra la aplicación desde **Ajustes → Cerrar el programa**.
2. Guarda una copia aparte de tu `datos/gastos.db` actual por precaución.
3. Copia el archivo `.db` desde `respaldos/` hacia `datos/` con el nombre `gastos.db`.
4. Vuelve a abrir la aplicación.

### Copias portables `.json` (entre celular y PC)

Desde **Ajustes → Copias de seguridad y Excel**, tanto en celular como en computador tienes:

- **Descargar copia (`.json`)**: guarda todo tu historial, cuentas, categorías, metas y cierres en un único archivo `.json`.
- **Restaurar copia (`.json`)**: carga un archivo `.json` previamente descargado (en PC guarda además una copia de seguridad automática en `respaldos/` antes de reemplazar los datos).

---

## Estructura del proyecto

```text
registro-de-gastos/
├── .github/workflows/pages.yml     # Despliegue automático de la PWA a GitHub Pages
├── programa/
│   ├── servidor.py                 # Servidor HTTP local para PC (solo librería estándar)
│   ├── bd.py                       # Esquema SQLite, validaciones y datos base
│   ├── excel.py                    # Generador de archivos .xlsx en Python
│   ├── iniciar.bat                 # Arranque rápido en Windows (con consola)
│   ├── crear_acceso_directo.bat    # Crea acceso directo sin consola en Windows
│   ├── icono.ico                   # Icono para Windows
│   ├── web/                        # Interfaz web unificada (PC + PWA offline)
│   │   ├── almacen.js              # Base de datos local IndexedDB para navegador/móvil
│   │   ├── xlsx.js                 # Generador de archivos .xlsx en navegador
│   │   ├── sw.js                   # Service Worker para funcionar sin internet
│   │   └── manifest.webmanifest    # Manifiesto de instalación PWA (Android / iOS)
│   └── pruebas/                    # Pruebas automatizadas (Python y Node.js)
├── LEEME.txt                       # Guía rápida en texto plano
├── LICENSE                         # Licencia MIT
├── README.md                       # Esta documentación
└── .gitignore                      # Excluye datos personales, respaldos y temporales
```

---

## Solución de problemas

- **En Windows aparece «No se encontró Python 3»:** instala Python 3 desde [python.org/downloads](https://www.python.org/downloads/) y marca **"Add python.exe to PATH"**. Luego reinicia la terminal o vuelve a ejecutar `programa\iniciar.bat`.
- **En macOS / Linux aparece `command not found: python`:** usa `python3 programa/servidor.py`.
- **La app en PC no abre o se cierra sola:** ejecútala desde `programa\iniciar.bat` (Windows) o desde una terminal (`python3 programa/servidor.py`) para ver el error en pantalla, y revisa `datos/registro.log`.
- **En iPhone no sale «Instalar aplicación»:** en iOS debes abrir el enlace en **Safari** y usar **Compartir → Agregar a inicio**.
- **Los botones de «Abrir carpeta» en Ajustes:** están disponibles en la versión de escritorio; en celular o navegador los archivos Excel y respaldos `.json` se descargan directamente al dispositivo.

---

## Seguridad y privacidad local

- En PC, el servidor solo acepta conexiones locales en `127.0.0.1`, verifica cabeceras `Host` y `Origin` y aplica `Content-Security-Policy` restrictiva (`default-src 'self'`).
- En celular/PWA, toda la información vive exclusivamente en el `IndexedDB` del navegador del usuario; nunca se envía a ningún servidor externo.
- Al exportar a Excel (tanto en Python como en JS), las celdas de texto se escriben como texto literal (`inlineStr`) para evitar ejecución de fórmulas.

---

## Pruebas automatizadas (opcional, para desarrollo)

Las pruebas usan almacenamiento temporal o en memoria y no modifican tus datos reales:

```bash
cd programa

# Pruebas del servidor y la base de datos (Python 3)
python -m unittest pruebas.test_api -v
# (en macOS/Linux: python3 -m unittest pruebas.test_api -v)

# Pruebas de la lógica de cálculo y de la versión PWA/IndexedDB (Node.js 18+)
node --test pruebas/logica.test.mjs pruebas/pwa.test.mjs
```

---

## Licencia

Este proyecto se distribuye bajo la [Licencia MIT](LICENSE).
