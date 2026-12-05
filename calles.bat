@echo off
REM Descarga las calles de OpenStreetMap (con sentido de transito) de cada estacion para el visor 3D
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo Primero ejecuta instalar.bat & pause & exit /b 1)
.venv\Scripts\python herramientas\descargar_calles.py %*
pause
