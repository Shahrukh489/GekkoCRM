@echo off
rem Started by the Windows scheduled task "GekkoCRM Sheet Sync". Keeps the current log and one older one.
setlocal
set "LOGDIR=%LOCALAPPDATA%\GekkoCRM"
set "LOG=%LOGDIR%\sheet-sync.log"
if not exist "%LOGDIR%" mkdir "%LOGDIR%"
if exist "%LOG%" for %%F in ("%LOG%") do if %%~zF GTR 1000000 move /y "%LOG%" "%LOG%.old" >nul
cd /d "%~dp0.."
node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts\sync-google-sheets.mjs >> "%LOG%" 2>&1
