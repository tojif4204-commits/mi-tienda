@echo off
title Mi Tienda - Iniciar
cd /d "%~dp0"

where py >nul 2>nul
if %errorlevel%==0 goto usar_py

where python >nul 2>nul
if %errorlevel%==0 goto usar_python

where npx >nul 2>nul
if %errorlevel%==0 goto usar_node

echo.
echo No se encontro Python ni Node.js en el equipo.
echo Instala Python (https://www.python.org/downloads/) o Node.js (https://nodejs.org/),
echo y vuelve a ejecutar este archivo.
echo.
pause
exit /b 1

:usar_python
start "Mi Tienda - Servidor" cmd /c python -m http.server 8000
goto abrir

:usar_py
start "Mi Tienda - Servidor" cmd /c py -m http.server 8000
goto abrir

:usar_node
start "Mi Tienda - Servidor" cmd /c npx --yes serve -l 8000 .
timeout /t 8 >nul
goto abrir

:abrir
timeout /t 2 >nul
start "" http://localhost:8000/index.html
echo.
echo Mi Tienda abierta en http://localhost:8000/index.html
echo Para detener el servidor, cierra la ventana "Mi Tienda - Servidor".
echo.
pause
