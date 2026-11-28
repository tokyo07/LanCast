package com.lancast.app.config

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * Programa el polling periódico de configuración. 15 minutos -- el mínimo
 * real que permite WorkManager para trabajos periódicos, y el valor que fija
 * docs/ARQUITECTURA.md sección 5 para la Fase 1 (todavía sin WebSocket).
 */
class PollingManager(private val context: Context) {

    fun ensurePeriodicPollingScheduled() {
        val request = PeriodicWorkRequestBuilder<ConfigPollingWorker>(
            POLLING_INTERVAL_MINUTES, TimeUnit.MINUTES
        )
            .setConstraints(networkConstraints())
            .build()

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            UNIQUE_WORK_NAME,
            ExistingPeriodicWorkPolicy.KEEP,
            request
        )
    }

    /** Dispara un chequeo inmediato, para no esperar al primer intervalo periódico. */
    fun triggerImmediatePoll() {
        val request = OneTimeWorkRequestBuilder<ConfigPollingWorker>()
            .setConstraints(networkConstraints())
            .build()
        WorkManager.getInstance(context).enqueue(request)
    }

    private fun networkConstraints(): Constraints {
        return Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()
    }

    companion object {
        private const val UNIQUE_WORK_NAME = "config_polling"
        private const val POLLING_INTERVAL_MINUTES = 15L
    }
}
