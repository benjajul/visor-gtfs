@echo off
REM Procesa las tablas de viajes bip! (DTPM) y genera web\data\bip (solo agregados)
REM Uso: bip.bat "C:\ruta\Viajes_2026-04\Tabla de Viajes" "C:\ruta\Zonas777_V07_04_2014.shp"
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo Primero ejecuta instalar.bat & pause & exit /b 1)
.venv\Scripts\python -m pip install -q -r requirements.txt
set VIAJES=%~1
set ZONAS=%~2
if "%VIAJES%"=="" set VIAJES=%USERPROFILE%\OneDrive\Documents\transacciones-bip\Viajes_2026-04\Tabla de Viajes
if "%ZONAS%"=="" set ZONAS=%USERPROFILE%\OneDrive\Documents\transacciones-bip\Zona777_ADATRAP\Zonas777-04-04-2014\Shape\Zonas777_V07_04_2014.shp
.venv\Scripts\python -m pipeline.bip --viajes "%VIAJES%" --zonas "%ZONAS%"
pause
