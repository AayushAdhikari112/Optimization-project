@echo off
title OptiCore Web Server
cd /d "%~dp0\ui"
echo Starting OptiCore Web Server on http://localhost:4317...
node web-server.mjs
pause


