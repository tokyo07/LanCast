<div align="center">

<img src="docs/img/icono.png" alt="LanCast" width="112">

# LanCast

**Muestra tus videos en todas las TVs de tu negocio o tu casa.**
Desde tu computadora, por tu propia red Wi-Fi. Sin cables, sin nube y sin conocimientos técnicos.

[![Descargar para Windows](https://img.shields.io/badge/Descargar_para-Windows-0EA5E9?style=for-the-badge)](https://github.com/tokyo07/LanCast/releases/latest/download/LanCast-Hub-Windows.exe)
[![Descargar para Mac (Apple M1–M4)](https://img.shields.io/badge/Mac-Chip_Apple_(M1–M4)-4F46E5?style=for-the-badge)](https://github.com/tokyo07/LanCast/releases/latest/download/LanCast-Hub-Mac-arm64.dmg)
[![Descargar para Mac (Intel)](https://img.shields.io/badge/Mac-Intel-334155?style=for-the-badge)](https://github.com/tokyo07/LanCast/releases/latest/download/LanCast-Hub-Mac-x64.dmg)

**App para la TV:** [![Disponible en Amazon Appstore](https://img.shields.io/badge/Amazon_Appstore-Fire_TV-FF9900?style=for-the-badge)](https://www.amazon.com/dp/B0HDK3V7XV)
[![App de TV (APK)](https://img.shields.io/badge/Android_TV_·_Fire_TV-APK-16A34A?style=for-the-badge&logo=android&logoColor=white)](#instalar-la-app-en-la-tv)

<sub>Gratis y de código abierto · [Todas las versiones](https://github.com/tokyo07/LanCast/releases)</sub>

</div>

---

## ¿Qué es LanCast?

LanCast tiene dos partes:

| | Dónde se instala | Para qué sirve |
|---|---|---|
| **LanCast Hub** | Tu computadora (Windows o Mac) | Guardas tus videos y eliges qué se ve en cada TV, desde un panel en el navegador. |
| **LanCast** (app de TV) | Fire TV, Android TV y Google TV | Reproduce en bucle, a pantalla completa, los videos que le asignes. |

Ideal para menús de restaurantes, promociones en tiendas, salas de espera,
vitrinas o simplemente tus videos en casa.

- **Sin internet para funcionar:** todo viaja por tu red Wi-Fi.
- **Sin cuentas ni suscripciones.**
- **Las TVs siguen reproduciendo aunque apagues la computadora:** guardan los videos.
- **Varias TVs a la vez,** cada una con sus propios videos.

## Instalar la app en la TV

| Tu TV | Cómo instalar LanCast |
|---|---|
| **Amazon Fire TV** (Fire TV Stick, Fire TV Cube, TVs con Fire TV) | **[Amazon Appstore](https://www.amazon.com/dp/B0HDK3V7XV)**: en tu Fire TV busca *LanCast* e instálala, o ábrela desde ese enlace. |
| **Android TV / Google TV** (Sony, TCL, Hisense, Philips, Xiaomi, Chromecast con Google TV…) | Con el APK (abajo). |
| **Samsung (Tizen) y LG (webOS)** | Todavía no hay versión. Conecta a la TV un Fire TV Stick o un Chromecast con Google TV (puerto HDMI) e instala LanCast ahí. |

### Instalar el APK

El APK es la app de TV, firmada por el autor:
[`LanCast-TV.apk`](https://github.com/tokyo07/LanCast/releases/latest/download/LanCast-TV.apk)

1. En la TV, instala la app gratuita **Downloader** (de AFTVnews) desde la
   tienda de tu TV (Amazon Appstore o Google Play).
2. Permite instalar apps de origen desconocido:
   - **Fire TV:** *Configuración → Mi Fire TV → Opciones para desarrolladores →
     Instalar apps desconocidas → Downloader → Activado.* (Si no ves
     *Opciones para desarrolladores*: *Mi Fire TV → Acerca de*, pulsa 7 veces
     sobre el nombre del dispositivo.)
   - **Android TV / Google TV:** *Configuración → Privacidad / Seguridad →
     Apps de origen desconocido → Downloader → Permitir.*
3. Abre Downloader, escribe esta dirección y pulsa **Go**:
   ```
   github.com/tokyo07/LanCast/releases/latest/download/LanCast-TV.apk
   ```
4. Pulsa **Instalar** y luego **Abrir**. LanCast te guía desde ahí.

> Si más adelante instalas LanCast desde la Amazon Appstore, desinstala
> primero la versión del APK (las dos no se pueden actualizar entre sí).

## Empieza en 3 pasos

Al abrir LanCast en la TV, la propia app te guía por estos pasos.

<p align="center">
  <img src="docs/img/tv-bienvenida.png" alt="Pantalla de bienvenida en la TV" width="720">
</p>

### 1. Instala LanCast Hub en tu computadora

1. Descarga el instalador con los botones de arriba (en la TV aparece un
   código QR que te trae a esta página).
   - **Windows:** `LanCast-Hub-Windows.exe`
   - **Mac:** si no sabes qué chip tiene tu Mac, abre  → *Acerca de esta Mac*.
     "Chip Apple M1, M2, M3 o M4" → versión *Chip Apple*; "Procesador Intel" → versión *Intel*.
2. Ábrelo e instálalo. LanCast Hub se abre solo y aparece su ícono junto
   al reloj (Windows) o en la barra de menú (Mac).
3. Se abre el navegador: **crea tu cuenta** de administrador. Esa página
   solo funciona en la propia computadora del Hub.

> La primera vez tu sistema puede advertir que el programa no es de un
> desarrollador verificado. Mira [Problemas frecuentes](#problemas-frecuentes).

<p align="center">
  <img src="docs/img/tv-paso1-descarga.png" alt="Paso 1 en la TV: código QR para descargar LanCast Hub" width="720">
</p>

### 2. Vincula la TV

1. En la TV, pulsa **«Ya lo instalé, continuar»**: aparece un código de 6 números.
2. En el panel de LanCast Hub, en **Pantallas**, escribe un nombre (por
   ejemplo *TV Entrada*) y ese código.
3. Pulsa **Agregar pantalla**. La TV se configura sola en unos segundos.

La computadora y la TV tienen que estar en **la misma red Wi-Fi**.

<p align="center">
  <img src="docs/img/tv-paso2-codigo.png" alt="Paso 2 en la TV: código de vinculación" width="720">
</p>

### 3. Sube tus videos

1. En el panel, **Elegir archivo** → elige un video `.mp4` → **Subir**.
2. En la tarjeta de tu pantalla, elige el video y pulsa **Asignar**. Puedes
   asignar varios y cambiar el orden.
3. La TV lo descarga y empieza a reproducirlo sola. Cuando cambies los
   videos en el panel, la TV se actualiza en segundos.

<p align="center">
  <img src="docs/img/tv-paso3-listo.png" alt="Paso 3 en la TV: TV vinculada" width="720">
</p>

¿Otra TV más? Abre LanCast en ella, elige **«Ya tengo LanCast Hub»** y repite el paso 2.

## Uso diario

- **Abrir el panel:** clic en el ícono de LanCast Hub → *Abrir panel*, o
  entra a `http://localhost:4173` en la computadora del Hub. Desde otro
  equipo de la misma red: `http://<IP-del-Hub>:4173`.
- **La IP del Hub** aparece en el panel (tarjeta *Pantallas*) y en el menú
  del ícono.
- LanCast Hub **se inicia solo** al encender la computadora (se puede
  desactivar en el menú del ícono).
- **Volver a la configuración en la TV:** mantén presionado el botón
  central (OK) del control remoto. Ahí puedes ver a qué pantalla está
  vinculada o desvincularla.
- **Usuarios:** el administrador puede crear cuentas de *Publicador* para
  que otras personas suban y asignen videos.

## Problemas frecuentes

<details>
<summary><b>Windows dice "Windows protegió tu PC"</b></summary>

El instalador todavía no tiene firma digital. Pulsa **Más información →
Ejecutar de todas formas**. Solo pasa la primera vez.
</details>

<details>
<summary><b>Mac dice que la app "no se puede abrir" o "está dañada"</b></summary>

La app todavía no está firmada por Apple.

1. Arrastra **LanCast Hub** a *Aplicaciones* e intenta abrirla una vez.
2. Ve a **Ajustes del Sistema → Privacidad y seguridad**, baja hasta el
   aviso de LanCast Hub y pulsa **Abrir igualmente**.
3. Si dice que "está dañada", abre la app *Terminal*, pega esto y pulsa Intro:
   ```bash
   xattr -cr "/Applications/LanCast Hub.app"
   ```
</details>

<details>
<summary><b>La TV dice "No encontramos LanCast Hub"</b></summary>

1. Revisa que LanCast Hub esté abierto en la computadora (ícono junto al reloj).
2. La computadora y la TV deben estar en la **misma red Wi-Fi** (algunos
   routers tienen una red "Invitados" separada: no la uses).
3. **Windows:** la red tiene que estar marcada como **Privada**:
   *Configuración → Red e Internet → tu red → Tipo de perfil de red → Privada*.
4. Si aun así no la encuentra: en la TV, **Configuración avanzada** →
   escribe la IP que muestra el panel del Hub → **Guardar**.
</details>

<details>
<summary><b>La TV muestra "Todo listo. Esperando videos…"</b></summary>

La TV está vinculada pero no tiene videos asignados. En el panel, asígnale
uno a esa pantalla.
</details>

<details>
<summary><b>¿Qué pasa si apago la computadora?</b></summary>

Las TVs siguen reproduciendo los videos que ya descargaron. Solo necesitas
el Hub encendido para cambiar los videos o agregar TVs.
</details>

<details>
<summary><b>¿Consume muchos recursos?</b></summary>

No. En reposo usa ~0 % de CPU y unos 150 MB de memoria; no tiene ventanas
propias. El espacio en disco es el del programa (~300 MB) más tus videos.
</details>

## Cómo funciona

```mermaid
flowchart LR
    subgraph PC["Tu computadora"]
        HUB["LanCast Hub<br/>panel web + videos"]
    end
    subgraph TVs["Tus TVs (Fire TV)"]
        TV1["LanCast · TV 1"]
        TV2["LanCast · TV 2"]
    end
    HUB -- "anuncio en la red (mDNS)" --> TV1 & TV2
    TV1 & TV2 -- "¿qué videos me tocan?" --> HUB
    HUB -- "aviso instantáneo de cambios (WebSocket)" --> TV1 & TV2
    HUB -- "descarga de videos (HTTP)" --> TV1 & TV2
```

- La TV encuentra el Hub sola en la red (mDNS, servicio `_lancast._tcp`).
- La vinculación es con un código de 6 números de un solo uso: nunca se
  escriben direcciones ni identificadores.
- Cada TV guarda sus videos y los reproduce sin conexión. Si el Hub no
  responde, la TV **no borra nada**: sigue con lo que tiene.
- Todo queda en tu red local: no hay servidores externos ni datos en la nube.

## Para desarrolladores

| Carpeta | Contenido |
|---|---|
| `app/` | App Android TV en Kotlin (`com.lancast.app`), Media3 ExoPlayer + WorkManager. Publicada en la [Amazon Appstore](https://www.amazon.com/dp/B0HDK3V7XV); APK firmado en Releases para Android TV. |
| `hub/` | LanCast Hub: Node.js + Express + WebSocket, empaquetado con Electron. Ver [hub/README.md](hub/README.md). |
| `store-assets/` | Ícono y banner de la ficha de la Appstore (`tools/make_icons.py`). |
| `docs/img/` | Capturas de la app de TV. |

```bash
# App de TV (JDK 17+ y Android SDK 34)
./gradlew :app:assembleDebug          # APK de prueba
./gradlew :app:assembleRelease        # APK firmado (lee keystore.properties y la llave, fuera de git)

# Hub
cd hub && npm ci
npm start                             # modo desarrollo: http://localhost:4173
npm run dist                          # instalador de Windows
npm run dist:mac                      # instaladores de Mac
```

## Privacidad

LanCast no recopila ni comparte tus datos: todo queda en tu red. Lee la
[política de privacidad](PRIVACY.md) y los [términos de uso](TERMS.md).
Tú eres responsable del contenido que muestras y de tener sus derechos
(incluidas las licencias para mostrar música o videos en un negocio).

Contacto (privacidad, avisos legales y seguridad): **syra.info@protonmail.com**.

## Licencia

LanCast es software libre bajo la [licencia MIT](LICENSE) · © 2026 Douglas Macias ·
[Avisos de software de terceros](THIRD_PARTY_NOTICES.md)

<sub>Amazon, Fire TV, Android, Google TV, Chromecast, Samsung, LG, Windows y Mac
son marcas de sus respectivos dueños. LanCast es un proyecto independiente, no
afiliado ni patrocinado por ellos.</sub>
