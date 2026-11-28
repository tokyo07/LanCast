# LanCast Hub

El programa de PC de LanCast: guarda los videos, tiene el panel de
administración y reparte el contenido a las TVs de la red local (mDNS
`_lancast._tcp`, WebSocket y un endpoint de configuración por TV).

El usuario final lo instala con doble clic (ver "Programa de escritorio");
`npm start` queda para desarrollo.

## Programa de escritorio (instalador)

Electron + electron-builder: el Hub ya es Node/Express, así que Electron lo
corre tal cual dentro de su propio proceso (trae su Node; el usuario no
instala nada) y electron-builder genera el instalador de Windows incluso
desde macOS, sin wine.

```bash
cd hub
npm ci
npm run dist        # Windows: LanCast-Hub-Windows.exe
npm run dist:mac    # Mac: LanCast-Hub-Mac-arm64.dmg y LanCast-Hub-Mac-x64.dmg
npm run escritorio  # probar el programa sin empaquetar
```

Los instaladores quedan en `hub/dist/`. **Excepción:** si el proyecto está
en un disco exFAT/FAT (macOS crea ahí archivos `._*`, y `._app.asar` rompe
el empaquetado con "offset is out of range") o en un disco externo de Mac
(`/Volumes/...`), salen en `~/LanCast-dist`.
`LANCAST_DIST_DIR=/otra/carpeta` elige otra carpeta.

Qué hace el programa (`desktop/main.js`):

- Arranca el servidor (`src/server.js`, función `start()`) y abre
  http://localhost:4173 en el navegador. La primera vez eso lleva a
  `/setup`, donde se crea la cuenta de administrador.
- Ícono en la bandeja de Windows / barra de menú de Mac: muestra la IP de
  la PC en la red, **Abrir panel**, **Abrir carpeta de datos**, **Iniciar
  con Windows** (en Mac, "Abrir al iniciar sesión") y **Salir**. En Windows,
  un clic izquierdo en el ícono abre el panel.
- La primera vez deja activado "Iniciar con Windows": las TVs dependen de
  que el Hub esté prendido. Al arrancar así no abre el navegador
  (`--oculto`). Se puede desactivar desde el menú.
- Una sola copia: abrirlo de nuevo solo abre el panel. Si el puerto ya está
  ocupado (por ejemplo, un `npm start` abierto), avisa y se cierra.
- Al salir apaga el Hub con cuidado (retira el anuncio mDNS y corta los
  WebSocket de las TVs).

Dónde guarda las cosas: en la carpeta de datos del usuario, **no** en la del
programa (que se reemplaza en cada actualización y se borra al desinstalar):

- Windows: `%APPDATA%\LanCast Hub\`
- Mac: `~/Library/Application Support/LanCast Hub/`

Ahí van `data/`, `files/`, `.session-secret`, `logs/hub.log` (registro
para soporte, se reinicia al pasar de 5 MB) y `escritorio.json`
(preferencias del programa). Desinstalar **no** borra esta carpeta.

Instalador de Windows (NSIS de un clic, `desktop/build/installer.nsh`):
pide permiso de administrador, instala en Archivos de programa, crea
accesos directos en el escritorio y el menú Inicio, y abre en el firewall
el puerto TCP 4173, mDNS (UDP 5353) y el propio programa (así Windows no
muestra el aviso "¿Permitir acceso?"), igual que
`scripts/instalar-servicio.ps1`: solo redes **Privadas** y de Dominio.
Desinstalar quita esas reglas. Si Windows marcó la red Wi-Fi de la casa
como **Pública**, las TVs no van a encontrar el Hub hasta cambiarla a
Privada (Configuración → Red e Internet → la red → Tipo de perfil de red).

### Qué falta para publicarlo

- **Firma de código.** Hoy los instaladores salen sin firmar:
  - Windows: SmartScreen muestra "Windows protegió tu PC" y hay que tocar
    *Más información → Ejecutar de todas formas*. Para evitarlo hace falta
    un certificado de firma de código (idealmente EV, o Azure Trusted
    Signing) y configurar `win.signtoolOptions` / las variables `CSC_LINK`
    y `CSC_KEY_PASSWORD` de electron-builder.
  - Mac: sin un "Developer ID Application" de Apple (cuenta de desarrollador,
    USD 99/año) y notarización, macOS dice que la app "está dañada" o "no
    se puede abrir". Mientras tanto: clic derecho → Abrir, o
    `xattr -cr "/Applications/LanCast Hub.app"`.
- **Probarlo en un Windows real:** el .exe se generó desde macOS y no se ha
  ejecutado. Revisar instalación, reglas de firewall
  (`netsh advfirewall firewall show rule name="LanCast Hub TCP 4173"`),
  bandeja, "Iniciar con Windows", desinstalación y que una TV lo encuentre.
- Actualizaciones automáticas del programa: no hay. Los instaladores se
  publican en GitHub Releases con nombre fijo (el README enlaza a
  `releases/latest/download/...`); se podría sumar `electron-updater`.
- `scripts/instalar-servicio.ps1` (tarea programada como SYSTEM) sigue
  sirviendo para quien corre el Hub con Node; no instalar los dos a la vez
  (pelean por el puerto 4173).

## Correr en desarrollo

```bash
cd hub
npm ci
npm start
```

- Panel: http://localhost:4173
- **Primer arranque:** abrir el panel *en la misma computadora* lleva a
  `/setup`, donde se crea la cuenta de administrador. Desde otro equipo de
  la red no se puede (es a propósito). Alternativa por consola:
  `npm run crear-admin`.

## Vincular una TV

1. Abrir LanCast en el Fire TV: muestra un código de 6 números y busca el
   Hub por mDNS.
2. En el panel, **Agregar pantalla** con un nombre y ese código. La TV recibe
   su identidad en pocos segundos (`POST /api/pair`, ver
   `src/store/pairing.js`).
3. Para cambiar la TV de una pantalla existente: botón **Vincular TV**.

Si la red bloquea mDNS, en la TV: *Configuración avanzada* → IP de esta
computadora.

## Endpoints que usa la TV (sin login de panel)

- `POST /api/pair` — emparejamiento por código. La TV manda un token secreto
  aleatorio; el Hub guarda su hash en la pantalla (`token_hash`).
- `GET /api/screens/<id>/config` y los reportes `/playback` — exigen ese token
  (header `X-LanCast-Token` o `?token=`). Ver `src/screenAuth.js`.
- `GET /files/videos/<id>.mp4?screen=<id>&token=<token>` — descarga, solo de
  videos asignados a esa pantalla.
- `ws://<hub>:4173/sync?screen_id=<id>` — aviso instantáneo de cambios.
- `POST /api/screens/<id>/playback` y `/playback-error` — avisos al panel.

## Variables de entorno opcionales

- `PORT` — puerto del servidor (default `4173`).
- `LANCAST_DATA_DIR` — carpeta donde se guardan `data/`, `files/`,
  `.session-secret` y `respaldos/` (default: `hub/`). El programa de
  escritorio la apunta a la carpeta de datos del usuario. Ver `src/paths.js`.
- `SESSION_SECRET` — secreto para firmar las cookies de sesión (mínimo 32
  caracteres). Si no se define, el Hub genera uno aleatorio al primer
  arranque y lo guarda en `.session-secret` dentro de la carpeta de datos
  (`hub/` o `LANCAST_DATA_DIR`, fuera de git); es igual de
  seguro. Borrar ese archivo cierra todas las sesiones abiertas.
- `HUB_HTTPS=1` — solo si algún día el Hub se sirve detrás de HTTPS: marca la
  cookie de sesión como `Secure`. **No** activarlo sobre HTTP plano: el
  navegador descartaría la cookie y nadie podría iniciar sesión.
  (`NODE_ENV` ya no afecta la sesión.)
- El login admite 10 intentos fallidos por IP cada 15 minutos.
- `BACKUP_DIR` — ver "Respaldo" abajo.

## Qué guarda y dónde

Todo bajo `data/` y `files/` dentro de la carpeta de datos: `hub/` con
`npm start`, `LANCAST_DATA_DIR` si está definida, o la carpeta de datos del
usuario en el programa de escritorio. En `hub/` ninguna de las dos carpetas
se commitea (ver `.gitignore` en la raíz del repo):

- `data/manifest.json` — pantallas, videos, qué va en cada pantalla.
- `data/users.json` — usuarios del panel y su rol, con contraseña hasheada.
- `data/events.jsonl` — *(todavía sin usar; reservado para más adelante)*.
- `data/sessions/` — sesiones de login activas.
- `files/videos/` — los archivos `.mp4` subidos.

## Respaldo

```bash
npm run respaldo
```

Comprime `data/` y `files/` en `respaldos/respaldo-<fecha>.zip` dentro de
la carpeta de datos. Para respaldar los datos del programa de escritorio,
definir `LANCAST_DATA_DIR` con su carpeta de datos (arriba) antes del comando. Corrido
así, sin más, el respaldo queda en el mismo disco que el original — sirve
para probar, pero no protege de nada. Para un respaldo real, definir
`BACKUP_DIR` apuntando a un disco externo o una carpeta de red antes de
correr el comando:

```powershell
$env:BACKUP_DIR = "D:\Respaldos\LanCast"
npm run respaldo
```

### Programarlo todas las noches (Windows)

Para que corra solo, sin acordarse de hacerlo a mano — reemplazar la ruta
de `BACKUP_DIR` por donde corresponda antes de correr esto en una consola
con permisos de administrador:

```powershell
schtasks /create /tn "LanCast-Respaldo" /sc daily /st 03:00 /tr "cmd /c set BACKUP_DIR=D:\Respaldos\LanCast&& \"C:\Program Files\nodejs\node.exe\" \"C:\ruta\a\LanCast\hub\scripts\respaldo.js\""
```

Corre todas las noches a las 3 AM, siempre que la computadora esté
prendida en ese momento (si está apagada, se salta esa noche — no hay
manera de evitar esto sin una máquina prendida 24/7, que es justo lo que
este proyecto eligió no requerir, ver ARQUITECTURA.md sección 3.1).

Verificar que quedó creada: `schtasks /query /tn "LanCast-Respaldo"`.
Para sacarla: `schtasks /delete /tn "LanCast-Respaldo" /f`.
