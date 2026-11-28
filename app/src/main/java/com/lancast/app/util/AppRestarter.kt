package com.lancast.app.util

import android.app.Activity
import android.content.Intent
import com.lancast.app.ui.player.PlayerActivity
import kotlin.system.exitProcess

/**
 * Reinicia la app desde cero: cierra todas sus pantallas, termina el proceso
 * y vuelve a abrir el reproductor. Es lo mismo que apagar y prender la TV,
 * pero en 2 segundos y sin tocar el resto del sistema. Los videos
 * descargados y la vinculación se conservan (están en disco).
 */
object AppRestarter {
    fun restart(activity: Activity) {
        val intent = Intent(activity, PlayerActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK)
        activity.startActivity(intent)
        activity.finishAffinity()
        exitProcess(0)
    }
}
