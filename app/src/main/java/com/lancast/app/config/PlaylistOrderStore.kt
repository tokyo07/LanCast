package com.lancast.app.config

import android.content.Context
import androidx.core.content.edit

/**
 * Guarda localmente el orden de reproducción que mandó el Hub Local en la
 * última sincronización confirmada (el orden que se arma con las flechas
 * ↑/↓ en el panel). PlayerActivity lo usa para armar la playlist -- sin
 * esto, no hay forma de saber el orden elegido a partir de los archivos
 * .mp4 en disco, cuyo nombre es un ID al azar sin relación con la posición
 * que se configuró.
 *
 * Se guarda como una lista, no un Set: SharedPreferences.getStringSet no
 * garantiza preservar el orden de inserción.
 */
class PlaylistOrderStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getOrder(): List<String> =
        prefs.getString(KEY_ORDER, null)
            ?.split(SEPARATOR)
            ?.filter { it.isNotEmpty() }
            ?: emptyList()

    fun saveOrder(videoIds: List<String>) {
        prefs.edit { putString(KEY_ORDER, videoIds.joinToString(SEPARATOR)) }
    }

    companion object {
        private const val PREFS_NAME = "lancast_prefs"
        private const val KEY_ORDER = "playlist_order"
        private const val SEPARATOR = ","
    }
}
