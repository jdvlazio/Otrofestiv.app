// ── PlanComputeTest.kt — los mismos casos del Apple Watch, en Kotlin ──────────
// Traducción de native/ios/tests/watch/PlanComputeTests.swift. Si un caso pasa
// allá y falla acá, la traducción está mal. Correr: ./gradlew :app:testDebugUnitTest

package app.otrofestiv.wear

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import java.time.Instant
import java.time.ZoneOffset
import java.util.Locale

class PlanComputeTest {
    private fun item(title: String, day: String?, time: String?, venue: String? = null,
                     duration: String? = null, poster: String? = null, src: String? = null) =
        ScheduleItem(title = title, day = day, time = time, venue = venue, duration = duration,
            poster = poster, posterSource = src)

    @Before fun setUp() { Locale.setDefault(Locale.forLanguageTag("es-CO")); PlanCompute.tz = PlanCompute.defaultTz }
    @After fun tearDown() { PlanCompute.tz = PlanCompute.defaultTz }

    private val bp = item("Bedford Park", "2026-09-12", "14:30", duration = "121 min")
    private val bpStart get() = PlanCompute.startDate(bp)!!

    @Test fun startDateEnBogota() {
        val z = PlanCompute.startDate(item("X", "2026-07-04", "10:00"))!!.atZone(PlanCompute.tz)
        assertEquals(listOf(2026, 7, 4, 10, 0), listOf(z.year, z.monthValue, z.dayOfMonth, z.hour, z.minute))
        assertNull(PlanCompute.startDate(item("X", "2026-07-04", null)))
    }

    @Test fun duracion() {
        assertEquals(124, PlanCompute.durationMinutes(item("X", null, null, duration = "124 min")))
        assertNull(PlanCompute.durationMinutes(item("X", null, null)))
    }

    @Test fun progresoEnVivo() {
        val t = bpStart.plusSeconds(98 * 60)
        assertEquals(23, PlanCompute.minutesLeft(bp, t))
        assertEquals(98.0 / 121.0, PlanCompute.progress(bp, t)!!, 0.001)
        assertEquals("16:31", PlanCompute.endTimeLabel(bp))
        assertEquals(1, PlanCompute.minutesLeft(bp, bpStart.plusSeconds(120 * 60 + 20)))
        assertEquals(121, PlanCompute.minutesLeft(bp, bpStart))
        assertEquals(0.0, PlanCompute.progress(bp, bpStart)!!, 0.0)
        assertNull(PlanCompute.minutesLeft(bp, bpStart.minusSeconds(60)))
        assertNull(PlanCompute.progress(bp, bpStart.plusSeconds(121 * 60)))
    }

    @Test fun retrasoCorreElFin() {
        val l = bp.copy(delayMin = 30)
        assertEquals("17:01", PlanCompute.endTimeLabel(l))
        assertEquals(33, PlanCompute.minutesLeft(l, bpStart.plusSeconds(118 * 60)))
        assertTrue(PlanCompute.isLive(l, bpStart.plusSeconds(125 * 60)))
        assertEquals(30.0 / 151.0, PlanCompute.waitFraction(l), 0.001)
        assertEquals(0.0, PlanCompute.waitFraction(bp), 0.0)
    }

    @Test fun llaveDelRetrasoIgualALaWeb() {
        val v = bp.copy(venue = "TIFF Lightbox")
        assertEquals("Bedford Park|2026-09-12|14:30|TIFF Lightbox", PlanCompute.delayKey(v))
        assertEquals(30, PlanCompute.applyDelays(listOf(v), mapOf(PlanCompute.delayKey(v) to 30)).first().delayMin)
        val s0 = PlanCompute.startDate(v)!!
        assertFalse(PlanCompute.canMarkDelay(v, s0.minusSeconds(16 * 60)))
        assertTrue(PlanCompute.canMarkDelay(v, s0.minusSeconds(15 * 60)))
        assertFalse(PlanCompute.canMarkDelay(v, s0.plusSeconds(121 * 60)))
        assertTrue(PlanCompute.canMarkDelay(v.copy(delayMin = 30), s0.plusSeconds(140 * 60)))
    }

    @Test fun enCursoYProxima() {
        val later = item("I Play Rocky", "2026-09-12", "18:00", duration = "90 min")
        val t = bpStart.plusSeconds(98 * 60)
        assertEquals("Bedford Park", PlanCompute.current(listOf(later, bp), t)?.title)
        assertNull(PlanCompute.current(listOf(later, bp), bpStart.plusSeconds(125 * 60)))
        assertEquals("Bedford Park", PlanCompute.nextUpcoming(listOf(later, bp), t)?.title)
    }

    @Test fun zonaDelFestival() {
        assertEquals(-4 * 3600, PlanCompute.offsetSeconds("-04:00"))
        assertEquals(5 * 3600 + 1800, PlanCompute.offsetSeconds("+05:30"))
        assertNull(PlanCompute.offsetSeconds("Toronto")); assertNull(PlanCompute.offsetSeconds("-4:00"))
        assertTrue(PlanCompute.setTimeZone("-04:00"))
        val tor = item("Bedford Park", "2026-09-12", "14:30", duration = "61 min")
        val t1531 = Instant.parse("2026-09-12T19:31:00Z")
        assertFalse(PlanCompute.isLive(tor, t1531))
        assertFalse(PlanCompute.setTimeZone("??"))
        assertEquals(ZoneOffset.ofHours(-4), PlanCompute.tz)
        PlanCompute.tz = PlanCompute.defaultTz
        assertTrue(PlanCompute.isLive(tor, t1531))
    }

    @Test fun programa() {
        assertEquals("tiff-2026.json", PlanCompute.catalogFile("tiff2026"))
        assertEquals("ficci-65.json", PlanCompute.catalogFile("ficci65"))
        val keys = listOf("2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13")
        val sat = PlanCompute.startDate(item("X", "2026-09-12", "16:08"))!!
        val pd = PlanCompute.programDays(keys, sat)
        assertEquals(listOf("2026-09-12", "2026-09-13"), pd.days)
        assertEquals("2026-09-12", pd.todayKey); assertEquals("2026-09-13", pd.tomorrowKey)
        val at = { d: String -> PlanCompute.startDate(item("X", d, "10:00"))!! }
        assertEquals(listOf("2026-09-13"), PlanCompute.programDays(keys, at("2026-09-13")).days)
        val antes = PlanCompute.programDays(keys, at("2026-09-08"))
        assertEquals(listOf("2026-09-10", "2026-09-11"), antes.days); assertNull(antes.todayKey)
        assertTrue(antes.days.first() != antes.tomorrowKey)
        val vispera = PlanCompute.programDays(keys, at("2026-09-09"))
        assertEquals(vispera.tomorrowKey, vispera.days.first())
        val after = PlanCompute.programDays(keys, at("2026-09-21"))
        assertEquals(listOf("2026-09-13"), after.days); assertNull(after.todayKey)
        assertTrue(PlanCompute.programDays(emptyList(), sat).days.isEmpty())
        assertEquals(pd, PlanCompute.programDays(keys.reversed(), sat))

        val cat = listOf(item("A", "2026-09-12", "11:30", duration = "90 min"), item("B", "2026-09-12", "16:00"),
            item("C", "2026-09-12", "16:15"), item("D", "2026-09-12", "17:15"), item("E", "2026-09-13", "08:15"))
        assertEquals(listOf("B", "C", "D"), PlanCompute.program(cat, "2026-09-12", sat).map { it.title })
        assertEquals(listOf("C", "D"), PlanCompute.program(cat, "2026-09-12", sat.plusSeconds(180)).map { it.title })
        assertEquals(listOf("E"), PlanCompute.program(cat, "2026-09-13", null).map { it.title })
        val hours = PlanCompute.groupedByHour(PlanCompute.program(cat, "2026-09-12", null))
        assertEquals(listOf("11:00", "16:00", "17:00"), hours.map { it.id })
        assertEquals(listOf("B", "C"), hours[1].items.map { it.title })
        val plan = listOf(item("C", "2026-09-12", "16:15"), item("D", "2026-09-13", "17:15"))
        assertTrue(PlanCompute.inPlan(cat[2], plan)); assertFalse(PlanCompute.inPlan(cat[3], plan))
        assertEquals("2026-09-12", PlanCompute.dayKey(sat))
    }

    @Test fun catalogoDecodifica() {
        val c = Supabase.json.decodeFromString(Catalog.serializer(),
            """{"timezoneOffset":"-04:00","dayKeys":["2026-09-12"],"dayShort":{"2026-09-12":"SÁB 12"},"dayShort_en":{"2026-09-12":"SAT 12"},"films":[{"title":"X","day":"2026-09-12","time":"10:00","extra":1}]}""")
        assertEquals("SAT 12", c.dayShortEn?.get("2026-09-12"))
        assertEquals("SÁB 12", c.shortDay("2026-09-12"))
        assertEquals(1, c.films.size)
        val sin = Supabase.json.decodeFromString(Catalog.serializer(), """{"dayKeys":["2026-09-12"],"films":[]}""")
        assertEquals(PlanCompute.dayLabel("2026-09-12"), sin.shortDay("2026-09-12"))
        assertNull(sin.timezoneOffset)
    }

    // El defecto del 22 sep 2026: Mi Plan en FICMA y Programa pintando Jardín.
    @Test fun catalogoDeEsteFestival() {
        val now = Instant.now(); val h1 = now.minusSeconds(3600); val d1 = now.minusSeconds(86_400)
        val six = 6 * 3600L
        assertTrue(PlanCompute.catalogNeedsNetwork("jardin2026", "ficma2026", h1, now, six, false))
        assertFalse(PlanCompute.catalogNeedsNetwork("ficma2026", "ficma2026", h1, now, six, false))
        assertTrue(PlanCompute.catalogNeedsNetwork("ficma2026", "ficma2026", d1, now, six, false))
        assertTrue(PlanCompute.catalogNeedsNetwork("ficma2026", "ficma2026", null, now, six, false))
        assertTrue(PlanCompute.catalogNeedsNetwork("", "ficma2026", h1, now, six, false))
        assertTrue(PlanCompute.catalogNeedsNetwork("ficma2026", "ficma2026", h1, now, six, true))
        assertFalse(PlanCompute.catalogNeedsNetwork("jardin2026", "", h1, now, six, false))
        assertTrue(PlanCompute.catalogNeedsNetwork("ficma2026", "ficma2026", now.minusSeconds(six), now, six, false))
    }

    @Test fun porDia() {
        val s = PlanCompute.groupedByDay(listOf(item("A", "2026-07-05", "10:00"),
            item("B", "2026-07-04", "18:00"), item("C", "2026-07-04", "10:00")))
        assertEquals(listOf("2026-07-04", "2026-07-05"), s.map { it.id })
        assertEquals(listOf("C", "B"), s[0].items.map { it.title })
        assertEquals("JUE 13 AGO", PlanCompute.dayLabel("2026-08-13", Lang.ES))
        assertEquals("THU AUG 13", PlanCompute.dayLabel("2026-08-13", Lang.EN))
        val at = { d: String -> PlanCompute.startDate(item("_", d, "08:00"))!! }
        val s2 = PlanCompute.groupedByDay(listOf(item("A", "2026-07-04", "10:00"), item("B", "2026-07-05", "10:00")))
        assertEquals(1, PlanCompute.defaultDayIndex(s2, at("2026-07-05")))
        assertEquals(0, PlanCompute.defaultDayIndex(s2, at("2026-07-01")))
        assertEquals(1, PlanCompute.defaultDayIndex(s2, at("2026-07-10")))
    }

    @Test fun editorialLoDecidePosterSource() {
        assertTrue(PlanCompute.isEditorial(item("X", null, null, poster = "/assets/jardin-2026/volver.jpg", src = "editorial")))
        assertFalse(PlanCompute.isEditorial(item("X", null, null, poster = "https://d1.cloudfront.net/x.jpg", src = "tmdb")))
        assertFalse(PlanCompute.isEditorial(item("X", null, null, poster = "/assets/f/h.jpg", src = "oficial")))
        assertTrue(PlanCompute.isEditorial(item("X", null, null, poster = "https://xyz.supabase.co/x.jpg")))
        assertFalse(PlanCompute.isEditorial(item("X", null, null, poster = "/assets/f/h.jpg")))
        assertFalse(PlanCompute.isEditorial(item("X", null, null)))
        assertFalse(PlanCompute.isEditorial(item("X", null, null, poster = "/assets/f/h.jpg", src = "inventada")))
    }

    @Test fun urlDelPoster() {
        assertEquals("https://x.com/a.jpg", PlanCompute.posterUrl("https://x.com/a.jpg"))
        assertEquals("https://otrofestiv.app/assets/f/h.jpg", PlanCompute.posterUrl("/assets/f/h.jpg"))
        assertEquals("https://image.tmdb.org/t/p/w185/abc.jpg", PlanCompute.posterUrl("/abc.jpg"))
        assertEquals("https://image.tmdb.org/t/p/w342/abc.jpg", PlanCompute.posterUrl("/abc.jpg", "w342"))
        assertNull(PlanCompute.posterUrl(null)); assertNull(PlanCompute.posterUrl(""))
    }
}
