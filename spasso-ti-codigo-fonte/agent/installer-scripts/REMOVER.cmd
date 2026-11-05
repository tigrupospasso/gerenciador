@echo off
setlocal
set "SPASSO_SETUP_EXE=%~dp0SpassoTI.Agent.exe"
if not exist "%SPASSO_SETUP_EXE%" (
 echo Execute este arquivo junto de SpassoTI.Agent.exe.
 pause
 exit /b 1
)
powershell.exe -NoProfile -Command "Start-Process -FilePath $env:SPASSO_SETUP_EXE -ArgumentList '--uninstall-service' -Verb RunAs"
