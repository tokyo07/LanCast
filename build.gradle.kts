import java.util.Properties

plugins {
    alias(libs.plugins.android.application) apply false
}

// Opcional, solo para la máquina local: `lancast.buildRoot=/ruta` en
// local.properties (fuera de git) manda las salidas de compilación a otra
// carpeta. Hace falta cuando el proyecto vive en un disco exFAT/externo en
// macOS: el sistema crea archivos "._*" junto a cada archivo y Gradle los
// confunde con carpetas de recursos ("._layout is not a directory").
val localProps = Properties().apply {
    rootProject.file("local.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) }
}
localProps.getProperty("lancast.buildRoot")?.let { buildRoot ->
    allprojects {
        layout.buildDirectory.set(file("$buildRoot/${project.name}"))
    }
}
