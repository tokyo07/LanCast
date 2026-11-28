package com.lancast.app.download

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.WorkerParameters
import com.lancast.app.config.PlaybackEventReporter
import com.lancast.app.content.ContentDownloadResult
import com.lancast.app.content.ContentSource
import com.lancast.app.content.http.GenericHttpContentProvider
import com.lancast.app.player.BrokenVideoStore
import java.io.File

/**
 * Descarga un video en segundo plano y lo deja listo en el almacenamiento
 * específico de la app. Mientras descarga escribe a "<id>.mp4.part"; solo lo
 * renombra a "<id>.mp4" cuando termina al 100%, así un video a medio bajar
 * nunca es visible para el reproductor (que solo busca archivos .mp4).
 */
class VideoDownloadWorker(
    context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    private val tag = "VideoDownloadWorker"

    override suspend fun doWork(): Result {
        val videoId = inputData.getString(KEY_VIDEO_ID)
        val remoteUrl = inputData.getString(KEY_REMOTE_URL)
        if (videoId.isNullOrBlank() || remoteUrl.isNullOrBlank()) {
            Log.e(tag, "Falta videoId o remoteUrl en el input de la tarea")
            return Result.failure()
        }

        val videosDir = File(applicationContext.getExternalFilesDir(null), "videos").apply { mkdirs() }
        val finalFile = File(videosDir, "$videoId.mp4")
        val partFile = File(videosDir, "$videoId.mp4.part")

        val outputData = Data.Builder().putString(KEY_VIDEO_ID, videoId).build()

        if (finalFile.exists()) {
            Log.d(tag, "$videoId ya estaba descargado, no se repite la descarga.")
            return Result.success(outputData)
        }

        val provider = GenericHttpContentProvider()
        val source = ContentSource(videoId, remoteUrl)

        val result = provider.download(source, partFile) { percent ->
            Log.d(tag, "Descargando $videoId: $percent%")
            setProgressAsync(Data.Builder().putInt(KEY_PROGRESS, percent).build())
        }

        return when (result) {
            is ContentDownloadResult.Success -> {
                // El checksum se verifica sobre el .part, ANTES de renombrarlo:
                // así el reproductor nunca ve un .mp4 que todavía no se
                // comprobó (o que está por borrarse por no coincidir).
                val expectedSha256 = inputData.getString(KEY_SHA256)
                if (expectedSha256 != null && !expectedSha256.equals(ChecksumUtil.sha256Of(partFile), ignoreCase = true)) {
                    partFile.delete()
                    return handleChecksumMismatch(videoId)
                }
                if (!partFile.renameTo(finalFile)) {
                    Log.e(tag, "No se pudo renombrar $videoId de .part a .mp4, se reintentará")
                    return Result.retry()
                }
                Log.i(tag, "$videoId descargado y listo en ${finalFile.absolutePath}")
                Result.success(outputData)
            }
            is ContentDownloadResult.Failure -> {
                Log.w(tag, "Falló la descarga de $videoId: ${result.reason} (retryable=${result.retryable})")
                // Transitorio (wifi, timeout) -- WorkManager reintenta solo, sin
                // reportar nada: un error de red pasajero no es una señal de que
                // haya algo realmente roto (mismo criterio que ConfigPollingWorker).
                if (result.retryable) Result.retry() else Result.failure()
            }
        }
    }

    /**
     * El checksum no coincidió con el que mandó el Hub -- puede ser
     * corrupción transitoria (wifi cortado a mitad de la descarga) o el
     * archivo estar mal ya en el Hub. Se reintenta unas pocas veces por si
     * es lo primero; si sigue fallando, se da por vencido, se marca roto
     * (mismo criterio que un video que ExoPlayer no puede decodificar, ver
     * PlaybackController) y se avisa al panel -- si no, quedaría
     * reintentando en silencio para siempre sin que nadie se entere.
     */
    private fun handleChecksumMismatch(videoId: String): Result {
        Log.w(tag, "$videoId se descargó pero el checksum no coincide (intento ${runAttemptCount + 1})")
        if (runAttemptCount < MAX_CHECKSUM_RETRIES) {
            return Result.retry()
        }
        Log.w(tag, "$videoId superó los reintentos de checksum, se descarta")
        BrokenVideoStore(applicationContext).markBroken(videoId)
        PlaybackEventReporter(applicationContext).reportBrokenIfNeeded(videoId, "checksum_mismatch")
        return Result.failure()
    }

    companion object {
        const val KEY_VIDEO_ID = "video_id"
        const val KEY_REMOTE_URL = "remote_url"
        const val KEY_SHA256 = "sha256"
        const val KEY_PROGRESS = "progress"
        private const val MAX_CHECKSUM_RETRIES = 2
    }
}
