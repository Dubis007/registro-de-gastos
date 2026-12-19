@echo off
setlocal
chcp 65001 >nul

rem Crea un acceso directo para abrir el Registro de gastos sin ventana de consola.

set "REG_PROG=%~dp0"
set "REG_ROOT=%~dp0.."

set "REG_EXE="
set "REG_ARGS="

for /f "delims=" %%I in ('where pyw 2^>nul') do (
  if not defined REG_EXE (
    set "REG_EXE=%%I"
    set "REG_ARGS=-3"
  )
)

if not defined REG_EXE (
  for /f "delims=" %%I in ('where pythonw 2^>nul') do (
    if not defined REG_EXE (
      set "REG_EXE=%%I"
    )
  )
)

if not defined REG_EXE (
  echo.
  echo No se encontro Python 3 ^(pyw ni pythonw^) en este equipo.
  echo Instale Python 3 desde https://www.python.org/downloads/
  echo Asegurese de marcar la opcion "Add python.exe to PATH" durante la instalacion.
  echo.
  pause
  exit /b 1
)

set "REG_DESKTOP=0"
choice /c SN /n /m "Desea crear tambien una copia del acceso directo en el Escritorio? [S/N]: "
if errorlevel 2 (
  set "REG_DESKTOP=0"
) else (
  set "REG_DESKTOP=1"
)

powershell -NoProfile -ExecutionPolicy Bypass -Command "$prog = [IO.Path]::GetFullPath($env:REG_PROG).TrimEnd('\'); $root = [IO.Path]::GetFullPath($env:REG_ROOT).TrimEnd('\'); $exe = $env:REG_EXE; $servidor = Join-Path $prog 'servidor.py'; $icono = Join-Path $prog 'icono.ico'; $argStr = if ($env:REG_ARGS) { $env:REG_ARGS + ' \"' + $servidor + '\"' } else { '\"' + $servidor + '\"' }; $ws = New-Object -ComObject WScript.Shell; $destinos = @((Join-Path $root 'Abrir registro de gastos.lnk')); if ($env:REG_DESKTOP -eq '1') { $destinos += (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Abrir registro de gastos.lnk') }; foreach ($dest in $destinos) { $sc = $ws.CreateShortcut($dest); $sc.TargetPath = $exe; $sc.Arguments = $argStr; $sc.WorkingDirectory = $prog; if (Test-Path $icono) { $sc.IconLocation = $icono + ',0' }; $sc.Description = 'Abrir Registro de gastos'; $sc.Save(); Write-Host ('Acceso directo creado en: ' + $dest) }"

if errorlevel 1 (
  echo.
  echo No se pudo crear el acceso directo. Puede usar programa\iniciar.bat mientras tanto.
  echo.
  pause
  exit /b 1
)

echo.
echo Listo. Haga doble clic en "Abrir registro de gastos" para iniciar el programa.
echo.
pause
