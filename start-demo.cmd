@echo off
setlocal
cd /d "%~dp0"

if not exist "dist\index.html" (
  echo.
  echo dist\index.html not found.
  echo Build first ^(needs Node.js 22+ and npm^):
  echo   npm install
  echo   npm run build
  echo.
  pause
  exit /b 1
)

if not exist "dist-server\index.js" (
  echo.
  echo dist-server\index.js not found.
  echo Build the API server first:
  echo   npm run build
  echo.
  pause
  exit /b 1
)

echo Starting Mission Replay 0.2 intranet stack (API + SPA)...
echo The page will be available at http://127.0.0.1:4173/
start "" "http://127.0.0.1:4173/"
set AUTH_MODE=dev-anonymous
set DB_DRIVER=pglite
set SEED_BUILTIN=true
node dist-server\index.js --host 127.0.0.1 --port 4173
endlocal
