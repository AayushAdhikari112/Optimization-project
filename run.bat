@echo off
title Launching OptiCore
set ELECTRON_RUN_AS_NODE=
start "" /d "%~dp0ui\release\OptiCore-win32-x64" "%~dp0ui\release\OptiCore-win32-x64\OptiCore.exe"
