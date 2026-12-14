@echo off
rem e-Soop laptop reset: uninstall (asks for admin password)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\Uninstall.ps1"
