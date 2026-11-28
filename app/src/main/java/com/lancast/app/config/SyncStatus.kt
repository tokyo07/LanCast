package com.lancast.app.config

/**
 * Estado del canal WebSocket, para poder verlo desde el panel sin tener que
 * ir a la pantalla con un cable.
 *
 * Existe por un caso concreto que no se pudo diagnosticar de otra forma:
 * después de reiniciar el Hub, las TVs dejaban de recibir los avisos
 * instantáneos y no había manera de saber si el ciclo de reconexión estaba
 * reintentando y fallando, o directamente detenido. El poll HTTP sigue
 * andando siempre, así que se aprovecha ese viaje para contar qué le pasa al
 * otro canal (ver ConfigRepository).
 *
 * En memoria a propósito: describe el estado de ESTE proceso. Si la app se
 * reinicia, el contador vuelve a cero, y eso también es información útil.
 * @Volatile porque lo escribe la corrutina del WebSocket y lo lee el worker
 * del poll, que corren en hilos distintos.
 */
object SyncStatus {

    @Volatile
    var conectado: Boolean = false
        private set

    /** Cuántas veces se intentó conectar desde que arrancó la app. Si no sube, el ciclo está detenido. */
    @Volatile
    var intentos: Int = 0
        private set

    @Volatile
    private var ultimoIntentoEnMs: Long = 0L

    @Volatile
    var ultimoError: String? = null
        private set

    fun registrarIntento() {
        intentos += 1
        ultimoIntentoEnMs = System.currentTimeMillis()
    }

    fun registrarConectado() {
        conectado = true
        ultimoError = null
    }

    fun registrarDesconectado(motivo: String?) {
        conectado = false
        if (motivo != null) ultimoError = motivo.take(150)
    }

    /**
     * Hace cuántos segundos fue el último intento, o null si todavía no hubo
     * ninguno. Se manda esto y no una marca de tiempo absoluta porque el reloj
     * de una TV puede estar mal y arruinaría la lectura del lado del Hub.
     */
    fun segundosDesdeUltimoIntento(): Long? =
        if (ultimoIntentoEnMs == 0L) null else (System.currentTimeMillis() - ultimoIntentoEnMs) / 1000
}
