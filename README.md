<div align="center">

<img src="assets/icon.svg" width="88" alt="ByAzen" />

# ByAzen

**BROWSE BEYOND.** · DARK / MINIMAL / FOCUS

A real desktop web browser built with Electron — redesigned in version 2.0
exactly around the concept: pure black, white geometry, no noise.

</div>

---

## Что это

**ByAzen** — полноценный браузер для рабочего стола на Electron:

- настоящий движок Chromium (`webview`): сайты открываются целиком, видео и полноэкран —
  вкладки: создание, переключение, закрытие, восстановление закрытых (Ctrl+Shift+T), сессия;
- адресная строка с подсказками из истории и закладок, различает URL и поисковый запрос;
- **ByAzen Search** (`byazen://search?q=…`) — сначала ваши история и закладки,
  затем чистая веб-выдача без рекламы и редиректов; вкладка **Images** ищет картинки
  по всему вебу и показывает их сеткой миниатюр;
- закладки (Ctrl+D, панель закладок Ctrl+Shift+B), история с поиском, загрузки
  с прогрессом и открытием файлов, поиск по странице (Ctrl+F);
- новая вкладка по концепту: большая геометрическая «A», строка поиска с ⌘K/Ctrl+K,
  четыре ярлыка — ByAzen, Docs, Watch, Discover — дата, приветствие по времени суток
  и девиз «Less noise. More focus.»;
- левая панель иконок автоматически уезжает за край и выезжает обратно при наведении
  мыши к левому краю (в настройках можно закрепить); фокус-режим прячет весь интерфейс;
- картинки открываются в полноэкранном просмотрщике: вписать в экран, зум колесом/
  двойным кликом, перетаскивание, полноэкранный режим, копирование ссылки;
- плавные анимации везде, включая полосу вкладок (выезд новой, схлопывание закрытой,
  скользящий индикатор активной вкладки) (только transform/opacity — на GPU, без нагрузки на CPU),
  фоновые вкладки троттлятся Chromium, чтобы браузер не грузил процессор в простое;
- настройки: поисковик, домашняя страница, панель закладок, фокус-режим, очистка данных;
- горячие клавиши везде: Ctrl+T/W/L/K/F/D/H/J/R, Ctrl+Tab, Alt+стрелки, F5;
- без аккаунтов, телеметрии и трекеров. Всё хранится только локально.

## Скачать готовый .exe (Windows x64)

Готовые файлы — в [Releases](https://github.com/gggvkvh405-rgb/ByAzenBr/releases):

| Файл | Что это |
| --- | --- |
| `ByAzen-2.0.2-portable.exe` | портативный браузер одним файлом — просто запустить |
| `ByAzen Setup 2.0.2.exe` | установщик (ярлык на рабочем столе) |

Сборка не подписана: при первом запуске SmartScreen может показать предупреждение —
**«Подробнее» → «Выполнить в любом случае»**.

Пересобрать самому: вкладка **Actions → Build Windows → Run workflow**
(или тег `v*`). Workflow собирает portable + NSIS на `windows-latest` и
публикует их в релизе.

## Быстрый старт

```bash
npm install     # electron + electron-builder
npm start       # запустить приложение
npm run dev     # запустить с открытыми DevTools
npm run preview # просто посмотреть интерфейс в браузере (без движка)
```

Требуется Node.js 20+ (иконки пересобираются командой `npm run icons`, нужен Python 3 + Pillow).

### Сборка

```bash
npm run dist:win     # Windows x64: установщик NSIS + portable .exe
npm run dist:mac     # macOS (dmg, arm64 + x64)
npm run dist:linux   # Linux (AppImage + deb)
```

Готовые файлы — в `release/`. Иконки лежат в `build/` (`icon.ico`, `icon.png`, `icons/…`)
и генерируются из геометрии логотипа командой `npm run icons`.

## Структура

```
src/main/        Electron main: окно, сессии, загрузки, поиск, хранилище
src/renderer/    index.html + style.css + app.js — весь интерфейс ByAzen
assets/          логотип «A» (svg + png)
build/           иконки приложения (ico/png)
tools/           preview.mjs (веб-предпросмотр), make_icons.py (генерация иконок)
.github/         workflow сборки Windows .exe
```

## Лицензия

MIT · © 2026 ByAzen
