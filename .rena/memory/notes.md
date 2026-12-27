# Notes
_Standalone, high-gain facts: learned facts about the environment, project, provider, or tools worth repeating to future sessions. Not a task log, but you may include a terse running conclusion or outcome that the future session would otherwise need to learn again. Include exact identifiers (file paths, CLI forms, functions, config keys, error strings, issue/PR numbers) needed to reproduce or continue the work verbatim. Group related facts under inline headings. Don't record routine tool usage or facts recoverable from the repo._

**Toolchain / sandbox**
- Windows cross-compile works here: `pip install ziglang` in a venv → `ZIG=/tmp/zigenv/lib/python3.11/site-packages/ziglang/zig` (v0.17.1; `/tmp/zigenv/bin/zig` does NOT exist). No mingw, no wine, no NSIS, no rustc/go; `zip`, ImageMagick, node v22.22.3 present; `file` NOT installed; system `pip` blocked by PEP 668 (use venv).
- GUI-subsystem exe: `zig cc -target x86_64-windows-gnu -municode -O2 -std=c17 -Wl,--subsystem,windows -Wl,-s launcher.c app.res -o ByAzen.exe -lws2_32 -lshell32`. Plain `WinMain`+`-mwindows` → clang warns `-mwindows` unused and subsystem stays console; `-municode` needs `wWinMain`.
- Resources embed fine: `zig rc a.rc a.res` then pass `a.res` to `zig cc` → `.rsrc` section appears (icons+VERSIONINFO+manifest). Put numeric constants in the .rc (`#define IDI_APPICON 101`, `RT_MANIFEST 24`, `VS_VERSION_INFO 1`, `VOS_NT_WINDOWS32 0x00040004L`, `VFT_APP 1`); `#include <winres.h>` is unreliable there.
- Exe result: 103,936 bytes, imports only kernel32/user32/shell32/ws2_32 + `api-ms-win-crt-*` (UCRT) → no runtime DLLs to ship.
- `pip install ziglang` into venv + `zip` is enough to produce a real Windows PE.

**Network / publishing limits (hard, verified twice)**
- `uploads.github.com` is blocked at TLS (`curl: (35) SSL_ERROR_SYSCALL`, `gh release create <file>` → `Post .../assets: EOF`) → **release asset uploads are impossible from this sandbox**; `api.github.com`, `github.com`, `codeload` work.
- Working binary-delivery recipe: commit the artifact (`releases/ByAzen-windows-x64.zip` + `.sha256`), push, `git tag` + push tag, create the release page with `gh release create <tag> --title --notes` (no assets), and hand out the API-confirmed `download_url`: `https://raw.githubusercontent.com/gggvkvh405-rgb/ByAzenBr/win-v1.0.0/releases/ByAzen-windows-x64.zip` (verify with `gh api "repos/<o>/<r>/contents/<path>?ref=<tag>" --jq .download_url`).
- Outbound hosts limited to github.com/codeload/api.github.com/registry.npmjs.org/pypi/files.pythonhosted.org — nodejs.org (portable Node) cannot be fetched here, so the exe is shipped as a Node-requiring launcher instead of a bundled runtime.

**App internals worth knowing (ByAzen)**
- Tests: `npm test` = `node --test test/*.test.js` → **44 pass / 0 fail**; API surface has **no** `/api/session/clear`, `/api/state`, `/api/settings` — real routes: `/api/health`, `/api/config`, `/api/state` (GET only), `/api/tabs` (PUT `{tabs,activeTab}`), `/api/tiles`, `/api/history`, `/api/bookmarks`, `/api/downloads`, `/api/suggest`, `/api/meta`, `/api/reader`, `/api/resolve`, `/api/cookies` (DELETE), `/api/wipe` (POST, used by clearOnExit beacon).
- `server.js` CLI flags (Windows launcher passes them): `node server.js --port=N --data=<file> --host=H --quiet`; on `EADDRINUSE` it auto-tries the next port up to +20 (`listen(port, retries)`, banner via `banner(port)`).
- Windows launcher: payload `app\server.js` beside `ByAzen.exe`; state in `%LOCALAPPDATA%\ByAzen\{server.log,server.pid,server.port,store.json}`; flags `--stop --restart --no-open --port=N --app=<dir>`; node search order `.\node\node.exe` → `.\node.exe` → `SearchPathW("node.exe")` → `%ProgramFiles%`, `%ProgramFiles(x86)%`, `%ProgramW6432%`, `%LOCALAPPDATA%\Programs\nodejs`; missing Node → MessageBox + opens `https://nodejs.org/en/download`.
- `store.js` `mkdirSync(path.dirname(file), {recursive:true})` → `--data` into %LOCALAPPDATA% works without pre-creating folders.
- Packaging details: Windows `.bat`/`.txt` need CRLF (`sed -i 's/$/\r/'`), and the user-facing `.txt` wants a UTF-8 BOM (`printf '\xEF\xBB\xBF' | cat - f > t && mv t f`) so Cyrillic renders in Notepad.

**Repo / delivery state (as of this session)**
- Commits on `arena/4c46639e-byazenbr`: `4a5174e` (feat browser) → `f87be39` (chore) → `7e1578d` (feat windows exe), pushed; tag `win-v1.0.0` = `7e1578d`; release page `https://github.com/gggvkvh405-rgb/ByAzenBr/releases/tag/win-v1.0.0`; PR-creation link `https://github.com/gggvkvh405-rgb/ByAzenBr/pull/new/arena/4c46639e-byazenbr`.
- Live preview: `start_process node server.js` → process_id `byazen-browser-dd4d076b`, pid 6907, `0.0.0.0:3000`. `data/store.json` intentionally absent (fresh state); repo has `.gitignore` for `data/` and `dist/`; built artifact tracked at `releases/`.
