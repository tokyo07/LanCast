#!/usr/bin/env bash
# Compila LanCast para Vega OS.
#
# El proyecto vive en un disco exFAT, donde macOS crea archivos "._*" que se
# colarían en el paquete, así que se compila en una copia en
# ~/.lancast-build/vega (node_modules queda ahí y se reutiliza).
#
# Uso:  tools/compilar.sh [release|debug] [número-de-build]
# Salida: ~/LanCast-dist/vega/lancast_<arquitectura>.vpkg
#   armv7   → Fire TV Stick con Vega OS (el que se sube a la Appstore)
#   aarch64 → simulador (Vega Virtual Device) en Mac con chip Apple
set -euo pipefail

TIPO="${1:-release}"
BUILD_NUMBER="${2:-}"
ORIGEN="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="${LANCAST_BUILD_ROOT:-$HOME/.lancast-build}/vega"
SALIDA="${LANCAST_DIST:-$HOME/LanCast-dist}/vega"

# shellcheck disable=SC1091
source "$HOME/vega/env"

mkdir -p "$STAGE" "$SALIDA"
rsync -a --delete --exclude '._*' --exclude '.DS_Store' \
  --exclude node_modules --exclude /build --exclude /assets/web \
  "$ORIGEN/" "$STAGE/"
"$ORIGEN/tools/copiar-web.sh" "$STAGE/assets/web"

if [[ -n "$BUILD_NUMBER" ]]; then
  sed -i '' -E "s/^build-number = [0-9]+/build-number = $BUILD_NUMBER/" "$STAGE/manifest.toml"
fi

cd "$STAGE"
if [[ ! -d node_modules ]]; then
  npm install --no-audit --no-fund
  # El package-lock.json resultante vuelve al repo (para builds repetibles).
  cp package-lock.json "$ORIGEN/package-lock.json"
fi

# Las versiones de depuración van aparte: nunca se suben a la tienda.
[[ "$TIPO" == "debug" ]] && SALIDA="$SALIDA/debug" && mkdir -p "$SALIDA"
rm -rf build/*-"$TIPO"
if [[ "$TIPO" == "debug" ]]; then npm run build:debug; else npm run build:release; fi

for f in build/*-"$TIPO"/*.vpkg; do
  cp "$f" "$SALIDA/"
  echo "$TIPO: $SALIDA/$(basename "$f")"
done
