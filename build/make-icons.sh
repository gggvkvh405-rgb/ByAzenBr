#!/usr/bin/env bash
# =====================================================================
#  ByAzen · сборка иконок и обоев из исходников .assets-gen/
#  Нужно: ImageMagick 6+ (convert)
#  Запуск: bash build/make-icons.sh   (или npm run icons)
# =====================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SRC_ICON="${1:-$ROOT/.assets-gen/icon-candidate.png}"
OUT_ICONS="$ROOT/public/assets/icons"
OUT_WALLS="$ROOT/public/assets/wallpapers"

mkdir -p "$OUT_ICONS" "$OUT_WALLS"

if ! command -v convert >/dev/null 2>&1; then
  echo "ImageMagick (convert) не найден — иконки не будут пересобраны." >&2
  exit 1
fi

# ------------------------- иконки приложения -------------------------
if [ -f "$SRC_ICON" ]; then
  echo "→ иконки из $SRC_ICON"

  # нормализуем: 1024x1024, строго чёрно-белая палитра, без альфа-краёв
  convert "$SRC_ICON" -colorspace Gray -threshold 55% \
          -resize 1024x1024\> -background black -flatten \
          "$OUT_ICONS/icon-1024.png"

  for size in 512 384 256 192 180 152 128 96 72 64 48 32 24 16; do
    convert "$OUT_ICONS/icon-1024.png" -resize "${size}x${size}" -strip "$OUT_ICONS/icon-${size}.png"
  done
  cp "$OUT_ICONS/icon-192.png" "$OUT_ICONS/icon-maskable.png"
  cp "$OUT_ICONS/icon-180.png" "$OUT_ICONS/apple-touch-icon.png"

  # монохромные варианты: белый знак на чёрном (основной) и чёрный на белом (light)
  convert "$OUT_ICONS/icon-1024.png" -negate -resize 512x512 "$OUT_ICONS/icon-on-light-512.png"

  # .ico для Windows (16/24/32/48/64)
  convert "$OUT_ICONS/icon-16.png" "$OUT_ICONS/icon-24.png" "$OUT_ICONS/icon-32.png" \
          "$OUT_ICONS/icon-48.png" "$OUT_ICONS/icon-64.png" "$OUT_ICONS/favicon.ico"
  cp "$OUT_ICONS/favicon.ico" "$ROOT/public/favicon.ico"

  # .icns для macOS, если ImageMagick умеет
  convert "$OUT_ICONS/icon-1024.png" -resize 512x512 "$OUT_ICONS/appicon.icns" 2>/dev/null || \
    echo "  (формат .icns недоступен в этой сборке ImageMagick — пропускаем)"

  echo "  готовые файлы: $(ls "$OUT_ICONS" | wc -l | tr -d ' ') шт."
else
  echo "→ источник иконки не найден ($SRC_ICON) — оставляю то, что уже есть"
fi

# ------------------------------ обои ------------------------------
for pair in "wallpaper-manga:manga-noir" "wallpaper-void:void-dust"; do
  src="${pair%%:*}"; dst="${pair##*:}"
  if [ -f "$ROOT/.assets-gen/$src.png" ]; then
    convert "$ROOT/.assets-gen/$src.png" -colorspace Gray \
            -resize 1920x1080^ -gravity center -extent 1920x1080 \
            -strip -quality 82 "$OUT_WALLS/$dst.jpg"
    convert "$ROOT/.assets-gen/$src.png" -colorspace Gray -resize 320x180^ \
            -gravity center -extent 320x180 -strip -quality 78 "$OUT_WALLS/$dst-thumb.jpg"
    echo "→ обои: $dst.jpg ($(du -h "$OUT_WALLS/$dst.jpg" | cut -f1))"
  fi
done

echo "✓ Ассеты собраны в public/assets/"
