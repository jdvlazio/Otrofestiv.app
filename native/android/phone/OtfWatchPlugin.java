// ── OtfWatchPlugin.java — puente teléfono Android ↔ reloj Wear OS ─────────────
// Equivale a native/ios/Otrofestiv/WatchAuthBridge.swift. Vive en el repo; al
// compilar el teléfono se copia a ~/Otrofestiv.app/android (ver native/android/README.md).
//
// Doble sentido con la capa web (que tiene la sesión de email):
//   · Reloj → /otf/auth-request → acá → window.__otfWatchAuthRequest(requestId)
//   · Web → Capacitor.Plugins.OtfWatch.post({...}) → acá → /otf/auth-reply al reloj
// La web también empuja el festival en curso (type:'festival') y el aviso de que
// el plan cambió (type:'plan'). El reloj manda los retrasos (/otf/delay).
// El pase (token_hash) es de UN SOLO USO; la sesión del teléfono nunca se comparte.
//
// Solo escucha mientras la app está abierta, igual que en iPhone: si está
// cerrada, el reloj dice «Abrí Otrofestiv en tu teléfono».

package app.otrofestiv;

import android.os.Handler;
import android.os.Looper;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.wearable.MessageClient;
import com.google.android.gms.wearable.MessageEvent;
import com.google.android.gms.wearable.Node;
import com.google.android.gms.wearable.PutDataMapRequest;
import com.google.android.gms.wearable.Wearable;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

@CapacitorPlugin(name = "OtfWatch")
public class OtfWatchPlugin extends Plugin implements MessageClient.OnMessageReceivedListener {
    static final String AUTH_REQUEST = "/otf/auth-request";
    static final String AUTH_REPLY = "/otf/auth-reply";
    static final String STATE = "/otf/state";
    static final String PLAN_CHANGED = "/otf/plan-changed";
    static final String DELAY = "/otf/delay";

    // requestId → reloj que lo pidió
    private final Map<String, String> pending = new ConcurrentHashMap<>();
    private final Handler main = new Handler(Looper.getMainLooper());

    @Override
    public void load() {
        Wearable.getMessageClient(getContext()).addListener(this);
    }

    @Override
    protected void handleOnDestroy() {
        Wearable.getMessageClient(getContext()).removeListener(this);
    }

    // ── Reloj → teléfono ──────────────────────────────────────────────────────
    @Override
    public void onMessageReceived(MessageEvent e) {
        String path = e.getPath();
        String data = new String(e.getData(), StandardCharsets.UTF_8);
        if (AUTH_REQUEST.equals(path)) {
            final String requestId = data;
            pending.put(requestId, e.getSourceNodeId());
            // Si la web no responde en 15 s (sin red, cargando), liberar al reloj.
            main.postDelayed(() -> {
                String node = pending.remove(requestId);
                if (node != null) reply(node, requestId, null, "timeout");
            }, 15_000);
            eval("window.__otfWatchAuthRequest && window.__otfWatchAuthRequest(" + JSONObject.quote(requestId) + ")");
        } else if (DELAY.equals(path)) {
            // Mismo destino que en iPhone: Mi Plan en la web, si está viva. Si no,
            // al abrir la app lee los reportes de la nube (el reloj ya los guardó).
            try {
                JSONObject m = new JSONObject(data);
                JSONObject out = new JSONObject()
                    .put("festival", m.optString("festival"))
                    .put("key", m.optString("key"))
                    .put("minutes", m.optInt("minutes"));
                eval("window.__otfWatchDelay && window.__otfWatchDelay(" + out + ")");
            } catch (Exception ignored) { }
        }
    }

    // ── Web → teléfono → reloj ────────────────────────────────────────────────
    @PluginMethod
    public void post(PluginCall call) {
        String type = call.getString("type", "");
        String id = call.getString("id", "");
        if ("festival".equals(type) && !id.isEmpty()) {
            // DataItem: persiste, el reloj lo lee al abrir aunque estuviera cerrado.
            PutDataMapRequest req = PutDataMapRequest.create(STATE);
            req.getDataMap().putString("activeFestival", id);
            Wearable.getDataClient(getContext()).putDataItem(req.asPutDataRequest().setUrgent());
        } else if ("plan".equals(type) && !id.isEmpty()) {
            toAllWatches(PLAN_CHANGED, id);
        } else {
            String requestId = call.getString("requestId");
            String node = requestId == null ? null : pending.remove(requestId);
            if (node != null) reply(node, requestId, call.getString("token_hash"), call.getString("error"));
        }
        call.resolve();
    }

    private void reply(String node, String requestId, String tokenHash, String error) {
        try {
            JSONObject o = new JSONObject().put("requestId", requestId);
            if (tokenHash != null) o.put("token_hash", tokenHash);
            else o.put("error", error == null ? "unknown" : error);
            Wearable.getMessageClient(getContext())
                .sendMessage(node, AUTH_REPLY, o.toString().getBytes(StandardCharsets.UTF_8));
        } catch (Exception ignored) { }
    }

    private void toAllWatches(String path, String payload) {
        Wearable.getNodeClient(getContext()).getConnectedNodes().addOnSuccessListener(nodes -> {
            for (Node n : nodes) {
                Wearable.getMessageClient(getContext())
                    .sendMessage(n.getId(), path, payload.getBytes(StandardCharsets.UTF_8));
            }
        });
    }

    private void eval(String js) {
        main.post(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                getBridge().getWebView().evaluateJavascript(js, null);
            }
        });
    }
}
