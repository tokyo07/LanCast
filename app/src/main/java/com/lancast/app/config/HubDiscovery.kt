package com.lancast.app.config

import android.content.Context
import android.net.nsd.NsdManager
import android.net.nsd.NsdServiceInfo
import android.util.Log
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import kotlin.coroutines.resume
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds

/** IP y puerto donde se encontró el Hub Local en la red. */
data class HubAddress(val host: String, val port: Int) {
    val baseUrl: String get() = "http://$host:$port"
}

/**
 * Descubre el Hub Local en la red vía mDNS/NSD -- ver
 * docs/ARQUITECTURA.md sección 6. El Hub anuncia `_lancast._tcp` (con
 * bonjour-service, del lado de Node.js) solo mientras está prendido, así
 * que esto se llama de nuevo en cada ciclo de sync (ver
 * ConfigPollingWorker), no una sola vez al arrancar: el Hub va a aparecer y
 * desaparecer de la red según cuándo lo prendan (una vez al mes, en el uso
 * típico de este proyecto).
 */
class HubDiscovery(context: Context) {

    private val tag = "HubDiscovery"
    private val nsdManager = context.applicationContext.getSystemService(Context.NSD_SERVICE) as NsdManager

    /**
     * Busca el Hub una vez; null si no aparece dentro de [timeout].
     *
     * Con [expectedHubId] (la TV ya está vinculada) solo acepta el Hub cuyo
     * registro TXT "id" coincide (ver hub/src/hubIdentity.js): si hay otro
     * LanCast Hub en la misma red, se ignora. Sin id (TV sin vincular, o un
     * Hub viejo que no lo anuncia) acepta el primero que aparezca.
     */
    suspend fun discoverOnce(timeout: Duration = 5000.milliseconds, expectedHubId: String? = null): HubAddress? =
        withTimeoutOrNull(timeout) {
            suspendCancellableCoroutine { cont ->
                var settled = false

                // Declarado antes de asignarlo (en vez de `val ... = object : ...`)
                // porque el propio listener necesita poder pasarse a sí mismo a
                // stopServiceDiscovery desde dentro de sus propios callbacks --
                // un `val` que se auto-referencia en su inicializador no
                // resuelve en Kotlin.
                lateinit var discoveryListener: NsdManager.DiscoveryListener
                discoveryListener = object : NsdManager.DiscoveryListener {
                    override fun onDiscoveryStarted(serviceType: String) {
                        Log.d(tag, "Buscando el Hub ($serviceType)...")
                    }

                    override fun onServiceFound(service: NsdServiceInfo) {
                        if (settled || !service.serviceType.contains(SERVICE_TYPE_MATCH)) return
                        // resolveService(NsdServiceInfo, ResolveListener) y
                        // NsdServiceInfo.host están deprecados desde API 34 a favor
                        // de una variante con Executor -- se usa la vieja a
                        // propósito porque minSdk es 22 (mismo piso que el resto
                        // de la app).
                        @Suppress("DEPRECATION")
                        nsdManager.resolveService(service, object : NsdManager.ResolveListener {
                            override fun onResolveFailed(info: NsdServiceInfo, errorCode: Int) {
                                Log.w(tag, "No se pudo resolver ${info.serviceName} (error $errorCode)")
                            }

                            override fun onServiceResolved(info: NsdServiceInfo) {
                                if (settled) return
                                if (expectedHubId != null) {
                                    val announcedId = info.attributes["id"]?.toString(Charsets.UTF_8)
                                    if (announcedId != null && announcedId != expectedHubId) {
                                        Log.d(tag, "Ignorando otro LanCast Hub (${info.serviceName})")
                                        return
                                    }
                                }
                                val host = info.host?.hostAddress ?: return
                                settled = true
                                Log.i(tag, "Hub encontrado en $host:${info.port}")
                                runCatching { nsdManager.stopServiceDiscovery(discoveryListener) }
                                if (cont.isActive) cont.resume(HubAddress(host, info.port))
                            }
                        })
                    }

                    override fun onServiceLost(service: NsdServiceInfo) {
                        Log.d(tag, "Dejó de anunciarse: ${service.serviceName}")
                    }

                    override fun onDiscoveryStopped(serviceType: String) {}

                    override fun onStartDiscoveryFailed(serviceType: String, errorCode: Int) {
                        Log.w(tag, "No se pudo iniciar la búsqueda del Hub (error $errorCode)")
                        settled = true
                        if (cont.isActive) cont.resume(null)
                    }

                    override fun onStopDiscoveryFailed(serviceType: String, errorCode: Int) {}
                }

                cont.invokeOnCancellation {
                    runCatching { nsdManager.stopServiceDiscovery(discoveryListener) }
                }

                nsdManager.discoverServices(SERVICE_TYPE, NsdManager.PROTOCOL_DNS_SD, discoveryListener)
            }
        }

    /**
     * Primero intenta mDNS; si no aparece a tiempo, cae a la IP cargada a
     * mano en la pantalla de setup (ver ARQUITECTURA.md sección 6,
     * "Respaldo manual"). Devuelve null si ninguna de las dos funciona --
     * lo comparten tanto ConfigPollingWorker (poll) como HubSyncClient
     * (WebSocket, Fase 2), así la política de "cómo se encuentra el Hub"
     * vive en un solo lugar.
     */
    suspend fun resolveHubBaseUrl(identityStore: ScreenIdentityStore): String? {
        discoverOnce(expectedHubId = identityStore.getHubId())?.let { return it.baseUrl }
        return identityStore.getHubIp()?.let { ip -> "http://$ip:$DEFAULT_PORT" }
    }

    companion object {
        /** Puerto por defecto del Hub (ver hub/src/server.js) -- usado para el respaldo de IP manual. */
        const val DEFAULT_PORT = 4173
        private const val SERVICE_TYPE = "_lancast._tcp."
        private const val SERVICE_TYPE_MATCH = "_lancast._tcp"
    }
}
