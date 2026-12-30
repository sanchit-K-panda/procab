@echo off
setlocal
cd /d "%~dp0"
start "" ".\node_modules\.bin\electron.cmd" "apps\desktop\dist-electron\main.cjs"
