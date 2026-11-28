package com.lancast.app.config

import android.content.Context
import android.util.Log
import androidx.core.content.edit
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/**
 * Avisa al Hub la primera vez que cada video arranca a reproducirse de
 * verdad en esta pantalla (POST /api/screens/:screenId/playback), para que
 * el panel pueda confirmarle a quien lo subió "ya se está mostrando" -- una
 * sola vez por video, no en cada vuelta del bucle. El Hub también aplica su
 * propio chequeo de "ya avisado", pero evitar el llamado acá de entrada
 * ahorra resolver el Hub por mDNS/IP en cada transición de video una vez
 * que ya se confirmó. También avisa lo opuesto -- que un video NO se pudo
 * reproducir (POST .../playback-error) -- con el mismo criterio.
 *
 * Fire-and-forget a propósito: un fallo acá nunca debe afectar la
 * reproducción (mismo principio que el resto de la sincronización, ver
 * ConfigRepository).
 */
class PlaybackEventReporter(private val context: Context) {

    private val tag = "PlaybackEventReporter"
    private val scope = CoroutineScope(Dispatchers.IO + SupervisorJob())
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun reportPlayingIfNeeded(videoId: String) {
        if (alreadyReported(videoId)) return
        scope.launch {
            val identityStore = ScreenIdentityStore(context)
            val screenId = identityStore.getScreenId() ?: return@launch
            val baseUrl = HubDiscovery(context).resolveHubBaseUrl(identityStore) ?: return@launch

            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$baseUrl/api/screens/$screenId/playback").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty(ConfigRepository.TOKEN_HEADER, identityStore.getOrCreatePairingToken())
                    connectTimeout = 8_000
                    readTimeout = 8_000
                }
                connection.outputStream.use { it.write(JSONObject().put("video_id", videoId).toString().toByteArray()) }
                if (connection.responseCode in 200..299) {
                    markReported(videoId)
                } else {
                    Log.w(tag, "El Hub respondió ${connection.responseCode} al avisar que $videoId empezó a reproducirse")
                }
            } catch (e: Exception) {
                Log.w(tag, "No se pudo avisar que $videoId empezó a reproducirse: ${e.message}")
            } finally {
                connection?.disconnect()
            }
        }
    }

    /**
     * Avisa al Hub que este video no se pudo reproducir (formato/resolución
     * que el decoder de hardware de este dispositivo no soporta, archivo
     * corrupto, etc.) -- una sola vez por video, con el mismo espíritu que
     * reportPlayingIfNeeded. BrokenVideoStore ya evita que ExoPlayer vuelva a
     * toparse con este video, así que sin este chequeo propio nunca se
     * duplicaría igual, pero lo dejamos explícito por las dudas (ej. una
     * futura vía distinta que también dispare este reporte).
     */
    fun reportBrokenIfNeeded(videoId: String, reason: String) {
        if (alreadyReportedBroken(videoId)) return
        scope.launch {
            val identityStore = ScreenIdentityStore(context)
            val screenId = identityStore.getScreenId() ?: return@launch
            val baseUrl = HubDiscovery(context).resolveHubBaseUrl(identityStore) ?: return@launch

            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$baseUrl/api/screens/$screenId/playback-error").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    setRequestProperty(ConfigRepository.TOKEN_HEADER, identityStore.getOrCreatePairingToken())
                    connectTimeout = 8_000
                    readTimeout = 8_000
                }
                val body = JSONObject().put("video_id", videoId).put("reason", reason)
                connection.outputStream.use { it.write(body.toString().toByteArray()) }
                if (connection.responseCode in 200..299) {
                    markReportedBroken(videoId)
                } else {
                    Log.w(tag, "El Hub respondió ${connection.responseCode} al avisar que $videoId no se pudo reproducir")
                }
            } catch (e: Exception) {
                Log.w(tag, "No se pudo avisar que $videoId no se pudo reproducir: ${e.message}")
            } finally {
                connection?.disconnect()
            }
        }
    }

    fun release() {
        scope.cancel()
    }

    private fun alreadyReported(videoId: String): Boolean =
        prefs.getStringSet(KEY_REPORTED_IDS, emptySet())?.contains(videoId) == true

    private fun markReported(videoId: String) {
        val updated = (prefs.getStringSet(KEY_REPORTED_IDS, emptySet()) ?: emptySet()) + videoId
        prefs.edit { putStringSet(KEY_REPORTED_IDS, updated) }
    }

    private fun alreadyReportedBroken(videoId: String): Boolean =
        prefs.getStringSet(KEY_REPORTED_BROKEN_IDS, emptySet())?.contains(videoId) == true

    private fun markReportedBroken(videoId: String) {
        val updated = (prefs.getStringSet(KEY_REPORTED_BROKEN_IDS, emptySet()) ?: emptySet()) + videoId
        prefs.edit { putStringSet(KEY_REPORTED_BROKEN_IDS, updated) }
    }

    companion object {
        private const val PREFS_NAME = "lancast_prefs"
        private const val KEY_REPORTED_IDS = "playback_reported_ids"
        private const val KEY_REPORTED_BROKEN_IDS = "playback_broken_reported_ids"
    }
}
