@echo off
cd /d "%~dp0"
if not exist "agent\publish\SpassoTI.Agent.exe" (
  echo O executavel nao esta nesta copia. Use o pacote completo do Spasso TI.
  pause
  exit /b 1
)
start "Spasso TI - Agente" "agent\publish\SpassoTI.Agent.exe"
