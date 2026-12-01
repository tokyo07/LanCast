# Política de privacidad de LanCast

*Última actualización: 1 de diciembre de 2026*

[English version below](#lancast-privacy-policy)

Esta política explica qué información usan la app **LanCast** para TV (Amazon
Fire TV con Fire OS o con Vega OS, Android TV, Google TV, y la versión web
para Samsung y LG) y el
programa **LanCast Hub** para computadora, ambos desarrollados por Douglas
Macias. El uso de LanCast se rige además por los [términos de uso](TERMS.md).

## En resumen

- LanCast **no recopila, no vende y no comparte** tus datos con el
  desarrollador ni con terceros.
- No hay cuentas en internet, publicidad, analíticas ni rastreo.
- Todo funciona **dentro de tu propia red**: la app de TV solo se comunica
  con el LanCast Hub que tú configures, normalmente instalado en una
  computadora de tu red local.

## Qué información se usa y dónde queda

### En la app de TV

Para funcionar, la app de TV intercambia con **tu** LanCast Hub, dentro de tu
red local:

- Un **código de vinculación** de 6 números y un **identificador aleatorio**
  generado en la TV, para vincularla de forma segura.
- El **nombre del modelo** de la TV (por ejemplo, "Amazon AFTMM"), para que la
  reconozcas en el panel.
- La **versión de la app**, el estado de la conexión con el Hub y avisos de
  qué video se está reproduciendo o si un video no se pudo reproducir, para
  mostrarte en el panel si cada TV funciona bien.

En la propia TV se guardan los videos descargados, el nombre de la pantalla y
los datos de vinculación. Se borran al desinstalar la app.

La app no usa la cámara, el micrófono, la ubicación ni tus contactos. Pide
estos permisos de Android:

- **Internet** y **estado del Wi-Fi**: para encontrar y conectarse al Hub en
  tu red local.
- **Iniciar al encender**: para volver a reproducir los videos cuando la TV se
  enciende.

### En la app web para Samsung y LG

Usa la misma información que la app de TV. Además, para encontrar tu LanCast
Hub lee la dirección IP de la TV y consulta las direcciones de tu red local, y
guarda sus datos de vinculación en la memoria de la app de la TV. Pide permiso
para usar la red, leer el modelo de la TV y recibir las teclas del control
remoto.

### En la app para Fire TV con Vega OS

Es la misma app web, instalada como app de Vega OS, y usa la misma
información. Para encontrar tu LanCast Hub lee la dirección IP y el modelo
de la TV con las funciones del sistema de Amazon y consulta las direcciones
de tu red local. Guarda los videos descargados y los datos de vinculación en
la memoria de la app, y se borran al desinstalarla. Pide acceso a los
servicios de red, de reproducción de video y audio y de teclado en pantalla
del sistema. No se inicia sola al encender la TV.

### En LanCast Hub (tu computadora)

LanCast Hub guarda en **tu computadora**, y en ningún otro lugar:

- Las cuentas del panel: nombre de usuario y contraseña (guardada con un
  hash, de forma que no se puede leer).
- Una cookie de sesión en el navegador con el que entras al panel, para que
  no tengas que iniciar sesión cada vez (dura hasta 30 días o hasta que
  cierres sesión).
- Los videos que subes y qué videos van en cada pantalla.
- Un registro de actividad del panel (por ejemplo, qué usuario subió o
  eliminó un video).
- Un historial de conexiones de las TVs (incluida su dirección IP local) y un
  registro técnico para resolver problemas.

Para que las TVs lo encuentren, LanCast Hub se anuncia en tu red local con el
nombre de tu computadora («LanCast Hub (nombre del equipo)»). Si no quieres
que se vea, cambia el nombre del equipo.

Solo las TVs vinculadas pueden descargar los videos: cada TV recibe al
vincularse una clave secreta, y el Hub le entrega únicamente los videos
asignados a su pantalla. Aun así, el panel y los videos viajan por tu red sin
cifrado (HTTPS), así que usa LanCast Hub en una red de confianza, no en redes
públicas o compartidas (por ejemplo, el Wi-Fi para clientes de tu negocio).
Para identificar a cada TV, el Hub guarda solo una huella (hash) de su clave.

Esa información no se envía al desarrollador ni a nadie más. Desinstalar
LanCast Hub **no** la borra: para borrarla, elimina su carpeta de datos (en el
menú del ícono: *Abrir carpeta de datos*).

## Servicios de terceros

- Ni la app de TV ni LanCast Hub (incluido su panel web) se conectan a
  servidores del desarrollador ni de terceros para funcionar.
- El **código QR** de la app lleva a la página del proyecto en GitHub. Se abre
  en tu celular, fuera de la app, y GitHub aplica su propia política de
  privacidad.
- Las tiendas desde donde instalas la app (por ejemplo, Amazon Appstore)
  pueden recopilar datos según sus propias políticas.

## Quién es responsable de los datos

El desarrollador **no recibe ni trata** datos personales de los usuarios de
LanCast: no tiene servidores ni acceso a tus equipos. Quien instala LanCast
Hub (por ejemplo, un negocio) es quien decide qué información guarda en él
—cuentas de su personal, videos en los que puedan aparecer personas— y es el
responsable de tratarla conforme a la ley que le aplique, como la Ley
Orgánica de Protección de Datos Personales del Ecuador o el RGPD europeo.

Si en los videos aparecen personas identificables, asegúrate de contar con su
autorización para mostrarlos.

Como el desarrollador no guarda datos tuyos, no puede atender pedidos de
acceso, rectificación o eliminación sobre ellos: dirígelos al negocio o
persona que administra el LanCast Hub donde aparecen tus datos. En Ecuador
puedes acudir también a la Superintendencia de Protección de Datos
Personales.

## Niños

LanCast no está dirigida a niñas, niños ni adolescentes y no recopila
información sobre ellos. Si en tus videos aparecen menores de edad, necesitas
la autorización de sus representantes legales.

## Cambios

Si esta política cambia, publicaremos la nueva versión en esta misma página
con su fecha de actualización.

## Contacto

Desarrollador: Douglas Macias, Ecuador.

Para preguntas sobre privacidad, avisos legales o reportes de seguridad,
escribe a **syra.info@protonmail.com**. No publiques datos personales en las consultas
públicas de GitHub (issues): ahí solo van preguntas técnicas generales.

---

# LanCast Privacy Policy

*Last updated: December 1, 2026*

This policy explains what information is used by the **LanCast** TV app
(Amazon Fire TV with Fire OS or Vega OS, Android TV, Google TV, and the web
version for Samsung and LG) and the **LanCast Hub** desktop program, both developed by Douglas Macias.
Use of LanCast is also governed by the [terms of use](TERMS.md).

## Summary

- LanCast **does not collect, sell or share** your data with the developer or
  any third party.
- There are no online accounts, ads, analytics or tracking.
- Everything works **inside your own network**: the TV app only talks to the
  LanCast Hub you set up, normally installed on a computer in your local
  network.

## What information is used and where it stays

### TV app

To work, the TV app exchanges with **your** LanCast Hub, on your local
network:

- A 6-digit **pairing code** and a **random identifier** generated on the TV,
  to pair it securely.
- The TV **model name** (for example, "Amazon AFTMM"), so you can recognize it
  in the panel.
- The **app version**, the connection status with the Hub, and notices of
  which video is playing or whether a video failed to play, so the panel can
  show whether each TV is working.

The TV itself stores the downloaded videos, the screen name and the pairing
data. They are deleted when the app is uninstalled.

The app does not use the camera, microphone, location or contacts. It
requests these Android permissions:

- **Internet** and **Wi-Fi state**: to find and connect to the Hub on your
  local network.
- **Run at startup**: to resume playback when the TV is turned on.

### Web app for Samsung and LG

It uses the same information as the TV app. In addition, to find your
LanCast Hub it reads the TV's IP address and checks the addresses of your
local network, and it stores its pairing data in the TV app's storage. It
requests permission to use the network, read the TV model and receive remote
control keys.

### App for Fire TV with Vega OS

It is the same web app, installed as a Vega OS app, and it uses the same
information. To find your LanCast Hub it reads the TV's IP address and model
through Amazon's system functions and checks the addresses of your local
network. It stores the downloaded videos and the pairing data in the app's
storage, and they are deleted when the app is uninstalled. It requests access
to the system's network, video and audio playback and on-screen keyboard
services. It does not start by itself when the TV is turned on.

### LanCast Hub (your computer)

LanCast Hub stores on **your computer**, and nowhere else:

- Panel accounts: username and password (stored as a hash, so it cannot be
  read).
- A session cookie in the browser you use for the panel, so you don't have to
  sign in every time (it lasts up to 30 days or until you sign out).
- The videos you upload and which videos go to each screen.
- A panel activity log (for example, which user uploaded or deleted a video).
- A connection history of the TVs (including their local IP address) and a
  technical log for troubleshooting.

So that TVs can find it, LanCast Hub announces itself on your local network
with your computer's name ("LanCast Hub (computer name)"). If you don't want
it visible, change the computer's name.

Only paired TVs can download the videos: each TV receives a secret key when
it is paired, and the Hub only gives it the videos assigned to its screen.
Even so, the panel and the videos travel over your network without
encryption (HTTPS), so use LanCast Hub on a trusted network, not on public or
shared networks (for example, guest Wi-Fi in a business). To identify each
TV, the Hub stores only a fingerprint (hash) of its key.

This information is not sent to the developer or anyone else. Uninstalling
LanCast Hub does **not** delete it: to delete it, remove its data folder
(tray icon menu: *Abrir carpeta de datos*).

## Third-party services

- Neither the TV app nor LanCast Hub (including its web panel) connects to
  servers of the developer or any third party in order to work.
- The app's **QR code** points to the project page on GitHub. It opens on your
  phone, outside the app, and GitHub's own privacy policy applies.
- The stores you install the app from (for example, Amazon Appstore) may
  collect data under their own policies.

## Who is responsible for the data

The developer **does not receive or process** personal data of LanCast users:
there are no developer servers and no access to your devices. Whoever
installs LanCast Hub (for example, a business) decides what information is
stored in it —staff accounts, videos in which people may appear— and is
responsible for handling it under the law that applies to them, such as
Ecuador's Organic Law on Personal Data Protection or the EU GDPR.

If identifiable people appear in your videos, make sure you have their
permission to show them.

Since the developer does not store your data, it cannot handle access,
correction or deletion requests about it: send them to the business or person
who runs the LanCast Hub where your data appears. In Ecuador you may also
contact the Superintendency of Personal Data Protection.

## Children

LanCast is not directed at children or adolescents and does not collect
information about them. If minors appear in your videos, you need the
authorization of their legal guardians.

## Changes

If this policy changes, the new version will be published on this same page
with its update date.

## Contact

Developer: Douglas Macias, Ecuador.

For privacy questions, legal notices or security reports, write to
**syra.info@protonmail.com**. Do not post personal data in GitHub's public issues: they are only
for general technical questions.
