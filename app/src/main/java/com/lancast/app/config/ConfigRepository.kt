package com.lancast.app.config

import android.util.Log
import com.lancast.app.BuildConfig
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

/**
 * Consulta la configuración remota de una pantalla: qué videos debe
 * reproducir. Habla directo con el endpoint público del Hub Local
 * (GET /api/screens/:screen_id/config, ver docs/ARQUITECTURA.md sección 5)
 * -- sin login: la TV no es un usuario humano, se identifica solo con su
 * screen_id.
 */
/** Resultado de pedirle al Hub la configuración de esta pantalla. */
sealed class ScreenConfigResult {
    /** El Hub respondió: estos son los videos (lista vacía = confirmó que no hay ninguno). */
    data class Videos(val videos: List<RemoteVideoConfig>, val screenName: String?) : ScreenConfigResult()

    /**
     * El Hub CON EL QUE SE VINCULÓ esta TV dice que la pantalla ya no existe
     * (la borraron en el panel, o el Hub se reinstaló desde cero). La TV tiene
     * que desvincularse y volver a mostrar el código.
     */
    data object ScreenGone : ScreenConfigResult()

    /** No se pudo confirmar nada (Hub apagado, red, respuesta rara): no tocar nada. */
    data object Unknown : ScreenConfigResult()
}

class ConfigRepository {

    private val tag = "ConfigRepository"

    /**
     * Devuelve null cuando no se pudo confirmar la configuración remota real
     * (Hub no encontrado en la red, HTTP fallido, respuesta inválida) --
     * DISTINTO de una lista vacía, que significa "el Hub confirmó que esta
     * pantalla no tiene videos asignados". Confundir ambos casos es lo que
     * causaba (y volvería a causar acá, con el Hub apagado la mayor parte
     * del tiempo por diseño -- ver ARQUITECTURA.md sección 3.1) que se
     * interprete "no lo encontré" como "bórralo todo": quien llama a esta
     * función debe tratar Unknown como "no sé, no toques nada todavía".
     *
     * ScreenGone solo se devuelve con un 404 que trae el hub_id de [expectedHubId]
     * (el Hub con el que se vinculó la TV): un 404 de OTRO LanCast Hub de la red
     * no dice nada sobre esta pantalla. Si la TV no tiene hub_id guardado
     * (vinculada antes de que existiera), se acepta el 404 de cualquier Hub.
     */
    suspend fun fetchVideosForScreen(
        baseUrl: String,
        screenId: String,
        expectedHubId: String?,
        token: String,
    ): ScreenConfigResult =
        withContext(Dispatchers.IO) {
            var connection: HttpURLConnection? = null
            try {
                // Se aprovecha el poll para decirle al Hub qué versión de la
                // app corre acá: es el único momento en que puede enterarse.
                // Sin esto, después de publicar una actualización no hay forma
                // de saber qué pantallas la tomaron sin ir a mirarlas.
                //
                // Y de paso viaja el estado del WebSocket (ver SyncStatus).
                // Es el único canal que sigue funcionando cuando ese otro se
                // cae, así que es la única vía para enterarse de por qué una
                // pantalla dejó de recibir los avisos instantáneos sin ir
                // hasta ella con un cable.
                val url = "$baseUrl/api/screens/${URLEncoder.encode(screenId, "UTF-8")}/config" +
                    "?version_code=${BuildConfig.VERSION_CODE}" +
                    "&version_name=${URLEncoder.encode(BuildConfig.VERSION_NAME, "UTF-8")}" +
                    "&ws=${if (SyncStatus.conectado) 1 else 0}" +
                    "&ws_intentos=${SyncStatus.intentos}" +
                    (SyncStatus.segundosDesdeUltimoIntento()?.let { "&ws_hace=$it" } ?: "") +
                    (SyncStatus.ultimoError?.let { "&ws_error=${URLEncoder.encode(it, "UTF-8")}" } ?: "")
                connection = (URL(url).openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    // Token secreto de la vinculación: el Hub solo le da la
                    // configuración a la TV vinculada (ver hub/src/screenAuth.js).
                    setRequestProperty(TOKEN_HEADER, token)
                }

                val responseCode = connection.responseCode
                if (responseCode == 404) {
                    val errorBody = connection.errorStream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    val hubId = runCatching { JSONObject(errorBody).optString("hub_id") }.getOrNull()
                    if (!hubId.isNullOrBlank() && (expectedHubId == null || hubId == expectedHubId)) {
                        Log.w(tag, "El Hub dice que la pantalla $screenId ya no existe")
                        return@withContext ScreenConfigResult.ScreenGone
                    }
                    Log.w(tag, "404 para $screenId de un Hub que no es el de esta TV, se ignora")
                    return@withContext ScreenConfigResult.Unknown
                }
                if (responseCode !in 200..299) {
                    Log.w(tag, "HTTP $responseCode consultando configuración de $screenId en $baseUrl")
                    return@withContext ScreenConfigResult.Unknown
                }

                val json = JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                val hubId = json.optString("hub_id")
                if (expectedHubId != null && hubId.isNotBlank() && hubId != expectedHubId) {
                    // Otro Hub tiene una pantalla con el mismo id: no es la nuestra.
                    Log.w(tag, "Respuesta de un Hub que no es el de esta TV, se ignora")
                    return@withContext ScreenConfigResult.Unknown
                }
                ScreenConfigResult.Videos(
                    videos = parseVideos(json.getJSONArray("videos"), baseUrl, screenId, token),
                    screenName = json.optString("screen_name").takeIf { it.isNotBlank() && it != "null" },
                )
            } catch (e: Exception) {
                Log.w(tag, "Error consultando configuración de $screenId en $baseUrl: ${e.message}")
                ScreenConfigResult.Unknown
            } finally {
                connection?.disconnect()
            }
        }

    /**
     * El id se usa tal cual como nombre de archivo local ("<id>.mp4") y la url
     * se pega detrás de baseUrl, así que ambos se validan: un id como
     * "../algo" escribiría fuera de la carpeta de videos, y una url que no
     * empiece con "/" (o que empiece con "//") apuntaría a otro host. Un
     * ítem inválido se salta;
     * no invalida toda la respuesta.
     */
    private fun parseVideos(array: JSONArray, baseUrl: String, screenId: String, token: String): List<RemoteVideoConfig> {
        return (0 until array.length()).mapNotNull { i ->
            val obj = array.getJSONObject(i)
            val id = obj.getString("id")
            val path = obj.getString("url")
            if (!SAFE_ID.matches(id) || !path.startsWith("/") || path.startsWith("//") ||
                path.contains("..") || path.contains("\\") || path.contains("?")
            ) {
                Log.w(tag, "Se ignora un video con id/url inválidos del Hub: id=$id url=$path")
                return@mapNotNull null
            }
            RemoteVideoConfig(
                id = id,
                // El Hub solo entrega el video a la TV vinculada a una pantalla
                // que lo tenga asignado: viajan la pantalla y el token.
                remoteUrl = baseUrl + path +
                    "?screen=${URLEncoder.encode(screenId, "UTF-8")}&token=${URLEncoder.encode(token, "UTF-8")}",
                sha256 = obj.optString("sha256").takeIf { it.isNotBlank() },
            )
        }
    }

    companion object {
        /** Header con el token de vinculación que exige el Hub (ver hub/src/screenAuth.js). */
        const val TOKEN_HEADER = "X-LanCast-Token"
        private val SAFE_ID = Regex("^[A-Za-z0-9_\\-]{1,128}$")
    }
}
