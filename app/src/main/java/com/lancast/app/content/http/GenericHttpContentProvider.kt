package com.lancast.app.content.http

import android.util.Log
import com.lancast.app.content.ContentDownloadResult
import com.lancast.app.content.ContentProvider
import com.lancast.app.content.ContentSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Implementación de [ContentProvider] para cualquier URL HTTP(S) directa (el
 * Hub Local, hoy). No sabe nada de ningún proveedor específico: solo
 * descarga bytes de una URL.
 *
 * Reanudable: si el archivo de destino ya tiene contenido de un intento
 * anterior, pide el resto con el header Range. Si el servidor no soporta
 * rangos (responde 200 en vez de 206), se reinicia la descarga desde cero.
 */
class GenericHttpContentProvider : ContentProvider {

    // Máximo 23 caracteres: en Android 7 y anteriores un tag más largo falla.
    private val tag = "GenericHttpProvider"
    private val connectTimeoutMs = 15_000
    private val readTimeoutMs = 15_000
    private val progressUpdateThresholdBytes = 256 * 1024L

    override suspend fun download(
        source: ContentSource,
        destinationFile: File,
        onProgress: (percent: Int) -> Unit
    ): ContentDownloadResult = withContext(Dispatchers.IO) {
        var connection: HttpURLConnection? = null
        try {
            val alreadyDownloaded = if (destinationFile.exists()) destinationFile.length() else 0L

            connection = (URL(source.remoteUrl).openConnection() as HttpURLConnection).apply {
                connectTimeout = connectTimeoutMs
                readTimeout = readTimeoutMs
                if (alreadyDownloaded > 0) {
                    setRequestProperty("Range", "bytes=$alreadyDownloaded-")
                }
            }

            val responseCode = connection.responseCode
            if (responseCode == 416 && alreadyDownloaded > 0) {
                // Range Not Satisfiable: el .part que quedó de un intento
                // anterior ya es igual o más grande que el archivo remoto (o
                // el archivo cambió en el Hub). Sin esto la descarga fallaba
                // como "no reintentable" y ese video no bajaba nunca más.
                destinationFile.delete()
                return@withContext ContentDownloadResult.Failure(
                    reason = "HTTP 416: se descarta el archivo parcial y se reintenta desde cero",
                    retryable = true
                )
            }
            if (responseCode !in 200..299) {
                val retryable = responseCode >= 500 || responseCode == 408 || responseCode == 429
                return@withContext ContentDownloadResult.Failure(
                    reason = "HTTP $responseCode al descargar ${source.remoteUrl}",
                    retryable = retryable
                )
            }

            val isResuming = responseCode == HttpURLConnection.HTTP_PARTIAL
            val bytesAlreadyOnDisk = if (isResuming) alreadyDownloaded else 0L

            // connection.contentLengthLong requiere API 24. Para API 22-23 (minSdk 22),
            // usamos el header directamente.
            val remainingBytes = connection.getHeaderField("Content-Length")?.toLongOrNull() ?: -1L
            val totalBytes = if (remainingBytes >= 0) bytesAlreadyOnDisk + remainingBytes else -1L

            var bytesWritten = bytesAlreadyOnDisk
            var bytesSinceLastProgressUpdate = 0L

            connection.inputStream.use { input ->
                FileOutputStream(destinationFile, isResuming).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read == -1) break
                        output.write(buffer, 0, read)
                        bytesWritten += read
                        bytesSinceLastProgressUpdate += read

                        if (bytesSinceLastProgressUpdate >= progressUpdateThresholdBytes && totalBytes > 0) {
                            onProgress(((bytesWritten * 100) / totalBytes).toInt())
                            bytesSinceLastProgressUpdate = 0L
                        }
                    }
                }
            }

            if (totalBytes > 0 && bytesWritten != totalBytes) {
                return@withContext ContentDownloadResult.Failure(
                    reason = "Descarga incompleta: se esperaban $totalBytes bytes, se escribieron $bytesWritten",
                    retryable = true
                )
            }

            onProgress(100)
            ContentDownloadResult.Success(destinationFile, bytesWritten)
        } catch (e: IOException) {
            Log.w(tag, "Error de red descargando ${source.remoteUrl}: ${e.message}")
            ContentDownloadResult.Failure(reason = e.message ?: "Error de red", retryable = true)
        } finally {
            connection?.disconnect()
        }
    }
}
