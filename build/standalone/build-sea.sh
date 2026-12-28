#!/usr/bin/env bash
# -----------------------------------------------------------------------------
# ByAzen → ОДИН НАТИВНЫЙ exe: Node.js + сервер + весь интерфейс в одном файле.
# Ничего ставить не нужно: скачал ByAzen.exe → двойной клик → браузер открылся.
#
# Технология — Node SEA (single executable application): собранный esbuild-ом
# CommonJS-бандл сервера вшивается в официальный бинарник Node.js утилитой
# postject; файлы public/ и package.json едут как SEA-ассеты (читаются через
# node:sea, см. server/lib/embedded.js).
#
#   ./build/standalone/build-sea.sh              # windows + linux-проверка
#   ./build/standalone/build-sea.sh --win        # только ByAzen.exe
#   ./build/standalone/build-sea.sh --linux      # только локальная проверка
#   ./build/standalone/build-sea.sh --no-zip
#   NODE_VERSION=22.20.0 ./build/standalone/build-sea.sh
#
# Бинарники Node берутся с PyPI (колесо nodejs-wheel-binaries = официальные
# сборки Node), кэш в /tmp/sea.
# -----------------------------------------------------------------------------
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

NODE_VERSION="${NODE_VERSION:-22.20.0}"
CACHE="${SEA_CACHE:-/tmp/sea}"
OUT="dist/standalone"
TMP="build/tmp"
VERSION="$(node -p "require('./package.json').version")"
FUSE="NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"
DO_WIN=1
DO_LINUX=1
MAKE_ZIP=1
for arg in "$@"; do
  case "$arg" in
    --win) DO_LINUX=0 ;;
    --linux) DO_WIN=0 ;;
    --no-zip) MAKE_ZIP=0 ;;
    --node=*) NODE_VERSION="${arg#*=}" ;;
    -h|--help) sed -n '2,26p' "$0"; exit 0 ;;
    *) echo "неизвестный ключ: $arg" >&2; exit 2 ;;
  esac
done

command -v curl >/dev/null 2>&1 || { echo "нужен curl" >&2; exit 1; }
command -v unzip >/dev/null 2>&1 || { echo "нужен unzip" >&2; exit 1; }
[ -x node_modules/.bin/postject ] || npm i -D postject >/dev/null
[ -x node_modules/.bin/esbuild ] || npm i -D esbuild >/dev/null

mkdir -p "$CACHE" "$OUT" "$TMP"

echo "==> ByAzen $VERSION · единый exe (Node SEA) · Node $NODE_VERSION"

# --- 1. рантайм Node (win + linux) из колёс PyPI -----------------------------
fetch_node() { # $1 = platform substring (win_amd64 | manylinux_2_17_x86_64), $2 = dest file
  local want="$1" dest="$2"
  if [ -f "$dest" ]; then echo "    runtime    $(basename "$dest") уже в кэше"; return; fi
  echo "    качаю Node $NODE_VERSION ($want) с PyPI..."
  local url
  url="$(NODE_VERSION="$NODE_VERSION" WANT="$want" python3 - <<'PY'
import json, os, urllib.request
want = os.environ['WANT']
ver = os.environ['NODE_VERSION']
data = json.load(urllib.request.urlopen(f'https://pypi.org/pypi/nodejs-wheel-binaries/{ver}/json'))
for f in data['urls']:
    if want in f['filename'] and f['filename'].endswith('.whl'):
        print(f['url'])
        break
else:
    raise SystemExit(f'нет колеса {want} для nodejs-wheel-binaries {ver}')
PY
)"
  [ -n "$url" ] || { echo "не получились URL для $want" >&2; return 1; }
  curl -sSL --fail -o "$TMP/runtime.whl" "$url"
  local dir="$CACHE/$want"
  rm -rf "$dir"; mkdir -p "$dir"
  unzip -qo "$TMP/runtime.whl" -d "$dir"
  local found
  found="$(find "$dir" -type f \( -name 'node.exe' -o -name 'node' \) | head -1)"
  [ -n "$found" ] || { echo "в колесе нет бинарника node" >&2; return 1; }
  mkdir -p "$(dirname "$dest")"
  cp "$found" "$dest"
  chmod +x "$dest" 2>/dev/null || true
  rm -f "$TMP/runtime.whl"
  echo "    runtime    -> $dest ($(du -h "$dest" | cut -f1))"
}

WIN_NODE="$CACHE/node.exe"
LINUX_NODE="$CACHE/node"
if [ "$DO_WIN" = 1 ]; then fetch_node win_amd64 "$WIN_NODE"; fi
if [ "$DO_LINUX" = 1 ]; then fetch_node manylinux_2_17_x86_64 "$LINUX_NODE"; fi
RUNTIME_NODE="${DO_LINUX:+$LINUX_NODE}"
[ -n "$RUNTIME_NODE" ] && [ -f "$RUNTIME_NODE" ] || RUNTIME_NODE="$WIN_NODE"
# blob генерирует любой node той же версии — берём linux, если он есть
[ -x "${LINUX_NODE:-/nonexistent}" ] && BLOB_NODE="$LINUX_NODE" || BLOB_NODE="$(command -v node)"

# --- 2. бандл сервера ---------------------------------------------------------
./node_modules/.bin/esbuild server.js \
  --bundle --platform=node --format=cjs --target=node22 \
  --charset=utf8 --keep-names --log-level=error \
  --outfile=byazen-bundle.cjs
echo "    bundle     -> byazen-bundle.cjs ($(du -h byazen-bundle.cjs | cut -f1))"

# --- 3. конфиг SEA + blob -----------------------------------------------------
node build/standalone/sea-config.mjs byazen-bundle.cjs "$TMP/sea-config.json"
rm -f "$TMP/sea-prep.blob"
BYAZEN_NO_CA_PROBE=1 "$BLOB_NODE" --experimental-sea-config "$TMP/sea-config.json"
[ -f "$TMP/sea-prep.blob" ] || { echo "node не создал sea-prep.blob" >&2; exit 1; }
echo "    blob       -> $TMP/sea-prep.blob ($(du -h "$TMP/sea-prep.blob" | cut -f1))"

# --- 4. linux-сборка и проверка ----------------------------------------------
if [ "$DO_LINUX" = 1 ]; then
  cp "$LINUX_NODE" "$OUT/ByAzen"
  chmod +x "$OUT/ByAzen"
  if command -v objcopy >/dev/null 2>&1; then
    objcopy --remove-section .note.gnu.property "$OUT/ByAzen" 2>/dev/null || true
  fi
  ./node_modules/.bin/postject "$OUT/ByAzen" NODE_SEA_BLOB "$TMP/sea-prep.blob" \
    --sentinel-fuse "$FUSE" --overwrite >/dev/null
  echo "    linux exe  -> $OUT/ByAzen ($(du -h "$OUT/ByAzen" | cut -f1))"
  bash build/standalone/smoke-test.sh "$OUT/ByAzen"
fi

# --- 5. windows exe ------------------------------------------------------------
if [ "$DO_WIN" = 1 ]; then
  cp "$WIN_NODE" "$OUT/ByAzen.exe"
  ./node_modules/.bin/postject "$OUT/ByAzen.exe" NODE_SEA_BLOB "$TMP/sea-prep.blob" \
    --sentinel-fuse "$FUSE" --overwrite >/dev/null
  echo "    win exe    -> $OUT/ByAzen.exe ($(du -h "$OUT/ByAzen.exe" | cut -f1))"
  python3 build/standalone/pe-check.py "$OUT/ByAzen.exe"
fi

# --- 6. архив ----------------------------------------------------------------
# единый exe + иконка + ярлык: папка ByAzen/, чтобы распаковка была опрятной
if [ "$MAKE_ZIP" = 1 ] && [ "$DO_WIN" = 1 ]; then
  STAGE="dist/onefile/ByAzen"
  rm -rf dist/onefile; mkdir -p "$STAGE"
  cp "$OUT/ByAzen.exe" "$STAGE/ByAzen.exe"
  cp public/assets/icons/favicon.ico "$STAGE/ByAzen.ico"
  cp "build/standalone/README-STANDALONE.txt" "$STAGE/README-STANDALONE.txt"
  cp "build/standalone/Create Shortcut.bat" "$STAGE/Create Shortcut.bat"
  cat > "$STAGE/Stop ByAzen.bat" <<'BAT'
@echo off
"%~dp0ByAzen.exe" --stop
BAT
  for f in "$STAGE/README-STANDALONE.txt" "$STAGE/Create Shortcut.bat" "$STAGE/Stop ByAzen.bat"; do
    sed -i 's/\r$//; s/$/\r/' "$f"
  done
  printf '\xEF\xBB\xBF' | cat - "$STAGE/README-STANDALONE.txt" > "$STAGE/.t" && mv "$STAGE/.t" "$STAGE/README-STANDALONE.txt"

  ZIP="dist/ByAzen-${VERSION}-win-x64-onefile.zip"
  rm -f "$ZIP"
  (cd dist/onefile && zip -qr "$ROOT/$ZIP" ByAzen)
  (cd dist && sha256sum "$(basename "$ZIP")" > "$(basename "$ZIP").sha256")
  echo "==> ${ZIP} ($(du -h "$ZIP" | cut -f1))"
fi

echo "готово: $OUT"
