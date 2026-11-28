package com.lancast.app.config

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.WorkerParameters
import com.lancast.app.download.DownloadManager
import com.lancast.app.player.BrokenVideoStore
import com.lancast.app.player.PlaybackController
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withTimeoutOrNull
import java.io.File
import kotlin.time.Duration.Companion.milliseconds

/**
 * Se ejecuta periódicamente (y también al abrir la app) para mantener el
 * contenido local sincronizado con lo que diga el Hub Local: descarga los
 * videos nuevos y borra los que ya no estén asignados a esta pantalla. Las
 * actualizaciones de la app llegan por la Amazon Appstore, no por el Hub.
 *
 * En la Fase 1 (ver docs/ARQUITECTURA.md sección 13) es el ÚNICO camino de
 * sync -- el WebSocket llega recién en la Fase 2, así que esto sigue siendo
 * la fuente real de verdad, no solo una red de seguridad.
 */
class ConfigPollingWorker(
    context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    private val tag = "ConfigPollingWorker"

    override suspend fun doWork(): Result {
        val identityStore = ScreenIdentityStore(applicationContext)
        val screenId = identityStore.getScreenId()
        if (screenId.isNullOrBlank()) {
            Log.w(tag, "Todavía no se configuró el screen_id (falta pasar por la pantalla de setup)")
            return Result.success()
        }

        val baseUrl = HubDiscovery(applicationContext).resolveHubBaseUrl(identityStore)
        if (baseUrl == null) {
            Log.w(tag, "No se encontró el Hub en la red (ni por mDNS ni por IP manual), se omite este ciclo")
            return Result.retry()
        }

        val remoteVideos = when (
            val result = ConfigRepository().fetchVideosForScreen(
                baseUrl, screenId, identityStore.getHubId(), identityStore.getOrCreatePairingToken(),
            )
        ) {
            is ScreenConfigResult.Unknown -> {
                // No se pudo confirmar la configuración remota. NO es lo mismo que
                // "el Hub confirmó 0 videos" -- tratarlos igual es el bug que
                // haría que el Hub estando apagado (su estado normal la mayor
                // parte del mes, ver ARQUITECTURA.md sección 3.1) borre toda la
                // biblioteca local. Se reintenta más tarde sin tocar nada.
                Log.w(tag, "No se pudo confirmar la configuración de $screenId en $baseUrl, se omite este ciclo")
                return Result.retry()
            }
            is ScreenConfigResult.ScreenGone -> {
                // Su propio Hub confirmó que la pantalla ya no existe: volver a
                // mostrar el código (PlayerActivity observa este cambio). Los
                // videos locales se quedan hasta la próxima vinculación, que
                // borra los que ya no correspondan.
                Log.w(tag, "La pantalla $screenId ya no existe en su Hub: se desvincula esta TV")
                identityStore.clearScreenId()
                return Result.success()
            }
            is ScreenConfigResult.Videos -> {
                // Si renombraron la pantalla en el panel, mostrar el nombre nuevo.
                result.screenName?.let { identityStore.setScreenName(it) }
                result.videos
            }
        }
        Log.d(tag, "Configuración de $screenId: ${remoteVideos.size} video(s)")

        // El orden importa -- es lo que se arma con las flechas ↑/↓ en el
        // panel. Se persiste acá (para que PlayerActivity lo use al armar la
        // playlist) y se aplica a la cola en vivo si la app está corriendo,
        // incluso cuando ningún video es nuevo (puede ser solo un reorden).
        val orderedIds = remoteVideos.map { it.id }
        PlaylistOrderStore(applicationContext).saveOrder(orderedIds)
        PlaybackController.instance?.reorderQueue(orderedIds)

        val videosDir = File(applicationContext.getExternalFilesDir(null), "videos").apply { mkdirs() }
        val localVideoIds = videosDir
            .listFiles { file -> file.extension.equals("mp4", ignoreCase = true) }
            ?.asSequence()
            ?.map { it.nameWithoutExtension }
            ?.toSet()
            ?: emptySet()

        val brokenVideoStore = BrokenVideoStore(applicationContext)
        val downloadManager = DownloadManager(applicationContext)
        remoteVideos.forEach { video ->
            if (brokenVideoStore.isBroken(video.id)) {
                Log.w(tag, "${video.id} está marcado como roto, no se vuelve a descargar")
                return@forEach
            }
            if (video.id !in localVideoIds) {
                Log.i(tag, "Nuevo video en la configuración del Hub, descargando: ${video.id}")
                downloadManager.enqueueDownload(video.id, video.remoteUrl, video.sha256)
            }
        }

        val remoteVideoIds = orderedIds.toSet()
        localVideoIds.filter { it !in remoteVideoIds }.forEach { obsoleteId ->
            awaitLiveQueueRemoval(obsoleteId)
            val deleted = File(videosDir, "$obsoleteId.mp4").delete()
            Log.i(tag, "Video $obsoleteId ya no está asignado a esta pantalla, eliminado=$deleted")
        }

        return Result.success()
    }

    /**
     * removeVideoFromQueueById despacha al hilo principal (ExoPlayer no se
     * puede tocar desde este worker) y avisa por callback cuando termina.
     * Se espera ese aviso antes de borrar el archivo, para no repetir el
     * error de borrar el archivo mientras todavía está en la cola en vivo.
     * Si no hay una PlaybackController activa (app no está corriendo), no
     * hay nada que sincronizar. El timeout es una red de seguridad por si la
     * Activity se destruye justo en medio de la sincronización.
     */
    @OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
    private suspend fun awaitLiveQueueRemoval(videoId: String) {
        val controller = PlaybackController.instance ?: return
        withTimeoutOrNull(3000.milliseconds) {
            suspendCancellableCoroutine { cont ->
                controller.removeVideoFromQueueById(videoId) { cont.resume(Unit, onCancellation = null) }
            }
        }
    }
}
