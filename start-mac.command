#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Не найден Node.js. Установите LTS-версию с https://nodejs.org и запустите снова."
  open https://nodejs.org
  read -p "Нажмите Enter, чтобы закрыть"
  exit 1
fi
node server.js
