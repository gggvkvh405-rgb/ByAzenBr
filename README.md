# ByAzen

Монохромный браузер с тёмной стартовой страницей: вкладки, умная строка, собственный
прокси-движок для просмотра сайтов, закладки, история, загрузки, режим чтения,
персонализация обоев и плиток. Иконка и интерфейс — строго чёрное и белое.

Макет, с которого всё началось:

![ByAzen concept](docs/concept.jpg)

---

## Быстрый старт

Нужен только **Node.js 18.17+**. Ставить зависимости не требуется — ядро написано на нативных
модулях (`node:http`, `fetch`, `dns`, `fs`).

```bash
node server.js          # → http://localhost:3000
# или
npm start
PORT=8080 node server.js
npm test                # 44 теста: движок, прокси, стор, DOM-smoke, HTTP-API, ключи запуска
```

Откроется стартовая страница: логотип слева, часы и кнопки окна справа вверху,
пилюля «Search or enter address», пять плиток категорий (Video · Messenger · Social ·
Code · Cloud) и внизу справа `Customize` / `Settings`.

---

## Готовый .exe для Windows

### Вариант 1 — один файл, без установки Node (рекомендую)

**Скачать:** [`ByAzen-1.0.0-win-x64-onefile.zip`](https://raw.githubusercontent.com/gggvkvh405-rgb/ByAzenBr/win-v1.1.0/releases/ByAzen-1.0.0-win-x64-onefile.zip)
· [sha256](https://raw.githubusercontent.com/gggvkvh405-rgb/ByAzenBr/win-v1.1.0/releases/ByAzen-1.0.0-win-x64-onefile.zip.sha256) · 34 МБ (exe внутри 92 МБ) · Windows 10/11 x64

Это **Node.js 22 + сервер + весь интерфейс в одном нативном exe** (сборка через
[Node SEA](https://nodejs.org/api/single-executable-applications.html) + postject, файлы `public/` вшиты
внутрь как SEA-ассеты и читаются через `node:sea`). Ничего ставить не нужно:

```
распаковать → двойной клик ByAzen.exe → открылся http://localhost:3000
```

* окно консоли, которое появляется — это и есть процесс ByAzen (логи в реальном времени);
  закрыл окно — сервер остановился;
* состояние и лог: `%LOCALAPPDATA%\ByAzen\store.json`, `server.log`, `server.pid`;
* сервер слушает только `127.0.0.1` — из локальной сети его не видно;
* повторный запуск не плодит второй процесс, а открывает уже запущенный;
* ключи: `--stop`, `--restart`, `--port=8080`, `--no-open`, `--data="D:\My\store.json"`;
* `Create Shortcut.bat` делает ярлык на рабочем столе с нашей ч/б иконкой (сам exe
  хранит иконку Node — перебить ресурс иконки в подписанном бинарнике нельзя);
* `ByAzen.ico` и `Stop ByAzen.bat` — рядом.

Собрать самому (Linux/macOS):

```bash
npm i -D esbuild postject
./build/standalone/build-sea.sh            # win + linux-самопроверка
./build/standalone/build-sea.sh --win      # только ByAzen.exe
./build/standalone/build-sea.sh --linux    # только локальный smoke-test единого бинарника
```

Бинарник Node берётся с PyPI (`nodejs-wheel-binaries` = официальные сборки Node),
логика — общий `byazen-bundle.cjs`, поэтому linux-самопроверка проверяет ровно тот же код.

### Вариант 2 — маленький лаунчер (497 КБ), если Node.js уже стоит

**Скачать:** [`releases/ByAzen-windows-x64.zip`](https://raw.githubusercontent.com/gggvkvh405-rgb/ByAzenBr/win-v1.0.0/releases/ByAzen-windows-x64.zip)
· [sha256](https://raw.githubusercontent.com/gggvkvh405-rgb/ByAzenBr/win-v1.0.0/releases/ByAzen-windows-x64.zip.sha256) · Windows 10/11 x64

Нужен Node.js 18.17+: либо установленный один раз с [nodejs.org](https://nodejs.org), либо
портативный — распакуйте его в `ByAzen\node\` так, чтобы получилось `ByAzen\node\node.exe`.
Лаунчер сам ищет `app\server.js`, сам находит `node.exe`, сам выбирает свободный порт,
запускает сервер невидимо (лог — `%LOCALAPPDATA%\ByAzen\server.log`) и открывает браузер.

```bat
ByAzen.exe                 :: запустить и открыть
ByAzen.exe --no-open       :: запустить без браузера
ByAzen.exe --port=8080     :: фиксированный порт
ByAzen.exe --restart       :: перезапустить сервер
ByAzen.exe --stop          :: остановить сервер (есть и "Stop ByAzen.bat")
```

Состояние (вкладки, история, закладки, настройки) пишется в `%LOCALAPPDATA%\ByAzen\store.json`,
поэтому в Program Files приложение писать не пытается. exe не подписан сертификатом издателя —
SmartScreen при первом запуске попросит «Подробнее → Выполнить в любом случае».
Подробности: `README-WINDOWS.txt` внутри архива.

Собрать архив самому (Linux/macOS, нужен только [zig](https://ziglang.org)):

```bash
ZIG=/path/to/zig ./build/windows/build-win.sh          # → dist/ByAzen-windows-x64.zip
ZIG=/path/to/zig ./build/windows/build-win.sh --node=/path/to/node-portable   # с портативным Node внутри
```

---

## Что умеет

### Стартовая страница
- обои: Manga Noir, Void Dust (растровые, ч/б) + Starfield / Eclipse / Carbon / Plain (чистый CSS), свой URL;
- затемнение, размытие, плотность и анимация звёздного поля (canvas, уважает `prefers-reduced-motion`);
- выравнивание блока поиска: справа (как на макете) / центр / слева;
- часы с датой (24ч/12ч, секунды, RU/EN формат);
- редактируемые плитки категорий + пресеты («Как на макете», «Работа», «Медиа», «Только поиск»);
- недавние сайты и заметка — по желанию;
- кнопки окна: свернуть / развернуть (Fullscreen API) / закрыть.

### Браузер
- **вкладки**: создание, закрытие, переключение, drag-and-drop-перестановка, закрепление,
  favicon и живой заголовок, стек «назад/вперёд» у каждой вкладки, восстановление сессии;
- **умная строка**: URL / домен / поисковый запрос, bang-команды (`!g`, `!yt`, `!gh`, `!w`,
  `!maps`, `!r`, `!b`, `!y`, `!img`), `owner/repo` → GitHub, подсказки из истории, закладок,
  популярных сайтов и автодополнения DuckDuckGo;
- **движок просмотра**: `proxy` (снимает `X-Frame-Options`/CSP и переписывает ссылки) и
  `direct` (iframe сайта как есть); переключается глобально и для отдельной вкладки;
- **загрузки**: бинарные ответы прокси получают `Content-Disposition: attachment`,
  попадают в список загрузок и скачиваются системным браузером;
- **режим чтения**: извлечение заголовка и текста статьи, настройка размера и шрифта;
- **закладки**: группы, поиск, переименование, экспорт/импорт JSON;
- **история**: поиск, удаление построчно, «открыть всё заново», очистка;
- **панели и меню**: `Ctrl+H` / `Ctrl+B` / загрузки / меню `⋮` / инфо о сайте (замок в строке);
- **настройки**: 6 разделов — внешний вид, стартовая, движок, приватность, данные, «О браузере»;
- **темы**: Midnight, Graphite, Paper (светлая), Noir HC + 6 акцентов;
- **масштаб, DNT, вырезание `utm_*`/`fbclid`, HTTPS-first, images on/off, UA-профили**;
- горячие клавиши: `Ctrl+T/W/L/R/D/H/B/J/,/F/1…9/+/−/0`, `Alt+←/→`, `Esc`, `Home`, `F1`,
  а на стартовой — просто начать печатать, чтобы попасть в поиск.

---

## Архитектура

```
ByAzenBr/
├── server.js                 HTTP-сервер: статика + API + прокси (без зависимостей)
├── server/lib/
│   ├── proxy.js              движок: fetch, редиректы, переразметка HTML/CSS, cookie-jar
│   ├── ssrf.js               проверка цели: только http(s), никаких приватных адресов
│   ├── store.js              JSON-стор: вкладки, история, закладки, загрузки, настройки
│   ├── reader.js             извлечение текста статьи
│   ├── meta.js               title / description / favicon страницы
│   ├── static.js             раздача public/ с mime, etag, range
│   ├── defaults.js           дефолты настроек, плитки, поисковики, обои, темы
│   └── util.js               url-нормализация, tracking-чистка, лимитер, json/чтение тела
├── public/
│   ├── index.html            оболочка окна (хром + стартовая + панели)
│   ├── styles/               base · shell · start · panels
│   ├── js/                   app · state · api · engine · chrome · start · panels · reader · ui · url · icons
│   ├── inject/interceptor.js скрипт, внедряемый в проксируемую страницу
│   ├── assets/{icons,wallpapers}
│   └── manifest.webmanifest  установка как PWA
├── desktop/                  необязательная Electron-оболочка (main.cjs + preload.cjs)
├── build/
│   ├── make-icons.sh         перегенерация иконок и обоев из .assets-gen/
│   └── windows/              launcher.c · app.manifest · README-WINDOWS.txt · build-win.sh
├── releases/                 собранный ByAzen-windows-x64.zip (+ .sha256)
├── test/                     url · proxy/store · dom (jsdom) · api (реальный сервер) · ключи запуска
└── data/store.json           локальное состояние (в .gitignore)
```

### Как работает прокси-движок

```
iframe src = /proxy/https://site.com/a?b=1
        │
        ▼
assertSafeTarget(url)  ── только http(s), DNS-резолвинг, блок loopback/RFC1918/CGNAT/метаданных
        ▼
fetch(redirect:'manual')  ── до 5 шагов, каждый снова проходит SSRF-проверку
        ▼
Set-Cookie  ──→ cookie-jar сервера по доменам (в браузер пользователя site-куки не попадают)
        ▼
HTML/CSS    ──→ вырезание CSP-meta, снятие XFO, <base>, href/src/action/srcset/poster/@import/url()
                → абсолютные /proxy/…; удаление integrity/crossorigin/inline-on*
        ▼
<script>    ──→ перехватчик: клики, формы, window.open, meta-refresh → postMessage родителю
                + сообщения о финальном URL и смене <title>
        ▼
бинарник    ──→ стрим без буферизации + Content-Disposition: attachment + запись в «Загрузки»
```

Приложение слушает `message` от своих же iframe и превращает их в навигацию вкладок,
обновления адресной строки, заголовков и истории.

### API

| Метод | Маршрут | Назначение |
|---|---|---|
| `GET` | `/api/state` | всё состояние одним куском |
| `GET/PUT` | `/api/settings` | настройки (глубокое слияние) |
| `GET/PUT` | `/api/tabs` | сессия вкладок |
| `GET/POST/DELETE` | `/api/history[/:id]` | история |
| `GET/POST/PATCH/DELETE` | `/api/bookmarks[/:id]` | закладки |
| `GET/POST/DELETE` | `/api/downloads[/:id]` | загрузки |
| `GET/PUT` | `/api/tiles` | плитки стартовой |
| `GET` | `/api/suggest?q=` | подсказки умной строки |
| `GET` | `/api/resolve?q=` | «что пользователь набрал» → URL |
| `GET` | `/api/meta?url=` | title/description/favicon |
| `GET` | `/api/reader?url=` | текст статьи |
| `DELETE` | `/api/cookies` | сброс cookie-jar |
| `POST` | `/api/wipe` | очистка (`history`/`bookmarks`/`downloads`/`tabs`/`all`) |
| `GET` | `/api/health`, `/api/config` | диагностика, каталоги движков/обоев/тем |

---

## Безопасность

- **SSRF-guard**: прокси не ходит на `localhost`, `127/8`, `10/8`, `172.16/12`, `192.168/16`,
  `169.254/16` (включая метаданные облаков), `fc00::/7`, `fe80::/10`, `.local/.internal/.svc`,
  и проверяет DNS-ответ, а не только имя. Редиректы проверяются на каждом шаге.
  Явный и задокументированный выход — `Настройки → Движок → Локальные адреса` (для разработчиков).
- **Cookie-jar на сервере**: куки сайтов хранятся в памяти Node-процесса по доменам;
  в браузер пользователя они не отдаются, чужой `Domain=` отбрасывается.
- **Изоляция фрейма**: `strict` даёт iframe непрозрачный origin (страница не дотянется до
  ваших данных), `compat` — совместимость с сайтами, которым нужен обычный origin.
- Экранирование вставляемых в `<script>` строк (`</script>` не разрывает тег), лимиты
  размера ответа (6 МБ на текст, 40 МБ на поток), rate limit прокси, `Origin`-проверка
  для изменяющих API-вызовов, защита от выхода за `public/` в статике.

## Честные ограничения

- Прокси переписывает HTML/CSS и ссылки, но не JS-логику сайта: SPA с тяжёлым
  фронтом (веб-мессенджеры, видеохостинги, логины с OTP) работают частично — для них
  есть режим «Напрямую» и «Открыть в системной вкладке».
- POST-формы через прокси не отправляются (ByAzen честно сообщает об этом).
- Это браузерная оболочка: настоящая движок-подсветка, WebGPU, DRM-видео и расширения
  сюда не входят.

## Иконки и ассеты

Чёрно-белый набор лежит в `public/assets/icons/`: `favicon.ico` (16–64), PNG 16→1024,
`apple-touch-icon.png`, `icon-maskable.png`, `appicon.icns`, `favicon.svg`,
`logo-mark.svg`, `icon-on-light-512.png` (чёрный знак на белом).
Обои: `public/assets/wallpapers/{manga-noir,void-dust}.jpg` + миниатюры `-thumb.jpg`.

Пересобрать всё из полноразмерных исходников в `.assets-gen/`:

```bash
npm run icons          # требует ImageMagick (convert)
```

## Десктопный режим (по желанию)

```bash
npm i -D electron
npm run desktop
```

`desktop/main.cjs` сам поднимает Node-сервер, открывает окно 1440×900 с логотипом ByAzen,
вешает меню и пробрасывает кнопки окна через `preload.cjs`. Внешние ссылки уходят в системный
браузер. В песочнице этот режим не запускался (нет дисплея) — веб-вариант работает всегда.

Для Windows есть более простой путь — `releases/ByAzen-windows-x64.zip`
(секция «Готовый .exe для Windows»): сервер стартует фоном, интерфейс открывается
в системном браузере, без Electron и без установки.

## Лицензия

MIT. Состояние браузера — локально: `data/store.json` (в `.gitignore`), зеркало в `localStorage`.
