// ── Screens.kt — las pantallas del reloj ──────────────────────────────────────
// Espejo de ContentView / ProgramView / FilmDetail / WatchViews del Apple Watch:
// mismo contenido, mismo orden y mismos colores, con los componentes de Wear OS.
// Mi Plan y Programa se pasan de día deslizando de lado (HorizontalPager).

package app.otrofestiv.wear

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.wear.compose.foundation.ExperimentalWearFoundationApi
import androidx.wear.compose.foundation.lazy.ScalingLazyColumn
import androidx.wear.compose.foundation.lazy.ScalingLazyListScope
import androidx.wear.compose.foundation.lazy.items
import androidx.wear.compose.foundation.lazy.rememberScalingLazyListState
import androidx.wear.compose.foundation.rememberActiveFocusRequester
import androidx.wear.compose.foundation.rotary.RotaryScrollableDefaults
import androidx.wear.compose.foundation.rotary.rotaryScrollable
import androidx.wear.compose.material.Button
import androidx.wear.compose.material.ButtonDefaults
import androidx.wear.compose.material.CircularProgressIndicator
import androidx.wear.compose.material.PositionIndicator
import androidx.wear.compose.material.Scaffold
import androidx.wear.compose.material.Text
import coil.compose.AsyncImage
import kotlinx.coroutines.delay
import java.time.Instant

// ── Reloj de pantalla: avanza solo cada minuto (TimelineView(.everyMinute)) ───
@Composable
fun rememberNow(): Instant {
    var now by remember { mutableStateOf(Instant.now()) }
    LaunchedEffect(Unit) {
        while (true) {
            delay(60_000 - System.currentTimeMillis() % 60_000)
            now = Instant.now()
        }
    }
    return now
}

// ── Pantalla redonda, letra grande y barra de desplazamiento ──────────────────
// Google rechazó la 1.0.2 (17 dic 2026) por WO-V8 (sin barra) y WO-V1 (letra grande
// cortada). Por eso TODO lo que se desliza pasa por Lista o por Centrada: las dos
// traen la barra y los márgenes. No usar ScalingLazyColumn ni verticalScroll sueltos.

// Margen lateral proporcional: en pantalla redonda el borde se come las esquinas.
@Composable
private fun margen(): Dp = (LocalConfiguration.current.screenWidthDp * 0.08f).dp

// Con letra agrandada en el sistema el texto crece hacia abajo en vez de recortarse.
@Composable
private fun lineas(normal: Int): Int =
    if (LocalConfiguration.current.fontScale > 1f) Int.MAX_VALUE else normal

@Composable
private fun Lista(content: ScalingLazyListScope.() -> Unit) {
    val state = rememberScalingLazyListState()
    val alto = LocalConfiguration.current.screenHeightDp
    Scaffold(Modifier.background(Color.Black),
        positionIndicator = { PositionIndicator(scalingLazyListState = state) }) {
        ScalingLazyColumn(Modifier.fillMaxSize(), state = state,
            contentPadding = PaddingValues(horizontal = margen(), vertical = (alto * 0.12f).dp), content = content)
    }
}

// Mensajes: centrados si caben; si la letra es grande, se deslizan.
@OptIn(ExperimentalWearFoundationApi::class)
@Composable
private fun Centrada(gap: Dp, content: @Composable ColumnScope.() -> Unit) {
    val state = rememberScrollState()
    val c = LocalConfiguration.current
    Scaffold(positionIndicator = { PositionIndicator(scrollState = state) }) {
        Column(Modifier.fillMaxSize()
            .rotaryScrollable(RotaryScrollableDefaults.behavior(state), rememberActiveFocusRequester())
            .verticalScroll(state)
            .padding(horizontal = (c.screenWidthDp * 0.1f).dp, vertical = (c.screenHeightDp * 0.12f).dp),
            verticalArrangement = Arrangement.spacedBy(gap, Alignment.CenterVertically),
            horizontalAlignment = Alignment.CenterHorizontally, content = content)
    }
}

// ── Raíz: estado de la sesión ─────────────────────────────────────────────────
@Composable
fun RootScreen(m: WatchModel, openProgram: () -> Unit, openDetail: (ScheduleItem) -> Unit) {
    when (val a = m.auth) {
        AuthStatus.Checking -> StatusScreen(L.opening)
        AuthStatus.WaitingForPhone -> StatusScreen(L.connectingPhone)
        is AuthStatus.Failed -> FailScreen(a.reason) { m.retryHandoff() }
        AuthStatus.Authenticated -> MiPlan(m, openProgram, openDetail)
    }
}

// ── Mi Plan, paginado por día ─────────────────────────────────────────────────
@Composable
private fun MiPlan(m: WatchModel, openProgram: () -> Unit, openDetail: (ScheduleItem) -> Unit) {
    when (val s = m.planState) {
        LoadState.Idle, LoadState.Loading -> Spinner()
        is LoadState.Error -> MessageView(L.loadFailed, s.msg)
        LoadState.Empty -> MessageView(L.noPlanTitle, L.noPlanDetail)
        LoadState.Loaded -> {
            if (m.sections.isEmpty()) { MessageView(L.noPlanTitle, L.noPlanDetail); return }
            val pager = rememberPagerState(initialPage = m.defaultDay.coerceAtMost(m.sections.size - 1)) { m.sections.size }
            LaunchedEffect(m.defaultDay) { pager.scrollToPage(m.defaultDay.coerceIn(0, m.sections.size - 1)) }
            val now = rememberNow()
            Box(Modifier.fillMaxSize().background(Color.Black)) {
                HorizontalPager(state = pager) { page ->
                    val section = m.sections[page]
                    Lista {
                        item { Title(L.miPlan) }
                        item {
                            // Programa: un botón arriba, como el de la barra en el Apple Watch.
                            // Se toca en 48 dp de alto aunque la pastilla se vea más baja (WO-V2).
                            Box(Modifier.clip(RoundedCornerShape(50)).clickable(onClick = openProgram).heightIn(min = 48.dp),
                                contentAlignment = Alignment.Center) {
                                Text(L.program, color = OT.amber, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.clip(RoundedCornerShape(50)).background(OT.card)
                                        .padding(horizontal = 14.dp, vertical = 6.dp))
                            }
                        }
                        item { Eyebrow(section.label) }
                        items(section.items, key = { it.id }) { item ->
                            if (PlanCompute.isLive(item, now)) LiveRow(item, now) { openDetail(item) }
                            else PlanRow(item) { openDetail(item) }
                        }
                    }
                }
                PageDots(pager.currentPage, m.sections.size, Modifier.align(Alignment.BottomCenter))
            }
        }
    }
}

// La fila EN CURSO: póster más grande, barra y «Termina en N min».
@Composable
private fun LiveRow(item: ScheduleItem, now: Instant, onClick: () -> Unit) {
    RowCard(onClick, item.title) {
        PosterThumb(item, 46.dp)
        Column(Modifier.padding(start = 9.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(L.now, color = OT.green, fontSize = 12.sp, fontWeight = FontWeight.Bold)
            Text(item.title, color = OT.warm, fontSize = 15.sp, fontWeight = FontWeight.SemiBold,
                maxLines = lineas(3), overflow = TextOverflow.Ellipsis)
            item.venue?.let { Text(it, color = OT.secondary, fontSize = 12.sp, maxLines = lineas(2), overflow = TextOverflow.Ellipsis) }
            Spacer(Modifier.height(4.dp))
            LiveBar(PlanCompute.progress(item, now) ?: 0.0, wait = PlanCompute.waitFraction(item))
            PlanCompute.minutesLeft(item, now)?.let {
                Text(L.endsIn(it), color = OT.warm, fontSize = 12.sp, fontWeight = FontWeight.Medium)
            }
            if (PlanCompute.delay(item) > 0)
                Text(L.startedLate(PlanCompute.delay(item)), color = OT.amber, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

// Fila de Mi Plan: la hora grande en ámbar manda, póster al lado.
@Composable
private fun PlanRow(item: ScheduleItem, onClick: () -> Unit) {
    RowCard(onClick, item.title) {
        PosterThumb(item, 38.dp)
        Column(Modifier.padding(start = 9.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(item.time ?: "—", color = OT.amber, fontSize = 20.sp, fontWeight = FontWeight.Bold)
            Text(item.title, color = OT.warm, fontSize = 13.sp, fontWeight = FontWeight.SemiBold,
                maxLines = lineas(3), overflow = TextOverflow.Ellipsis)
            item.venue?.let { Text(it, color = OT.secondary, fontSize = 12.sp, maxLines = lineas(2), overflow = TextOverflow.Ellipsis) }
        }
    }
}

// ── Programa: los días que correspondan (Hoy / Mañana solo cuando es cierto) ──
@Composable
fun ProgramScreen(m: WatchModel, openDetail: (ScheduleItem) -> Unit) {
    when (val s = m.catalogState) {
        LoadState.Idle, LoadState.Loading -> Spinner()
        is LoadState.Error -> MessageView(L.loadFailed, s.msg)
        else -> {
            // Solo el catálogo DEL festival del plan; si no coinciden, se espera.
            val c = m.catalogFor(m.festival) ?: run { Spinner(); return }
            val now = rememberNow()
            val days = PlanCompute.programDays(c.dayKeys, now)
            if (days.days.isEmpty()) { MessageView(L.noPlanTitle, null); return }
            val pager = rememberPagerState { days.days.size }
            val plan = m.planItems
            Box(Modifier.fillMaxSize().background(Color.Black)) {
                HorizontalPager(state = pager) { page ->
                    val day = days.days[page]
                    val items = PlanCompute.program(c.films, day, if (day == days.todayKey) now else null)
                    val d = when (day) { days.todayKey -> L.today; days.tomorrowKey -> L.tomorrow; else -> c.shortDay(day) }
                    Lista {
                        item { Title("${L.program} · $d") }
                        for (hour in PlanCompute.groupedByHour(items)) {
                            item(key = "h" + hour.id) { Eyebrow(hour.id) }
                            items(hour.items, key = { it.id }) { item ->
                                ProgramRow(item, PlanCompute.inPlan(item, plan)) { openDetail(item) }
                            }
                        }
                        if (items.isEmpty()) item { Text(c.shortDay(day), color = OT.secondary, fontSize = 12.sp) }
                        m.catalogFetchedAt?.let { f ->
                            val h = ((Instant.now().epochSecond - f.epochSecond) / 3600).toInt()
                            if (h >= WatchModel.MAX_AGE_SEC / 3600)
                                item { Text(L.scheduleFrom(h), color = OT.faint, fontSize = 12.sp) }
                        }
                    }
                }
                PageDots(pager.currentPage, days.days.size, Modifier.align(Alignment.BottomCenter))
            }
        }
    }
}

@Composable
private fun ProgramRow(item: ScheduleItem, inPlan: Boolean, onClick: () -> Unit) {
    RowCard(onClick, if (inPlan) "${item.title}. ${L.inPlan}" else item.title) {
        Box {
            PosterThumb(item, 30.dp)
            // Lo que ya está en tu plan: ✓ ámbar sobre el póster.
            if (inPlan) Box(Modifier.align(Alignment.TopEnd).size(16.dp).clip(CircleShape).background(OT.amber),
                contentAlignment = Alignment.Center) {
                Text("✓", color = Color.Black, fontSize = 10.sp, fontWeight = FontWeight.Bold)
            }
        }
        Column(Modifier.padding(start = 8.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Text(item.title, color = OT.warm, fontSize = 14.sp, fontWeight = FontWeight.Medium,
                maxLines = lineas(3), overflow = TextOverflow.Ellipsis)
            // Un solo texto: así la sede usa todo el ancho al pasar de renglón.
            Text(buildAnnotatedString {
                withStyle(SpanStyle(color = OT.amber, fontWeight = FontWeight.SemiBold)) { append(item.time ?: "—") }
                (item.sala ?: item.venue)?.let {
                    withStyle(SpanStyle(color = OT.faint)) { append("  ·  ") }
                    append(it)
                }
            }, color = OT.secondary, fontSize = 12.sp, maxLines = lineas(2), overflow = TextOverflow.Ellipsis)
        }
    }
}

// ── Ficha ─────────────────────────────────────────────────────────────────────
@Composable
fun FilmDetail(m: WatchModel, initial: ScheduleItem) {
    // La versión VIVA del plan: al marcar un retraso, la cuenta se corre acá mismo.
    val item = m.item(initial.id) ?: initial
    val now = rememberNow()
    val dayTime = listOfNotNull(item.dayStr?.let { PlanCompute.dayLabel(it) }, item.time)
        .filter { it.isNotEmpty() }.joinToString(" · ")
    Lista {
        item { PosterLarge(item) }
        item {
            // Más margen que en las filas: en pantalla redonda el borde se come el texto.
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp)) {
                if (PlanCompute.isLive(item, now))
                    Text(L.now, color = OT.green, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                Text(item.title, color = OT.warm, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        val f = PlanCompute.progress(item, now)
        val left = PlanCompute.minutesLeft(item, now)
        if (f != null && left != null) item {
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(5.dp)) {
                LiveBar(f, height = 6.dp, wait = PlanCompute.waitFraction(item))
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(L.endsIn(left), color = OT.warm, fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.weight(1f))
                    PlanCompute.endTimeLabel(item)?.let { Text(it, color = OT.secondary, fontSize = 13.sp) }
                }
                if (PlanCompute.delay(item) > 0)
                    Text(L.startedLate(PlanCompute.delay(item)), color = OT.amber, fontSize = 13.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        // El retraso solo se marca en funciones de tu plan (la nube guarda esas).
        if (PlanCompute.canMarkDelay(item, now) && m.item(item.id) != null) item { DelayControl(m, item) }
        item {
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp), verticalArrangement = Arrangement.spacedBy(7.dp)) {
                MetaRow("◷", dayTime, OT.amber)
                item.venue?.let { MetaRow("⌖", it, OT.secondary) }
                item.duration?.takeIf { it.isNotEmpty() }?.let { MetaRow("⏱", it, OT.secondary) }
            }
        }
    }
}

@Composable
private fun PosterLarge(item: ScheduleItem) {
    val url = PlanCompute.posterUrl(item.poster, "w342")
    if (PlanCompute.isEditorial(item)) {
        Poster(url, Modifier.fillMaxWidth().height(90.dp).clip(RoundedCornerShape(10.dp)))
    } else {
        // 2:3 exacto y centrado, 55 % del alto de la pantalla (la pantalla es redonda).
        val alto = (LocalConfiguration.current.screenHeightDp * 0.55f).dp
        Poster(url, Modifier.width(alto * 2 / 3).height(alto).clip(RoundedCornerShape(10.dp)))
    }
}

@Composable
private fun MetaRow(icon: String, text: String, tint: Color) {
    Row {
        Text(icon, color = tint, fontSize = 12.sp, modifier = Modifier.width(20.dp))
        Text(text, color = OT.warm, fontSize = 13.sp)
    }
}

// Marcar el retraso: pregunta + − / + de a 5 min. Se guarda solo, sin confirmar.
@Composable
private fun DelayControl(m: WatchModel, item: ScheduleItem) {
    val mins = PlanCompute.delay(item)
    val haptic = LocalHapticFeedback.current
    fun set(v: Int) {
        if (v == mins || v < 0) return
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        m.setDelay(item, v)
    }
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(if (mins > 0) L.delayState else L.delayAsk, color = if (mins > 0) OT.amber else OT.warm,
            fontSize = 13.sp, fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(horizontal = 14.dp))
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween) {
            Button(onClick = { set(mins - 5) }, enabled = mins > 0,
                colors = ButtonDefaults.secondaryButtonColors(),
                modifier = Modifier.size(48.dp).semantics { contentDescription = L.minus5 }) {
                Text("−", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            }
            Text(L.delayMins(mins), color = if (mins > 0) OT.amber else OT.warm, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold,
                textAlign = TextAlign.Center, modifier = Modifier.weight(1f))
            Button(onClick = { set(mins + 5) }, colors = ButtonDefaults.secondaryButtonColors(),
                modifier = Modifier.size(48.dp).semantics { contentDescription = L.plus5 }) {
                Text("+", fontSize = 20.sp, fontWeight = FontWeight.Bold)
            }
        }
        Text(if (mins > 0) L.delayScheduled(item.time ?: "") else L.delayHelp, color = OT.secondary, fontSize = 12.sp,
            modifier = Modifier.padding(horizontal = 14.dp))
    }
}

// ── Piezas compartidas ────────────────────────────────────────────────────────
@Composable
private fun RowCard(onClick: () -> Unit, label: String, content: @Composable () -> Unit) {
    Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(14.dp)).background(OT.card)
        .clickable(onClick = onClick).padding(8.dp).semantics(mergeDescendants = true) { contentDescription = label },
        verticalAlignment = Alignment.CenterVertically) { content() }
}

@Composable
fun PosterThumb(item: ScheduleItem, width: Dp) {
    val editorial = PlanCompute.isEditorial(item)
    val w = if (editorial) width * 1.6f else width
    val h = if (editorial) width * 0.9f else width * 1.5f
    Poster(PlanCompute.posterUrl(item.poster), Modifier.width(w).height(h).clip(RoundedCornerShape(width * 0.13f)))
}

@Composable
private fun Poster(url: String?, modifier: Modifier) {
    Box(modifier.background(OT.warm.copy(alpha = 0.08f)), contentAlignment = Alignment.Center) {
        if (url != null) AsyncImage(model = url, contentDescription = null, contentScale = ContentScale.Crop,
            modifier = Modifier.fillMaxSize())
    }
}

@Composable
private fun Title(text: String) =
    Text(text, color = OT.warm, fontSize = 14.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)

@Composable
private fun Eyebrow(text: String) =
    Text(text, color = OT.faint, fontSize = 12.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 1.2.sp)

@Composable
fun LiveBar(fraction: Double, height: Dp = 4.dp, wait: Double = 0.0) {
    Box(Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(50)).background(OT.warm.copy(alpha = 0.16f))) {
        Box(Modifier.fillMaxWidth(fraction.toFloat().coerceIn(0.02f, 1f)).height(height)
            .clip(RoundedCornerShape(50)).background(OT.warm))
        if (wait > 0) Box(Modifier.fillMaxWidth(minOf(wait, fraction).toFloat().coerceIn(0.02f, 1f)).height(height)
            .clip(RoundedCornerShape(50)).background(OT.amber.copy(alpha = 0.7f)))
    }
}

@Composable
private fun PageDots(current: Int, count: Int, modifier: Modifier) {
    if (count < 2) return
    // Fondo negro que se desvanece: el texto de la lista no se cruza con los puntos (WO-V16).
    Row(modifier.fillMaxWidth().background(Brush.verticalGradient(0f to Color.Transparent, 0.45f to Color.Black))
        .padding(top = 12.dp, bottom = 6.dp), horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)) {
        repeat(count) { i ->
            Box(Modifier.size(5.dp).clip(CircleShape).background(if (i == current) OT.amber else OT.faint))
        }
    }
}

@Composable
private fun Spinner() = Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
    CircularProgressIndicator(indicatorColor = OT.amber)
}

@Composable
fun MessageView(title: String, detail: String?) {
    Centrada(0.dp) {
        Text(title, color = OT.warm, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
        detail?.let { Text(it, color = OT.secondary, fontSize = 12.sp, textAlign = TextAlign.Center) }
    }
}

@Composable
fun StatusScreen(text: String) {
    Centrada(8.dp) {
        CircularProgressIndicator(indicatorColor = OT.amber)
        Text(text, color = OT.secondary, fontSize = 13.sp, textAlign = TextAlign.Center)
    }
}

@Composable
fun FailScreen(reason: String, retry: () -> Unit) {
    val context = androidx.compose.ui.platform.LocalContext.current
    var sent by remember { mutableStateOf(false) }
    Centrada(6.dp) {
        Text("⚠", color = OT.amber, fontSize = 18.sp)
        Text(reason, color = OT.secondary, fontSize = 12.sp, textAlign = TextAlign.Center)
        androidx.wear.compose.material.CompactChip(onClick = retry,
            colors = androidx.wear.compose.material.ChipDefaults.primaryChipColors(backgroundColor = OT.amber),
            label = { Text(L.retry, color = Color.Black, fontSize = 13.sp, maxLines = 1) })
        // Sin sesión el reloj no sirve solo: lleva al teléfono (la app, o su ficha en Play).
        if (sent) Text(L.checkPhone, color = OT.warm, fontSize = 12.sp, textAlign = TextAlign.Center)
        else androidx.wear.compose.material.CompactChip(onClick = { openOnPhone(context); sent = true },
            colors = androidx.wear.compose.material.ChipDefaults.secondaryChipColors(),
            label = { Text(L.openOnPhone, color = OT.amber, fontSize = 12.sp, maxLines = 1) })
    }
}

fun openOnPhone(context: android.content.Context) {
    val intent = android.content.Intent(android.content.Intent.ACTION_VIEW)
        .addCategory(android.content.Intent.CATEGORY_BROWSABLE)
        .setData(android.net.Uri.parse("market://details?id=app.otrofestiv.mobile"))
    runCatching { androidx.wear.remote.interactions.RemoteActivityHelper(context).startRemoteActivity(intent) }
}
