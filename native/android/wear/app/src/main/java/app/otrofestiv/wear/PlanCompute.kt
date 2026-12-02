// ── PlanCompute.kt — cómputo puro del plan ────────────────────────────────────
// Traducción línea a línea de native/ios/OtrofestivWatch Watch App/PlanCompute.swift.
// Las razones de cada regla están en los comentarios del original; acá solo se
// anota lo que cambia por ser Kotlin. Tiene tests en src/test (PlanComputeTest).

package app.otrofestiv.wear

import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.ceil
import kotlin.math.max
import kotlin.math.min

object PlanCompute {
    // Zona del FESTIVAL: la fija CatalogStore desde timezoneOffset; Bogotá de respaldo.
    val defaultTz: ZoneId = ZoneId.of("America/Bogota")
    @Volatile var tz: ZoneId = defaultTz

    // "-04:00" / "+05:30" → segundos desde GMT. null si no parsea.
    fun offsetSeconds(s: String?): Int? {
        if (s == null || s.length != 6) return null
        val sign = s[0]
        if (sign != '+' && sign != '-') return null
        val h = s.substring(1, 3).toIntOrNull() ?: return null
        val m = s.substring(4, 6).toIntOrNull() ?: return null
        if (s[3] != ':' || h > 14 || m >= 60) return null
        return (if (sign == '-') -1 else 1) * (h * 3600 + m * 60)
    }
    fun setTimeZone(offset: String?): Boolean {
        val secs = offsetSeconds(offset) ?: return false
        tz = ZoneOffset.ofTotalSeconds(secs); return true
    }

    // ── Programa ──────────────────────────────────────────────────────────────
    // 'tiff2026' → 'tiff-2026.json' (espeja loader.js).
    fun catalogFile(festivalId: String): String =
        Regex("([a-zA-Z]+)(\\d+)$").replace(festivalId, "$1-$2") + ".json"
    fun catalogUrl(festivalId: String) = "https://otrofestiv.app/festivals/" + catalogFile(festivalId)

    fun dayKey(at: Instant): String = at.atZone(tz).toLocalDate().toString()

    fun catalogNeedsNetwork(inMemory: String, requested: String, fetched: Instant?,
                            now: Instant, maxAgeSec: Long, force: Boolean): Boolean {
        if (force) return true
        if (requested.isEmpty()) return false
        if (inMemory != requested) return true
        val f = fetched ?: return true
        return now.epochSecond - f.epochSecond >= maxAgeSec
    }

    fun programDays(dayKeys: List<String>, now: Instant): ProgramDays {
        val keys = dayKeys.sorted()
        val today = dayKey(now)
        val tomorrow = dayKey(now.plusSeconds(86_400))
        if (keys.isEmpty()) return ProgramDays(emptyList(), null, tomorrow)
        val first = keys.first(); val last = keys.last()
        val i = keys.indexOf(today)
        val shown = when {
            today > last -> listOf(last)
            i >= 0 -> keys.drop(i).take(2)
            today < first -> keys.take(2)
            else -> keys.filter { it > today }.take(2)
        }
        return ProgramDays(shown, if (today in keys) today else null, tomorrow)
    }

    const val GRACE_MINUTES = 10L
    fun program(items: List<ScheduleItem>, day: String, now: Instant?): List<ScheduleItem> {
        val ofDay = sortedByStart(items.filter { it.dayStr == day })
        if (now == null) return ofDay
        val cutoff = now.minusSeconds(GRACE_MINUTES * 60)
        return ofDay.filter { (startDate(it) ?: Instant.MIN) >= cutoff }
    }

    fun groupedByHour(items: List<ScheduleItem>): List<HourSection> {
        val buckets = LinkedHashMap<String, MutableList<ScheduleItem>>()
        for (it in sortedByStart(items)) {
            val h = it.time?.split(":")?.firstOrNull() ?: continue
            val key = String.format(Locale.ROOT, "%02d:00", h.toIntOrNull() ?: 0)
            buckets.getOrPut(key) { mutableListOf() }.add(it)
        }
        return buckets.map { HourSection(it.key, it.value) }
    }

    fun inPlan(item: ScheduleItem, plan: List<ScheduleItem>): Boolean =
        plan.any { it.title == item.title && it.dayStr == item.dayStr && it.time == item.time }

    // ── Póster ────────────────────────────────────────────────────────────────
    fun posterUrl(path: String?, tmdbSize: String = "w185"): String? {
        if (path.isNullOrEmpty()) return null
        if (path.startsWith("http")) return path
        if (path.startsWith("/assets/")) return "https://otrofestiv.app$path"
        return "https://image.tmdb.org/t/p/$tmdbSize$path"
    }

    val editorialHosts = listOf("cloudfront.net", "supabase.co")
    fun isEditorial(item: ScheduleItem): Boolean = when (item.posterSource) {
        "editorial" -> true
        "tmdb", "custom", "oficial" -> false
        else -> isEditorialHost(item.poster)
    }
    fun isEditorialHost(path: String?): Boolean {
        val host = path?.let { runCatching { java.net.URI(it).host }.getOrNull() } ?: return false
        return editorialHosts.any { host.endsWith(it) }
    }

    fun startDate(item: ScheduleItem): Instant? {
        val d = item.dayStr?.split("-") ?: return null
        val t = item.time?.split(":") ?: return null
        if (d.size != 3 || t.size < 2) return null
        val y = d[0].toIntOrNull(); val mo = d[1].toIntOrNull(); val da = d[2].toIntOrNull()
        val h = t[0].toIntOrNull(); val mi = t[1].take(2).toIntOrNull()
        if (y == null || mo == null || da == null || h == null || mi == null) return null
        return runCatching {
            // Como Calendar en Swift: 24:30 pasa al día siguiente en vez de fallar.
            LocalDateTime.of(y, mo, da, 0, 0).plusHours(h.toLong()).plusMinutes(mi.toLong())
                .atZone(tz).toInstant()
        }.getOrNull()
    }

    fun sortedByStart(items: List<ScheduleItem>): List<ScheduleItem> =
        items.mapNotNull { i -> startDate(i)?.let { it to i } }.sortedBy { it.first }.map { it.second }

    // ── En vivo ───────────────────────────────────────────────────────────────
    fun durationMinutes(item: ScheduleItem): Int? =
        item.duration?.filter { it.isDigit() }?.toIntOrNull()
    fun delay(item: ScheduleItem): Int = max(0, item.delayMin ?: 0)
    fun endDate(item: ScheduleItem): Instant? {
        val s = startDate(item) ?: return null
        return s.plusSeconds(((durationMinutes(item) ?: 120) + delay(item)) * 60L)
    }
    fun waitFraction(item: ScheduleItem): Double {
        if (delay(item) <= 0) return 0.0
        val s = startDate(item) ?: return 0.0
        val e = endDate(item) ?: return 0.0
        val total = (e.epochSecond - s.epochSecond).toDouble()
        if (total <= 0) return 0.0
        return min(1.0, delay(item) * 60.0 / total)
    }
    // Llave del reporte: la MISMA de cloudScreeningKey (src/domain/delays.js).
    fun delayKey(item: ScheduleItem) = "${item.title}|${item.dayStr ?: ""}|${item.time ?: ""}|${item.venue ?: ""}"
    fun applyDelays(items: List<ScheduleItem>, byKey: Map<String, Int>): List<ScheduleItem> =
        if (byKey.isEmpty()) items else items.map { it.copy(delayMin = byKey[delayKey(it)]) }
    fun canMarkDelay(item: ScheduleItem, now: Instant): Boolean {
        val s = startDate(item) ?: return false
        val e = endDate(item) ?: return false
        return now >= s.minusSeconds(15 * 60) && now < e
    }
    fun isLive(item: ScheduleItem, now: Instant): Boolean {
        val s = startDate(item) ?: return false
        val e = endDate(item) ?: return false
        return s <= now && now < e
    }
    fun progress(item: ScheduleItem, now: Instant): Double? {
        if (!isLive(item, now)) return null
        val s = startDate(item)!!; val e = endDate(item)!!
        val total = (e.toEpochMilli() - s.toEpochMilli()).toDouble()
        if (total <= 0) return null
        return min(1.0, max(0.0, (now.toEpochMilli() - s.toEpochMilli()) / total))
    }
    fun minutesLeft(item: ScheduleItem, now: Instant): Int? {
        if (!isLive(item, now)) return null
        val e = endDate(item)!!
        return ceil((e.toEpochMilli() - now.toEpochMilli()) / 60_000.0).toInt()
    }
    fun endTimeLabel(item: ScheduleItem): String? =
        endDate(item)?.atZone(tz)?.let { String.format(Locale.ROOT, "%02d:%02d", it.hour, it.minute) }
    fun current(items: List<ScheduleItem>, now: Instant): ScheduleItem? =
        sortedByStart(items).firstOrNull { isLive(it, now) }
    fun nextUpcoming(items: List<ScheduleItem>, now: Instant): ScheduleItem? {
        val sorted = sortedByStart(items)
        return sorted.firstOrNull { isLive(it, now) } ?: sorted.firstOrNull { (startDate(it) ?: Instant.MIN) >= now }
    }

    // ── Por día ───────────────────────────────────────────────────────────────
    fun groupedByDay(items: List<ScheduleItem>): List<DaySection> {
        val map = LinkedHashMap<String, MutableList<ScheduleItem>>()
        for (i in sortedByStart(items)) {
            val d = i.dayStr ?: continue
            map.getOrPut(d) { mutableListOf() }.add(i)
        }
        return map.map { DaySection(it.key, dayLabel(it.key), it.value) }
    }

    // "2026-07-03" → "VIE 3 JUL" (es) / "FRI JUL 3" (en).
    fun dayLabel(dayStr: String, lang: Lang = Lang.current): String {
        val date = runCatching { LocalDate.parse(dayStr) }.getOrNull() ?: return dayStr
        val en = lang == Lang.EN
        val loc = if (en) Locale.US else Locale.forLanguageTag("es-CO")
        val f = DateTimeFormatter.ofPattern(if (en) "EEE MMM d" else "EEE d MMM", loc)
        return date.format(f).uppercase(loc).replace(".", "")
    }

    fun defaultDayIndex(sections: List<DaySection>, now: Instant): Int {
        val today = now.atZone(tz).toLocalDate()
        val firstDay = { s: DaySection -> s.items.firstOrNull()?.let(::startDate)?.atZone(tz)?.toLocalDate() }
        sections.indexOfFirst { firstDay(it) == today }.let { if (it >= 0) return it }
        sections.indexOfFirst { firstDay(it)?.let { d -> !d.isBefore(today) } == true }.let { if (it >= 0) return it }
        return max(0, sections.size - 1)
    }
}
