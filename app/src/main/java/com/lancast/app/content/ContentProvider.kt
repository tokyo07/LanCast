package com.lancast.app.content

import java.io.File

/**
 * Identifica el origen remoto de un video, independiente del proveedor real
 * (el Hub Local hoy).
 */
data class ContentSource(
    val videoId: String,
    val remoteUrl: String
)

sealed class ContentDownloadResult {
    data class Success(val file: File, val sizeBytes: Long) : ContentDownloadResult()

    /**
     * [retryable] distingue errores transitorios (red caída, timeout) de
     * errores permanentes (404, URL inválida) para que WorkManager sepa si
     * vale la pena reintentar o no.
     */
    data class Failure(val reason: String, val retryable: Boolean) : ContentDownloadResult()
}

/**
 * Capa de abstracción de la fuente de contenido. Todo el resto de la app
 * (WorkManager, repositorios, UI) depende solo de esta interfaz, nunca de
 * los detalles del proveedor real. Cambiar de proveedor es escribir una
 * nueva implementación de esta interfaz, sin tocar nada más.
 */
interface ContentProvider {

    /**
     * Descarga [source] hacia [destinationFile], de forma reanudable si el
     * archivo destino ya existe parcialmente. [onProgress] reporta 0-100.
     */
    suspend fun download(
        source: ContentSource,
        destinationFile: File,
        onProgress: (percent: Int) -> Unit
    ): ContentDownloadResult
}
