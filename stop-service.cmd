@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-service.ps1" %*
set "service_exit_code=%errorlevel%"
if not "%service_exit_code%"=="0" pause
exit /b %service_exit_code%
