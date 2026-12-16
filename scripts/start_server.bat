@echo off
setlocal enabledelayedexpansion

REM ===========================================================================
REM DLA MilSpec Finder & Lessons Learned — Team Auto-Baseline Server
REM Double-click to serve the site so every user and Incognito session
REM automatically loads saved lessons and saves any linked folder into data\.
REM ===========================================================================

for %%I in ("%~dp0..") do set "REPO_ROOT=%%~fI"
set "SERVER_SCRIPT=%REPO_ROOT%\scripts\lessons-server.mjs"
set "PORT=8080"
if not "%~1"=="" set "PORT=%~1"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo ERROR: Node.js 18+ was not found on PATH.
  echo Install Node.js LTS from https://nodejs.org/ and run this launcher again.
  pause
  exit /b 1
)

echo.
echo [DLA MilSpec ^& Lessons Learned Auto-Baseline Server]
echo   Repository : %REPO_ROOT%
echo   Data Dir   : %REPO_ROOT%\data
echo   Local URL  : http://localhost:%PORT%/lessons-learned.html
echo   Team URL   : http://%COMPUTERNAME%:%PORT%/lessons-learned.html
echo.
node "%SERVER_SCRIPT%" --host 0.0.0.0 --port "%PORT%"

if errorlevel 1 (
  echo.
  echo Server stopped with an error. Check if port %PORT% is already in use.
  pause
  exit /b 1
)
