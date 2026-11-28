package com.lancast.app.player

import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.util.Log
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import java.io.File

/**
 * Envuelve una única instancia de ExoPlayer que reproduce una playlist en bucle.
 *
 * Decisión de arquitectura: un solo ExoPlayer con una lista de MediaItems
 * (en vez de dos instancias independientes) porque muchas TV boxes
 * comerciales solo exponen una sesión de decoder de hardware 4K a la vez.
 * ExoPlayer ya precarga el siguiente ítem de la playlist mientras reproduce
 * el actual, dando la transición sin cortes sin duplicar el uso de
 * decoders/memoria.
 */
class PlaybackController(
    context: Context,
    private val onVideoStarted: ((videoId: String) -> Unit)? = null,
    private val onVideoFailed: ((videoId: String, reason: String) -> Unit)? = null,
) {

    private val tag = "PlaybackController"
    private val brokenVideoStore = BrokenVideoStore(context.applicationContext)
    private val mainHandler = Handler(Looper.getMainLooper())

    /** Nombres de archivo ya presentes en la cola, para no agregar duplicados. */
    private val queuedVideoNames = mutableSetOf<String>()

    /**
     * Se actualiza en cada transición, ANTES de que un posible error ocurra.
     * onPlayerError no puede confiar en exoPlayer.currentMediaItem porque
     * para cuando ese callback se dispara, ExoPlayer ya puede haber
     * limpiado ese estado -- por eso se guarda acá, en el momento en que
     * empieza a intentarse cada ítem.
     */
    private var currentlyPlayingUri: Uri? = null

    val exoPlayer: ExoPlayer = ExoPlayer.Builder(context.applicationContext).build().apply {
        repeatMode = Player.REPEAT_MODE_ALL
        addListener(
            object : Player.Listener {

            override fun onPlayerError(error: PlaybackException) {
                Log.e(tag, "Error de reproducción: ${error.errorCodeName} - ${error.message}", error)
                handlePlaybackFailure(error.errorCodeName, isContentError(error.errorCode))
            }

            override fun onMediaItemTransition(mediaItem: MediaItem?, reason: Int) {
                currentlyPlayingUri = mediaItem?.localConfiguration?.uri
                Log.d(tag, "Transición a: $currentlyPlayingUri (reason=$reason)")
                currentlyPlayingUri?.path?.let { path -> onVideoStarted?.invoke(File(path).nameWithoutExtension) }
            }
        },
    )
    }

    /**
     * Se ejecuta cuando ExoPlayer no puede reproducir el ítem actual. Si
     * [isContentError] indica que el problema es del contenido en sí (video
     * corrupto, o un formato/resolución que el decoder de hardware de este
     * dispositivo no soporta -- ver isContentError), lo saca de la cola,
     * borra el archivo local, lo marca como roto para no volver a toparse
     * con él, y avisa al Hub. Si no, es un error que no dice nada confiable
     * sobre el archivo (ver isContentError) -- se saca de la cola en vivo
     * por esta vez nomás, sin tocar el archivo ni la marca de roto, así se
     * vuelve a intentar solo la próxima vez que arranque la app. En ambos
     * casos se sigue reproduciendo el resto sin interrupción.
     */
    private fun handlePlaybackFailure(reason: String, isContentError: Boolean) {
        val failedUri = currentlyPlayingUri ?: return
        val failedFile = failedUri.path?.let { File(it) } ?: return
        val videoId = failedFile.nameWithoutExtension

        if (isContentError) {
            Log.w(tag, "Video roto detectado ($videoId), se descarta y se sigue con el resto")
            brokenVideoStore.markBroken(videoId)
            onVideoFailed?.invoke(videoId, reason)
            queuedVideoNames.remove(failedFile.name)
            failedFile.delete()
        } else {
            Log.w(tag, "$videoId falló con un error no atribuible al contenido ($reason), se descarta de esta sesión sin marcarlo roto")
            queuedVideoNames.remove(failedFile.name)
        }

        val failedIndex = (0 until exoPlayer.mediaItemCount)
            .firstOrNull { exoPlayer.getMediaItemAt(it).localConfiguration?.uri == failedUri }
        failedIndex?.let {
            exoPlayer.removeMediaItem(it)
        }

        if (exoPlayer.mediaItemCount > 0) {
            exoPlayer.prepare()
            exoPlayer.playWhenReady = true
        } else {
            Log.w(tag, "No queda ningún video válido en la cola tras descartar $videoId")
        }
    }

    /**
     * true solo para códigos de error que dicen algo real sobre el
     * contenido (formato/resolución que el decoder no soporta, decoder que
     * no inicializa, contenedor corrupto) -- los únicos casos donde tiene
     * sentido descartar un video para siempre. Todo lo demás (timeouts,
     * errores de red, o el error espurio que ExoPlayer puede tirar si se lo
     * libera justo en medio de una transición, ej. por un force-stop) es
     * ruido transitorio del reproductor, no una señal de que el archivo esté
     * mal -- tratarlo igual haría que una TV se quede sin ese video para
     * siempre por una casualidad de timing, no por un problema real.
     */
    private fun isContentError(errorCode: Int): Boolean = errorCode in CONTENT_ERROR_CODES

    /** Carga la playlist a partir de una lista de archivos locales, ya ordenada, y arranca el bucle. */
    fun loadPlaylist(videoFiles: List<File>) {
        if (videoFiles.isEmpty()) {
            Log.w(tag, "loadPlaylist llamado con lista vacía; no hay nada que reproducir")
            return
        }

        queuedVideoNames.clear()
        queuedVideoNames.addAll(videoFiles.map { it.name })

        val mediaItems = videoFiles.map { file -> MediaItem.fromUri(Uri.fromFile(file)) }
        exoPlayer.setMediaItems(mediaItems)
        exoPlayer.prepare()
        exoPlayer.playWhenReady = true
    }

    /**
     * Agrega un video recién descargado a la cola SIN interrumpir la
     * reproducción actual. Si la cola estaba vacía (no había videos al
     * arrancar), arranca la reproducción con este video.
     */
    fun addVideoToQueue(file: File) {
        if (brokenVideoStore.isBroken(file.nameWithoutExtension)) {
            Log.w(tag, "${file.name} está marcado como roto, no se agrega a la cola")
            return
        }
        if (!queuedVideoNames.add(file.name)) {
            Log.d(tag, "${file.name} ya estaba en la cola, se omite duplicado")
            return
        }

        val mediaItem = MediaItem.fromUri(Uri.fromFile(file))
        if (exoPlayer.mediaItemCount == 0) {
            exoPlayer.setMediaItems(listOf(mediaItem))
            exoPlayer.prepare()
            exoPlayer.playWhenReady = true
        } else {
            exoPlayer.addMediaItem(mediaItem)
        }
        Log.d(tag, "Video agregado a la cola en vivo: ${file.name}")
    }

    /**
     * Acomoda la cola en vivo para que coincida con [orderedIds] (el orden
     * que manda el Hub, ver PlaylistOrderStore) sin interrumpir lo que se
     * esté reproduciendo -- ExoPlayer.moveMediaItem reposiciona ítems del
     * timeline sin tocar la reproducción actual, a diferencia de
     * setMediaItems/prepare, que la reinicia.
     *
     * Ids que todavía no están en la cola (video recién agregado que aún no
     * terminó de descargarse) se ignoran acá; addVideoToQueue ya los agrega,
     * y la próxima llamada a reorderQueue los deja en su posición correcta.
     */
    fun reorderQueue(orderedIds: List<String>) {
        mainHandler.post {
            fun indexOf(videoId: String): Int? = (0 until exoPlayer.mediaItemCount)
                .firstOrNull { idx -> exoPlayer.getMediaItemAt(idx).localConfiguration?.uri?.path?.matchesVideoId(videoId) == true }

            orderedIds.forEachIndexed { targetIndex, videoId ->
                val currentIndex = indexOf(videoId) ?: return@forEachIndexed
                if (currentIndex != targetIndex) {
                    exoPlayer.moveMediaItem(currentIndex, targetIndex)
                }
            }
        }
    }

    /**
     * Se llama cuando un video ya no está asignado a esta pantalla (se sacó
     * desde el panel) y ConfigPollingWorker está a punto de eliminar su
     * archivo local. Hay que sacarlo de la cola de ExoPlayer ANTES de borrar
     * el archivo: si no, ExoPlayer intenta reproducirlo más tarde, no
     * encuentra el archivo, y handlePlaybackFailure lo reporta como "video
     * roto" -- un falso positivo, porque en realidad se quitó a propósito.
     *
     * ExoPlayer solo se puede tocar desde el hilo en el que se creó (el
     * principal), pero quien llama a este método (ConfigPollingWorker) corre
     * en un hilo de fondo -- por eso se despacha al hilo principal, y solo
     * se avisa con [afterRemoved] (para borrar el archivo local) una vez
     * hecha esa manipulación.
     */
    fun removeVideoFromQueueById(videoId: String, afterRemoved: () -> Unit = {}) {
        mainHandler.post {
            queuedVideoNames.removeAll { it.matchesVideoId(videoId) }
            val index = (0 until exoPlayer.mediaItemCount)
                .firstOrNull { exoPlayer.getMediaItemAt(it).localConfiguration?.uri?.path?.matchesVideoId(videoId) == true }
            if (index != null) {
                exoPlayer.removeMediaItem(index)
                Log.d(tag, "$videoId quitado de la cola en vivo (ya no está asignado a esta pantalla)")
            }
            afterRemoved()
        }
    }

    /**
     * true si el reproductor no está mostrando nada aunque debería: cola
     * vacía, detenido (IDLE/ENDED) o con un error sin resolver. Es la
     * "pantalla negra" que antes solo se arreglaba reiniciando la TV. Solo
     * desde el hilo principal.
     */
    fun isStalled(): Boolean =
        exoPlayer.mediaItemCount == 0 ||
            exoPlayer.playerError != null ||
            exoPlayer.playbackState == Player.STATE_IDLE ||
            exoPlayer.playbackState == Player.STATE_ENDED

    /** Nombres de archivo que están hoy en la cola en vivo. Solo desde el hilo principal. */
    fun queuedFileNames(): Set<String> = queuedVideoNames.toSet()

    /** Vacía la cola y detiene la reproducción (la TV se desvinculó). Los archivos no se tocan. */
    fun clearQueue() {
        mainHandler.post {
            queuedVideoNames.clear()
            exoPlayer.stop()
            exoPlayer.clearMediaItems()
        }
    }

    fun release() {
        mainHandler.removeCallbacksAndMessages(null)
        exoPlayer.release()
        instance = null
    }

    /** true si este path/nombre de archivo (con o sin extensión) corresponde a [videoId]. */
    private fun String.matchesVideoId(videoId: String): Boolean = File(this).nameWithoutExtension == videoId

    companion object {
        /**
         * ConfigPollingWorker corre en un CoroutineWorker separado, sin
         * acceso directo a la instancia que vive en PlayerActivity. Se
         * expone acá para poder avisarle cuando borra un video obsoleto. Si
         * la app no está corriendo, es null y no hay nada que sincronizar
         * (loadPlaylist ya arrancará limpio con lo que quede en disco).
         */
        var instance: PlaybackController? = null
            private set

        /** Ver isContentError -- únicos códigos que ameritan descartar un video para siempre. */
        private val CONTENT_ERROR_CODES = setOf(
            PlaybackException.ERROR_CODE_DECODER_INIT_FAILED,
            PlaybackException.ERROR_CODE_DECODER_QUERY_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FAILED,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_EXCEEDS_CAPABILITIES,
            PlaybackException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_MALFORMED,
            PlaybackException.ERROR_CODE_PARSING_CONTAINER_UNSUPPORTED,
            PlaybackException.ERROR_CODE_AUDIO_TRACK_INIT_FAILED,
        )
    }

    init {
        instance = this
    }
}
