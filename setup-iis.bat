@echo off
cd /d "%~dp0"
echo ====================================================
echo   Setup IIS - TeamWork Tracker (Port 8085)
echo ====================================================
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0setup-iis.ps1"
echo.
pause
