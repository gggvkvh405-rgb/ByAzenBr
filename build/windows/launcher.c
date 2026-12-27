/*
 * ByAzen — Windows launcher (ByAzen.exe)
 * -----------------------------------------------------------------------------
 * Двойной клик делает всё сам:
 *
 *   1. находит комплект приложения  app\server.js  рядом с этим .exe
 *   2. находит Node.js (сначала node\node.exe рядом, потом PATH, потом типовые
 *      папки установки)
 *   3. стартует `node server.js --port=N --data=...` невидимо, лог пишется в
 *      %LOCALAPPDATA%\ByAzen\server.log
 *   4. ждёт, пока локальный порт начнёт отвечать, и открывает браузер
 *   5. сам лаунчер выходит — сервер остаётся в фонах
 *
 * Ключи:
 *   --stop        остановить фоновый сервер
 *   --restart     остановить и запустить заново
 *   --no-open     запустить без открытия браузера
 *   --port=N      заданный порт (иначе 3000, дальше первый свободный)
 *   --app=<путь>  явный путь к папке с server.js
 *
 * Подсистема GUI выбрана намеренно: у пользователя не мелькает консольное окно.
 * Сборка: build/windows/build-win.sh (zig cc -target x86_64-windows-gnu)
 */

#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <windows.h>
#include <winsock2.h>
#include <shellapi.h>
#include <shlobj.h>
#include <direct.h>

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define APP_NAME  L"ByAzen"
#define APP_TAG   "ByAzen"
#define STATE_SUB L"\\ByAzen"
#define MAXC      (MAX_PATH * 2)

static WCHAR exe_dir[MAXC];    /* папка, где лежит ByAzen.exe        */
static WCHAR app_dir[MAXC];    /* папка, где лежит server.js         */
static WCHAR state_dir[MAXC];  /* %LOCALAPPDATA%\ByAzen              */
static WCHAR node_path[MAXC];  /* полный путь к node.exe             */
static WCHAR log_path[MAXC];   /* state_dir\server.log               */
static WCHAR pid_path[MAXC];   /* state_dir\server.pid               */
static WCHAR port_path[MAXC];  /* state_dir\server.port              */
static WCHAR data_path[MAXC];  /* state_dir\store.json               */

/* ------------------------------- мелочи ---------------------------------- */

static void wjoin(WCHAR* dst, size_t cap, const WCHAR* part) {
    size_t a = wcslen(dst), b = wcslen(part);
    if (a + b + 1 > cap) b = cap > a + 1 ? cap - a - 1 : 0;
    wcsncpy(dst + a, part, b);
    dst[a + b] = 0;
}

static void from_utf8(WCHAR* dst, size_t cap, const char* src) {
    dst[0] = 0;
    if (!src) return;
    MultiByteToWideChar(CP_UTF8, 0, src, -1, dst, (int)cap);
    dst[cap - 1] = 0;
}

static void to_utf8(char* dst, size_t cap, const WCHAR* src) {
    dst[0] = 0;
    if (!src) return;
    WideCharToMultiByte(CP_UTF8, 0, src, -1, dst, (int)cap, NULL, NULL);
    dst[cap - 1] = 0;
}

static void log_line(const char* msg) {
    FILE* f = _wfopen(log_path, L"ab");
    if (!f) return;
    SYSTEMTIME st;
    GetLocalTime(&st);
    fprintf(f, "[%04d-%02d-%02d %02d:%02d:%02d] %s\n",
            st.wYear, st.wMonth, st.wDay, st.wHour, st.wMinute, st.wSecond, msg);
    fclose(f);
}

/* Ошибка, которую пользователь увидит. Текст — UTF-8. */
static void fail(const char* msg) {
    log_line(msg);
    WCHAR wide[1024];
    from_utf8(wide, 1024, msg);
    MessageBoxW(NULL, wide, APP_NAME, MB_OK | MB_ICONERROR);
}

static int file_exists(const WCHAR* p) {
    DWORD a = GetFileAttributesW(p);
    return a != INVALID_FILE_ATTRIBUTES && !(a & FILE_ATTRIBUTE_DIRECTORY);
}

static void trim_copy(WCHAR* dst, size_t cap, const WCHAR* src) {
    wcsncpy(dst, src, cap - 1);
    dst[cap - 1] = 0;
}

static void make_state_dir(void) {
    WCHAR base[MAX_PATH] = L"";
    if (SUCCEEDED(SHGetFolderPathW(NULL, CSIDL_LOCAL_APPDATA, NULL, 0, base)) && base[0]) {
        trim_copy(state_dir, MAXC, base);
        wjoin(state_dir, MAXC, STATE_SUB);
    } else {
        trim_copy(state_dir, MAXC, exe_dir);
        wjoin(state_dir, MAXC, L"\\.byazen");
    }
    _wmkdir(state_dir);

    WCHAR* vars[] = { log_path, pid_path, port_path, data_path };
    const WCHAR* names[] = { L"\\server.log", L"\\server.pid", L"\\server.port", L"\\store.json" };
    for (int i = 0; i < 4; i++) {
        trim_copy(vars[i], MAXC, state_dir);
        wjoin(vars[i], MAXC, names[i]);
    }
}

/* --------------------------- где лежит приложение ------------------------- */

static int find_app_dir(const WCHAR* hint) {
    const WCHAR* rel[] = { L"\\app\\server.js", L"\\server.js",
                           L"\\resources\\app\\server.js", L"\\ByAzen\\server.js", NULL };
    for (int i = 0; rel[i]; i++) {
        WCHAR cand[MAXC] = L"";
        wjoin(cand, MAXC, exe_dir);
        wjoin(cand, MAXC, rel[i]);
        if (file_exists(cand)) {
            WCHAR* s = wcsrchr(cand, '\\');
            if (s) *s = 0;
            trim_copy(app_dir, MAXC, cand);
            return 1;
        }
    }
    if (hint && hint[0]) {
        WCHAR cand[MAXC] = L"";
        wjoin(cand, MAXC, hint);
        wjoin(cand, MAXC, L"\\server.js");
        if (file_exists(cand)) {
            trim_copy(app_dir, MAXC, hint);
            return 1;
        }
    }
    return 0;
}

/* --------------------------------- node.exe -------------------------------- */

static int try_relative(const WCHAR* rel) {
    WCHAR cand[MAXC] = L"";
    wjoin(cand, MAXC, exe_dir);
    wjoin(cand, MAXC, rel);
    if (!file_exists(cand)) return 0;
    trim_copy(node_path, MAXC, cand);
    return 1;
}

static int find_node(void) {
    if (try_relative(L"\\node\\node.exe")) return 1;
    if (try_relative(L"\\node.exe")) return 1;

    WCHAR found[MAXC] = L"";
    if (SearchPathW(NULL, L"node.exe", NULL, MAXC, found, NULL) > 0 && file_exists(found)) {
        trim_copy(node_path, MAXC, found);
        return 1;
    }

    WCHAR env[MAXC] = L"";
    const WCHAR* vars[] = { L"ProgramFiles", L"ProgramFiles(x86)", L"ProgramW6432", L"LOCALAPPDATA", NULL };
    const WCHAR* tails[] = { L"\\nodejs\\node.exe", L"\\Programs\\nodejs\\node.exe", NULL };
    for (int v = 0; vars[v]; v++) {
        if (!GetEnvironmentVariableW(vars[v], env, MAXC)) continue;
        for (int t = 0; tails[t]; t++) {
            WCHAR cand[MAXC] = L"";
            wjoin(cand, MAXC, env);
            wjoin(cand, MAXC, tails[t]);
            if (file_exists(cand)) {
                trim_copy(node_path, MAXC, cand);
                return 1;
            }
        }
    }
    return 0;
}

/* ---------------------------------- порты ---------------------------------- */

static int port_free(int port) {
    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return 0;
    u_long nonblock = 1;
    ioctlsocket(s, FIONBIO, &nonblock);
    struct sockaddr_in a;
    memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET;
    a.sin_port = htons((u_short)port);
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    int rc = bind(s, (struct sockaddr*)&a, sizeof(a));
    closesocket(s);
    return rc == 0;
}

static int port_listening(int port) {
    SOCKET s = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (s == INVALID_SOCKET) return 0;
    u_long nonblock = 1;
    ioctlsocket(s, FIONBIO, &nonblock);
    struct sockaddr_in a;
    memset(&a, 0, sizeof(a));
    a.sin_family = AF_INET;
    a.sin_port = htons((u_short)port);
    a.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    connect(s, (struct sockaddr*)&a, sizeof(a));
    fd_set writable;
    FD_ZERO(&writable);
    FD_SET(s, &writable);
    struct timeval tv;
    tv.tv_sec = 0;
    tv.tv_usec = 300000;
    int ready = select(0, NULL, &writable, NULL, &tv);
    int ok = 0;
    if (ready == 1) {
        int err = 0;
        int len = sizeof(err);
        getsockopt(s, SOL_SOCKET, SO_ERROR, (char*)&err, &len);
        ok = (err == 0);
    }
    closesocket(s);
    return ok;
}

static int read_int_file(const WCHAR* path, int* out) {
    FILE* f = _wfopen(path, L"rb");
    if (!f) return 0;
    char buf[32] = { 0 };
    size_t got = fread(buf, 1, sizeof(buf) - 1, f);
    fclose(f);
    if (!got) return 0;
    *out = atoi(buf);
    return *out > 0;
}

static void write_int_file(const WCHAR* path, int value) {
    FILE* f = _wfopen(path, L"wb");
    if (!f) return;
    fprintf(f, "%d\n", value);
    fclose(f);
}

static int choose_port(int wanted) {
    WCHAR ev[32] = L"";
    if (wanted <= 0 && GetEnvironmentVariableW(L"BYAZEN_PORT", ev, 32) > 0) {
        int p = _wtoi(ev);
        if (p > 0 && p < 65536) wanted = p;
    }
    if (wanted > 0 && port_free(wanted)) return wanted;
    for (int p = 3000; p <= 3120; p++) {
        if (port_free(p)) return p;
    }
    /* всё занято — всё равно пробуем заданный: сервер сам сообщит о проблеме */
    return wanted;
}

/* -------------------------------- сервер ----------------------------------- */

static DWORD start_server(int port) {
    WCHAR cmdline[MAXC * 3] = L"";
    wjoin(cmdline, MAXC * 3, L"\"");
    wjoin(cmdline, MAXC * 3, node_path);
    wjoin(cmdline, MAXC * 3, L"\" \"");
    wjoin(cmdline, MAXC * 3, app_dir);
    wjoin(cmdline, MAXC * 3, L"\\server.js\" --port=");
    WCHAR digits[16];
    char num[16];
    snprintf(num, sizeof(num), "%d", port);
    from_utf8(digits, 16, num);
    wjoin(cmdline, MAXC * 3, digits);
    wjoin(cmdline, MAXC * 3, L" --data=\"");
    wjoin(cmdline, MAXC * 3, data_path);
    wjoin(cmdline, MAXC * 3, L"\"");

    /* node.exe — консольная программа: CREATE_NO_WINDOW прячет окно, а
     * перенаправленные ручки отправляют вывод в файл лога. */
    SECURITY_ATTRIBUTES sa;
    memset(&sa, 0, sizeof(sa));
    sa.nLength = sizeof(sa);
    sa.bInheritHandle = TRUE;
    HANDLE log = CreateFileW(log_path, FILE_APPEND_DATA, FILE_SHARE_READ | FILE_SHARE_WRITE,
                             &sa, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL, NULL);
    HANDLE nul = CreateFileW(L"nul", GENERIC_READ | GENERIC_WRITE, FILE_SHARE_READ | FILE_SHARE_WRITE,
                             &sa, OPEN_EXISTING, FILE_ATTRIBUTE_NORMAL, NULL);

    STARTUPINFOW si;
    memset(&si, 0, sizeof(si));
    si.cb = sizeof(si);
    if (log && log != INVALID_HANDLE_VALUE) {
        si.dwFlags = STARTF_USESTDHANDLES;
        si.hStdOutput = log;
        si.hStdError = log;
        si.hStdInput = (nul && nul != INVALID_HANDLE_VALUE) ? nul : NULL;
    }

    PROCESS_INFORMATION pi;
    memset(&pi, 0, sizeof(pi));

    BOOL ok = CreateProcessW(NULL, cmdline, NULL, NULL, TRUE,
                             CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP,
                             NULL, app_dir, &si, &pi);

    if (log) CloseHandle(log);
    if (nul != INVALID_HANDLE_VALUE) CloseHandle(nul);

    if (!ok) {
        char msg[192];
        snprintf(msg, sizeof(msg), "CreateProcess(node.exe) failed, GetLastError=%lu", GetLastError());
        fail(msg);
        return 0;
    }

    write_int_file(pid_path, (int)pi.dwProcessId);
    write_int_file(port_path, port);
    CloseHandle(pi.hThread);

    for (int waited = 0; waited < 45000; waited += 200) {
        if (port_listening(port)) {
            char msg[128];
            snprintf(msg, sizeof(msg), "server listening on 127.0.0.1:%d (pid %lu)", port, pi.dwProcessId);
            log_line(msg);
            CloseHandle(pi.hProcess);
            return pi.dwProcessId;
        }
        DWORD code = 0;
        if (GetExitCodeProcess(pi.hProcess, &code) && code != STILL_ACTIVE) {
            CloseHandle(pi.hProcess);
            fail("Сервер завершился сразу после запуска.\n\nОткройте %LOCALAPPDATA%\\ByAzen\\server.log "
                 "— там точная причина. Чаще всего это слишком старый Node.js (нужен 18.17 или новее).");
            return 0;
        }
        Sleep(200);
    }

    CloseHandle(pi.hProcess);
    char msg[128];
    snprintf(msg, sizeof(msg), "server did not answer on port %d within 45 s", port);
    fail(msg);
    return 0;
}

/* ------------------------------ статус / стоп ------------------------------ */

static int running_pid(void) {
    int pid = 0;
    if (!read_int_file(pid_path, &pid) || pid <= 0) return 0;
    HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, (DWORD)pid);
    if (!h) return 0;
    DWORD code = 0;
    int alive = GetExitCodeProcess(h, &code) && code == STILL_ACTIVE;
    CloseHandle(h);
    return alive ? pid : 0;
}

static void stop_server(void) {
    int pid = running_pid();
    if (!pid) {
        DeleteFileW(pid_path);
        return;
    }
    HANDLE h = OpenProcess(PROCESS_TERMINATE | SYNCHRONIZE, FALSE, (DWORD)pid);
    if (h) {
        TerminateProcess(h, 0);
        WaitForSingleObject(h, 3000);
        CloseHandle(h);
        char msg[64];
        snprintf(msg, sizeof(msg), "stopped server pid %d", pid);
        log_line(msg);
    }
    DeleteFileW(pid_path);
}

/* -------------------------------- браузер ---------------------------------- */

static void open_url(const WCHAR* url) {
    HINSTANCE rc = ShellExecuteW(NULL, L"open", url, NULL, NULL, SW_SHOWNORMAL);
    if ((INT_PTR)rc > 32) return;
    /* если ассоциация http не настроена — пробуем через cmd /c start */
    WCHAR cmd[MAXC] = L"";
    wjoin(cmd, MAXC, L"cmd.exe /c start \"\" ");
    wjoin(cmd, MAXC, url);
    STARTUPINFOW si;
    memset(&si, 0, sizeof(si));
    si.cb = sizeof(si);
    PROCESS_INFORMATION pi;
    memset(&pi, 0, sizeof(pi));
    WCHAR prog[MAXC] = L"";
    wjoin(prog, MAXC, L"cmd.exe");
    WCHAR args[MAXC] = L"";
    wjoin(args, MAXC, L"/c start \"\" ");
    wjoin(args, MAXC, url);
    CreateProcessW(prog, args, NULL, NULL, FALSE, CREATE_NO_WINDOW, NULL, NULL, &si, &pi);
    if (pi.hProcess) {
        CloseHandle(pi.hProcess);
        CloseHandle(pi.hThread);
    }
    log_line("ShellExecute failed, used cmd /c start");
}

static void open_site(int port) {
    WCHAR url[64] = L"";
    wjoin(url, 64, L"http://localhost:");
    char num[16];
    snprintf(num, sizeof(num), "%d", port);
    WCHAR digits[16];
    from_utf8(digits, 16, num);
    wjoin(url, 64, digits);
    open_url(url);
}

/* ---------------------------------- main ----------------------------------- */

int WINAPI wWinMain(HINSTANCE hInst, HINSTANCE hPrev, LPWSTR lpCmd, int nShow) {
    (void)hInst;
    (void)hPrev;
    (void)lpCmd;
    (void)nShow;

    WCHAR raw[MAX_PATH] = L"";
    GetModuleFileNameW(NULL, raw, MAX_PATH);
    WCHAR* slash = wcsrchr(raw, L'\\');
    if (slash) *slash = 0;
    trim_copy(exe_dir, MAXC, raw);

    make_state_dir();
    log_line("=== ByAzen launcher ===");

    WSADATA wsa;
    WSAStartup(MAKEWORD(2, 2), &wsa);

    int want_port = 0;
    int do_stop = 0;
    int do_restart = 0;
    int do_open = 1;
    WCHAR hint[MAXC] = L"";

    int argc = 0;
    LPWSTR* argv = CommandLineToArgvW(GetCommandLineW(), &argc);
    for (int i = 1; i < argc; i++) {
        const WCHAR* a = argv[i];
        if (!wcsicmp(a, L"--stop")) do_stop = 1;
        else if (!wcsicmp(a, L"--restart")) do_restart = 1;
        else if (!wcsicmp(a, L"--no-open")) do_open = 0;
        else if (!wcsnicmp(a, L"--port=", 7)) want_port = _wtoi(a + 7);
        else if (!wcsnicmp(a, L"--app=", 6)) trim_copy(hint, MAXC, a + 6);
        else if (wcslen(a) >= 3 && a[0] != L'-' && a[1] == L':' && a[2] == L'\\') trim_copy(hint, MAXC, a);
    }
    if (argv) LocalFree(argv);

    if (do_stop && !do_restart) {
        stop_server();
        WSACleanup();
        return 0;
    }
    if (do_restart) stop_server();

    /* сервер уже живёт? тогда просто показываем страницу */
    int saved_port = 0;
    if (running_pid() && read_int_file(port_path, &saved_port) && port_listening(saved_port)) {
        log_line("reusing the running server");
        if (do_open) open_site(saved_port);
        WSACleanup();
        return 0;
    }
    DeleteFileW(pid_path);

    if (!find_app_dir(hint)) {
        fail("Не найден app\\server.js рядом с ByAzen.exe.\n\n"
             "Распакуйте архив ByAzen-windows-x64.zip целиком и запускайте ByAzen.exe "
             "из папки ByAzen — структуру папок менять не нужно.");
        WSACleanup();
        return 1;
    }

    if (!find_node()) {
        fail("Не найден Node.js — нужна версия 18.17 или новее.\n\n"
             "1) установите Node.js LTS с https://nodejs.org (можно portable-архив),\n"
             "2) запустите ByAzen.exe ещё раз.\n\n"
             "Альтернатива: распакуйте portable Node.js в папку node рядом с ByAzen.exe "
             "(чтобы получилось node\\node.exe) — тогда ничего ставить не нужно.");
        open_url(L"https://nodejs.org/en/download");
        WSACleanup();
        return 1;
    }

    char node_utf[MAXC], app_utf[MAXC], msg[MAXC * 2 + 64];
    to_utf8(node_utf, MAXC, node_path);
    to_utf8(app_utf, MAXC, app_dir);
    snprintf(msg, sizeof(msg), "node=%s app=%s", node_utf, app_utf);
    log_line(msg);

    int port = choose_port(want_port);
    if (!port) {
        fail("Не нашёл свободный порт в диапазоне 3000-3120. Закройте другие приложения или задайте порт: ByAzen.exe --port=8080");
        WSACleanup();
        return 1;
    }

    DWORD pid = start_server(port);
    if (!pid) {
        WSACleanup();
        return 1;
    }
    if (do_open) open_site(port);
    WSACleanup();
    return 0;
}
