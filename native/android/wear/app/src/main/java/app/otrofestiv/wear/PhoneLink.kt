// ── PhoneLink.kt — el canal reloj ↔ teléfono (Wearable Data Layer) ────────────
// Equivale a WCSession del Apple Watch. Rutas (las mismas en native/android/phone):
//   reloj → teléfono  /otf/auth-request   requestId           (pide un pase)
//   teléfono → reloj  /otf/auth-reply     {requestId, token_hash | error}
//   teléfono → reloj  /otf/state          DataItem {activeFestival}  (festival en curso)
//   teléfono → reloj  /otf/plan-changed   festivalId          (el plan cambió: releer)
//   reloj → teléfono  /otf/delay          {festival, key, title, day, time, minutes}
// El DataItem persiste: el reloj lo lee al abrir aunque el aviso llegara cerrado.

package app.otrofestiv.wear

import android.content.Context
import com.google.android.gms.wearable.DataClient
import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.Wearable
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.util.UUID

class PhoneLink(private val context: Context) :
    MessageClient.OnMessageReceivedListener, DataClient.OnDataChangedListener {

    companion object {
        const val AUTH_REQUEST = "/otf/auth-request"
        const val AUTH_REPLY = "/otf/auth-reply"
        const val STATE = "/otf/state"
        const val PLAN_CHANGED = "/otf/plan-changed"
        const val DELAY = "/otf/delay"
    }

    var onActiveFestival: (String) -> Unit = {}
    var onPlanChanged: () -> Unit = {}

    private val messages = Wearable.getMessageClient(context)
    private val data = Wearable.getDataClient(context)
    private val pending = mutableMapOf<String, CompletableDeferred<Map<String, String>>>()

    fun start() {
        messages.addListener(this)
        data.addListener(this)
    }
    fun stop() {
        messages.removeListener(this)
        data.removeListener(this)
    }

    // Último festival que empujó el teléfono (sobrevive a que el reloj estuviera cerrado).
    suspend fun readActiveFestival(): String? = runCatching {
        val items = data.dataItems.await()
        try {
            items.firstOrNull { it.uri.path == STATE }
                ?.let { DataMapItem.fromDataItem(it).dataMap.getString("activeFestival") }
        } finally { items.release() }
    }.getOrNull()

    private suspend fun phoneNode(): String? =
        Wearable.getNodeClient(context).connectedNodes.await().firstOrNull()?.id

    // Pide el pase al teléfono. Devuelve el token_hash o lanza con el motivo.
    suspend fun requestAuth(): String {
        val node = phoneNode() ?: throw PhoneError(L.phoneUnreachable)
        val id = UUID.randomUUID().toString()
        val wait = CompletableDeferred<Map<String, String>>()
        synchronized(pending) { pending[id] = wait }
        try {
            messages.sendMessage(node, AUTH_REQUEST, id.toByteArray()).await()
            // 20 s: el teléfono le da 15 a la web. Sin respuesta = la app no está abierta.
            val reply = runCatching { withTimeout(20_000) { wait.await() } }
                .getOrElse { throw PhoneError(L.phoneUnreachable) }
            reply["token_hash"]?.let { return it }
            val err = reply["error"] ?: "sin respuesta"
            throw PhoneError(if ("sin sesión de email" in err) L.phoneNoSession else "Teléfono: $err")
        } finally {
            synchronized(pending) { pending.remove(id) }
        }
    }

    // Retraso marcado en el reloj → teléfono. Si no hay teléfono, la nube ya lo tiene.
    suspend fun sendDelay(festival: String, key: String, title: String, day: String, time: String, minutes: Int) {
        val node = runCatching { phoneNode() }.getOrNull() ?: return
        val body = kotlinx.serialization.json.buildJsonObject {
            put("festival", kotlinx.serialization.json.JsonPrimitive(festival))
            put("key", kotlinx.serialization.json.JsonPrimitive(key))
            put("title", kotlinx.serialization.json.JsonPrimitive(title))
            put("day", kotlinx.serialization.json.JsonPrimitive(day))
            put("time", kotlinx.serialization.json.JsonPrimitive(time))
            put("minutes", kotlinx.serialization.json.JsonPrimitive(minutes))
        }.toString()
        runCatching { messages.sendMessage(node, DELAY, body.toByteArray()).await() }
    }

    override fun onMessageReceived(e: MessageEvent) {
        when (e.path) {
            AUTH_REPLY -> {
                val o = runCatching { Supabase.json.parseToJsonElement(String(e.data)).jsonObject }.getOrNull() ?: return
                val map = o.mapValues { it.value.jsonPrimitive.content }
                val wait = synchronized(pending) { pending[map["requestId"]] } ?: return
                wait.complete(map)
            }
            PLAN_CHANGED -> onPlanChanged()
        }
    }

    override fun onDataChanged(events: DataEventBuffer) {
        for (ev in events) {
            if (ev.type == DataEvent.TYPE_CHANGED && ev.dataItem.uri.path == STATE) {
                DataMapItem.fromDataItem(ev.dataItem).dataMap.getString("activeFestival")
                    ?.takeIf { it.isNotEmpty() }?.let(onActiveFestival)
            }
        }
        events.release()
    }
}

class PhoneError(msg: String) : Exception(msg)
