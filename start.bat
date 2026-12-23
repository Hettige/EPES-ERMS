@echo off
title EPES and ERMS
cd /d "%~dp0"

where node >nul 2>nul || (
  echo Node.js is not installed. Get version 24 or later from https://nodejs.org
  goto :fail
)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" || (
  echo This app needs Node.js 24 or later. Get it from https://nodejs.org
  goto :fail
)
if not exist .env copy .env.example .env >nul

echo Installing packages. The first run can take a few minutes...
call npm install --no-audit --no-fund || goto :fail
call npm run build || goto :fail

echo.
echo Make sure MySQL ^(for example WAMP^) is running.
echo The system opens at http://localhost:4002 - close this window to stop it.
echo.
start "" /min cmd /c "timeout /t 5 /nobreak >nul & start http://localhost:4002"
call npm start

:fail
pause
