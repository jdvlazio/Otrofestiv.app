// ── Style.kt — tokens de marca en el reloj (espejo de OTStyle.swift) ──────────
// Ámbar = hora + acción. Verde = «ahora». Blanco cálido = texto. Fondo negro (OLED).

package app.otrofestiv.wear

import androidx.compose.ui.graphics.Color

object OT {
    val amber = Color(0xFFF59E0B)
    val green = Color(0xFF3AAA6E)
    val red = Color(0xFFE05252)
    val warm = Color(0xFFF0EDE8)
    val secondary = warm.copy(alpha = 0.62f)
    val faint = warm.copy(alpha = 0.45f)
    val card = warm.copy(alpha = 0.06f)
}
