#!/usr/bin/env bash
# Arma los paquetes de LanCast para TVs:
#   Samsung (Tizen):  LanCast.wgt  (necesita Tizen Studio con su CLI "tizen" en el PATH
#                                   y un perfil de certificado, ver README.md)
#   LG (webOS):       com.lancast.app_<versión>_all.ipk  (necesita el CLI "ares-package")
#
# Uso:  tools/empaquetar.sh [tizen|webos|todo] [perfil-de-certificado-tizen]
#
# Copia primero los archivos a una carpeta fuera del disco exFAT: ahí macOS
# crea archivos "._*" que se colarían dentro del paquete.
set -euo pipefail

DESTINO_PLATAFORMA="${1:-todo}"
PERFIL_TIZEN="${2:-LanCast}"
ORIGEN="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="${LANCAST_BUILD_ROOT:-$HOME/.lancast-build}/tv-web-stage"
SALIDA="${LANCAST_DIST:-$HOME/LanCast-dist}/tv"

rm -rf "$STAGE" && mkdir -p "$STAGE" "$SALIDA"
# Solo lo que corre en la TV (sin README, tools ni archivos de macOS).
rsync -a --exclude '._*' --exclude '.DS_Store' \
  "$ORIGEN/index.html" "$ORIGEN/css" "$ORIGEN/js" "$ORIGEN/img" "$ORIGEN/media" \
  "$ORIGEN/config.xml" "$ORIGEN/appinfo.json" "$STAGE/"

if [[ "$DESTINO_PLATAFORMA" == "tizen" || "$DESTINO_PLATAFORMA" == "todo" ]]; then
  if command -v tizen >/dev/null; then
    # appinfo.json no hace falta dentro del .wgt
    T="$STAGE-tizen"; rm -rf "$T"; cp -R "$STAGE" "$T"; rm -f "$T/appinfo.json"
    tizen package -t wgt -s "$PERFIL_TIZEN" -o "$SALIDA" -- "$T"
    echo "Samsung: $(ls "$SALIDA"/*.wgt)"
  else
    echo "Falta el CLI 'tizen' (Tizen Studio → tools/ide/bin). Se salta Samsung." >&2
  fi
fi

if [[ "$DESTINO_PLATAFORMA" == "webos" || "$DESTINO_PLATAFORMA" == "todo" ]]; then
  if command -v ares-package >/dev/null; then
    W="$STAGE-webos"; rm -rf "$W"; cp -R "$STAGE" "$W"; rm -f "$W/config.xml"
    ares-package --no-minify -o "$SALIDA" "$W"
    echo "LG: $(ls "$SALIDA"/*.ipk)"
  else
    echo "Falta el CLI 'ares-package' (npm i -g @webos-tools/cli). Se salta LG." >&2
  fi
fi
