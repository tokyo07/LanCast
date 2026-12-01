/*
 * LanCast para Fire TV con Vega OS.
 *
 * Toda la app (pantallas, vinculación, descargas, reproductor) es la app web
 * de tv-web/, copiada en assets/web/ al compilar. Esta parte nativa solo:
 *   1. averigua la IP y el modelo de la TV (una página web no puede) y se
 *      los deja a la página en window.__LANCAST_VEGA__ antes de que cargue;
 *   2. muestra la página a pantalla completa en un WebView;
 *   3. cierra la app cuando la página lo pide (Atrás en el reproductor).
 */
import * as React from 'react';
import {useEffect, useState} from 'react';
import {BackHandler, StyleSheet, View} from 'react-native';
import {WebView} from '@amazon-devices/webview';
import {
  useHideSplashScreenCallback,
  usePreventHideSplashScreen,
} from '@amazon-devices/react-native-kepler';
import {
  IpConfiguration,
  IpProvision,
  IpType,
  NetworkManager,
  Status,
} from '@amazon-devices/keplerscript-netmgr-lib';
import DeviceInfo from '@amazon-devices/react-native-device-info';

const VERSION_NAME = '1.0.0';
const PAGE = 'file:///pkg/assets/web/index.html';

type TvInfo = {ip: string | null; model: string; versionName: string};

/** IPv4 de la TV en la red local, o null si no se pudo saber. */
function readOwnIp(): string | null {
  try {
    const config: IpConfiguration = {type: IpType.IPV4, provision: IpProvision.DYNAMIC};
    // 0 = interfaz de red activa por defecto (Wi-Fi o Ethernet)
    const status = new NetworkManager().getIpConfig(0, IpType.IPV4, config);
    const ip = config.ipAddresses?.find(a => /^\d+\.\d+\.\d+\.\d+$/.test(a));
    if (status === Status.SUCCESS && ip) return ip;
    console.warn(`getIpConfig: estado ${status}, direcciones ${JSON.stringify(config.ipAddresses)}`);
  } catch (e) {
    console.warn(`No se pudo leer la IP de la TV: ${e}`);
  }
  return null;
}

function readModel(): string {
  try {
    const model = DeviceInfo.getModel();
    if (model && model !== 'unknown') return `Amazon ${model}`;
  } catch (e) {
    console.warn(`No se pudo leer el modelo de la TV: ${e}`);
  }
  return 'Amazon Fire TV (Vega OS)';
}

export const App = () => {
  usePreventHideSplashScreen();
  const hideSplashScreen = useHideSplashScreenCallback();
  const [info, setInfo] = useState<TvInfo | null>(null);

  useEffect(() => {
    const tv = {ip: readOwnIp(), model: readModel(), versionName: VERSION_NAME};
    console.info(`[LanCast] TV: ${JSON.stringify(tv)}`);
    setInfo(tv);
  }, []);

  if (!info) return <View style={styles.container} />;

  // Corre antes que los scripts de la página (ver web/platform-vega.js).
  // Además reenvía las advertencias y errores de la página al registro del
  // sistema (`loggingctl log -v com.lancast.app`), que si no se pierden.
  const injected = `
    window.__LANCAST_VEGA__ = ${JSON.stringify(info)};
    (function () {
      function forward(level, args) {
        try {
          var text = Array.prototype.map.call(args, function (a) {
            return a instanceof Error ? a.message : typeof a === 'string' ? a : JSON.stringify(a);
          }).join(' ');
          window.ReactNativeWebView.postMessage(JSON.stringify({type: 'log', level: level, text: text}));
        } catch (e) {}
      }
      ['warn', 'error'].forEach(function (level) {
        var original = console[level];
        console[level] = function () { forward(level, arguments); return original.apply(console, arguments); };
      });
      window.addEventListener('error', function (e) { forward('error', [e.message + ' @' + e.filename + ':' + e.lineno]); });
    })();
    true;`;

  return (
    <View style={styles.container}>
      <WebView
        style={styles.webview}
        source={{uri: PAGE}}
        injectedJavaScriptBeforeContentLoaded={injected}
        javaScriptEnabled
        domStorageEnabled
        hasTVPreferredFocus
        // Atrás llega a la página como Escape (27); la página decide.
        allowSystemKeyEvents
        // Los videos arrancan solos, en bucle, sin que nadie pulse nada.
        mediaPlaybackRequiresUserAction={false}
        // Sin los controles del sistema encima del video.
        allowsDefaultMediaControl={false}
        mixedContentMode="compatibility"
        onLoad={() => hideSplashScreen()}
        onMessage={event => {
          try {
            const msg = JSON.parse(event.nativeEvent.data);
            if (msg && msg.type === 'exit') BackHandler.exitApp();
            if (msg && msg.type === 'log') {
              const line = `[web] ${String(msg.text).slice(0, 500)}`;
              if (msg.level === 'error') console.error(line);
              else if (msg.level === 'warn') console.warn(line);
              else console.info(line);
            }
          } catch {
            // Mensaje que no es nuestro: se ignora.
          }
        }}
        onError={({nativeEvent: {code, url, description}}) => {
          console.error(`[WebView] (${code}: ${url}) ${description}`);
        }}
        onHttpError={({nativeEvent: {url, statusCode}}) => {
          console.error(`[WebView] HTTP ${statusCode}: ${url}`);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: '#000000'},
  webview: {flex: 1, backgroundColor: '#000000'},
});
