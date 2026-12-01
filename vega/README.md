# LanCast para Fire TV con Vega OS

Los Fire TV más nuevos (Fire TV Stick 4K Select, Fire TV Stick HD de 2.ª
generación y siguientes) usan **Vega OS**, el sistema propio de Amazon, que
**no corre apps Android**: el APK de `app/` no se instala ahí. Esta carpeta es
la versión para Vega OS.

No tiene pantallas propias: es la app web de `tv-web/` (la misma de Samsung y
LG) dentro de un WebView de React Native for Vega. Cualquier cambio en
`tv-web/` llega también a Vega en la próxima compilación.

| Archivo | Qué hace |
|---|---|
| `src/App.tsx` | Parte nativa: lee la IP y el modelo de la TV, abre `assets/web/index.html` en un WebView a pantalla completa y cierra la app cuando la página lo pide |
| `web/platform-vega.js` | Ajustes de `Platform` (tv-web) para Vega: tecla Atrás (27), IP, modelo, salir |
| `manifest.toml` | Paquete `com.lancast.app` (el mismo que Fire OS), servicios de video, red y WebView, y permiso de HTTP sin cifrar |
| `tools/copiar-web.sh` | Copia `tv-web/` en `assets/web/` y carga `platform-vega.js` |
| `tools/compilar.sh` | Compila fuera del disco exFAT y deja los `.vpkg` en `~/LanCast-dist/vega/` |

## Compilar

Requiere el Vega SDK (`~/vega`, ver
<https://developer.amazon.com/docs/vega/latest/install-vega-sdk.html>).

```bash
vega/tools/compilar.sh                # release → ~/LanCast-dist/vega/lancast_<arq>.vpkg
vega/tools/compilar.sh release 2      # con build-number 2 (subirlo en cada envío a la tienda)
vega/tools/compilar.sh debug          # depuración → ~/LanCast-dist/vega/debug/
```

- `lancast_armv7.vpkg`: el que se sube a la Amazon Appstore (Fire TV Stick).
- `lancast_aarch64.vpkg`: simulador (Vega Virtual Device) en Mac con chip Apple.

## Probar en el simulador

```bash
vega virtual-device start
vega run-app ~/LanCast-dist/vega/lancast_aarch64.vpkg com.lancast.app.main -d VirtualDevice
```

Con la versión de depuración se puede inspeccionar la página por Chrome
DevTools: `vda forward tcp:9229 tcp:9229` y abrir `chrome://inspect`.

El simulador está en otra red (NAT): la TV es `10.0.2.16` y la computadora
`10.0.2.2`. Para probar contra un Hub de prueba en otro puerto, cargar
`index.html?hub=10.0.2.2&hub_port=4473` desde DevTools.

## Diferencias con la app de Fire OS

- **Búsqueda del Hub:** sin mDNS. Igual que Samsung/LG: última IP conocida y
  barrido de la subred de la TV (`GET /api/hub`). La IP de la TV la da
  `getIpConfig` de `@amazon-devices/keplerscript-netmgr-lib`, que no pide
  privilegios.
- **HTTP sin cifrar:** Vega bloquea todo `http://` salvo lo que permita
  `[network-traffic-policy.cleartext]`. Como la IP del Hub no se conoce de
  antemano, se permite `*`; la app web solo arma URLs `http://` hacia IPs de
  red local (`Hub.isLocalIp`).
- **Videos guardados:** en IndexedDB del WebView (como Samsung/LG), con el
  límite de espacio que ponga el sistema.
- **Sin inicio automático al encender la TV:** la documentación de Vega no
  muestra cómo hacerlo; falta ver qué pasa en un dispositivo real.
- **Modo demostración:** viene de `tv-web/` (botón «Ver demostración» en la
  bienvenida, `media/demo.mp4`). Es lo que usa el revisor de Amazon, que no
  tiene Hub.

## Estado (dic 2026)

Probado en el Vega Virtual Device (SDK 2.0.15159): la app abre, lee IP y
modelo, encuentra un Hub de prueba por HTTP, se vincula con el código,
recibe el aviso por WebSocket, descarga el video a IndexedDB y empieza a
reproducirlo. **En el simulador el video se congela tras pocos cuadros**
(también con un H.264 baseline de prueba), lo que apunta a la decodificación
del simulador. Falta probar en un Fire TV real con Vega OS.

## Licencias

El `.vpkg` incluye React y React Native (MIT) y librerías de Amazon
(`@amazon-devices/*`) bajo el Program Materials License Agreement de Amazon,
que permite distribuirlas dentro de apps para sus dispositivos. El código de
esta carpeta es MIT, como el resto de LanCast.
