package com.lancast.app.ui.setup

import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.KeyEvent
import android.view.View
import android.view.inputmethod.EditorInfo
import android.view.inputmethod.InputMethodManager
import android.widget.Button
import android.widget.EditText
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.repeatOnLifecycle
import com.lancast.app.R
import com.lancast.app.config.HubDiscovery
import com.lancast.app.config.HubUrlPolicy
import com.lancast.app.config.PairResult
import com.lancast.app.config.PairingClient
import com.lancast.app.config.PollingManager
import com.lancast.app.config.ScreenIdentityStore
import com.lancast.app.ui.demo.DemoActivity
import com.lancast.app.ui.legal.LicensesActivity
import com.lancast.app.ui.player.PlayerActivity
import com.lancast.app.util.AppRestarter
import com.lancast.app.ui.welcome.WelcomeActivity
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Emparejamiento de la TV con LanCast Hub, pensado para alguien sin
 * conocimientos técnicos: la TV muestra un código de 6 números y busca el Hub
 * sola en la red; la persona escribe ese código en el panel del Hub (en la
 * PC) y la TV queda configurada, sin escribir IDs ni IPs con el control
 * remoto. Ver hub/src/store/pairing.js.
 *
 * Es el paso 2 de la bienvenida (ver WelcomeActivity). Al vincular muestra el
 * paso 3 (cómo subir videos) y vuelve sola al reproductor. Después se abre
 * manteniendo presionado el botón central del control: si la TV ya está
 * vinculada, muestra a qué pantalla y permite desvincularla.
 *
 * "Configuración avanzada" deja escribir la IP del Hub a mano, solo para
 * redes que bloquean el descubrimiento automático (mDNS).
 */
class SetupActivity : ComponentActivity() {

    private lateinit var identityStore: ScreenIdentityStore
    private lateinit var codeText: TextView
    private lateinit var statusText: TextView
    private lateinit var pairedSection: View
    private lateinit var pairingSection: View
    private lateinit var successSection: View
    private lateinit var advancedSection: View
    private lateinit var hubIpInput: EditText

    private var pairingCode: String = ScreenIdentityStore.newPairingCode()
    /** Último Hub encontrado: se reutiliza para no repetir la búsqueda mDNS (5 s) en cada vuelta. */
    private var cachedBaseUrl: String? = null
    /** Recién vinculada en esta pantalla: se muestra el paso 3 en vez de "TV vinculada". */
    private var justPaired = false
    private var autoCloseJob: Job? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_setup)

        identityStore = ScreenIdentityStore(this)
        codeText = findViewById(R.id.pairingCodeText)
        statusText = findViewById(R.id.pairingStatusText)
        pairedSection = findViewById(R.id.pairedSection)
        pairingSection = findViewById(R.id.pairingSection)
        successSection = findViewById(R.id.successSection)
        advancedSection = findViewById(R.id.advancedSection)
        hubIpInput = findViewById(R.id.hubIpInput)

        savedInstanceState?.getString(STATE_CODE)?.let { pairingCode = it }
        justPaired = savedInstanceState?.getBoolean(STATE_JUST_PAIRED) ?: false
        hubIpInput.setText(identityStore.getHubIp().orEmpty())

        findViewById<Button>(R.id.advancedButton).setOnClickListener {
            val show = advancedSection.visibility != View.VISIBLE
            advancedSection.visibility = if (show) View.VISIBLE else View.GONE
            if (show) hubIpInput.requestFocus()
        }
        findViewById<Button>(R.id.saveHubIpButton).setOnClickListener { saveHubIp() }
        // El teclado en pantalla de la TV tapa el botón Guardar: la tecla
        // "Listo"/Intro del teclado también guarda.
        hubIpInput.setOnEditorActionListener { _, actionId, event ->
            val isEnter = event?.keyCode == KeyEvent.KEYCODE_ENTER && event.action == KeyEvent.ACTION_DOWN
            if (actionId == EditorInfo.IME_ACTION_DONE || isEnter) {
                saveHubIp()
                true
            } else {
                false
            }
        }
        findViewById<Button>(R.id.unpairButton).setOnClickListener {
            identityStore.clearScreenId()
            pairingCode = ScreenIdentityStore.newPairingCode()
            render()
        }
        findViewById<Button>(R.id.doneButton).setOnClickListener { finish() }
        findViewById<Button>(R.id.restartButton).setOnClickListener { AppRestarter.restart(this) }
        findViewById<Button>(R.id.legalButton).setOnClickListener {
            startActivity(Intent(this, LicensesActivity::class.java))
        }
        findViewById<Button>(R.id.successOkButton).setOnClickListener { goToPlayer() }
        findViewById<Button>(R.id.demoButton).setOnClickListener {
            startActivity(Intent(this, DemoActivity::class.java))
        }
        // Volver al paso 1 (QR para descargar el Hub). Si la bienvenida está
        // debajo, se reutiliza en vez de apilar otra.
        findViewById<Button>(R.id.noHubButton).setOnClickListener {
            startActivity(
                Intent(this, WelcomeActivity::class.java)
                    .putExtra(WelcomeActivity.EXTRA_START_AT_DOWNLOAD, true)
                    .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
            )
            finish()
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (justPaired) goToPlayer() else finish()
            }
        })

        render()

        // El bucle de emparejamiento solo corre mientras la pantalla está a la vista.
        lifecycleScope.launch {
            repeatOnLifecycle(Lifecycle.State.STARTED) { pairingLoop() }
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putString(STATE_CODE, pairingCode)
        outState.putBoolean(STATE_JUST_PAIRED, justPaired)
    }

    private fun render() {
        val screenId = identityStore.getScreenId()
        successSection.visibility = View.GONE
        if (screenId.isNullOrBlank()) {
            justPaired = false
            pairedSection.visibility = View.GONE
            pairingSection.visibility = View.VISIBLE
            codeText.text = formatCode(pairingCode)
            statusText.setText(R.string.pair_status_searching)
            // Sin foco inicial, la primera pulsación de OK del control remoto
            // solo enfoca el botón y no hace nada visible (visto en Android TV).
            // La demostración va primero: quien no tiene Hub (por ejemplo, el
            // revisor de la tienda) puede seguir sin quedarse esperando aquí.
            findViewById<Button>(R.id.demoButton).requestFocus()
        } else if (justPaired) {
            pairingSection.visibility = View.GONE
            pairedSection.visibility = View.GONE
            showSuccess(identityStore.getScreenName() ?: screenId)
        } else {
            pairingSection.visibility = View.GONE
            pairedSection.visibility = View.VISIBLE
            val label = identityStore.getScreenName() ?: screenId
            findViewById<TextView>(R.id.pairedText).text = getString(R.string.pair_paired_as, label)
            findViewById<Button>(R.id.doneButton).requestFocus()
        }
    }

    private suspend fun pairingLoop() {
        val client = PairingClient()
        val token = identityStore.getOrCreatePairingToken()
        val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim().take(60)
        while (true) {
            // Ya vinculada: esperar sin salir del bucle. Si alguien pulsa
            // "Desvincular" en esta misma pantalla, el código nuevo empieza
            // a anunciarse solo (antes el bucle terminaba y quedaba en
            // "Buscando…" para siempre).
            if (!identityStore.getScreenId().isNullOrBlank()) {
                delay(1_000)
                continue
            }

            val baseUrl = cachedBaseUrl ?: HubDiscovery(this).resolveHubBaseUrl(identityStore)
            if (baseUrl == null) {
                statusText.setText(R.string.pair_status_hub_not_found)
                delay(RETRY_DELAY_MS)
                continue
            }

            when (val result = client.announce(baseUrl, pairingCode, token, deviceName)) {
                is PairResult.Pending -> {
                    cachedBaseUrl = baseUrl
                    statusText.setText(R.string.pair_status_waiting)
                }
                is PairResult.Paired -> {
                    identityStore.savePairing(result.screenId, result.screenName, result.hubId)
                    PollingManager(this).triggerImmediatePoll()
                    justPaired = true
                    render()
                }
                is PairResult.Conflict -> {
                    pairingCode = ScreenIdentityStore.newPairingCode()
                    codeText.text = formatCode(pairingCode)
                }
                is PairResult.Unreachable -> {
                    cachedBaseUrl = null // el Hub se apagó o cambió de IP: volver a buscarlo
                    statusText.setText(R.string.pair_status_hub_not_found)
                }
            }
            delay(RETRY_DELAY_MS)
        }
    }

    private fun saveHubIp() {
        val ip = hubIpInput.text.toString().trim()
        if (ip.isEmpty()) {
            identityStore.setHubIp("")
        } else if (!HubUrlPolicy.isAllowedBaseUrl("http://$ip:${HubDiscovery.DEFAULT_PORT}")) {
            hubIpInput.error = getString(R.string.setup_error_hub_ip)
            return
        } else {
            identityStore.setHubIp(ip)
        }
        cachedBaseUrl = null
        (getSystemService(INPUT_METHOD_SERVICE) as InputMethodManager)
            .hideSoftInputFromWindow(hubIpInput.windowToken, 0)
        advancedSection.visibility = View.GONE
        findViewById<Button>(R.id.advancedButton).requestFocus()
        statusText.setText(R.string.pair_status_searching)
    }

    /**
     * Paso 3: confirma el nombre de la pantalla y explica cómo subir videos.
     * Se cierra sola al minuto: la TV suele quedar sola, y sin esto se
     * quedaría en esta pantalla en vez de reproducir los videos.
     */
    private fun showSuccess(screenName: String) {
        successSection.visibility = View.VISIBLE
        findViewById<TextView>(R.id.successNamedText).text = getString(R.string.success_named, screenName)
        findViewById<TextView>(R.id.successStepsText).text = getString(R.string.success_steps, screenName)
        findViewById<Button>(R.id.successOkButton).requestFocus()

        val badge = findViewById<View>(R.id.successBadge)
        badge.scaleX = 0.4f
        badge.scaleY = 0.4f
        badge.animate().scaleX(1f).scaleY(1f).setDuration(450)
            .setInterpolator(android.view.animation.OvershootInterpolator(2f)).start()

        val countdown = findViewById<TextView>(R.id.successAutoCloseText)
        autoCloseJob?.cancel()
        autoCloseJob = lifecycleScope.launch {
            for (seconds in AUTO_CLOSE_SECONDS downTo 1) {
                countdown.text = getString(R.string.success_auto_close, seconds)
                delay(1_000)
            }
            goToPlayer()
        }
    }

    /** Cierra bienvenida y vinculación de una vez y deja el reproductor a la vista. */
    private fun goToPlayer() {
        autoCloseJob?.cancel()
        startActivity(
            Intent(this, PlayerActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP),
        )
        finish()
        overridePendingTransition(android.R.anim.fade_in, android.R.anim.fade_out)
    }

    /** "482913" -> "482 913": más fácil de leer de lejos y de copiar. */
    private fun formatCode(code: String) = "${code.take(3)} ${code.drop(3)}"

    companion object {
        private const val RETRY_DELAY_MS = 4_000L
        private const val STATE_CODE = "pairing_code"
        private const val STATE_JUST_PAIRED = "just_paired"
        private const val AUTO_CLOSE_SECONDS = 60
    }
}
