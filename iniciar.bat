@echo off
REM Abre el visor en http://localhost:8000 usando el entorno .venv
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe (echo Primero ejecuta instalar.bat & pause & exit /b 1)
.venv\Scripts\python serve.py %*
