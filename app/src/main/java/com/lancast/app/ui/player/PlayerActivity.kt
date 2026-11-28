package com.lancast.app.ui.player

import android.content.Intent
import android.content.SharedPreferences
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.view.KeyEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.animation.DecelerateInterpolator
import android.view.animation.OvershootInterpolator
import android.view.WindowManager
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.media3.common.Player
import androidx.media3.common.Timeline
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.ui.PlayerView
import com.lancast.app.R
import com.lancast.app.config.HubSyncClient
import com.lancast.app.config.PlaybackEventReporter
import com.lancast.app.config.PlaylistOrderStore
import com.lancast.app.config.PollingManager
import com.lancast.app.config.ScreenIdentityStore
import com.lancast.app.download.DownloadManager
import com.lancast.app.player.BrokenVideoStore
import com.lancast.app.player.PlaybackController
import com.lancast.app.ui.setup.SetupActivity
import com.lancast.app.ui.welcome.WelcomeActivity
import java.io.File

/**
 * Activity única de la app: pantalla completa, sin controles, que reproduce
 * en bucle los videos ya presentes en el almacenamiento local del
 * dispositivo.
 *
 * Hereda de ComponentActivity (en vez de Activity a secas) para poder
 * observar el LiveData de WorkManager y saber cuándo termina una descarga.
 */
class PlayerActivity : ComponentActivity() {

    private val tag = "PlayerActivity"
    private lateinit var playbackController: PlaybackController
    private lateinit var playerView: PlayerView
    private lateinit var emptyStateText: TextView

    /**
     * Si la TV se desvincula (ConfigPollingWorker supo que su pantalla ya no
     * existe en el Hub, o alguien pulsó "Desvincular"), dejar de reproducir y
     * volver a mostrar el código. Se guarda en un campo porque Android solo
     * mantiene una referencia débil al listener.
     */
    private val screenIdListener = SharedPreferences.OnSharedPreferenceChangeListener { prefs, key ->
        if (key != ScreenIdentityStore.KEY_SCREEN_ID) return@OnSharedPreferenceChangeListener
        if (prefs.getString(ScreenIdentityStore.KEY_SCREEN_ID, null).isNullOrBlank()) {
            runOnUiThread {
                playbackController.clearQueue()
                updateEmptyState()
                // Solo si el reproductor es lo que se ve: si la pantalla de
                // Setup ya está encima (el usuario pulsó "Desvincular"), ella
                // misma muestra el código y no hace falta abrir otra.
                if (!isFinishing && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) {
                    startActivity(Intent(this, SetupActivity::class.java))
                }
            }
        }
    }
    private val hubSyncClient by lazy { HubSyncClient(this) }
    private val playbackEventReporter by lazy { PlaybackEventReporter(this) }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_player)

        hideSystemUi()
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        playbackController = PlaybackController(
            this,
            onVideoStarted = { videoId -> playbackEventReporter.reportPlayingIfNeeded(videoId) },
            onVideoFailed = { videoId, reason -> playbackEventReporter.reportBrokenIfNeeded(videoId, reason) },
        )
        playerView = findViewById(R.id.playerView)
        playerView.player = playbackController.exoPlayer
        playerView.setOnLongClickListener {
            startActivity(Intent(this, SetupActivity::class.java))
            true
        }

        emptyStateText = findViewById(R.id.emptyStateText)
        playbackController.exoPlayer.addListener(object : Player.Listener {
            override fun onTimelineChanged(timeline: Timeline, reason: Int) = updateEmptyState()
        })

        startPlayback()
        updateEmptyState()
        observeDownloadsAndUpdateQueue()
        startConfigPolling()
        startHubSync()
        startPlaybackWatchdog()

        // Animación de inicio y, la primera vez (sin screen_id), la
        // bienvenida con los pasos en vez de una pantalla negra. Solo al crear
        // la Activity por primera vez -- no al recrearla -- para no entrar en
        // bucle si alguien sale de la bienvenida sin vincular.
        if (savedInstanceState == null) {
            playSplash {
                if (ScreenIdentityStore(this).getScreenId().isNullOrBlank()) openWelcome()
            }
        } else {
            findViewById<View>(R.id.splashOverlay).visibility = View.GONE
        }

        getSharedPreferences(ScreenIdentityStore.PREFS_NAME, MODE_PRIVATE)
            .registerOnSharedPreferenceChangeListener(screenIdListener)
    }

    /**
     * Ícono que aparece con un pequeño rebote, luego el nombre y el lema, y
     * todo se desvanece. Dura ~1,6 s: corto a propósito, porque también se ve
     * cada vez que la TV se enciende y lo que importa ahí son los videos
     * (que mientras tanto ya se están cargando debajo).
     */
    private fun playSplash(onFinished: () -> Unit) {
        val overlay = findViewById<View>(R.id.splashOverlay)
        val icon = findViewById<View>(R.id.splashIcon)
        val name = findViewById<View>(R.id.splashName)
        val tagline = findViewById<View>(R.id.splashTagline)
        val density = resources.displayMetrics.density

        icon.scaleX = 0.6f
        icon.scaleY = 0.6f
        icon.animate().alpha(1f).scaleX(1f).scaleY(1f)
            .setDuration(550).setInterpolator(OvershootInterpolator(1.6f)).start()
        name.translationY = 18 * density
        name.animate().alpha(1f).translationY(0f)
            .setStartDelay(250).setDuration(450).setInterpolator(DecelerateInterpolator()).start()
        tagline.animate().alpha(1f)
            .setStartDelay(500).setDuration(450).start()
        overlay.animate().alpha(0f)
            .setStartDelay(1_500).setDuration(400)
            .withEndAction {
                overlay.visibility = View.GONE
                if (!isFinishing && !isDestroyed) onFinished()
            }
            .start()
    }

    /**
     * Red de seguridad contra la "pantalla negra": cada 15 s compara lo que
     * hay descargado en disco con lo que está sonando. Si hay videos
     * descargados pero el reproductor está detenido, con error o con la cola
     * vacía (dos chequeos seguidos, para no confundirlo con el instante en
     * que se cambia de video), o si falta en la cola un video que ya está
     * en disco, rearma la lista desde cero: lo mismo que hacía reiniciar la
     * TV, pero solo.
     */
    private val hideHintRunnable = Runnable {
        findViewById<View>(R.id.optionsHintText).animate().alpha(0f).setDuration(300)
            .withEndAction { findViewById<View>(R.id.optionsHintText).visibility = View.GONE }.start()
    }

    /** Pulsación corta de OK con la TV vinculada: explica cómo abrir las opciones (5 s). */
    private fun showOptionsHint() {
        val hint = findViewById<View>(R.id.optionsHintText)
        longPressHandler.removeCallbacks(hideHintRunnable)
        hint.animate().cancel()
        hint.alpha = 0f
        hint.visibility = View.VISIBLE
        hint.animate().alpha(1f).setDuration(250).start()
        longPressHandler.postDelayed(hideHintRunnable, 5_000)
    }

    private val requeueAttempts = mutableMapOf<String, Int>()

    private fun startPlaybackWatchdog() {
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) {
                var stalledChecks = 0
                while (true) {
                    delay(WATCHDOG_INTERVAL_MS)
                    if (ScreenIdentityStore(this@PlayerActivity).getScreenId().isNullOrBlank()) continue
                    val files = mp4sIn(appVideosDir())
                    if (files.isEmpty()) {
                        stalledChecks = 0
                        continue
                    }
                    if (playbackController.isStalled()) {
                        stalledChecks++
                        if (stalledChecks >= 2) {
                            Log.w(tag, "Reproductor detenido con ${files.size} video(s) descargado(s): se rearma la lista")
                            playbackController.loadPlaylist(files)
                            stalledChecks = 0
                        }
                        continue
                    }
                    stalledChecks = 0
                    // Sonando, pero falta un video que ya está en disco (por
                    // ejemplo, un fallo pasajero lo sacó de la cola): se
                    // agrega al final sin cortar lo que se ve. Máximo 3
                    // intentos por video, para no insistir con uno que falla.
                    val queued = playbackController.queuedFileNames()
                    files.filter { it.name !in queued }.forEach { file ->
                        val attempts = requeueAttempts[file.name] ?: 0
                        if (attempts < MAX_REQUEUE_ATTEMPTS) {
                            requeueAttempts[file.name] = attempts + 1
                            Log.w(tag, "${file.name} está descargado pero no en la cola: se vuelve a agregar")
                            playbackController.addVideoToQueue(file)
                            playbackController.reorderQueue(PlaylistOrderStore(this@PlayerActivity).getOrder())
                        }
                    }
                }
            }
        }
    }

    private fun openWelcome() {
        startActivity(Intent(this, WelcomeActivity::class.java))
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
    }

    override fun onResume() {
        super.onResume()
        // Al volver de Setup el mensaje puede cambiar de "sin configurar" a "esperando contenido".
        updateEmptyState()
    }

    private fun updateEmptyState() {
        if (playbackController.exoPlayer.mediaItemCount > 0) {
            emptyStateText.visibility = View.GONE
            return
        }
        val configured = !ScreenIdentityStore(this).getScreenId().isNullOrBlank()
        emptyStateText.setText(if (configured) R.string.player_empty_waiting else R.string.player_empty_unconfigured)
        emptyStateText.visibility = View.VISIBLE
    }

    /**
     * Canal de sync instantáneo (Fase 2, ver ARQUITECTURA.md sección 5): en
     * cuanto el Hub avisa un cambio, dispara un poll inmediato en vez de
     * esperar hasta 15 minutos. El poll periódico sigue igual como red de
     * seguridad -- este cliente pasa la mayor parte del tiempo reintentando
     * conectar, porque el Hub está apagado la mayor parte del mes.
     */
    private fun startHubSync() {
        hubSyncClient.start { PollingManager(this).triggerImmediatePoll() }
    }

    /**
     * Cualquier video que termine de descargarse por polling entra a la
     * cola en vivo automáticamente, sin interrumpir lo que se esté
     * reproduciendo. addVideoToQueue lo agrega al final; el reorderQueue
     * que sigue lo deja en la posición que le corresponde según el Hub.
     */
    private fun observeDownloadsAndUpdateQueue() {
        DownloadManager(this).observeAllDownloads(this) { completedVideoId ->
            val file = File(appVideosDir(), "$completedVideoId.mp4")
            if (file.exists()) {
                playbackController.addVideoToQueue(file)
                playbackController.reorderQueue(PlaylistOrderStore(this).getOrder())
            }
        }
    }

    /**
     * Programa el polling periódico de configuración y dispara uno
     * inmediato para no esperar al primer intervalo. Es la fuente real de
     * qué descargar en la Fase 1 (ver docs/ARQUITECTURA.md sección 5).
     */
    private fun startConfigPolling() {
        PollingManager(this).apply {
            ensurePeriodicPollingScheduled()
            triggerImmediatePoll()
        }
    }

    private fun startPlayback() {
        val videos = mp4sIn(appVideosDir())
        if (videos.isEmpty()) {
            Log.w(tag, "Todavía no hay ningún video descargado en ${appVideosDir().absolutePath}")
            return
        }
        playbackController.loadPlaylist(videos)
    }

    /**
     * Almacenamiento específico de la app -- no requiere permisos en
     * runtime. Acá es donde escribe el pipeline de descargas real
     * (DownloadManager / VideoDownloadWorker).
     */
    private fun appVideosDir(): File {
        val dir = File(getExternalFilesDir(null), "videos")
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    /**
     * El nombre de archivo es un ID al azar asignado al subir el video, sin
     * ninguna relación con la posición elegida en el panel -- por eso el
     * orden real sale de PlaylistOrderStore (lo último que confirmó el Hub),
     * no del nombre. Un archivo local que por algún motivo no esté en ese
     * orden (no debería pasar en uso normal) igual se reproduce, al final.
     */
    private fun mp4sIn(dir: File): List<File> {
        val brokenVideoStore = BrokenVideoStore(this)
        val localFiles = dir.listFiles { file -> file.isFile && file.extension.equals("mp4", ignoreCase = true) }
            ?.filterNot { brokenVideoStore.isBroken(it.nameWithoutExtension) }
            ?: return emptyList()

        val byId = localFiles.associateBy { it.nameWithoutExtension }
        val order = PlaylistOrderStore(this).getOrder()
        val ordered = order.mapNotNull { byId[it] }
        val remaining = localFiles.filter { it.nameWithoutExtension !in order }.sortedBy { it.name }
        return ordered + remaining
    }

    private fun hideSystemUi() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).let { controller ->
            controller.hide(WindowInsetsCompat.Type.systemBars())
            controller.systemBarsBehavior =
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    /**
     * Entrada oculta a la pantalla de configuración: mantener presionado el
     * botón central/OK del control remoto (TV) O mantener presionada la
     * pantalla con el dedo (tablet/teléfono, sin control remoto). Sin
     * ninguna pista visual de que exista, a propósito, para no distraer del
     * contenido publicitario.
     *
     * El toque táctil se maneja con setOnLongClickListener más arriba. El
     * control remoto se detecta manualmente en dispatchKeyEvent (en vez de
     * onKeyLongPress) porque PlayerView puede consumir el evento de tecla
     * antes de que llegue al callback de long-press de la Activity.
     */
    private val longPressHandler = Handler(Looper.getMainLooper())
    private var longPressFired = false
    private val openSetupRunnable = Runnable {
        longPressFired = true
        startActivity(Intent(this, SetupActivity::class.java))
    }

    @Suppress("RestrictedApi")
    override fun dispatchKeyEvent(event: KeyEvent): Boolean {
        if (event.keyCode == KeyEvent.KEYCODE_DPAD_CENTER || event.keyCode == KeyEvent.KEYCODE_ENTER) {
            when (event.action) {
                KeyEvent.ACTION_DOWN -> {
                    if (event.repeatCount == 0) {
                        longPressFired = false
                        longPressHandler.postDelayed(
                            openSetupRunnable,
                            ViewConfiguration.getLongPressTimeout().toLong()
                        )
                    }
                    return true
                }
                KeyEvent.ACTION_UP -> {
                    longPressHandler.removeCallbacks(openSetupRunnable)
                    // TV sin vincular: una pulsación corta de OK basta para
                    // empezar (es lo que dice el mensaje en pantalla). Con la
                    // TV ya vinculada sigue haciendo falta mantenerlo, para
                    // no abrir la configuración por accidente.
                    if (!longPressFired) {
                        if (ScreenIdentityStore(this).getScreenId().isNullOrBlank()) openWelcome() else showOptionsHint()
                    }
                    return true
                }
            }
        }
        return super.dispatchKeyEvent(event)
    }

    override fun onDestroy() {
        getSharedPreferences(ScreenIdentityStore.PREFS_NAME, MODE_PRIVATE)
            .unregisterOnSharedPreferenceChangeListener(screenIdListener)
        hubSyncClient.stop()
        playbackEventReporter.release()
        playbackController.release()
        super.onDestroy()
    }

    private companion object {
        const val WATCHDOG_INTERVAL_MS = 15_000L
        const val MAX_REQUEUE_ATTEMPTS = 3
    }
}
