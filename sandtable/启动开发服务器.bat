@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  [x] Node.js not found.
  echo      Install Node.js 18 or newer from https://nodejs.org
  echo      then double-click this file again.
  echo.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo.
  echo  Installing dependencies ... first run only, may take a minute.
  echo.
  call npm install
  if errorlevel 1 (
    echo.
    echo  [x] npm install failed. Check your network or npm registry.
    echo.
    pause
    exit /b 1
  )
)

echo.
echo  Dev server: http://127.0.0.1:5173
echo  Close this window to stop it.
echo.
start "" http://127.0.0.1:5173
call npm run dev
pause
