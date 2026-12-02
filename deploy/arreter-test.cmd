@echo off
rem Arrete AUBE NOUVELLE ARCHIVES (double-cliquer). Les donnees sont conservees.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0arreter-test.ps1"
pause
