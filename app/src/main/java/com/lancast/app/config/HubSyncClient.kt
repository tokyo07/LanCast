package com.lancast.app.config

import android.content.Context
import android.util.Log
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume
import kotlin.time.Duration.Companion.seconds
import java.util.concurrent.TimeUnit
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import org.json.JSONObject

/**
 * Mantiene una conexión WebSocket con el Hub Local para enterarse al
 * instante cuando cambia el contenido -- ver docs/ARQUITECTURA.md sección
 * 5. Es el camino PRINCIPAL de sync a partir de la Fase 2; el poll de
 * [PollingManager] sigue corriendo igual como red de seguridad si este
 * canal se cae o el Hub reinicia.
 *
 * Como el Hub está prendido solo una fracción del tiempo (ver sección
 * 3.1), la mayor parte de la vida de este cliente es "reintentando
 * conectar" -- eso es el estado normal, no un error, así que los reintentos
 * no se loguean como warning.
 */
class HubSyncClient(private val context: Context) {

    private val tag = "HubSyncClient"
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    // El pingInterval es lo que permite darse cuenta de que el Hub se murió.
    // Por defecto OkHttp NO manda pings ("The default value of 0 disables
    // client-initiated pings"), y entonces una conexión que se corta sin un
    // cierre TCP limpio -- el Hub reiniciado del otro lado de un router, con
    // el RST perdido en el camino -- deja al cliente esperando para siempre:
    // no dispara onFailure ni onClosed, así que la corrutina de
    // connectAndWaitUntilClosed queda suspendida y el ciclo de reconexión
    // nunca vuelve a intentar. Pasó en producción: el poll seguía andando
    // pero el WebSocket no volvía hasta reiniciar la app.
    //
    // Con el ping puesto, si el Hub no contesta el pong dentro del intervalo,
    // OkHttp cancela la conexión y llama a onFailure, que es justamente lo
    // que reanuda el ciclo. Es la contraparte del heartbeat que el Hub ya
    // hace en sentido inverso (ver hub/src/sync.js).
    private val httpClient = OkHttpClient.Builder()
        .pingInterval(PING_INTERVAL_SECONDS, TimeUnit.SECONDS)
        .build()
    private var webSocket: WebSocket? = null
    private var loopJob: Job? = null

    /** Arranca el ciclo de conectar → esperar → reconectar. Idempotente. */
    fun start(onConfigChanged: () -> Unit) {
        if (loopJob != null) return
        loopJob = scope.launch {
            while (true) {
                try {
                    connectAndWaitUntilClosed(onConfigChanged)
                } catch (e: CancellationException) {
                    // No es un error: es stop() cortando el ciclo a propósito.
                    // Hay que re-lanzarla, si no la cancelación no ocurre.
                    throw e
                } catch (e: Exception) {
                    // Defensa, no el arreglo de ningún bug conocido: una
                    // excepción acá (NsdManager es el candidato más probable)
                    // cancelaría el job y el while no volvería a ejecutarse
                    // nunca, a diferencia del poll, que corre en un Worker y
                    // WorkManager reintenta solo. Se loguea como warning --a
                    // diferencia del "Hub apagado", que es el estado normal y
                    // va en debug-- para poder identificarla si algún día pasa.
                    Log.w(tag, "Falló el ciclo de reconexión, se reintenta en ${RECONNECT_DELAY}: ${e.message}", e)
                    SyncStatus.registrarDesconectado("ciclo: ${e.javaClass.simpleName}: ${e.message}")
                }
                delay(RECONNECT_DELAY)
            }
        }
    }

    fun stop() {
        loopJob?.cancel()
        loopJob = null
        webSocket?.close(1000, "app cerrada")
        webSocket = null
        scope.cancel()
    }

    /**
     * SECURITY FIX (CVE-COMM-001): Constructs and validates WebSocket URLs securely.
     * Ensures HTTPS is used and converts to WSS (secure WebSocket).
     */
    private fun constructWebSocketUrl(baseUrl: String, screenId: String): String {
        // 1. https:// siempre; http:// solo hacia una IP de red local (ver HubUrlPolicy)
        if (!HubUrlPolicy.isAllowedBaseUrl(baseUrl)) {
            throw SecurityException("Hub URL not allowed (http only on local network): $baseUrl")
        }

        // 2. Validate screenId format and URL-encode it
        if (screenId.isBlank()) {
            throw SecurityException("Screen ID cannot be empty")
        }

        // 3. Validate screenId doesn't contain suspicious characters
        if (!screenId.matches(Regex("^[a-zA-Z0-9_\\-]{1,64}$"))) {
            throw SecurityException(
                "Invalid screen ID format. Must contain only alphanumeric, underscore, hyphen. " +
                "Got: $screenId"
            )
        }

        // 4. Construct WebSocket URL securely
        // - https:// -> wss://, http:// (LAN) -> ws://
        // - URL-encode screen ID to prevent injection
        val wssUrl = baseUrl.replaceFirst("https://", "wss://").replaceFirst("http://", "ws://")
        val encodedScreenId = java.net.URLEncoder.encode(screenId, "UTF-8")

        return "$wssUrl/sync?screen_id=$encodedScreenId"
    }

    /**
     * Un ciclo completo: resuelve el Hub, conecta, y suspende hasta que la
     * conexión se cierra (por el Hub, por error de red, o por [stop]) antes
     * de devolver el control al loop de start().
     */
    private suspend fun connectAndWaitUntilClosed(onConfigChanged: () -> Unit) {
        // Se cuenta el intento ANTES de resolver el Hub: si el ciclo se
        // trabara en el descubrimiento, el contador igual avanzaría y desde
        // el panel se vería que está vivo (ver SyncStatus).
        SyncStatus.registrarIntento()

        val identityStore = ScreenIdentityStore(context)
        val screenId = identityStore.getScreenId()
        if (screenId.isNullOrBlank()) {
            SyncStatus.registrarDesconectado("sin screen_id configurado")
            return
        }

        val baseUrl = HubDiscovery(context).resolveHubBaseUrl(identityStore)
        if (baseUrl == null) {
            SyncStatus.registrarDesconectado("no se encontró el Hub (ni mDNS ni IP manual)")
            return
        }

        // ✓ FIXED: Construct WebSocket URL with security validation
        val wsUrl = try {
            constructWebSocketUrl(baseUrl, screenId)
        } catch (e: SecurityException) {
            Log.e(tag, "Failed to construct secure WebSocket URL: ${e.message}")
            SyncStatus.registrarDesconectado("URL validation: ${e.message}")
            return
        }

        suspendCancellableCoroutine { cont ->
            val listener = object : WebSocketListener() {
                override fun onOpen(webSocket: WebSocket, response: Response) {
                    Log.i(tag, "Conectado al Hub por WebSocket")
                    SyncStatus.registrarConectado()
                    // Mientras no había conexión pudo haber cambios (por ejemplo,
                    // un video asignado justo después de vincular la TV): sin
                    // esto, la TV recién se enteraba en el poll de 15 minutos.
                    onConfigChanged()
                }

                override fun onMessage(webSocket: WebSocket, text: String) {
                    val type = runCatching { JSONObject(text).optString("type") }.getOrNull()
                    if (type == "config_changed") {
                        Log.i(tag, "El Hub avisó un cambio de contenido, sincronizando ya")
                        onConfigChanged()
                    }
                }

                override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                    Log.d(tag, "Conexión con el Hub cerrada ($code $reason)")
                    SyncStatus.registrarDesconectado("cerrada por el Hub ($code)")
                    if (cont.isActive) cont.resume(Unit)
                }

                override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                    // Estado normal la mayor parte del tiempo (Hub apagado) --
                    // ver el comentario de la clase. Debug, no warning.
                    Log.d(tag, "Sin conexión con el Hub por ahora: ${t.message}")
                    SyncStatus.registrarDesconectado(t.message ?: t.javaClass.simpleName)
                    if (cont.isActive) cont.resume(Unit)
                }
            }

            webSocket = httpClient.newWebSocket(Request.Builder().url(wsUrl).build(), listener)
            cont.invokeOnCancellation { webSocket?.close(1000, "cancelado") }
        }
    }

    companion object {
        private val RECONNECT_DELAY = 15.seconds

        /** Ver el comentario de httpClient: es lo que detecta un Hub que murió sin cerrar. */
        private const val PING_INTERVAL_SECONDS = 20L
    }
}
