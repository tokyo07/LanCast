package com.lancast.app.ui.legal

import android.os.Bundle
import android.widget.ScrollView
import android.widget.TextView
import androidx.activity.ComponentActivity
import com.lancast.app.R

/**
 * Privacidad y licencias: resumen de privacidad, dónde leer la política y
 * los términos completos, y los avisos de software de terceros que exige la
 * Licencia Apache 2.0 al distribuir la app (res/raw/third_party_notices.txt,
 * mismo contenido que THIRD_PARTY_NOTICES.md). Se sale con Atrás.
 */
class LicensesActivity : ComponentActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.activity_licenses)

        val notices = resources.openRawResource(R.raw.third_party_notices)
            .bufferedReader(Charsets.UTF_8).use { it.readText() }
        findViewById<TextView>(R.id.noticesText).text = notices
        findViewById<ScrollView>(R.id.noticesScroll).requestFocus()
    }
}
