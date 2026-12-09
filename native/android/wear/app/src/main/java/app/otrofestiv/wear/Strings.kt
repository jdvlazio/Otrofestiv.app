// ── Strings.kt — textos del reloj Wear OS ─────────────────────────────────────
// Espejo de native/ios/OtrofestivWatch Watch App/WatchStrings.swift: las MISMAS
// frases aprobadas por Juan. Lo único distinto: «iPhone» → «teléfono», porque acá
// el reloj se empareja con un Android (aprobado por Juan, 2 dic 2026).
// El reloj sigue el idioma del sistema: inglés si el dispositivo está en inglés.

package app.otrofestiv.wear

import java.util.Locale

enum class Lang { ES, EN;
    companion object {
        val current: Lang get() = if (Locale.getDefault().language == "en") EN else ES
    }
}

object L {
    private fun t(es: String, en: String) = if (Lang.current == Lang.EN) en else es

    val opening get() = t("abriendo…", "opening…")
    val connectingPhone get() = t("conectando con tu teléfono…", "connecting to your phone…")
    val loadFailed get() = t("No se pudo cargar", "Couldn’t load")
    val noPlanTitle get() = t("Sin plan", "No plan")
    val noPlanDetail get() = t("Armá tu plan en el teléfono.", "Build your plan on your phone.")
    val now get() = t("AHORA", "NOW")
    val retry get() = t("Reintentar", "Retry")
    val openOnPhone get() = t("Abrir en el teléfono", "Open on phone")
    val checkPhone get() = t("Miralo en tu teléfono", "Check your phone")
    val phoneUnreachable get() = t("Abrí Otrofestiv en tu teléfono", "Open Otrofestiv on your phone")
    val phoneNoSession get() = t("Iniciá sesión en Otrofestiv en tu teléfono", "Sign in to Otrofestiv on your phone")
    fun startedLate(n: Int) = t("Empezó $n min tarde", "Started $n min late")
    val delayAsk get() = t("¿Empezó a tiempo?", "Did it start on time?")
    val delayHelp get() = t("Si empezó tarde, corregimos la hora de salida", "If it started late, we'll fix the end time")
    val delayState get() = t("Empezó con retraso", "Started late")
    fun delayScheduled(h: String) = t("Programada a las $h", "Scheduled for $h")
    fun delayMins(n: Int) = "$n min"
    val minus5 get() = t("Restar 5 min", "Subtract 5 min")
    val plus5 get() = t("Sumar 5 min", "Add 5 min")
    fun endsIn(min: Int) = t("Termina en $min min", "Ends in $min min")
    val miPlan get() = t("Mi Plan", "My Plan")
    val program get() = t("Programa", "Schedule")
    val today get() = t("Hoy", "Today")
    val tomorrow get() = t("Mañana", "Tomorrow")
    val inPlan get() = t("En tu Plan", "In your Plan")
    fun scheduleFrom(hours: Int) = t("Programa de hace $hours h", "Schedule from $hours h ago")
}
