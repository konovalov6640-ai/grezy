@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Не найден Node.js. Скачайте и установите LTS-версию с https://nodejs.org
  echo  затем снова запустите этот файл.
  echo.
  start https://nodejs.org
  pause
  exit /b
)
node server.js
pause
