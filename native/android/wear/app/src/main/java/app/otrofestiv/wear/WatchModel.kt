// ── WatchModel.kt — estado del reloj: sesión, Mi Plan y Programa ──────────────
// Junta lo que en el Apple Watch son WatchAuthManager + PlanStore + CatalogStore.
// Mismas reglas: festival que empuja el teléfono (si no, la fila más reciente),
// retrasos desde screening_reports, catálogo con caché de 6 h y ETag, y la zona
// horaria del festival recordada por festival.

package app.otrofestiv.wear

import android.app.Application
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import okhttp3.Request
import java.io.File
import java.time.Instant

sealed interface AuthStatus {
    data object Checking : AuthStatus
    data object WaitingForPhone : AuthStatus
    data object Authenticated : AuthStatus
    data class Failed(val reason: String) : AuthStatus
}

sealed interface LoadState {
    data object Idle : LoadState
    data object Loading : LoadState
    data object Loaded : LoadState
    data object Empty : LoadState
    data class Error(val msg: String) : LoadState
}

class WatchModel(app: Application) : AndroidViewModel(app) {
    private val prefs = app.getSharedPreferences("otf.watch", Context.MODE_PRIVATE)
    val sb = Supabase(app)
    private val link = PhoneLink(app)

    var auth by mutableStateOf<AuthStatus>(AuthStatus.Checking); private set
    var activeFestival by mutableStateOf(prefs.getString(KEY_FEST, null)); private set

    // Mi Plan
    var planState by mutableStateOf<LoadState>(LoadState.Idle); private set
    var festival by mutableStateOf(""); private set
    var sections by mutableStateOf<List<DaySection>>(emptyList()); private set
    var defaultDay by mutableIntStateOf(0); private set

    // Programa
    var catalogState by mutableStateOf<LoadState>(LoadState.Idle); private set
    private var catalogFestival = ""
    private var catalog: Catalog? = null
    var catalogFetchedAt by mutableStateOf<Instant?>(null); private set
    fun catalogFor(fid: String): Catalog? = if (fid.isNotEmpty() && catalogFestival == fid) catalog else null

    companion object {
        const val KEY_FEST = "activeFestival"
        const val MAX_AGE_SEC = 6 * 3600L
    }

    init {
        link.onActiveFestival = { fid ->
            viewModelScope.launch {
                setActiveFestival(fid)
                // El teléfono acaba de abrir la app: es el momento de pedir el pase.
                if (auth is AuthStatus.Failed) requestHandoff(quiet = true)
            }
        }
        link.onPlanChanged = {
            viewModelScope.launch { if (planState == LoadState.Loaded) loadPlan(silent = true) }
        }
        link.start()
        viewModelScope.launch { bootstrap() }
    }

    override fun onCleared() { link.stop() }

    // ── Demo (SOLO versión de prueba) ─────────────────────────────────────────
    // El emulador no tiene teléfono emparejado: sin esto no pasa de «Abrí
    // Otrofestiv». Arma un plan con funciones reales del catálogo publicado: de
    // hoy (incluida la que está en curso, si hay) y de mañana. No toca la nube.
    //   adb shell am start -n app.otrofestiv.mobile/app.otrofestiv.wear.MainActivity --es demo bogoshorts2026
    private var demo = false
    fun startDemo(fid: String) {
        if (!BuildConfig.DEBUG || demo) return
        demo = true
        saveFestival(fid)
        auth = AuthStatus.Authenticated
        viewModelScope.launch {
            planState = LoadState.Loading
            loadCatalog(fid, force = true)
            val c = catalogFor(fid) ?: run { planState = LoadState.Error("sin catálogo"); return@launch }
            val now = Instant.now()
            val today = PlanCompute.dayKey(now)
            val todays = PlanCompute.sortedByStart(c.films.filter { it.dayStr == today })
            val live = todays.firstOrNull { PlanCompute.isLive(it, now) }
            // Las que traen afiche primero, para ver pósters (el JSON trae pocos).
            val withPoster = c.films.filter { !it.poster.isNullOrEmpty() && it.dayStr != null && it.dayStr!! >= today }.take(3)
            val picks = (listOfNotNull(live) + withPoster + todays.filter { it != live }.filterIndexed { i, _ -> i % 4 == 0 }.take(4) +
                PlanCompute.sortedByStart(c.films.filter { it.dayStr != null && it.dayStr!! > today }).filterIndexed { i, _ -> i % 5 == 0 }.take(4))
                .distinctBy { it.id }
            festival = fid
            sections = PlanCompute.groupedByDay(picks)
            defaultDay = PlanCompute.defaultDayIndex(sections, now)
            planState = if (sections.isEmpty()) LoadState.Empty else LoadState.Loaded
        }
    }

    // ── Sesión ────────────────────────────────────────────────────────────────
    private suspend fun bootstrap() {
        delay(300)          // deja que MainActivity pida el demo antes del handoff
        if (demo) return
        link.readActiveFestival()?.takeIf { it.isNotEmpty() }?.let { saveFestival(it) }
        if (sb.hasSession) { auth = AuthStatus.Authenticated; afterAuth(); return }
        requestHandoff()
    }

    fun retryHandoff() { viewModelScope.launch { requestHandoff() } }

    // quiet: reintento automático; la pantalla no parpadea a «esperando».
    private var handoffBusy = false
    private suspend fun requestHandoff(quiet: Boolean = false) {
        if (handoffBusy) return
        handoffBusy = true
        if (!quiet) auth = AuthStatus.WaitingForPhone
        try {
            sb.verify(link.requestAuth())
            auth = AuthStatus.Authenticated
            afterAuth()
        } catch (e: Exception) {
            auth = AuthStatus.Failed(e.message ?: "error")
            scheduleAutoRetry()
        } finally {
            handoffBusy = false
        }
    }

    // Sin sesión, el reloj sigue intentando mientras está en primer plano: basta
    // con abrir Otrofestiv en el teléfono y se conecta solo (rechazo de Play, dic 2026).
    private var autoRetry: Job? = null
    var foreground = true
    private fun scheduleAutoRetry() {
        if (autoRetry?.isActive == true) return
        autoRetry = viewModelScope.launch {
            delay(8_000)
            if (foreground && auth is AuthStatus.Failed) requestHandoff(quiet = true)
        }
    }

    private fun afterAuth() {
        activeFestival?.let { applyRememberedTimeZone(it); viewModelScope.launch { loadCatalog(it) } }
        if (planState == LoadState.Idle) viewModelScope.launch { loadPlan() }
    }

    private fun saveFestival(fid: String) {
        prefs.edit().putString(KEY_FEST, fid).apply()
        activeFestival = fid
    }

    private suspend fun setActiveFestival(fid: String) {
        val changed = fid != activeFestival
        saveFestival(fid)
        if (auth != AuthStatus.Authenticated) return
        applyRememberedTimeZone(fid)
        viewModelScope.launch { loadCatalog(fid) }
        if (changed || fid != festival) loadPlan()
    }

    fun onPause() { foreground = false }

    // Al volver al primer plano: el plan en silencio y el catálogo si envejeció.
    fun onResume() {
        if (demo) return
        foreground = true
        if (auth is AuthStatus.Failed) { viewModelScope.launch { requestHandoff(quiet = true) }; return }
        if (auth != AuthStatus.Authenticated || planState != LoadState.Loaded) return
        viewModelScope.launch { loadPlan(silent = true) }
        viewModelScope.launch { refreshCatalogIfStale() }
    }

    // ── Mi Plan ───────────────────────────────────────────────────────────────
    suspend fun loadPlan(silent: Boolean = false) {
        if (!silent || planState != LoadState.Loaded) planState = LoadState.Loading
        try {
            val fid = activeFestival
            val url = sb.rest("user_festival_state") {
                addQueryParameter("select", "festival_id,saved_agenda")
                if (!fid.isNullOrEmpty()) addQueryParameter("festival_id", "eq.$fid")
                addQueryParameter("order", "updated_at.desc")
                addQueryParameter("limit", "1")
            }
            val rows = Supabase.json.decodeFromString(ListSerializer(UserFestivalRow.serializer()), sb.get(url))
            val row = rows.firstOrNull()
            val schedule = row?.savedAgenda?.schedule.orEmpty()
            if (row == null || schedule.isEmpty()) { sections = emptyList(); planState = LoadState.Empty; return }
            festival = row.festivalId
            val delays = myDelays(row.festivalId)
            sections = PlanCompute.groupedByDay(PlanCompute.applyDelays(schedule, delays))
            defaultDay = PlanCompute.defaultDayIndex(sections, Instant.now())
            planState = LoadState.Loaded
        } catch (e: Exception) {
            if (!sb.hasSession) { auth = AuthStatus.Checking; requestHandoff(); return }
            if (!silent) planState = LoadState.Error(e.message ?: "error")
        }
    }

    // La función abierta en la ficha (copia de cuando se tocó; la ficha busca la viva).
    var selected by mutableStateOf<ScheduleItem?>(null)

    fun item(id: String): ScheduleItem? = sections.asSequence().flatMap { it.items }.firstOrNull { it.id == id }
    val planItems: List<ScheduleItem> get() = sections.flatMap { it.items }

    private suspend fun myDelays(fest: String): Map<String, Int> = runCatching {
        val uid = sb.userId ?: return emptyMap()
        val url = sb.rest("screening_reports") {
            addQueryParameter("select", "screening_key,delay_min")
            addQueryParameter("festival_id", "eq.$fest")
            addQueryParameter("reporter_id", "eq.$uid")
        }
        val arr = Supabase.json.parseToJsonElement(sb.get(url)) as kotlinx.serialization.json.JsonArray
        arr.mapNotNull {
            val o = it as kotlinx.serialization.json.JsonObject
            val k = (o["screening_key"] as? kotlinx.serialization.json.JsonPrimitive)?.content
            val m = (o["delay_min"] as? kotlinx.serialization.json.JsonPrimitive)?.content?.toIntOrNull()
            if (k != null && m != null && m > 0) k to m else null
        }.toMap()
    }.getOrDefault(emptyMap())

    // ── Marcar el retraso (como el Apple Watch: al instante en pantalla; a la
    // nube y al teléfono 1,2 s después del último toque) ─────────────────────
    private val delayJobs = mutableMapOf<String, Job>()
    fun setDelay(item: ScheduleItem, minutes: Int) {
        val mins = minutes.coerceIn(0, 240)
        val key = PlanCompute.delayKey(item)
        sections = sections.map { sec ->
            sec.copy(items = sec.items.map { i ->
                if (PlanCompute.delayKey(i) == key) i.copy(delayMin = if (mins > 0) mins else null) else i
            })
        }
        if (demo) return
        val fest = festival
        delayJobs[key]?.cancel()
        delayJobs[key] = viewModelScope.launch {
            delay(1_200)
            saveDelay(fest, key, mins)
            link.sendDelay(fest, key, item.title, item.dayStr ?: "", item.time ?: "", mins)
            delayJobs.remove(key)
        }
    }

    private suspend fun saveDelay(fest: String, key: String, minutes: Int) = runCatching {
        if (minutes > 0) {
            val url = sb.rest("screening_reports") {
                addQueryParameter("on_conflict", "festival_id,screening_key,reporter_id")
            }
            sb.upsert(url, buildJsonObject {
                put("festival_id", fest); put("screening_key", key); put("delay_min", minutes)
            }.toString())
        } else {
            sb.delete(sb.rest("screening_reports") {
                addQueryParameter("festival_id", "eq.$fest")
                addQueryParameter("screening_key", "eq.$key")
            })
        }
    }

    // ── Programa (catálogo) ───────────────────────────────────────────────────
    private fun applyRememberedTimeZone(fid: String) {
        if (!PlanCompute.setTimeZone(prefs.getString("tz.$fid", null))) PlanCompute.tz = PlanCompute.defaultTz
    }

    private fun cacheFile(fid: String) = File(getApplication<Application>().filesDir, "catalog-$fid.json")

    suspend fun loadCatalog(fid: String, force: Boolean = false) {
        if (fid.isEmpty()) return
        if (catalogFestival != fid) { catalog = null; catalogFestival = ""; catalogFetchedAt = null; catalogState = LoadState.Loading }
        val fetched = prefs.getLong("catalog.fetchedAt.$fid", 0).takeIf { it > 0 }?.let(Instant::ofEpochSecond)
        // 1. Caché en disco de ESTE festival
        if (catalogFor(fid) == null) {
            withContext(Dispatchers.IO) { runCatching { cacheFile(fid).readText() }.getOrNull() }
                ?.let { runCatching { Supabase.json.decodeFromString(Catalog.serializer(), it) }.getOrNull() }
                ?.let { applyCatalog(it, fid, fetched) }
        }
        // 2. ¿Hace falta la red?
        val inMemory = if (catalogFor(fid) != null) catalogFestival else ""
        if (!PlanCompute.catalogNeedsNetwork(inMemory, fid, fetched, Instant.now(), MAX_AGE_SEC, force)) return
        if (catalogFor(fid) == null) catalogState = LoadState.Loading
        // 3. GET condicional
        try {
            val req = Request.Builder().url(PlanCompute.catalogUrl(fid)).apply {
                prefs.getString("catalog.etag.$fid", null)?.let { header("If-None-Match", it) }
            }.build()
            val (code, body, etag) = withContext(Dispatchers.IO) {
                sb.http.newCall(req).execute().use { Triple(it.code, it.body?.string(), it.header("ETag")) }
            }
            val nowSec = Instant.now().epochSecond
            if (code == 304 && catalogFor(fid) != null) {
                prefs.edit().putLong("catalog.fetchedAt.$fid", nowSec).apply()
                catalogFetchedAt = Instant.ofEpochSecond(nowSec); catalogState = LoadState.Loaded; return
            }
            if (code != 200 || body == null) throw HttpError(code, "")
            val c = Supabase.json.decodeFromString(Catalog.serializer(), body)
            withContext(Dispatchers.IO) { runCatching { cacheFile(fid).writeText(body) } }
            prefs.edit().apply {
                etag?.let { putString("catalog.etag.$fid", it) }
                putLong("catalog.fetchedAt.$fid", nowSec)
            }.apply()
            applyCatalog(c, fid, Instant.ofEpochSecond(nowSec))
        } catch (e: Exception) {
            if (catalogFor(fid) == null) catalogState = LoadState.Error(e.message ?: "error")
        }
    }

    private suspend fun refreshCatalogIfStale() {
        val fid = catalogFestival.ifEmpty { activeFestival ?: return }
        val fetched = prefs.getLong("catalog.fetchedAt.$fid", 0)
        val now = Instant.now()
        val stale = fetched == 0L || now.epochSecond - fetched >= MAX_AGE_SEC ||
            PlanCompute.dayKey(Instant.ofEpochSecond(fetched)) != PlanCompute.dayKey(now)
        if (stale) loadCatalog(fid, force = true)
    }

    private suspend fun applyCatalog(c: Catalog, fid: String, at: Instant?) {
        catalog = c; catalogFestival = fid; catalogFetchedAt = at; catalogState = LoadState.Loaded
        val before = PlanCompute.tz
        if (PlanCompute.setTimeZone(c.timezoneOffset)) {
            prefs.edit().putString("tz.$fid", c.timezoneOffset).apply()
            // Otra zona → el plan se recalcula en silencio.
            if (PlanCompute.tz != before && planState == LoadState.Loaded) loadPlan(silent = true)
        }
    }
}
