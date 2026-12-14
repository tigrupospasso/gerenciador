@echo off
cd /d "%~dp0"
docker compose stop
if errorlevel 1 (
  echo Nao foi possivel parar. Confira se o Docker Desktop esta aberto.
  pause
  exit /b 1
)
echo.
echo Os dados do inventario foram preservados.
pause
