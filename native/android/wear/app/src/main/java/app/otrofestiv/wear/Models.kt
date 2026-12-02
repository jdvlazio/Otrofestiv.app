// ── Models.kt — el plan y el catálogo en el reloj ─────────────────────────────
// Espejo de PlanModels.swift. ScheduleItem sirve para saved_agenda (Mi Plan) y
// para festivals/*.json (Programa): lo que falta en uno es opcional.

package app.otrofestiv.wear

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

@Serializable
data class UserFestivalRow(
    @SerialName("festival_id") val festivalId: String,
    @SerialName("saved_agenda") val savedAgenda: SavedAgenda? = null,
)

@Serializable
data class SavedAgenda(val schedule: List<ScheduleItem> = emptyList())

@Serializable
data class ScheduleItem(
    val title: String,
    val day: String? = null,
    val date: String? = null,
    val time: String? = null,
    val venue: String? = null,
    val type: String? = null,
    val duration: String? = null,
    val poster: String? = null,
    val sala: String? = null,
    val section: String? = null,
    val posterSource: String? = null,
    // Minutos que empezó tarde: no viene en saved_agenda, lo pone PlanStore desde
    // screening_reports (el mismo reporte del teléfono).
    @Transient val delayMin: Int? = null,
) {
    val dayStr: String? get() = day ?: date
    val id: String get() = (dayStr ?: "") + (time ?: "") + title
}

@Serializable
data class Catalog(
    val timezoneOffset: String? = null,
    val dayKeys: List<String> = emptyList(),
    val dayShort: Map<String, String>? = null,
    @SerialName("dayShort_en") val dayShortEn: Map<String, String>? = null,
    val films: List<ScheduleItem> = emptyList(),
) {
    fun shortDay(key: String): String =
        (if (Lang.current == Lang.EN) dayShortEn?.get(key) else dayShort?.get(key)) ?: PlanCompute.dayLabel(key)
}

data class HourSection(val id: String, val items: List<ScheduleItem>)

data class ProgramDays(val days: List<String>, val todayKey: String?, val tomorrowKey: String)

data class DaySection(val id: String, val label: String, val items: List<ScheduleItem>)
