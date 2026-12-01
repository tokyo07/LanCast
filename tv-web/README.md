# LanCast para TVs Samsung y LG (app web)

Samsung (Tizen) y LG (webOS) no corren apps Android, así que esta carpeta es
la misma app de TV que `app/`, hecha en HTML5 + JavaScript sin librerías.
Un solo código sirve para los dos paquetes:

- **Samsung:** `LanCast.wgt` (manifiesto `config.xml`)
- **LG:** `com.lancast.app_1.0.0_all.ipk` (manifiesto `appinfo.json`)

Mismo flujo que la app Android: animación de inicio → bienvenida con QR a
github.com/tokyo07/LanCast → código de 6 números → reproducción en bucle a
pantalla completa. Aviso instantáneo por WebSocket (`/sync?screen_id=`), poll
cada 15 min de respaldo, aviso al panel cuando un video empieza a verse o no
se puede reproducir, y opciones con OK mantenido («Reiniciar LanCast»,
cambiar la IP del Hub, desvincular). Todo se maneja con las flechas y OK del
control remoto. Con «Ver demostración» (bienvenida) se reproduce en bucle un
video de muestra incluido en la app, sin Hub, igual que en Android.
«Privacidad y licencias» (arriba a la derecha en la bienvenida, y en las
opciones) muestra el resumen de privacidad, los enlaces a la política y los
términos, y los avisos de software de terceros.

En LG, `appinfo.json` declara `"requiredACG": ["network.query"]`: lo pide
`luna://com.palm.connectionmanager/getStatus`, que da la IP de la TV.

La misma app web es también la versión para los Fire TV con **Vega OS**
(`vega/`, ver su README): cualquier cambio acá llega a Vega al recompilar.

## Estructura

| Archivo | Qué hace |
|---|---|
| `index.html`, `css/app.css` | Pantallas. Diseñadas sobre 1920×1080; `1rem` = 1/120 del ancho |
| `js/platform.js` | Diferencias Samsung / LG / navegador: teclas, IP de la TV, modelo, salir |
| `js/store.js` | Lo que la TV recuerda (vinculación, lista de videos) en `localStorage` |
| `js/hub.js` | Buscar el Hub, vincular (`POST /api/pair`), pedir la config, avisos |
| `js/videoCache.js` | Copia local de los videos en IndexedDB |
| `js/player.js` | Reproductor en bucle + vigilante contra la pantalla negra |
| `js/sync.js` | Poll de 15 min + WebSocket + descargas |
| `js/nav.js` | Foco con el D-pad |
| `js/app.js` | Flujo de pantallas, modo demostración y control remoto |
| `media/demo.mp4` | Video del modo demostración (copia de `app/src/main/res/raw/demo.mp4`) |
| `tools/empaquetar.sh` | Arma el `.wgt` y el `.ipk` |

El JavaScript está escrito en **ES5 a propósito** (sin `const`, flechas,
`async` ni `fetch`): las TVs de 2016–2018 traen navegadores viejos (webOS 3 =
Chromium 38, Tizen 3 = Chromium 47). Se apunta a **Tizen 3.0+ (Samsung
2017+)** y **webOS 3.0+ (LG 2016+)**.

## Cómo encuentra la TV al Hub (sin mDNS)

Una app web de TV no puede usar mDNS, así que la TV busca así, en orden:

1. **La última IP donde lo encontró** (y la escrita a mano, si hay).
2. **Barrido de su propia subred:** Samsung (`webapis.network.getIp()`) y LG
   (`luna://com.palm.connectionmanager/getStatus`) le dicen a la app la IP de
   la TV; la app prueba `GET http://<x.y.z.N>:4173/api/hub` en las 254
   direcciones, 32 a la vez. Con el Hub en la red tarda 1–3 s; si no está,
   unos 12 s, y no se repite más de una vez cada 30 s.
3. **IP escrita con el control:** botón «Escribir la IP del Hub» (en el paso 2
   y en las opciones). Teclado numérico en pantalla, o los números del
   control. La IP la muestra el panel en la tarjeta «Pantallas».

Con la TV vinculada solo acepta el Hub con su `hub_id` (igual que Android):
si el Hub cambia de IP por DHCP, la TV lo vuelve a encontrar sola. Si el Hub
está en otra subred (redes de empresa con VLAN), solo funciona la IP escrita.

### Cambios hechos en el Hub (`hub/src/server.js`)

- **CORS solo en las rutas públicas de las TVs** (`/api/screens`, `/api/pair`,
  `/api/hub`, `/files`), con `Access-Control-Allow-Origin: *`, respuesta a
  `OPTIONS` y `Access-Control-Allow-Private-Network` (Chrome lo pide para
  hablar con IPs de la red local). Hace falta porque la app corre desde su
  propio origen (`file://` en la TV, `localhost` en la simulación) y el
  `POST /api/pair` con JSON dispara una consulta previa. Es seguro: esas
  rutas no usan cookies; el panel (`/api/admin/*`, `/login`) sigue sin CORS.
- **`GET /api/hub`** → `{ "app": "lancast-hub", "hub_id": "..." }`: la
  "tarjeta de presentación" que usa el barrido de la subred.
- El WebSocket `/sync` no necesitó cambios (no revisa el origen).

## Videos guardados en la TV y sus límites

Los videos se descargan a **IndexedDB** (como Blob) y se reproducen desde ahí,
así que **la TV sigue reproduciendo con el Hub apagado**, como en Android.
Probado: con el Hub apagado y la app recargada, los videos siguen en bucle.

Diferencias con Android, a tener en cuenta:

- **El espacio lo decide la TV.** Tizen y webOS dan a cada app web una cuota
  que no se puede ampliar (suele ser de cientos de MB a pocos GB según el
  modelo). Si un video no entra, se reproduce **directo desde el Hub**
  (necesita el Hub encendido) y se reintenta guardarlo en la próxima
  sincronización. Las opciones muestran si la TV guarda videos o no.
- **La TV puede borrar esos datos** si se queda sin espacio. Se pide
  almacenamiento persistente donde existe (`navigator.storage.persist()`).
- **Sin verificación sha256** (no hay `crypto.subtle` fuera de https): solo se
  comprueba que el tamaño coincida con el que informa el Hub.
- Si la TV no tiene IndexedDB o no acepta Blobs, todo se ve en modo
  transmisión desde el Hub.
- Alternativa futura para LG: un servicio JS (Node) dentro del `.ipk` puede
  escribir en disco de verdad. Samsung tiene `tizen.filesystem` +
  `tizen.download`. Ninguno de los dos es común a ambas marcas; se dejó
  IndexedDB por eso.

Otros límites:

- **No arranca sola al encender la TV.** Ni Samsung ni LG permiten eso a
  apps de la tienda (solo a modelos de señalización profesional). Hay que
  abrir LanCast con el control una vez después de encender la TV.
- **Atrás** en el reproductor cierra la app (igual que en Android).

## Probar en el navegador (simulación)

Desde esta carpeta:

```bash
python3 -m http.server 8090
```

y abrir `http://localhost:8090/?hub=127.0.0.1` con LanCast Hub corriendo en
la misma computadora. Flechas = D-pad, Enter = OK, Escape = Atrás; mantener
Enter (o el clic) 1 s sobre el video abre las opciones. Parámetros solo de la
simulación:

- `?hub=192.168.1.50` — IP del Hub a probar primero.
- `?hub_port=4373` — Hub de prueba en otro puerto (sin cerrar el instalado).
- `?tv_ip=192.168.1.250` — finge la IP de la TV para probar el barrido de la
  subred (el barrido salta la IP de la propia TV, así que no pongas la de la
  computadora donde corre el Hub).

En el navegador el video arranca **sin sonido** (política de reproducción
automática); en la TV, con sonido.

Probado así (Chrome, 1280×720, Hub de prueba): bienvenida → QR → código →
vinculación desde el panel → paso 3 → asignar dos videos → aviso por
WebSocket → descarga a IndexedDB → bucle entre los dos → aviso «ya se está
reproduciendo» en la campanita → versión y estado del WebSocket en
`screen_status` → Hub apagado + recarga = sigue reproduciendo → OK mantenido
abre opciones → IP con teclado y validación → barrido de subred (1,5 s) →
borrar la pantalla en el panel = la TV vuelve al código. **No probado
todavía en una TV ni en los emuladores.**

## Samsung (Tizen)

### Herramientas

1. Instalar **Tizen Studio** (con IDE) desde developer.tizen.org.
2. En el **Package Manager**: «Tizen SDK tools», y en *Extension SDK*:
   **TV Extensions** (la versión más nueva) y **Samsung Certificate Extension**.
3. **Certificado:** Tools → Certificate Manager → `+` → **Samsung** → TV →
   crear uno nuevo con una cuenta Samsung. Guardar el perfil como `LanCast`.
   (Para el emulador sirve también el certificado Tizen, pero para una TV real
   y para publicar hace falta el de Samsung, que incluye el DUID de la TV.)
   **Respaldar la carpeta del certificado**: como la llave de Android, sin
   ella no se puede actualizar la app publicada.

**En esta Mac (dic 2026):** está instalado solo el CLI de Tizen Studio 6.1
(`~/tizen-studio`, sin IDE ni TV Extensions) y el perfil `LanCast` usa un
certificado de **autor** propio (`~/tizen-studio-data/keystore/author/lancast-author.p12`,
copia y contraseña en `privado/tizen/`, fuera de git) con el distribuidor
genérico de Tizen. Ese `.wgt` sirve para el emulador, **no para una TV real
ni para la tienda**: para eso hay que hacer el paso 3 con la cuenta Samsung.

### Emulador

1. Tools → **Emulator Manager** → crear un emulador **TV** (imagen de TV
   Extensions) y arrancarlo.
2. Armar e instalar:

   ```bash
   tools/empaquetar.sh tizen LanCast
   tizen install -n ~/LanCast-dist/tv/LanCast.wgt -t <nombre-del-emulador>
   tizen run -p LanCastTV1.LanCast -t <nombre-del-emulador>
   ```

   (`sdb devices` lista el nombre.) También se puede importar la carpeta
   `tv-web/` en Tizen Studio como proyecto y usar *Run As → Tizen Web
   Application*.
3. El emulador usa NAT: no ve la red local, así que el barrido de la subred
   no encuentra el Hub. Escribe a mano la IP **10.0.2.2** (la computadora
   vista desde el emulador). Los números del teclado de la PC funcionan como
   los del control.
4. Depurar: `tizen run` con *Debug As* abre el inspector de Chrome.

### TV real (modo desarrollador)

En la TV: Apps → escribir **12345** con el control → activar *Developer
mode* y poner la IP de la computadora → reiniciar la TV. Luego Device Manager
de Tizen Studio → *Remote Device Manager* → agregar la IP de la TV →
`tizen install` igual que arriba.

### Publicar gratis (Samsung TV Seller Office)

1. Cuenta en **seller.samsungapps.com/tv** (gratis) y pedir el registro como
   *Partner* (persona o empresa). Samsung revisa la solicitud.
2. *Create Application* → nombre, países, categoría (Utilidades / Video).
3. Subir el `.wgt` firmado con el certificado de **distribuidor** Samsung,
   capturas 1920×1080, ícono 512×423 (`img/tizen-icon-512x423.png`) y
   descripción en español.
4. Samsung prueba la app en TVs reales (suele tardar 2–4 semanas). Contar en
   las notas para el revisor que la app necesita LanCast Hub en la misma red
   y cómo conseguirlo (si no, la rechazan por "no funciona").
5. El paquete `LanCastTV1` y el id `LanCastTV1.LanCast` de `config.xml` no se
   pueden cambiar después de publicar.

## LG (webOS)

### Herramientas

1. **webOS TV SDK**: el CLI (`npm install -g @webos-tools/cli`, da
   `ares-package`, `ares-install`, `ares-launch`, `ares-setup-device`) y el
   **webOS TV Emulator** (o el *Simulator*, más liviano) de webostv.developer.lge.com.

### Emulador / Simulador

```bash
tools/empaquetar.sh webos
ares-install -d emulator ~/LanCast-dist/tv/com.lancast.app_1.0.0_all.ipk
ares-launch -d emulator com.lancast.app
ares-inspect -d emulator --app com.lancast.app   # inspector de Chrome
```

El emulador también usa NAT: escribir la IP **10.0.2.2** a mano. El
*webOS TV Simulator* carga la carpeta `tv-web/` directo (sin empaquetar) y
corre en la red de la computadora.

### TV real (modo desarrollador)

Instalar la app **Developer Mode** desde LG Content Store en la TV, iniciar
sesión con la cuenta de desarrollador LG, activar *Dev Mode Status* y *Key
Server*. Después:

```bash
ares-setup-device   # agregar la TV con su IP y el puerto 9922
ares-novacom --device mitv --getkey   # escribir la passphrase que muestra la TV
ares-install -d mitv ~/LanCast-dist/tv/com.lancast.app_1.0.0_all.ipk
```

El modo desarrollador caduca a las 50 horas (se renueva desde la misma app).

### Publicar gratis (LG Seller Lounge)

1. Cuenta en **seller.lgappstv.com** (gratis); registrarse como vendedor
   (persona o empresa).
2. *App Registration* → subir el `.ipk`, ícono 80×80 y 130×130
   (`img/webos-icon-*.png`), capturas 1920×1080, descripción y países.
3. LG hace revisión funcional y de contenido (2–4 semanas). Igual que en
   Samsung: explicar al revisor que se necesita LanCast Hub y dónde bajarlo.
4. El id `com.lancast.app` de `appinfo.json` no se puede cambiar después.

## Versiones

`appinfo.json` (`version`), `config.xml` (`version`) y `js/platform.js`
(`VERSION_CODE`, `VERSION_NAME`) tienen que subir juntas. El panel muestra la
versión como «1.0.0 (Samsung)» / «1.0.0 (LG)».
