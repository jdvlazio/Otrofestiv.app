// ── Supabase.kt — sesión propia del reloj y lecturas a la nube ────────────────
// Lo mínimo que usa el reloj, sobre HTTP (sin el SDK completo, que pesa mucho
// para un reloj). Mismo proyecto y misma clave pública que la web y el Apple Watch.
//
// La sesión es DEL RELOJ: se crea canjeando un pase de un solo uso (token_hash)
// que pide el teléfono, y de ahí refresca sola. Nunca se comparte la del teléfono:
// la rotación de refresh tokens de Supabase revocaría las dos.

package app.otrofestiv.wear

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import kotlinx.serialization.json.put
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import java.io.IOException

class Supabase(context: Context) {
    companion object {
        const val URL = "https://eytxrvbnwzxuedbmnnqr.supabase.co"
        const val KEY = "sb_publishable_-edEGNPRmpsRy7ThJMWtdw_bs6IVZSC"
        val json = Json { ignoreUnknownKeys = true; explicitNulls = false }
        private val JSON = "application/json".toMediaType()
    }

    val http = OkHttpClient()
    private val prefs = context.getSharedPreferences("otf.session", Context.MODE_PRIVATE)
    private val lock = Mutex()

    val hasSession: Boolean get() = prefs.getString("refresh", null) != null
    val email: String get() = prefs.getString("email", null) ?: "?"
    val userId: String? get() = prefs.getString("uid", null)

    fun signOut() = prefs.edit().clear().apply()

    // Canjea el pase del teléfono por una sesión propia.
    suspend fun verify(tokenHash: String) {
        val body = buildJsonObject { put("type", "email"); put("token_hash", tokenHash) }.toString()
        saveSession(post("$URL/auth/v1/verify", body))
    }

    // Token vigente; refresca si vence en menos de un minuto.
    suspend fun accessToken(): String = lock.withLock {
        val exp = prefs.getLong("exp", 0)
        val now = System.currentTimeMillis() / 1000
        prefs.getString("access", null)?.let { if (exp - 60 > now) return it }
        val refresh = prefs.getString("refresh", null) ?: throw IOException("sin sesión")
        val body = buildJsonObject { put("refresh_token", refresh) }.toString()
        try {
            saveSession(post("$URL/auth/v1/token?grant_type=refresh_token", body))
        } catch (e: HttpError) {
            if (e.code in 400..499) signOut()   // el refresh ya no vale: hay que pedir otro pase
            throw e
        }
        prefs.getString("access", null)!!
    }

    private fun saveSession(raw: String) {
        val o = json.parseToJsonElement(raw).jsonObject
        val user = o["user"]?.jsonObject
        val now = System.currentTimeMillis() / 1000
        val exp = o["expires_at"]?.jsonPrimitive?.long
            ?: (now + (o["expires_in"]?.jsonPrimitive?.long ?: 3600))
        prefs.edit()
            .putString("access", o["access_token"]!!.jsonPrimitive.content)
            .putString("refresh", o["refresh_token"]!!.jsonPrimitive.content)
            .putLong("exp", exp)
            .putString("uid", user?.get("id")?.jsonPrimitive?.content)
            .putString("email", user?.get("email")?.jsonPrimitive?.content)
            .apply()
    }

    // ── PostgREST ─────────────────────────────────────────────────────────────
    fun rest(table: String, build: HttpUrl.Builder.() -> Unit = {}): HttpUrl =
        "$URL/rest/v1/$table".toHttpUrl().newBuilder().apply(build).build()

    suspend fun get(url: HttpUrl): String = send(Request.Builder().url(url).get(), auth = true)
    suspend fun upsert(url: HttpUrl, body: String): String = send(
        Request.Builder().url(url).post(body.toRequestBody(JSON))
            .header("Prefer", "resolution=merge-duplicates,return=minimal"), auth = true)
    suspend fun delete(url: HttpUrl): String = send(Request.Builder().url(url).delete(), auth = true)

    private suspend fun post(url: String, body: String): String =
        send(Request.Builder().url(url).post(body.toRequestBody(JSON)), auth = false)

    private suspend fun send(b: Request.Builder, auth: Boolean): String {
        b.header("apikey", KEY)
        if (auth) b.header("Authorization", "Bearer ${accessToken()}")
        return withContext(Dispatchers.IO) {
            http.newCall(b.build()).execute().use { r ->
                val text = r.body?.string() ?: ""
                if (!r.isSuccessful) throw HttpError(r.code, text.take(200))
                text
            }
        }
    }
}

class HttpError(val code: Int, msg: String) : IOException("HTTP $code $msg")
