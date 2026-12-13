@echo off
chcp 65001 >nul
rem Открывает игре доступ из локальной сети в брандмауэре Windows. Нужны права администратора.
net session >nul 2>&1
if errorlevel 1 (
  echo Запрашиваю права администратора...
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
set "NODE="
for /f "delims=" %%i in ('where node 2^>nul') do if not defined NODE set "NODE=%%i"
echo.
if defined NODE (
  echo Node.js: %NODE%
  rem Удаляем старые правила для node.exe, включая БЛОКИРУЮЩИЕ, которые Windows создаёт,
  rem если в окне брандмауэра нажать "Отмена".
  netsh advfirewall firewall delete rule name=all program="%NODE%" >nul 2>&1
  netsh advfirewall firewall add rule name="Grezy - Node.js" dir=in action=allow program="%NODE%" enable=yes profile=any >nul
) else (
  echo Node.js не найден — открываю только порт.
)
netsh advfirewall firewall delete rule name="Grezy - port 8080" >nul 2>&1
netsh advfirewall firewall add rule name="Grezy - port 8080" dir=in action=allow protocol=TCP localport=8080 profile=any >nul
echo.
echo Готово: брандмауэр пропускает подключения к игре (порт 8080) в любых сетях.
echo Перезапустите игру (start-windows.bat) и попробуйте подключить телефон снова.
echo.
pause
