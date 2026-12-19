@echo off
rem Abre el Registro de gastos con una ventana de consola, para ver los errores si los hay.
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  py -3 servidor.py
) else (
  python servidor.py
)
if errorlevel 1 (
  echo.
  echo El programa se cerro con un error. Los detalles quedan en datos\registro.log
  pause
)
