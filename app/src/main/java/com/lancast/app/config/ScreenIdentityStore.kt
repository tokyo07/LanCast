package com.lancast.app.config

import android.content.Context
import androidx.core.content.edit
import java.security.SecureRandom

/**
 * Guarda localmente la identidad de esta pantalla: el screen_id que asigna el
 * Hub al emparejar la TV con su código (ver PairingClient), el token secreto
 * del emparejamiento, y opcionalmente la IP del Hub como respaldo manual si
 * el descubrimiento por mDNS no lo encuentra.
 */
class ScreenIdentityStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    fun getScreenId(): String? = prefs.getString(KEY_SCREEN_ID, null)

    fun setScreenId(screenId: String) {
        prefs.edit { putString(KEY_SCREEN_ID, screenId.trim()) }
    }

    fun getHubIp(): String? = prefs.getString(KEY_HUB_IP, null)?.takeIf { it.isNotBlank() }

    fun setHubIp(hubIp: String) {
        prefs.edit { putString(KEY_HUB_IP, hubIp.trim()) }
    }

    /** Nombre legible de la pantalla ("TV Recepción"), tal como está en el panel. */
    fun getScreenName(): String? = prefs.getString(KEY_SCREEN_NAME, null)?.takeIf { it.isNotBlank() }

    fun setScreenName(name: String?) {
        prefs.edit { if (name.isNullOrBlank()) remove(KEY_SCREEN_NAME) else putString(KEY_SCREEN_NAME, name.take(80)) }
    }

    /**
     * Identidad del Hub con el que se vinculó esta TV (ver hub/src/hubIdentity.js):
     * sirve para buscar por mDNS solo ese Hub y para confiar en un "pantalla no
     * encontrada" solo si lo dice ese Hub.
     */
    fun getHubId(): String? = prefs.getString(KEY_HUB_ID, null)?.takeIf { it.isNotBlank() }

    /** Guarda todo lo que devuelve el Hub al vincular, en una sola escritura. */
    fun savePairing(screenId: String, screenName: String?, hubId: String?) {
        prefs.edit {
            putString(KEY_SCREEN_ID, screenId.trim())
            if (screenName.isNullOrBlank()) remove(KEY_SCREEN_NAME) else putString(KEY_SCREEN_NAME, screenName.take(80))
            if (hubId.isNullOrBlank()) remove(KEY_HUB_ID) else putString(KEY_HUB_ID, hubId)
        }
    }

    /** Olvida la pantalla vinculada y su Hub (la TV vuelve a mostrar un código). */
    fun clearScreenId() {
        prefs.edit {
            remove(KEY_SCREEN_ID)
            remove(KEY_SCREEN_NAME)
            remove(KEY_HUB_ID)
        }
    }

    /**
     * Token secreto de esta instalación para el emparejamiento: el código de
     * 6 dígitos lo ve cualquiera que mire la TV, el token no. Se genera una
     * vez y se conserva.
     */
    fun getOrCreatePairingToken(): String {
        prefs.getString(KEY_PAIRING_TOKEN, null)?.let { return it }
        val bytes = ByteArray(24).also { SecureRandom().nextBytes(it) }
        val token = bytes.joinToString("") { "%02x".format(it) }
        prefs.edit { putString(KEY_PAIRING_TOKEN, token) }
        return token
    }

    companion object {
        /** Código de 6 dígitos nuevo (100000-999999) para mostrar en pantalla. */
        fun newPairingCode(): String = (100_000 + SecureRandom().nextInt(900_000)).toString()

        private const val KEY_PAIRING_TOKEN = "pairing_token"
        private const val KEY_SCREEN_NAME = "screen_name"
        private const val KEY_HUB_ID = "hub_id"
        /** Públicos: PlayerActivity observa KEY_SCREEN_ID para volver al código si se desvincula. */
        const val PREFS_NAME = "lancast_prefs"
        const val KEY_SCREEN_ID = "screen_id"
        private const val KEY_HUB_IP = "hub_ip"
    }
}
