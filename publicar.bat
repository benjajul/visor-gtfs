@echo off
REM Copia el flujo de publicacion de GitHub Pages a .github\workflows (solo una vez)
cd /d "%~dp0"
if not exist .github\workflows mkdir .github\workflows
copy /Y herramientas\github-pages.yml .github\workflows\pages.yml
echo Listo: .github\workflows\pages.yml
pause
