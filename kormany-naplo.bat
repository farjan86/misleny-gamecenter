@echo off
chcp 65001 >nul
title TANK MISLENY - kormány-jelentések
cd /d "%~dp0"

rem A játékosok kormány-ellenőrzésének jelentései a felhős gépről (logs\kormany-felho.txt).
node scripts\kormany-naplo.mjs
echo.
pause
