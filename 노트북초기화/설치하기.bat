@echo off
rem e-Soop laptop reset: install (asks for admin password)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0files\Install.ps1"
