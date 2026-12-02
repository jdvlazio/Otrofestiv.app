// ── src/controller/watch-bridge.js — handoff de identidad al Apple Watch (F1.0)
// Plan: docs/PLAN-apple-watch-F1.md §2. Lado TELÉFONO, para el envoltorio iOS real
// (la app SwiftUI "Otrofestiv" — WKWebView nativo, NO Capacitor). Calcado del patrón
// del puente de calendario que ya existe en su ContentView.swift.
//
// Flujo:
//   1. El reloj le pide auth al teléfono por WCSession.
//   2. El envoltorio nativo (WatchAuthBridge.swift) nos LLAMA acá vía
//      evaluateJavaScript → window.__otfWatchAuthRequest(requestId).
//   3. Nosotros (que tenemos la sesión de email) pedimos al Edge Function watch-auth
//      un pase de un solo uso y se lo devolvemos al native por
//      webkit.messageHandlers.watchAuth.postMessage → WCSession → reloj.
//
// Android + Wear OS (dic 2026): el mismo flujo por el plugin de Capacitor
// OtfWatch (native/android/phone/OtfWatchPlugin.java). _toWatch manda cada mensaje
// por el canal que exista; en la web sin envoltorio no hay ninguno y no pasa nada.
// _sb/_sbUser vía STATE BRIDGE (se leen al momento de la invocación, ya inicializados).

import { storage } from '../storage/storage.js';

// Un solo punto de salida hacia el reloj: iPhone (WKWebView) o Android (Capacitor).
function _toWatch(msg){
  try{ window.webkit?.messageHandlers?.watchAuth?.postMessage(msg); }catch(e){ /* no-op */ }
  try{ window.Capacitor?.Plugins?.OtfWatch?.post?.(msg)?.catch?.(() => {}); }catch(e){ /* no-op */ }
}

export function initWatchBridge(){
  // Definir SIEMPRE el handler global — es inerte hasta que el envoltorio nativo lo llame.
  window.__otfWatchAuthRequest = async (requestId) => {
    const reply = _toWatch;
    try{
      if(!_sb || !_sbUser || _sbUser.is_anonymous || !_sbUser.email){
        throw new Error('sin sesión de email en el teléfono');
      }
      const { data, error } = await _sb.functions.invoke('watch-auth'); // adjunta el JWT solo
      if(error || !data?.token_hash) throw (error || new Error('sin token'));
      reply({ requestId, token_hash: data.token_hash });
    }catch(e){
      reply({ requestId, error: String(e?.message || e) }); // el reloj muestra el motivo y reintenta
    }
  };

  // Empujar el festival EN CURSO al reloj (mismo canal watchAuth, multiplexado por
  // type). El wrapper lo guarda con updateApplicationContext; el reloj consulta ESE
  // festival en vez de adivinar por la fila más reciente. Se llama al boot y cada
  // vez que se cambia de festival (loader.loadFestival). Inerte en la web sin envoltorio.
  //
  // REINTENTO (jul 2026): al entrar desde el splash (cold boot) la WCSession del
  // wrapper puede NO estar activada todavía → el primer postMessage se pierde y el
  // reloj se queda con el festival viejo (bug: "desde el splash no empuja; toca ir al
  // selector y volver"). Por eso cada push se REPITE a los 1.5s y 4s: idempotente (el
  // reloj cachea el mismo id), atrapa la sesión cuando ya está lista. Sin rebuild del
  // reloj — el lado que recibe/cachea ya funciona.
  const _pushFest = () => {
    try{
      const fid = storage.getActiveFestId();
      if(fid) _toWatch({ type:'festival', id: fid });
    }catch(e){ /* no-op */ }
  };
  window.__otfPushWatchFestival = () => {
    _pushFest();
    setTimeout(_pushFest, 1500);
    setTimeout(_pushFest, 4000);
  };
  // Avisar al reloj que el PLAN cambió (21 sep 2026). Lo llama persistence tras
  // el upsert exitoso de saved_agenda —no antes: el reloj relee la nube, y si se
  // le avisa antes de que la fila esté escrita, lee la vieja. No lleva el plan.
  // Requiere wrapper + reloj con el receptor (build del 21 sep); versiones
  // anteriores ignoran el type desconocido. Inerte en la web sin envoltorio.
  window.__otfPushWatchPlan = (fid) => {
    if(fid) _toWatch({ type:'plan', id: fid });
  };
  // Re-empujar al volver a primer plano (el usuario abre la app en la sede) — garantiza
  // que el reloj tenga el festival activo aunque el push del boot se haya perdido.
  document.addEventListener('visibilitychange', () => { if(!document.hidden) _pushFest(); });
  window.__otfPushWatchFestival();
}
