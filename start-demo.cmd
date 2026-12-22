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

echo Starting SandBox v2 offline demo...
echo The page will be available at http://127.0.0.1:4173/
start "" "http://127.0.0.1:4173/"
node scripts\serve-dist.mjs
endlocal
