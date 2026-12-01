#!/usr/bin/env bash
# Copia la app web (tv-web/) dentro de la app de Vega, en assets/web/, y le
# agrega web/platform-vega.js justo después de js/platform.js.
#
# tv-web/ es la única fuente: la app de Vega no tiene una copia propia de las
# pantallas ni de la lógica. Se corre antes de cada compilación
# (tools/compilar.sh lo hace solo).
set -euo pipefail

VEGA="$(cd "$(dirname "$0")/.." && pwd)"
TVWEB="$VEGA/../tv-web"
DESTINO="${1:-$VEGA/assets/web}"

rm -rf "$DESTINO" && mkdir -p "$DESTINO/js"
rsync -a --exclude '._*' --exclude '.DS_Store' --exclude 'tizen-*' --exclude 'webos-*' \
  "$TVWEB/index.html" "$TVWEB/css" "$TVWEB/js" "$TVWEB/img" "$TVWEB/media" "$DESTINO/"
cp "$VEGA/web/platform-vega.js" "$DESTINO/js/platform-vega.js"

# - Quita webapis.js (solo existe en Samsung).
# - Carga platform-vega.js después de platform.js.
python3 - "$DESTINO/index.html" <<'PY'
import re, sys
ruta = sys.argv[1]
html = open(ruta, encoding='utf-8').read()
html = re.sub(r'\s*<!--[^>]*Samsung[^>]*-->\s*<script src="\$WEBAPIS/webapis/webapis\.js"></script>', '', html)
marca = '<script src="js/platform.js"></script>'
if marca not in html:
    sys.exit('No encontré <script src="js/platform.js"> en index.html')
html = html.replace(marca, marca + '\n  <script src="js/platform-vega.js"></script>', 1)
open(ruta, 'w', encoding='utf-8').write(html)
PY

echo "tv-web copiada en $DESTINO"
