package com.lancast.app.player

import android.content.Context
import androidx.core.content.edit

/**
 * Lista persistente de videos que fallaron al reproducirse (corruptos, o un
 * formato que el hardware de este dispositivo específico no puede
 * decodificar). Una vez marcado como roto, un video se ignora tanto al
 * armar la playlist inicial como al decidir qué descargar -- así una TV con
 * un decoder limitado no entra en un ciclo infinito de "descargar → fallar
 * → descargar de nuevo".
 *
 * En la práctica esto se autorresuelve solo: si el video se corrige (se
 * borra y se sube de nuevo desde el panel), el Hub le asigna un ID nuevo,
 * así que nunca choca con esta lista.
 */
class BrokenVideoStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun isBroken(videoId: String): Boolean = getBrokenIds().contains(videoId)

    fun markBroken(videoId: String) {
        val updated = getBrokenIds() + videoId
        prefs.edit { putStringSet(KEY_BROKEN_IDS, updated) }
    }

    private fun getBrokenIds(): Set<String> = prefs.getStringSet(KEY_BROKEN_IDS, emptySet()) ?: emptySet()

    companion object {
        private const val PREFS_NAME = "lancast_prefs"
        private const val KEY_BROKEN_IDS = "broken_video_ids"
    }
}
