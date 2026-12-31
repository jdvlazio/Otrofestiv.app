// ── OTStyle.swift — tokens de marca Otrofestiv en watchOS (F1.2) ──────────────
// La marca vive en el COLOR + la jerarquía, no en la fuente (SF Compact para todo
// el texto → legibilidad + Dynamic Type; ver docs/PLAN-apple-watch-F1-2.md).
// Ámbar = firma (hora + acción). Verde = "ahora". Blanco = texto editorial.
// Fondo: true black (OLED) — los mismos valores que index.html.

import SwiftUI

enum OT {
    static let amber = Color(red: 0.961, green: 0.620, blue: 0.043)     // #F59E0B
    static let green = Color(red: 0.227, green: 0.667, blue: 0.431)     // #3AAA6E: más claro que el de la app (#15915C) para leer «AHORA» a 9 pt sobre la tarjeta gris
    static let red   = Color(red: 0.902, green: 0.220, blue: 0.235)     // #E6383C
    static let warm  = Color(red: 0.953, green: 0.953, blue: 0.957)     // #F3F3F4 (primario)

    static let secondary = warm.opacity(0.62)   // texto secundario (venue/meta)
    static let faint     = warm.opacity(0.45)    // eyebrows/labels tenues
}
