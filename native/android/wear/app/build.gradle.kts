plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
    id("org.jetbrains.kotlin.plugin.compose")
    id("org.jetbrains.kotlin.plugin.serialization")
}

android {
    namespace = "app.otrofestiv.wear"
    compileSdk = 36
    defaultConfig {
        // El MISMO paquete que la app del teléfono: Wear OS solo conecta reloj y
        // teléfono (Data Layer) si los dos se llaman igual y van firmados igual.
        applicationId = "app.otrofestiv.mobile"
        minSdk = 30
        targetSdk = 36
        // Play exige un versionCode distinto por formato: el del reloj vive en otro
        // rango que el del teléfono para que nunca choquen.
        versionCode = 1_000_004
        versionName = "1.0.3"
    }
    // Firma: la MISMA llave del teléfono (si no, el Data Layer no los conecta), leída
    // igual que en ~/Otrofestiv.app/android: keystore y alias de ~/.gradle/gradle.properties,
    // contraseñas del Llavero de macOS. Nunca en archivos.
    val storeFilePath = findProperty("OTF_STORE_FILE") as String?
    fun keychain(what: String): String? {
        val p = ProcessBuilder("security", "find-generic-password", "-s",
            "IntelliJ Platform APK Signing Keystore Step — $what", "-w").start()
        val out = p.inputStream.bufferedReader().readText().trim()
        return if (p.waitFor() == 0) out else null
    }
    signingConfigs {
        if (storeFilePath != null) create("release") {
            val alias = findProperty("OTF_KEY_ALIAS") as String
            storeFile = file(storeFilePath)
            keyAlias = alias
            storePassword = keychain("KEY_STORE_PASSWORD__$storeFilePath")
            keyPassword = keychain("KEY_PASSWORD__${storeFilePath}__$alias")
        }
    }
    buildTypes {
        release {
            isMinifyEnabled = false
            if (storeFilePath != null) signingConfig = signingConfigs.getByName("release")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    buildFeatures { compose = true; buildConfig = true }
}

dependencies {
    implementation(platform("androidx.compose:compose-bom:2024.12.01"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.foundation:foundation")
    implementation("androidx.wear.compose:compose-material:1.4.1")
    implementation("androidx.wear.compose:compose-foundation:1.4.1")
    implementation("androidx.wear.compose:compose-navigation:1.4.1")
    implementation("androidx.core:core-splashscreen:1.0.1")
    implementation("androidx.activity:activity-compose:1.9.3")
    implementation("androidx.lifecycle:lifecycle-viewmodel-compose:2.8.7")
    implementation("androidx.lifecycle:lifecycle-runtime-compose:2.8.7")
    implementation("com.google.android.gms:play-services-wearable:18.2.0")
    // play-services-wearable arrastra androidx.fragment 1.1.0, que Play marca como
    // obsoleta (aviso 2 dic 2026). Se fuerza una versión vigente.
    implementation("androidx.fragment:fragment:1.8.5")
    // Abre la app (o su ficha en Play) en el teléfono desde el reloj.
    implementation("androidx.wear:wear-remote-interactions:1.1.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-play-services:1.9.0")
    implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3")
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("io.coil-kt:coil-compose:2.7.0")
    testImplementation("junit:junit:4.13.2")
}
