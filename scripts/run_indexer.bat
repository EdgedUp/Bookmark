@echo off
setlocal enabledelayedexpansion

REM ===========================================================================
REM Lessons Learned & Presentations Indexer — Windows Launcher
REM Double-click to crawl the network share folder, merge _contributions JSON,
REM extract text (.pptx / .docx / .pdf), and regenerate data\lessons_catalog.js
REM and data\lessons_catalog_ai.json.
REM ===========================================================================

REM Edit these two paths to match your team's Windows network share:
set "SOURCE_DIR=\\fileserver\Engineering\Presentations"
set "BASE_UNC_PATH=\\fileserver\Engineering\Presentations"

REM Resolve repository root cleanly relative to this scripts\ folder
for %%I in ("%~dp0..") do set "REPO_ROOT=%%~fI"
set "INDEXER=%REPO_ROOT%\scripts\lessons_indexer.py"
set "OUTPUT_DIR=%REPO_ROOT%\data"
set "CONTRIB_DIR=%SOURCE_DIR%\_contributions"

echo.
echo [Lessons Learned Indexer]
echo   Source Folder : %SOURCE_DIR%
echo   Base UNC Path : %BASE_UNC_PATH%
echo   Contributions : %CONTRIB_DIR%
echo   Output Folder : %OUTPUT_DIR%
echo.

if not exist "%INDEXER%" (
  echo ERROR: Could not locate "%INDEXER%".
  pause
  exit /b 1
)

if exist "%REPO_ROOT%\scripts\lessons_config.json" (
  echo Using overrides from "%REPO_ROOT%\scripts\lessons_config.json" where specified.
)

set "PY_CMD="
where py >nul 2>nul
if %errorlevel%==0 (
  set "PY_CMD=py -3"
) else (
  where python >nul 2>nul
  if %errorlevel%==0 (
    set "PY_CMD=python"
  ) else (
    where python3 >nul 2>nul
    if %errorlevel%==0 (
      set "PY_CMD=python3"
    )
  )
)

if "%PY_CMD%"=="" (
  echo ERROR: Python 3 was not found on PATH.
  echo Install Python 3.8+ or ensure "py" / "python" is accessible in PATH.
  pause
  exit /b 1
)

echo Running: %PY_CMD% "%INDEXER%" --source "%SOURCE_DIR%" --unc-base "%BASE_UNC_PATH%" --output-dir "%OUTPUT_DIR%" --contributions-dir "%CONTRIB_DIR%"
echo.
%PY_CMD% "%INDEXER%" --source "%SOURCE_DIR%" --unc-base "%BASE_UNC_PATH%" --output-dir "%OUTPUT_DIR%" --contributions-dir "%CONTRIB_DIR%"

if errorlevel 1 (
  echo.
  echo Indexer exited with errors. Check that "%SOURCE_DIR%" is reachable on your VPN/network.
  pause
  exit /b 1
)

echo.
echo Done! Refresh lessons-learned.html in Chrome/Edge to see updated entries.
pause
exit /b 0
