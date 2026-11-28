# CLAUDE.md

Guía para Claude Code al trabajar en este repositorio.

## Qué es esto

**LanCast**: app de TV para la **Amazon Appstore** (Fire TV) + **LanCast Hub**
(programa de PC) que reparte videos a las TVs dentro de la red local, sin
nube. Público: usuarios **sin conocimientos técnicos**; cada decisión de UX
tiene que poder seguirla alguien que nunca abrió una consola.

Parte del código de un reproductor anterior (proyecto de referencia, en la
carpeta local `../workspace`, fuera de este repo; su documento de diseño
`docs/ARQUITECTURA.md` es solo local). LanCast es un producto nuevo: no
compartir marca, paquete ni servicio mDNS con ese proyecto.

## Decisiones tomadas (nov 2026)

- **Paquete:** `com.lancast.app` — no se puede cambiar después de publicar en Amazon.
- **Solo Amazon Appstore:** sin autoactualización desde el Hub ni
  `REQUEST_INSTALL_PACKAGES` (Amazon lo rechaza). Las actualizaciones llegan
  por la tienda.
- **Hub = programa de PC con instalador** (Electron + electron-builder):
  Windows .exe (NSIS de un clic, abre el firewall: TCP 4173, UDP 5353 y el
  programa, solo redes Privadas/Dominio) y Mac .dmg. Corre `src/server.js`
  dentro del proceso, ícono en la bandeja y abre el panel en el navegador.
  Sin firma de código todavía (ver `hub/README.md`).
- **Datos fuera de la carpeta del programa:** `src/paths.js` toma
  `LANCAST_DATA_DIR` (el programa de escritorio la apunta a `userData`);
  sin ella, todo queda en `hub/` como antes. Nunca calcular rutas de datos
  con `__dirname`: importar de `src/paths.js`.
- **Emparejamiento por código:** la TV muestra 6 dígitos y busca el Hub por
  mDNS (`_lancast._tcp`); en el panel, "Agregar pantalla" + código. Nunca se
  escriben IDs ni IPs (la IP manual queda en "Configuración avanzada").
  Ver `hub/src/store/pairing.js`, `routes/pair.js`, `app/.../PairingClient.kt`.
- **Identidad del Hub** (`hub/src/hubIdentity.js`, `data/hub-id.txt`): viaja
  en el TXT del anuncio mDNS y en `/api/pair` y `/config`. La TV vinculada
  busca solo su Hub y se desvincula sola (vuelve al código) únicamente si
  *su* Hub responde 404 para su pantalla; Hub apagado o error de red = "no
  sé", nunca desvincular. Ver `ScreenConfigResult` en `ConfigRepository.kt`.
- **Distribución de la app de TV:** Amazon Appstore (Fire TV, gratis) y el
  APK firmado en GitHub Releases como `LanCast-TV.apk` (Android TV / Google
  TV, sin pagar Google Play). Samsung (Tizen) y LG (webOS): app web aparte
  en `tv-web/` (`.wgt` / `.ipk`), sin mDNS: busca el Hub barriendo su subred
  con `GET /api/hub` o por IP escrita; el Hub tiene CORS solo en las rutas
  públicas de las TVs. Ver `tv-web/README.md`.
- **Llave de firma:** `lancast-release.jks` + `keystore.properties` en la
  raíz, fuera de git. Firma TODAS las versiones: si se pierde, no se puede
  actualizar la app instalada. Nunca regenerarla ni subirla.
- **Primera cuenta desde el navegador** (`/setup`), solo desde la propia PC
  del Hub (loopback). `npm run crear-admin` queda como alternativa técnica.
- **Textos de cara al usuario en español neutro (tú)**, no voseo. Parte del
  panel heredado todavía usa voseo: corregirlo al tocarlo.
- Heredado y vigente: sin base de datos (JSON en disco), poll cada 15 min +
  WebSocket, una falla de red es "no sé", nunca "cero videos".

## Estructura

- `app/` — app Android TV. `ui/setup/SetupActivity` = pantalla de
  emparejamiento (se abre sola si no hay `screen_id`; después, manteniendo
  presionado OK). `ui/player/PlayerActivity` = reproductor a pantalla
  completa con mensaje cuando no hay videos.
- `hub/` — servidor Node.js. `src/ids.js` valida IDs que llegan de la red
  (usar `getOwn`/`normScreenId` en toda búsqueda por clave externa).
  `src/lanAddress.js` = IP local que muestran el panel (`/api/admin/hub-info`)
  y el menú de la bandeja (ignora VPN/Docker/VM).
  `src/server.js` exporta `start()` (lo usan `npm start` y el escritorio).
  `desktop/main.js` = programa de escritorio (bandeja, inicio con el
  sistema, registro en `<datos>/logs/hub.log`); `electron-builder.config.js`
  + `desktop/build/installer.nsh` = instaladores (`npm run dist`,
  `npm run dist:mac`).
- `tv-web/` — app de TV para Samsung/LG (HTML5 + JS en ES5, sin librerías).
  Probada solo en el navegador (simulación); falta emulador y TV real.
- `store-assets/`, `tools/make_icons.py` — ícono/banner (tipografía Aileron
  de Pillow, de dominio público; no usar fuentes del sistema de macOS).

## Verificación

- Hub: probado de punta a punta con curl/ws (setup, emparejamiento,
  subida, descarga, WebSocket).
- Instaladores: `npm run dist` genera el .exe desde macOS sin wine. Probado
  el .app de Mac empaquetado (setup, login, emparejamiento, cierre
  ordenado). El .exe **no se ha ejecutado** en un Windows real: falta probar
  instalación, reglas de firewall, bandeja e inicio con Windows.
- En este Mac el repo está en un disco exFAT: los instaladores salen en
  `~/LanCast-dist` (los archivos `._*` rompen el asar si se compila ahí).
- App: compila (`assembleDebug`) y lint sin errores con JDK 21 + Android SDK 34.
  Probada en emulador Android TV 12 (API 31, el más cercano a Fire OS 8):
  pantalla de código → IP manual (el emulador no hace mDNS) → vinculación
  desde el panel → descarga → reproducción en bucle → WebSocket conectado;
  pulsación larga de OK abre "TV vinculada". Falta: Fire TV real (mDNS de
  verdad, control de Amazon) y el Amazon App Testing Tool.
- Compilar en esta máquina: el proyecto vive en un disco exFAT, que crea
  archivos `._*` que rompen Gradle. `local.properties` (fuera de git) tiene
  `lancast.buildRoot=~/.lancast-build` y conviene pasar
  `--project-cache-dir ~/.lancast-build/gradle-cache`.

## Convenciones

- Licencia MIT (`LICENSE`).
- Comentarios de código y commits en español.
