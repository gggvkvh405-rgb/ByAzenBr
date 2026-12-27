#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# Сборка Windows-дистрибутива ByAzen: ByAzen.exe + app/ + zip-архив.
#
#   ./build/windows/build-win.sh                 # обычная сборка
#   ./build/windows/build-win.sh --node=DIR      # положить portable Node.js в node\
#   ./build/windows/build-win.sh --no-zip
#   ZIG=/path/to/zig ./build/windows/build-win.sh
#
# Нужен zig (кросс-компилятор для x86_64-windows-gnu), например:
#   python3 -m venv /tmp/zigenv && /tmp/zigenv/bin/pip install ziglang
#   ZIG=/tmp/zigenv/lib/python3.11/site-packages/ziglang/zig
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

ZIG="${ZIG:-zig}"
TARGET="x86_64-windows-gnu"
NODE_DIR=""
MAKE_ZIP=1
for arg in "$@"; do
  case "$arg" in
    --node=*) NODE_DIR="${arg#*=}" ;;
    --target=*) TARGET="${arg#*=}" ;;
    --no-zip) MAKE_ZIP=0 ;;
    -h|--help) sed -n '2,16p' "$0"; exit 0 ;;
    *) echo "неизвестный ключ: $arg" >&2; exit 2 ;;
  esac
done

[ -x "$ZIG" ] || { echo "zig не найден (ZIG=$ZIG). Установите: pip install ziglang" >&2; exit 1; }
command -v zip >/dev/null 2>&1 || { echo "нужен zip (apt install zip)" >&2; exit 1; }

VERSION="$(node -p "require('./package.json').version")"
NAME="ByAzen"
OUT="dist/windows"
STAGE="$OUT/$NAME"
RES="build/tmp"
APPNAME="ByAzen-windows-x64"

echo "==> ByAzen $VERSION · $TARGET · zig $($ZIG version)"

rm -rf "$STAGE"
mkdir -p "$STAGE/app" "$RES" "$OUT"

# --- 1. ресурсы (иконка + версия + манифест) ---------------------------------
ICON="public/assets/icons/favicon.ico"
[ -f "$ICON" ] || { echo "нет иконки $ICON — сначала ./build/make-icons.sh" >&2; exit 1; }
cp "$ICON" "$RES/app.ico"
cp "build/windows/app.manifest" "$RES/app.manifest"

# константы прописаны числами: zig rc не тянет winres.h из mingw
cat > "$RES/app.rc" <<RC
#define IDI_APPICON      101
#define RT_MANIFEST      24
#define VS_VERSION_INFO  1
#define VOS_NT_WINDOWS32 0x00040004L
#define VFT_APP          0x00000001L
#define VFT2_UNKNOWN     0x00000000L

IDI_APPICON ICON "app.ico"
1 RT_MANIFEST "app.manifest"

VS_VERSION_INFO VERSIONINFO
 FILEVERSION ${VERSION//./,},0
 PRODUCTVERSION ${VERSION//./,},0
 FILEFLAGSMASK 0x3fL
 FILEFLAGS 0x0L
 FILEOS VOS_NT_WINDOWS32
 FILETYPE VFT_APP
 FILESUBTYPE VFT2_UNKNOWN
BEGIN
    BLOCK "StringFileInfo"
    BEGIN
        BLOCK "040904b0"
        BEGIN
            VALUE "CompanyName",  "ByAzen\0"
            VALUE "FileDescription", "ByAzen browser launcher\0"
            VALUE "FileVersion", "$VERSION\0"
            VALUE "InternalName", "ByAzen\0"
            VALUE "LegalCopyright", "MIT License\0"
            VALUE "OriginalFilename", "ByAzen.exe\0"
            VALUE "ProductName", "ByAzen\0"
            VALUE "ProductVersion", "$VERSION\0"
        END
    END
    BLOCK "VarFileInfo"
    BEGIN
        VALUE "Translation", 0x0409, 1200
    END
END
RC

"$ZIG" rc "$RES/app.rc" "$RES/app.res" >/dev/null
echo "    resources -> $RES/app.res ($(wc -c <"$RES/app.res") bytes)"

# --- 2. лаунчер ---------------------------------------------------------------
CFLAGS=(-target "$TARGET" -municode -O2 -std=c17 -Wall -Wextra
        -Wl,--subsystem,windows -Wl,-s)
"$ZIG" cc "${CFLAGS[@]}" build/windows/launcher.c "$RES/app.res" \
  -o "$STAGE/ByAzen.exe" -lws2_32 -lshell32
chmod +x "$STAGE/ByAzen.exe"
echo "    launcher  -> $STAGE/ByAzen.exe ($(du -h "$STAGE/ByAzen.exe" | cut -f1))"

# --- 3. приложение (сервер + фронтенд) ---------------------------------------
cp server.js package.json LICENSE "$STAGE/app/"
cp -r server public "$STAGE/app/"
rm -rf "$STAGE/app/public/.." 2>/dev/null || true
find "$STAGE/app" -name '.DS_Store' -delete
[ -d data ] && echo "    (папка data/ в архив не попадает — состояние пишется в %LOCALAPPDATA%\\ByAzen)"

# --- 4. portable Node.js (опционально) ---------------------------------------
if [ -n "$NODE_DIR" ]; then
  [ -f "$NODE_DIR/node.exe" ] || { echo "в $NODE_DIR нет node.exe" >&2; exit 1; }
  mkdir -p "$STAGE/node"
  cp "$NODE_DIR"/*.dll "$NODE_DIR/node.exe" "$STAGE/node/" 2>/dev/null || true
  cp -r "$NODE_DIR/node_modules" "$STAGE/node/" 2>/dev/null || true
  echo "    node      -> $STAGE/node/"
fi

# --- 5. тексты и исходники ---------------------------------------------------
cp "build/windows/README-WINDOWS.txt" "$STAGE/README-WINDOWS.txt"
cp README.md "$STAGE/README.md"
mkdir -p "$STAGE/src"
cp build/windows/launcher.c build/windows/app.manifest build/windows/build-win.sh "$STAGE/src/"
cat > "$STAGE/Stop ByAzen.bat" <<'BAT'
@echo off
"%~dp0ByAzen.exe" --stop
echo ByAzen server stopped.
timeout /t 2 >nul
BAT
cat > "$STAGE/Restart ByAzen.bat" <<'BAT'
@echo off
"%~dp0ByAzen.exe" --restart
BAT

# cmd.exe и Блокнот любят CRLF; BOM нужен, чтобы кириллица открылась корректно
for f in "$STAGE/Stop ByAzen.bat" "$STAGE/Restart ByAzen.bat" "$STAGE/README-WINDOWS.txt"; do
  sed -i 's/\r$//; s/$/\r/' "$f"
done
printf '\xEF\xBB\xBF' | cat - "$STAGE/README-WINDOWS.txt" > "$STAGE/.tmp.txt" && mv "$STAGE/.tmp.txt" "$STAGE/README-WINDOWS.txt"

# --- 6. архив ----------------------------------------------------------------
if [ "$MAKE_ZIP" = "1" ]; then
  rm -f "dist/$APPNAME.zip"
  (cd "$OUT" && zip -qr "../../dist/$APPNAME.zip" "$NAME")
  echo "==> dist/$APPNAME.zip ($(du -h "dist/$APPNAME.zip" | cut -f1))"
fi

echo "готово: $STAGE"
