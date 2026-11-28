package com.lancast.app.boot

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import com.lancast.app.ui.player.PlayerActivity

/**
 * Arranca la app sola al encender la TV, sin intervención manual. Android
 * exige que la app se haya abierto manualmente al menos una vez (o que no
 * esté "force-stopped") para poder recibir este aviso -- es una protección
 * del sistema, no un bug nuestro.
 */
class BootCompletedReceiver : BroadcastReceiver() {

    private val tag = "BootCompletedReceiver"

    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Intent.ACTION_BOOT_COMPLETED &&
            intent.action != ACTION_QUICKBOOT_POWERON
        ) {
            return
        }

        Log.i(tag, "Dispositivo encendido, iniciando la app")
        val launchIntent = Intent(context, PlayerActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        context.startActivity(launchIntent)
    }

    companion object {
        // Algunos fabricantes (ej. Amazon Fire TV) usan esta acción legacy
        // en vez de (o además de) BOOT_COMPLETED.
        private const val ACTION_QUICKBOOT_POWERON = "android.intent.action.QUICKBOOT_POWERON"
    }
}
