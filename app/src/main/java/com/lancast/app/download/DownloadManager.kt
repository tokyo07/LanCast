package com.lancast.app.download

import android.content.Context
import androidx.lifecycle.LifecycleOwner
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkRequest
import java.util.concurrent.TimeUnit

/**
 * Punto único para encolar descargas de video. Usa enqueueUniqueWork con
 * [ExistingWorkPolicy.KEEP] para que pedir la descarga del mismo video dos
 * veces (ej. dos ciclos de polling casi simultáneos) no dispare dos
 * descargas duplicadas.
 */
class DownloadManager(private val context: Context) {

    fun enqueueDownload(videoId: String, remoteUrl: String, sha256: String? = null) {
        val inputData = Data.Builder()
            .putString(VideoDownloadWorker.KEY_VIDEO_ID, videoId)
            .putString(VideoDownloadWorker.KEY_REMOTE_URL, remoteUrl)
            .putString(VideoDownloadWorker.KEY_SHA256, sha256)
            .build()

        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val request = OneTimeWorkRequestBuilder<VideoDownloadWorker>()
            .setInputData(inputData)
            .setConstraints(constraints)
            .setBackoffCriteria(
                BackoffPolicy.EXPONENTIAL,
                WorkRequest.MIN_BACKOFF_MILLIS,
                TimeUnit.MILLISECONDS
            )
            .addTag(TAG_DOWNLOAD)
            .build()

        WorkManager.getInstance(context).enqueueUniqueWork(
            uniqueWorkName(videoId),
            ExistingWorkPolicy.KEEP,
            request
        )
    }

    /**
     * Notifica [onCompleted] una vez por cada descarga que termina con
     * éxito. Así la pantalla de reproducción no necesita saber quién
     * disparó la descarga para poder agregar el video a la cola en vivo. La
     * observación se ata al ciclo de vida de [owner].
     *
     * getWorkInfosByTagLiveData reemite la lista COMPLETA de todo lo
     * etiquetado cada vez que cualquiera de esos trabajos cambia de estado
     * -- no solo el que cambió. Sin el chequeo de [alreadyNotified], cada
     * reemisión volvería a notificar TODAS las descargas ya exitosas
     * (incluidas las de sesiones anteriores, que WorkManager retiene un
     * tiempo), disparando trabajo repetido de más cada vez que cualquier
     * otra descarga avanza de estado.
     */
    fun observeAllDownloads(owner: LifecycleOwner, onCompleted: (videoId: String) -> Unit) {
        val alreadyNotified = mutableSetOf<String>()
        WorkManager.getInstance(context)
            .getWorkInfosByTagLiveData(TAG_DOWNLOAD)
            .observe(owner) { workInfos ->
                workInfos
                    .filter { it.state == WorkInfo.State.SUCCEEDED }
                    .forEach { info ->
                        val videoId = info.outputData.getString(VideoDownloadWorker.KEY_VIDEO_ID) ?: return@forEach
                        if (alreadyNotified.add(videoId)) {
                            onCompleted(videoId)
                        }
                    }
            }
    }

    companion object {
        private const val TAG_DOWNLOAD = "video_download"
        private fun uniqueWorkName(videoId: String) = "download_$videoId"
    }
}
