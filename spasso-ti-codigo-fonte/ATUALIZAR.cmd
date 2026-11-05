@echo off
cd /d "%~dp0"
echo Spasso TI - atualizando o painel...
docker compose up --build -d app
if errorlevel 1 (
  echo Nao foi possivel atualizar. Abra o Docker Desktop e tente novamente.
  pause
  exit /b 1
)
echo.
echo Painel atualizado. Abra http://localhost:3000 e pressione Ctrl+F5.
echo Seu inventario e suas configuracoes foram preservados.
pause
