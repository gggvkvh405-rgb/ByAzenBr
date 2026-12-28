/* ByAzen — tiny translation layer (English + Russian).
 *
 * Every user-visible string in the shell, the new tab page, the drawer and the
 * internal pages goes through BZ.t("key"). Keys missing from the active
 * dictionary fall back to English, then to the key itself, so a half-finished
 * translation never breaks the UI.
 */
(function () {
  'use strict';

  const BZ = (window.BZ = window.BZ || {});

  const en = {
    /* ---------------------------------------------------------------- chrome */
    'app.tagline': 'ByAzen — a quiet monochrome browser',
    'nav.back': 'Back',
    'nav.back.title': 'Back (Alt+←)',
    'nav.forward': 'Forward',
    'nav.forward.title': 'Forward (Alt+→)',
    'nav.reload': 'Reload',
    'nav.reload.title': 'Reload (Ctrl+R)',
    'nav.stop': 'Stop',
    'nav.stop.title': 'Stop loading',
    'nav.home': 'Home',
    'tab.new.title': 'New tab (Ctrl+T)',
    'tab.new.label': 'New tab',
    'tab.close': 'Close tab',
    'tab.close.title': 'Close tab',
    'tab.untitled': 'New tab',
    'omni.placeholder': 'Search or enter address',
    'omni.aria': 'Address and search bar',
    'omni.bookmark.add': 'Bookmark this page (Ctrl+D)',
    'omni.bookmark.remove': 'Remove bookmark (Ctrl+D)',
    'downloads.open': 'Downloads',
    'downloads.title': 'Downloads (Ctrl+J)',
    'downloads.progress.one': '{count} download in progress',
    'downloads.progress.many': '{count} downloads in progress',
    'menu.title': 'Menu',
    'menu.newtab': 'New tab',
    'menu.newwindow': 'New window',
    'menu.history': 'History',
    'menu.bookmarks': 'Bookmarks',
    'menu.downloads': 'Downloads',
    'menu.bookmarksbar': 'Bookmarks bar',
    'menu.customize': 'Customize',
    'menu.settings': 'Settings',
    'menu.about': 'About ByAzen',
    'menu.quit': 'Quit ByAzen',
    'win.minimize': 'Minimize',
    'win.maximize': 'Maximize',
    'win.restore': 'Restore',
    'win.close': 'Close',
    'bookmarksbar.empty': 'Bookmark a page with {mod} + D',
    'toast.bookmark.added': 'Bookmarked',
    'toast.bookmark.removed': 'Bookmark removed',
    'toast.bookmark.needPage': 'Open a website to bookmark it',
    'toast.bar.shown': 'Bookmarks bar shown',
    'toast.bar.hidden': 'Bookmarks bar hidden',
    'toast.about': 'ByAzen 1.1 — black, white and starlight',
    'toast.downloaded': 'Downloaded {name}',
    'toast.show': 'Show',
    'toast.noClosedTabs': 'No recently closed tabs',
    'toast.find.needPage': 'Open a website to search inside it',
    'toast.find.preview': 'Find in page works in the desktop build',

    /* ------------------------------------------------------------- new tab */
    'shortcut.video': 'Video',
    'shortcut.messenger': 'Messenger',
    'shortcut.social': 'Social',
    'shortcut.code': 'Code',
    'shortcut.cloud': 'Cloud',
    'newtab.aria': 'New tab',
    'newtab.customize': 'Customize',
    'newtab.settings': 'Settings',
    'newtab.shortcutsHint': 'Edit shortcuts in Customize',
    'newtab.searchPlaceholder': 'Search with ByAzen or enter address',
    'newtab.go': 'Go',

    /* ------------------------------------------------------------- customize */
    'drawer.title': 'Customize',
    'drawer.subtitle': 'Make the new tab yours.',
    'drawer.close': 'Close',
    'drawer.wallpaper': 'Wallpaper',
    'drawer.wallpaperUser': 'Yours',
    'drawer.upload': 'Upload',
    'drawer.dim': 'Dim',
    'drawer.newtab': 'New tab',
    'drawer.clock': 'Clock',
    'drawer.clock24': '24-hour clock',
    'drawer.stars': 'Starfield',
    'drawer.snow': 'Snow',
    'drawer.snowIntensity': 'Snowfall',
    'drawer.girl': 'Animated character',
    'drawer.animations': 'Animations',
    'drawer.shortcuts': 'Shortcuts',
    'drawer.addShortcut': 'Add shortcut',
    'drawer.language': 'Language',
    'drawer.hintDesktop': 'Everything is stored locally on this computer.',
    'drawer.hintPreview': 'Preview build — settings are saved in this browser.',
    'drawer.name': 'Name',
    'drawer.url': 'https://example.com',
    'drawer.cycleIcon': 'Click to change the icon',
    'drawer.removeShortcut': 'Remove shortcut',
    'drawer.newShortcut': 'New',
    'toast.wallpaper.updated': 'Wallpaper updated',
    'toast.image.bad': 'That file is not an image',
    'toast.image.unreadable': 'Could not read that image',

    /* -------------------------------------------------------------- pages */
    'page.settings.title': 'Settings',
    'page.settings.subtitle': 'A monochrome browser with a quiet new tab. Everything is stored locally on this machine.',
    'settings.appearance': 'Appearance',
    'settings.language': 'Language',
    'settings.language.sub': 'Interface language. The new tab adapts instantly.',
    'settings.language.auto': 'Automatic',
    'settings.clock': 'Clock on the new tab',
    'settings.clock.sub': 'Show the time and date in the corner.',
    'settings.clock24': '24-hour clock',
    'settings.clock24.sub': 'Use 15:03 instead of 3:03 PM.',
    'settings.stars': 'Starfield',
    'settings.stars.sub': 'Slowly drifting stars over the wallpaper.',
    'settings.snow': 'Snow',
    'settings.snow.sub': 'Soft falling snow over the new tab.',
    'settings.girl': 'Animated character',
    'settings.girl.sub': 'The girl on the wallpaper blinks and gently sways.',
    'settings.shortcuts': 'Shortcuts',
    'settings.shortcuts.sub': 'The five round shortcuts under the search bar.',
    'settings.bookmarksbar': 'Bookmarks bar',
    'settings.bookmarksbar.sub': 'Show bookmarks under the address bar (Ctrl+Shift+B).',
    'settings.animations': 'Animations',
    'settings.animations.sub': 'Fades, slides, drifting stars and snow.',
    'settings.wallpaper': 'New tab wallpaper',
    'settings.wallpaper.sub': 'Artwork, gradients or your own image.',
    'settings.search': 'Search',
    'settings.engine': 'Search engine',
    'settings.engine.sub': 'Used whenever the input is not a URL.',
    'settings.searchNewTab': 'Open searches in a new tab',
    'settings.searchNewTab.sub': 'Keep the current page open.',
    'settings.startup': 'Startup',
    'settings.homepage': 'Home page',
    'settings.homepage.sub': 'Where the home button takes you. Use byazen://newtab for the default page.',
    'settings.restore': 'Reopen tabs on launch',
    'settings.restore.sub': 'Pick up where you left off.',
    'settings.library': 'Library',
    'settings.privacy': 'Privacy',
    'settings.clearHistory': 'Clear history',
    'settings.clearHistory.sub': 'Remove every visited page from this device.',
    'settings.clearData': 'Clear browsing data',
    'settings.clearData.sub': 'Cookies, caches and site storage for every site.',
    'settings.reset': 'Reset settings',
    'settings.reset.sub': 'Back to the defaults. Bookmarks and history stay.',
    'settings.clear': 'Clear',
    'settings.keyboard': 'Keyboard',
    'settings.about': 'About',
    'settings.version': 'version {version}',
    'settings.runtime.desktop': 'Desktop build · {os}',
    'settings.runtime.preview': 'Web preview build',
    'settings.aboutNote': 'Black, white and a little starlight. Built with Electron, plain HTML, CSS and JavaScript — no trackers, no accounts, no noise.',
    'settings.newtab': 'New tab',
    'confirm.clearHistory.title': 'Clear history?',
    'confirm.clearHistory.message': 'Every visited page will be removed from this device. This cannot be undone.',
    'confirm.clearHistory.ok': 'Clear history',
    'confirm.clearData.title': 'Clear browsing data?',
    'confirm.clearData.message': 'Cookies, caches and site storage will be removed. You will be signed out of most sites.',
    'confirm.clearData.ok': 'Clear data',
    'confirm.reset.title': 'Reset settings?',
    'confirm.reset.message': 'Appearance, search and startup options return to their defaults.',
    'confirm.reset.ok': 'Reset',
    'common.cancel': 'Cancel',
    'toast.history.empty': 'History is already empty',
    'toast.history.cleared': 'History cleared',
    'toast.data.cleared': 'Browsing data cleared',
    'toast.settings.reset': 'Settings reset',

    'page.history.title': 'History',
    'page.history.subtitle.one': '{count} page visited on this device.',
    'page.history.subtitle.many': '{count} pages visited on this device.',
    'page.history.search': 'Search history',
    'page.history.clear': 'Clear all',
    'page.history.empty': 'Nothing here yet. Your history will appear as you browse.',
    'page.history.noMatch': 'Nothing matches that search.',
    'page.remove': 'Remove',

    'page.bookmarks.title': 'Bookmarks',
    'page.bookmarks.subtitle.one': '{count} saved page.',
    'page.bookmarks.subtitle.many': '{count} saved pages.',
    'page.bookmarks.empty': 'No bookmarks yet. Press {mod} + D on any page to save it.',

    'page.downloads.title': 'Downloads',
    'page.downloads.subtitle.one': '{count} file in this session.',
    'page.downloads.subtitle.many': '{count} files in this session.',
    'page.downloads.subtitle.empty': 'Files you download in ByAzen show up here.',
    'page.downloads.empty': 'Nothing downloaded yet.',
    'page.downloads.previewOnly': 'Downloads are available in the desktop build of ByAzen.',
    'page.downloads.open': 'Open',
    'page.downloads.folder': 'Folder',
    'page.downloads.cancelled': 'Cancelled',
    'page.downloads.failed': 'Failed',
    'page.downloads.progress': '{received} of {total}',

    /* -------------------------------------------------------------- search */
    'search.title': 'ByAzen Search',
    'search.subtitle': 'Your own search page — no ads, no clutter, nothing tracked.',
    'search.landing.title': 'Search the web with ByAzen',
    'search.landing.sub': 'Type a query and press Enter. Your history and bookmarks are searched first.',
    'search.placeholder': 'Search the web',
    'search.local': 'On this device',
    'search.web': 'From the web',
    'search.loading': 'Looking for “{query}”…',
    'search.results.one': '{count} result',
    'search.results.many': '{count} results',
    'search.empty': 'Nothing found for “{query}”.',
    'search.error': 'The search index did not answer. Check your connection and try again.',
    'search.retry': 'Try again',
    'search.engineNote': 'ByAzen shows results from DuckDuckGo without the clutter and without redirects.',
    'search.previewNote': 'The web results need the desktop build — the preview can only search this device.',
    'search.offlineResult': 'Open this query in DuckDuckGo',
    'search.openExternal': 'Open in browser',

    /* --------------------------------------------------------------- errors */
    'error.title': 'This page could not be loaded',
    'error.body': 'The site refused the connection or does not exist.',
    'error.retry': 'Try again',
    'error.home': 'New tab',
    'error.code': 'Error {code}',
    'error.crashed': 'The page crashed',
    'embed.note': 'Preview build — this page is embedded in an iframe, and some sites block that.',
    'embed.open': 'Open in window',

    /* ---------------------------------------------------------- time labels */
    'find.placeholder': 'Find in page',
    'find.prev': 'Previous match',
    'find.next': 'Next match',
    'keys.reopen': 'Reopen closed tab',
    'keys.focus': 'Focus address bar',
    'keys.find': 'Find in page',
    'keys.tabs': 'Next / previous tab',
    'settings.reset.short': 'Reset',
    'drawer.language.auto': 'Automatic',

    'time.today': 'Today',
    'time.yesterday': 'Yesterday',

    /* --------------------------------------------------------- context menu */
    'ctx.openLink': 'Open link in new tab',
    'ctx.copyLink': 'Copy link address',
    'ctx.openImage': 'Open image in new tab',
    'ctx.saveImage': 'Save image as…',
    'ctx.searchSelection': 'Search for selection',
    'ctx.back': 'Back',
    'ctx.forward': 'Forward',
    'ctx.reload': 'Reload',
    'ctx.find': 'Find in page',
    'ctx.external': 'Open in default browser',
  };

  const ru = {
    'app.tagline': 'ByAzen — тихий монохромный браузер',
    'nav.back': 'Назад',
    'nav.back.title': 'Назад (Alt+←)',
    'nav.forward': 'Вперёд',
    'nav.forward.title': 'Вперёд (Alt+→)',
    'nav.reload': 'Обновить',
    'nav.reload.title': 'Обновить (Ctrl+R)',
    'nav.stop': 'Остановить',
    'nav.stop.title': 'Остановить загрузку',
    'nav.home': 'Домой',
    'tab.new.title': 'Новая вкладка (Ctrl+T)',
    'tab.new.label': 'Новая вкладка',
    'tab.close': 'Закрыть вкладку',
    'tab.close.title': 'Закрыть вкладку',
    'tab.untitled': 'Новая вкладка',
    'omni.placeholder': 'Поиск или адрес',
    'omni.aria': 'Адресная строка и поиск',
    'omni.bookmark.add': 'Добавить страницу в закладки (Ctrl+D)',
    'omni.bookmark.remove': 'Убрать из закладок (Ctrl+D)',
    'downloads.open': 'Загрузки',
    'downloads.title': 'Загрузки (Ctrl+J)',
    'downloads.progress.one': 'Загружается {count} файл',
    'downloads.progress.many': 'Загружается файлов: {count}',
    'menu.title': 'Меню',
    'menu.newtab': 'Новая вкладка',
    'menu.newwindow': 'Новое окно',
    'menu.history': 'История',
    'menu.bookmarks': 'Закладки',
    'menu.downloads': 'Загрузки',
    'menu.bookmarksbar': 'Панель закладок',
    'menu.customize': 'Оформление',
    'menu.settings': 'Настройки',
    'menu.about': 'О ByAzen',
    'menu.quit': 'Выйти из ByAzen',
    'win.minimize': 'Свернуть',
    'win.maximize': 'Развернуть',
    'win.restore': 'Восстановить',
    'win.close': 'Закрыть',
    'bookmarksbar.empty': 'Сохраните страницу: {mod} + D',
    'toast.bookmark.added': 'Добавлено в закладки',
    'toast.bookmark.removed': 'Закладка удалена',
    'toast.bookmark.needPage': 'Откройте сайт, чтобы добавить его в закладки',
    'toast.bar.shown': 'Панель закладок включена',
    'toast.bar.hidden': 'Панель закладок скрыта',
    'toast.about': 'ByAzen 1.1 — чёрное, белое и немного звёзд',
    'toast.downloaded': 'Загружено: {name}',
    'toast.show': 'Показать',
    'toast.noClosedTabs': 'Нет недавно закрытых вкладок',
    'toast.find.needPage': 'Откройте сайт, чтобы искать по странице',
    'toast.find.preview': 'Поиск по странице работает в установленной версии',

    'shortcut.video': 'Видео',
    'shortcut.messenger': 'Мессенджер',
    'shortcut.social': 'Соцсети',
    'shortcut.code': 'Код',
    'shortcut.cloud': 'Облако',
    'newtab.aria': 'Новая вкладка',
    'newtab.customize': 'Оформление',
    'newtab.settings': 'Настройки',
    'newtab.shortcutsHint': 'Ярлыки меняются в «Оформлении»',
    'newtab.searchPlaceholder': 'Поиск в ByAzen или адрес',
    'newtab.go': 'Перейти',

    'drawer.title': 'Оформление',
    'drawer.subtitle': 'Сделайте новую вкладку своей.',
    'drawer.close': 'Закрыть',
    'drawer.wallpaper': 'Обои',
    'drawer.wallpaperUser': 'Ваши',
    'drawer.upload': 'Загрузить',
    'drawer.dim': 'Затемнение',
    'drawer.newtab': 'Новая вкладка',
    'drawer.clock': 'Часы',
    'drawer.clock24': '24-часовой формат',
    'drawer.stars': 'Звёзды',
    'drawer.snow': 'Снег',
    'drawer.snowIntensity': 'Интенсивность снега',
    'drawer.girl': 'Анимированный персонаж',
    'drawer.animations': 'Анимации',
    'drawer.shortcuts': 'Ярлыки',
    'drawer.addShortcut': 'Добавить ярлык',
    'drawer.language': 'Язык',
    'drawer.hintDesktop': 'Всё хранится локально на этом компьютере.',
    'drawer.hintPreview': 'Превью-версия — настройки сохраняются в браузере.',
    'drawer.name': 'Название',
    'drawer.url': 'https://example.com',
    'drawer.cycleIcon': 'Нажмите, чтобы сменить иконку',
    'drawer.removeShortcut': 'Удалить ярлык',
    'drawer.newShortcut': 'Новый',
    'toast.wallpaper.updated': 'Обои обновлены',
    'toast.image.bad': 'Этот файл не изображение',
    'toast.image.unreadable': 'Не удалось прочитать изображение',

    'page.settings.title': 'Настройки',
    'page.settings.subtitle': 'Монохромный браузер с тихой новой вкладкой. Всё хранится локально на этом компьютере.',
    'settings.appearance': 'Внешний вид',
    'settings.language': 'Язык',
    'settings.language.sub': 'Язык интерфейса. Новая вкладка обновится сразу.',
    'settings.language.auto': 'Автоматически',
    'settings.clock': 'Часы на новой вкладке',
    'settings.clock.sub': 'Показывать время и дату в углу.',
    'settings.clock24': '24-часовой формат',
    'settings.clock24.sub': '15:03 вместо 3:03 PM.',
    'settings.stars': 'Звёздное небо',
    'settings.stars.sub': 'Медленно плывущие звёзды поверх обоев.',
    'settings.snow': 'Снег',
    'settings.snow.sub': 'Мягкий падающий снег на новой вкладке.',
    'settings.girl': 'Анимированный персонаж',
    'settings.girl.sub': 'Девушка на обоях моргает и плавно покачивается.',
    'settings.shortcuts': 'Ярлыки',
    'settings.shortcuts.sub': 'Пять круглых ярлыков под строкой поиска.',
    'settings.bookmarksbar': 'Панель закладок',
    'settings.bookmarksbar.sub': 'Показывать закладки под адресной строкой (Ctrl+Shift+B).',
    'settings.animations': 'Анимации',
    'settings.animations.sub': 'Плавные появления, звёзды и снег.',
    'settings.wallpaper': 'Обои новой вкладки',
    'settings.wallpaper.sub': 'Иллюстрация, градиент или своя картинка.',
    'settings.search': 'Поиск',
    'settings.engine': 'Поисковая система',
    'settings.engine.sub': 'Используется, когда введён не адрес.',
    'settings.searchNewTab': 'Открывать поиск в новой вкладке',
    'settings.searchNewTab.sub': 'Текущая страница останется открытой.',
    'settings.startup': 'Запуск',
    'settings.homepage': 'Домашняя страница',
    'settings.homepage.sub': 'Куда ведёт кнопка «Домой». Для страницы по умолчанию: byazen://newtab.',
    'settings.restore': 'Открывать вкладки при запуске',
    'settings.restore.sub': 'Продолжить с того места, где вы остановились.',
    'settings.library': 'Библиотека',
    'settings.privacy': 'Приватность',
    'settings.clearHistory': 'Очистить историю',
    'settings.clearHistory.sub': 'Удалить все посещённые страницы с этого устройства.',
    'settings.clearData': 'Очистить данные сайтов',
    'settings.clearData.sub': 'Cookie, кеш и хранилища всех сайтов.',
    'settings.reset': 'Сбросить настройки',
    'settings.reset.sub': 'Вернуть значения по умолчанию. Закладки и история останутся.',
    'settings.clear': 'Очистить',
    'settings.keyboard': 'Клавиатура',
    'settings.about': 'О браузере',
    'settings.version': 'версия {version}',
    'settings.runtime.desktop': 'Установленная версия · {os}',
    'settings.runtime.preview': 'Веб-превью',
    'settings.aboutNote': 'Чёрное, белое и немного звёздного света. Сделано на Electron, чистом HTML, CSS и JavaScript — без трекеров, аккаунтов и шума.',
    'settings.newtab': 'Новая вкладка',
    'confirm.clearHistory.title': 'Очистить историю?',
    'confirm.clearHistory.message': 'Все посещённые страницы будут удалены с этого устройства. Отменить это нельзя.',
    'confirm.clearHistory.ok': 'Очистить историю',
    'confirm.clearData.title': 'Очистить данные сайтов?',
    'confirm.clearData.message': 'Cookie, кеш и хранилища сайтов будут удалены. Вы выйдете из аккаунтов на большинстве сайтов.',
    'confirm.clearData.ok': 'Очистить данные',
    'confirm.reset.title': 'Сбросить настройки?',
    'confirm.reset.message': 'Внешний вид, поиск и параметры запуска вернутся к значениям по умолчанию.',
    'confirm.reset.ok': 'Сбросить',
    'common.cancel': 'Отмена',
    'toast.history.empty': 'История и так пуста',
    'toast.history.cleared': 'История очищена',
    'toast.data.cleared': 'Данные сайтов очищены',
    'toast.settings.reset': 'Настройки сброшены',

    'page.history.title': 'История',
    'page.history.subtitle.one': 'Посещена {count} страница на этом устройстве.',
    'page.history.subtitle.many': 'Посещено страниц: {count}.',
    'page.history.search': 'Поиск по истории',
    'page.history.clear': 'Очистить всё',
    'page.history.empty': 'Здесь пока пусто. История появится, когда вы начнёте browsing.',
    'page.history.noMatch': 'Ничего не найдено.',
    'page.remove': 'Удалить',

    'page.bookmarks.title': 'Закладки',
    'page.bookmarks.subtitle.one': 'Сохранена {count} страница.',
    'page.bookmarks.subtitle.many': 'Сохранено страниц: {count}.',
    'page.bookmarks.empty': 'Закладок пока нет. Нажмите {mod} + D на любой странице.',
    'page.downloads.title': 'Загрузки',
    'page.downloads.subtitle.one': 'В этой сессии {count} файл.',
    'page.downloads.subtitle.many': 'Файлов в этой сессии: {count}.',
    'page.downloads.subtitle.empty': 'Скачанные в ByAzen файлы появятся здесь.',
    'page.downloads.empty': 'Пока ничего не скачано.',
    'page.downloads.previewOnly': 'Загрузки доступны в установленной версии ByAzen.',
    'page.downloads.open': 'Открыть',
    'page.downloads.folder': 'Папка',
    'page.downloads.cancelled': 'Отменено',
    'page.downloads.failed': 'Ошибка',
    'page.downloads.progress': '{received} из {total}',

    'search.title': 'Поиск ByAzen',
    'search.subtitle': 'Своя страница поиска — без рекламы, без мусора и без слежки.',
    'search.landing.title': 'Поиск в интернете вместе с ByAzen',
    'search.landing.sub': 'Введите запрос и нажмите Enter. Сначала ищем по истории и закладкам.',
    'search.placeholder': 'Поиск в интернете',
    'search.local': 'На этом устройстве',
    'search.web': 'В интернете',
    'search.loading': 'Ищем «{query}»…',
    'search.results.one': '{count} результат',
    'search.results.many': 'Результатов: {count}',
    'search.empty': 'По запросу «{query}» ничего не найдено.',
    'search.error': 'Поисковый индекс не ответил. Проверьте соединение и попробуйте снова.',
    'search.retry': 'Повторить',
    'search.engineNote': 'ByAzen показывает результаты DuckDuckGo без рекламы и без редиректов.',
    'search.previewNote': 'Для результатов из интернета нужна установленная версия — превью ищет только по устройству.',
    'search.offlineResult': 'Открыть запрос в DuckDuckGo',
    'search.openExternal': 'Открыть в браузере',

    'error.title': 'Не удалось загрузить страницу',
    'error.body': 'Сайт отклонил соединение или не существует.',
    'error.retry': 'Попробовать снова',
    'error.home': 'Новая вкладка',
    'error.code': 'Ошибка {code}',
    'error.crashed': 'Страница упала',
    'embed.note': 'Превью-версия — страница встроена через iframe, а некоторые сайты это запрещают.',
    'embed.open': 'Открыть в окне',

    'find.placeholder': 'Найти на странице',
    'find.prev': 'Предыдущее совпадение',
    'find.next': 'Следующее совпадение',
    'keys.reopen': 'Открыть закрытую вкладку',
    'keys.focus': 'Адресная строка',
    'keys.find': 'Поиск по странице',
    'keys.tabs': 'Следующая / предыдущая вкладка',
    'settings.reset.short': 'Сбросить',
    'drawer.language.auto': 'Автоматически',

    'time.today': 'Сегодня',
    'time.yesterday': 'Вчера',

    'ctx.openLink': 'Открыть ссылку в новой вкладке',
    'ctx.copyLink': 'Копировать адрес ссылки',
    'ctx.openImage': 'Открыть изображение в новой вкладке',
    'ctx.saveImage': 'Сохранить изображение как…',
    'ctx.searchSelection': 'Найти выделенное',
    'ctx.back': 'Назад',
    'ctx.forward': 'Вперёд',
    'ctx.reload': 'Обновить',
    'ctx.find': 'Найти на странице',
    'ctx.external': 'Открыть в браузере по умолчанию',
  };

  const DICTS = { en, ru };
  const LANGUAGES = [
    { id: 'auto', name: 'Automatic' },
    { id: 'en', name: 'English' },
    { id: 'ru', name: 'Русский' },
  ];

  function detect() {
    const languages = Array.isArray(navigator.languages) ? navigator.languages : [navigator.language];
    for (const tag of languages) {
      const base = String(tag || '').slice(0, 2).toLowerCase();
      if (DICTS[base]) return base;
    }
    return 'en';
  }

  function activeCode() {
    const setting = (BZ.store && BZ.store.settings && BZ.store.settings().language) || 'auto';
    if (setting === 'auto' || !DICTS[setting]) return detect();
    return setting;
  }

  function format(template, vars) {
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (match, key) => (key in vars ? String(vars[key]) : match));
  }

  function t(key, vars) {
    const lang = activeCode();
    const dict = DICTS[lang] || en;
    const template = dict[key] != null ? dict[key] : en[key] != null ? en[key] : key;
    return format(template, vars);
  }

  /* Russian needs three plural forms; English is happy with one/other. */
  function pluralForm(count) {
    const lang = activeCode();
    const n = Math.abs(Number(count) || 0);
    if (lang === 'ru') {
      const mod10 = n % 10;
      const mod100 = n % 100;
      if (mod10 === 1 && mod100 !== 11) return 'one';
      if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'few';
      return 'many';
    }
    return n === 1 ? 'one' : 'many';
  }

  function tn(base, count, vars) {
    const lang = activeCode();
    const dict = DICTS[lang] || en;
    const form = pluralForm(count);
    const candidates = [`${base}.${form}`, `${base}.few`, `${base}.many`, `${base}.one`, base];
    for (const key of candidates) {
      if (dict[key] != null) return format(dict[key], { count, ...vars });
      if (en[key] != null) return format(en[key], { count, ...vars });
    }
    return base;
  }

  function applyDom(root = document) {
    document.documentElement.lang = activeCode();
    root.querySelectorAll('[data-i18n]').forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    root.querySelectorAll('[data-i18n-title]').forEach((node) => {
      node.title = t(node.dataset.i18nTitle);
    });
    root.querySelectorAll('[data-i18n-aria]').forEach((node) => {
      node.setAttribute('aria-label', t(node.dataset.i18nAria));
    });
    root.querySelectorAll('[data-i18n-placeholder]').forEach((node) => {
      node.placeholder = t(node.dataset.i18nPlaceholder);
    });
  }

  BZ.i18n = {
    languages: LANGUAGES,
    activeCode,
    detect,
    t,
    tn,
    applyDom,
    setLanguage(value) {
      BZ.store.setSetting('language', value || 'auto');
      applyDom(document);
    },
  };

  BZ.t = t;
  BZ.tn = tn;
})();
