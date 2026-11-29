package com.lancast.app.ui.demo

import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.KeyEvent
import android.view.View
import androidx.activity.ComponentActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.PlayerView
import com.lancast.app.R

/**
 * Modo demostración: reproduce en bucle un video de muestra que viene dentro
 * de la app (res/raw/demo.mp4, ver tools/make_demo_video.py), tal como se
 * verían los videos reales enviados desde LanCast Hub.
 *
 * Existe sobre todo para el revisor de la Amazon Appstore, que no tiene un
 * Hub en su red, y para quien quiera ver cómo se ve LanCast antes de
 * instalar nada en la computadora. No toca la vinculación ni los videos
 * reales. Se sale con Atrás.
 */
class DemoActivity : ComponentActivity() {

    private lateinit var player: ExoPlayer
    private lateinit var hint: View
    private val handler = Handler(Looper.getMainLooper())
    private val hideHint = Runnable {
        hint.animate().alpha(0f).setDuration(400).withEndAction { hint.visibility = View.GONE }.start()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_demo)
        hideSystemUi()

        hint = findViewById(R.id.demoHintText)
        player = ExoPlayer.Builder(this).build().apply {
            repeatMode = Player.REPEAT_MODE_ALL
            // android.resource://: lo lee ExoPlayer sin usar APIs inestables de Media3.
            setMediaItem(MediaItem.fromUri("android.resource://$packageName/${R.raw.demo}"))
            prepare()
            playWhenReady = true
        }
        findViewById<PlayerView>(R.id.demoPlayerView).player = player
        showHint()
    }

    override fun onStart() {
        super.onStart()
        player.playWhenReady = true
    }

    override fun onStop() {
        player.playWhenReady = false
        super.onStop()
    }

    /**
     * Las teclas del control (flechas, OK) vuelven a mostrar cómo salir. Las
     * del sistema (Atrás, Inicio, volumen) siguen su camino normal: Atrás
     * cierra la demostración con el gesto predictivo de Android 16.
     */
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (event.isSystem) return super.onKeyDown(keyCode, event)
        showHint()
        return true
    }

    private fun showHint() {
        handler.removeCallbacks(hideHint)
        hint.animate().cancel()
        hint.visibility = View.VISIBLE
        hint.alpha = 1f
        handler.postDelayed(hideHint, HINT_MS)
    }

    private fun hideSystemUi() {
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }
    }

    override fun onDestroy() {
        handler.removeCallbacksAndMessages(null)
        player.release()
        super.onDestroy()
    }

    private companion object {
        const val HINT_MS = 7_000L
    }
}
