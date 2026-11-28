package com.lancast.app.ui.welcome

import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Button
import android.widget.ImageView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import com.lancast.app.R
import com.lancast.app.ui.demo.DemoActivity
import com.lancast.app.ui.legal.LicensesActivity
import com.lancast.app.ui.setup.SetupActivity

/**
 * Primer arranque, para alguien que nunca usó LanCast:
 *  1. Bienvenida: qué es y los 3 pasos (instalar Hub, vincular, subir videos).
 *  2. Paso 1: QR + dirección corta para descargar LanCast Hub en la PC.
 *  3. "Ya lo instalé" abre SetupActivity (paso 2: código de vinculación), que
 *     al vincular muestra el paso 3 (cómo subir videos).
 *
 * "Ya tengo LanCast Hub" salta directo al código: es el caso de la segunda
 * TV de la misma casa o negocio. "Ver demostración" abre DemoActivity.
 */
class WelcomeActivity : ComponentActivity() {

    private lateinit var introSection: View
    private lateinit var downloadSection: View

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_welcome)

        introSection = findViewById(R.id.introSection)
        downloadSection = findViewById(R.id.downloadSection)

        findViewById<Button>(R.id.startButton).setOnClickListener { showDownload() }
        findViewById<Button>(R.id.haveHubButton).setOnClickListener { openPairing() }
        // Video de muestra sin Hub: para el revisor de Amazon y para curiosos.
        findViewById<Button>(R.id.demoButton).setOnClickListener {
            startActivity(Intent(this, DemoActivity::class.java))
            overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
        }
        findViewById<Button>(R.id.nextButton).setOnClickListener { openPairing() }
        findViewById<Button>(R.id.legalButton).setOnClickListener {
            startActivity(Intent(this, LicensesActivity::class.java))
        }
        findViewById<Button>(R.id.backButton).setOnClickListener { showIntro() }

        // Atrás del control: del paso 1 vuelve a la bienvenida; de la
        // bienvenida, sale al reproductor (que explica cómo volver a empezar).
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (downloadSection.visibility == View.VISIBLE) showIntro() else finish()
            }
        })

        val startAtDownload = savedInstanceState?.getBoolean(STATE_DOWNLOAD)
            ?: intent.getBooleanExtra(EXTRA_START_AT_DOWNLOAD, false)
        if (startAtDownload) showDownload() else showIntro()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (intent.getBooleanExtra(EXTRA_START_AT_DOWNLOAD, false)) showDownload()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(STATE_DOWNLOAD, downloadSection.visibility == View.VISIBLE)
    }

    private fun showIntro() {
        downloadSection.visibility = View.GONE
        reveal(introSection)
        findViewById<Button>(R.id.startButton).requestFocus()
    }

    private fun showDownload() {
        val qr = findViewById<ImageView>(R.id.qrImage)
        if (qr.drawable == null) {
            val sizePx = (240 * resources.displayMetrics.density).toInt()
            qr.setImageBitmap(QrCode.bitmap(getString(R.string.hub_download_url), sizePx))
        }
        introSection.visibility = View.GONE
        reveal(downloadSection)
        findViewById<Button>(R.id.nextButton).requestFocus()
    }

    /** Entrada suave: aparece y sube un poco. */
    private fun reveal(section: View) {
        section.visibility = View.VISIBLE
        section.alpha = 0f
        section.translationY = 16 * resources.displayMetrics.density
        section.animate().alpha(1f).translationY(0f).setDuration(300).start()
    }

    private fun openPairing() {
        startActivity(Intent(this, SetupActivity::class.java))
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
    }

    companion object {
        const val EXTRA_START_AT_DOWNLOAD = "start_at_download"
        private const val STATE_DOWNLOAD = "showing_download"
    }
}
