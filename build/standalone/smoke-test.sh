#!/usr/bin/env bash
# Проверка собранного standalone-бинаря на этой машине (linux-сборка = тот же код,
# что и в ByAzen.exe: одинаковый bundle, одинаковый снапшот файлов).
set -uo pipefail

BIN="${1:?usage: smoke-test.sh <path-to-binary>}"
PORT="${BYAZEN_SMOKE_PORT:-4321}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
WORK="$(mktemp -d /tmp/byazen-smoke.XXXXXX)"
export BYAZEN_HOME="$WORK/state"
export BYAZEN_NO_CA_PROBE=1

fails=0
pass() { echo "  ok   $1"; }
fail() { echo "  FAIL $1"; fails=$((fails + 1)); }

code() { curl -s -m 10 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT$1"; }
body() { curl -s -m 10 "http://127.0.0.1:$PORT$1"; }

echo "==> smoke: $BIN (порт $PORT, состояние $BYAZEN_HOME)"
"$BIN" --port="$PORT" --no-open >"$WORK/run.log" 2>&1 &
PID=$!

ready=0
for _ in $(seq 1 40); do
  if curl -s -m 2 -o /dev/null "http://127.0.0.1:$PORT/api/health"; then ready=1; break; fi
  sleep 0.4
done
[ "$ready" = 1 ] && pass "сервер поднялся из одного файла" || { fail "сервер не поднялся"; cat "$WORK/run.log"; }

for path in / /api/health /api/config /styles/base.css /styles/shell.css /js/app.js /js/engine.js \
            /inject/interceptor.js /manifest.webmanifest /assets/icons/icon-192.png /assets/icons/favicon.ico \
            /assets/wallpapers/manga-noir.jpg; do
  case "$path" in
    /inject/interceptor.js|/manifest.webmanifest|/styles/*|/js/*|/assets/*) want=200 ;;
    *) want=200 ;;
  esac
  got="$(code "$path")"
  if [ "$got" = "$want" ]; then pass "GET $path → $got"; else fail "GET $path → $got (ожидалось $want)"; fi
done

html="$(body /)"
case "$html" in *BYAZEN*) pass "в index.html есть словоmark BYAZEN" ;; *) fail "index.html не похож на интерфейс" ;; esac
case "$html" in *"/styles/shell.css"*) pass "index.html ссылается на снапшот-ресурсы" ;; *) fail "нет ссылки на shell.css" ;; esac

code_health="$(body /api/health)"
case "$code_health" in *'"ok":true'*) pass "/api/health отвечает корректно" ;; *) fail "/api/health: $code_health" ;; esac

curl -s -m 8 -X PUT -H 'content-type: application/json' \
  -d '{"tabs":[{"id":"smoke","url":"byazen://newtab","title":"Smoke","stack":["byazen://newtab"],"stackIndex":0}],"activeTab":"smoke"}' \
  "http://127.0.0.1:$PORT/api/tabs" >/dev/null
curl -s -m 8 -X POST -H 'content-type: application/json' -d '{"url":"https://example.com","title":"Example"}' \
  "http://127.0.0.1:$PORT/api/history" >/dev/null
sleep 1.5
if [ -f "$BYAZEN_HOME/store.json" ]; then
  pass "состояние пишется в BYAZEN_HOME (вне папки бинаря)"
  grep -q 'example.com' "$BYAZEN_HOME/store.json" && pass "история попала в store.json" || fail "в store.json нет истории"
else
  fail "нет $BYAZEN_HOME/store.json"
fi

# второй экземпляр не должен плодить сервер
"$BIN" --port="$PORT" >"$WORK/second.log" 2>&1
sleep 1
if [ "$(code /api/health)" = 200 ]; then pass "повторный запуск не сломал работающий сервер"; else fail "повторный запуск сломал сервер"; fi
grep -qi 'уже запущен' "$WORK/second.log" && pass "второй экземпляр узнаёт первый" || { fail "второй экземпляр повёл себя странно"; cat "$WORK/second.log"; }

kill -TERM "$PID" 2>/dev/null
for _ in $(seq 1 20); do
  curl -s -m 2 -o /dev/null "http://127.0.0.1:$PORT/api/health" || break
  sleep 0.3
done
if curl -s -m 2 -o /dev/null "http://127.0.0.1:$PORT/api/health"; then
  fail "порт не освободился после SIGTERM"
else
  pass "SIGTERM останавливает сервер корректно"
fi
[ -f "$BYAZEN_HOME/server.log" ] && pass "лог пишется в файл" || fail "нет server.log"

rm -rf "$WORK"
echo "==> smoke: $([ $fails = 0 ] && echo 'ВСЁ ЗЕЛЁНОЕ' || echo "$fails провалов")"
exit $fails
