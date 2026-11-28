package com.lancast.app.download

import java.io.File
import java.security.MessageDigest

/** Lo usa VideoDownloadWorker para verificar el sha256 que manda el Hub contra el archivo ya descargado. */
object ChecksumUtil {

    fun sha256Of(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
            var read: Int
            while (input.read(buffer).also { read = it } != -1) {
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }
}
