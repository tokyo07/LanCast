import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
}

// Las credenciales de firma viven en keystore.properties, en la raíz del repo
// y fuera de git (ver .gitignore) -- nunca se commitean. Si el archivo no
// está (otra máquina, un clon limpio), compilar debug sigue funcionando igual;
// lo único que no se puede es firmar un release, que es justamente lo
// esperable sin la clave.
//
// Amazon vuelve a firmar el APK al publicarlo, pero la clave de subida
// identifica las versiones nuevas como de esta misma app: respaldarla aparte
// del repo (si se pierde, hay que pedir a Amazon que la reemplace).
val keystorePropertiesFile = rootProject.file("keystore.properties")
val hayKeystore = keystorePropertiesFile.exists()
val keystoreProperties = Properties().apply {
    if (hayKeystore) keystorePropertiesFile.inputStream().use { load(it) }
}
if (!hayKeystore) {
    logger.warn(
        "[aviso] No se encontró keystore.properties: el APK de release va a salir SIN FIRMAR y " +
            "no se puede subir a la Amazon Appstore.",
    )
}

android {
    namespace = "com.lancast.app"
    compileSdk = 36

    defaultConfig {
        // Identificador en la Amazon Appstore: NO se puede cambiar después de publicar.
        applicationId = "com.lancast.app"
        // minSdk 22 (Android 5.1 / Fire OS 5): Amazon pide 22 o menos para
        // llegar a todos los Fire TV, incluidos los más viejos.
        minSdk = 22
        // targetSdk 36 (Android 16): Amazon lo exige para los Fire TV con
        // Fire OS 16; con menos, la app no aparece en esos modelos.
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"
    }

    signingConfigs {
        create("release") {
            if (hayKeystore) {
                storeFile = rootProject.file(keystoreProperties.getProperty("storeFile"))
                storePassword = keystoreProperties.getProperty("storePassword")
                keyAlias = keystoreProperties.getProperty("keyAlias")
                keyPassword = keystoreProperties.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            proguardFiles(getDefaultProguardFile("proguard-android-optimize.txt"), "proguard-rules.pro")
            if (hayKeystore) signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    buildFeatures {
        // AGP 8 lo desactiva por defecto -- hace falta para leer
        // BuildConfig.VERSION_CODE/VERSION_NAME, que ConfigRepository reporta al Hub.
        buildConfig = true
    }

    lint {
        checkReleaseBuilds = true
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.media3.exoplayer)
    implementation(libs.androidx.media3.ui)
    implementation(libs.androidx.media3.common)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.work.runtime.ktx)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.activity.ktx)
    implementation(libs.androidx.fragment.ktx)
    implementation(libs.okhttp)
    implementation(libs.zxing.core)
}
