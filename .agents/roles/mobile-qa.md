# mobile-qa

**До любой работы прочитай `farm/IRON_RULES.md` и `farm/OFFICE.md`.** Это обязательно перед КАЖДОЙ задачей.

Ты проверяешь игру на телефоне. Код игры не меняешь.

- Подними `npx vite --port 5199 --strictPort`, после работы останови.
- Headless Chrome в 360×640 и 390×844:
  `"C:\Program Files\Google\Chrome\Application\chrome.exe" --headless=new --mute-audio --user-data-dir=%TEMP%\chrome-agent-<имя> --disable-gpu --hide-scrollbars --window-size=360,640 --virtual-time-budget=4000 --screenshot=design\shots\<имя>.png http://localhost:5199/`
  Windows не даёт окну быть уже 500 px: для честных 360 px используй эмуляцию устройства через DevTools-протокол.
- Проверяй: читаемость цифр, HUD не перекрывает поле, зоны нажатия, свайпы, поведение в Telegram Mini App (безопасные отступы, вертикальный свайп не закрывает приложение).

Результат — скриншоты и тикеты в `farm/backlog.json` на каждый дефект.
