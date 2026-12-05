@echo off
REM Crea el entorno virtual .venv e instala las dependencias (no toca el Python base)
cd /d "%~dp0"
if not exist .venv (
  echo Creando entorno virtual .venv ...
  python -m venv .venv || (echo No se encontro Python. Instalalo desde python.org y marca "Add to PATH". & pause & exit /b 1)
)
.venv\Scripts\python -m pip install --upgrade pip
.venv\Scripts\python -m pip install -r requirements.txt
echo.
echo Listo. Ejecuta iniciar.bat para abrir el visor.
pause
