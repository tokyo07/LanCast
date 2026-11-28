package com.lancast.app.config

import android.util.Log
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

/** Resultado de anunciar el código de emparejamiento al Hub (ver hub/src/store/pairing.js). */
sealed class PairResult {
    /** El Hub tiene el código; falta que alguien lo escriba en el panel. */
    data object Pending : PairResult()
    /** Ya se creó la pantalla en el panel: guardar estos datos y listo. */
    data class Paired(val screenId: String, val screenName: String?, val hubId: String?) : PairResult()
    /** Otra TV muestra el mismo código: hay que generar otro. */
    data object Conflict : PairResult()
    /** No se pudo hablar con el Hub (apagado, red, respuesta rara). */
    data object Unreachable : PairResult()
}

/**
 * La TV anuncia su código de 6 dígitos + un token propio (que nunca se
 * muestra) cada pocos segundos mientras está en la pantalla de
 * emparejamiento. Sin login: es justamente cómo la TV consigue su identidad.
 */
class PairingClient {

    private val tag = "PairingClient"

    suspend fun announce(baseUrl: String, code: String, token: String, deviceName: String): PairResult =
        withContext(Dispatchers.IO) {
            if (!HubUrlPolicy.isAllowedBaseUrl(baseUrl)) return@withContext PairResult.Unreachable
            var connection: HttpURLConnection? = null
            try {
                connection = (URL("$baseUrl/api/pair").openConnection() as HttpURLConnection).apply {
                    requestMethod = "POST"
                    doOutput = true
                    setRequestProperty("Content-Type", "application/json")
                    connectTimeout = 5_000
                    readTimeout = 5_000
                }
                val body = JSONObject()
                    .put("code", code)
                    .put("token", token)
                    .put("device_name", deviceName)
                connection.outputStream.use { it.write(body.toString().toByteArray()) }

                val responseCode = connection.responseCode
                if (responseCode == 409) return@withContext PairResult.Conflict
                if (responseCode !in 200..299) {
                    Log.w(tag, "El Hub respondió $responseCode al anunciar el código")
                    return@withContext PairResult.Unreachable
                }
                val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                when (json.optString("status")) {
                    "pending" -> PairResult.Pending
                    "paired" -> {
                        val screenId = json.optString("screen_id")
                        val screenName = json.optString("screen_name").takeIf { it.isNotBlank() && it != "null" }
                        val hubId = json.optString("hub_id").takeIf { HUB_ID_REGEX.matches(it) }
                        if (SCREEN_ID_REGEX.matches(screenId)) PairResult.Paired(screenId, screenName, hubId) else PairResult.Unreachable
                    }
                    "conflict" -> PairResult.Conflict
                    else -> PairResult.Unreachable
                }
            } catch (e: Exception) {
                Log.d(tag, "No se pudo anunciar el código al Hub: ${e.message}")
                PairResult.Unreachable
            } finally {
                connection?.disconnect()
            }
        }

    companion object {
        /** Mismo formato que genera el Hub y que acepta HubSyncClient. */
        val SCREEN_ID_REGEX = Regex("^[a-z0-9_\\-]{1,64}$")
        /** Formato del id que genera hub/src/hubIdentity.js. */
        val HUB_ID_REGEX = Regex("^[a-f0-9]{16,64}$")
    }
}
