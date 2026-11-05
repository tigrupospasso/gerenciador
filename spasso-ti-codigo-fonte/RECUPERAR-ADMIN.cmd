@echo off
cd /d "%~dp0"
echo Este comando ativa o administrador com o email e senha definidos no .env.
echo As sessoes antigas dessa conta serao encerradas.
set /p "confirmacao=Digite RECUPERAR para confirmar: "
if not "%confirmacao%"=="RECUPERAR" exit /b 0
docker compose up --build -d app
if errorlevel 1 goto falhou
docker compose exec app node server/reset-admin.mjs
if errorlevel 1 goto falhou
echo Recuperacao concluida. Abra http://localhost:3000.
pause
exit /b 0
:falhou
echo Nao foi possivel recuperar. Confira as mensagens acima.
pause
exit /b 1
