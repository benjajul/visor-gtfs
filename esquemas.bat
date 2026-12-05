@echo off
REM Descarga los esquemas de estacion de metro.cl y los convierte a imagenes para el visor
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo Primero ejecuta instalar.bat & pause & exit /b 1)
.venv\Scripts\python herramientas\descargar_esquemas.py --todas
.venv\Scripts\python herramientas\preparar_esquemas.py
pause
