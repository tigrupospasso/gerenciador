@echo off
setlocal
set "SPASSO_SETUP_EXE=%~dp0SpassoTI.Agent.exe"
if not exist "%SPASSO_SETUP_EXE%" (
 echo Extraia todo o pacote antes de continuar.
 pause
 exit /b 1
)
powershell.exe -NoProfile -Command "Start-Process -FilePath $env:SPASSO_SETUP_EXE -ArgumentList '--setup' -Verb RunAs"
