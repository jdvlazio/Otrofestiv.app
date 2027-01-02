// ── src/controller/auth.js ────────────────────────────────────────────────────────
// p8 Step 7e — Auth-UI Supabase: init + re-render post-sync + display name. _sbReady module-local; _sb vía bridge.

import { _renderProgramaContent } from '../view/programa.js';
import { bajarOSubir, _sbSignOut, _sbUpdateUI, subscribePlanCloud, unsubscribePlanCloud } from './persistence.js';
import { subscribeDelaysCloud } from './delays-cloud.js';
import { showDayView } from './pipeline.js';
import { t } from '../i18n/i18n.js';
import { storage } from '../storage/storage.js';
import { onWindowLoad } from '../util/ready.js';

// _sb/_sbUser viven en main.js (backing del STATE BRIDGE); aquí solo el flag interno.
const _SB_URL='https://eytxrvbnwzxuedbmnnqr.supabase.co';
const _SB_KEY='sb_publishable_-edEGNPRmpsRy7ThJMWtdw_bs6IVZSC';

export function _sbInit(){
  // Mismo bug de timing que el i18n: si el módulo se evalúa tras 'load', un
  // addEventListener('load') nunca corre y supabase no inicializa. onWindowLoad
  // reintenta ya si la página ya cargó. Ver src/util/ready.js.
  // Con la página ya cargada no hay más que esperar: sin esta condición, si el CDN
  // no llegó (offline sin caché), onWindowLoad reintenta ya y la pila se desborda.
  if(typeof supabase==='undefined'){if(document.readyState!=='complete')onWindowLoad(_sbInit);return;}
  try{
    _sb=supabase.createClient(_SB_URL,_SB_KEY);
    _sb.auth.onAuthStateChange(async(event,session)=>{
      const _antes=_sbUser;
      _sbUser=session?.user??null;
      const _cuenta=_sbUser&&!_sbUser.is_anonymous?_sbUser.id:'', _yaEstaba=!!_cuenta&&storage.getCuenta()===_cuenta;
      if(_cuenta) storage.setCuenta(_cuenta);
      // CRÍTICO para el sync en vivo: pasar el JWT al socket de Realtime. supabase-js
      // SOLO auto-setea en SIGNED_IN/TOKEN_REFRESHED, NO en INITIAL_SESSION — y al
      // reabrir la app con sesión persistida (WKWebView) el evento es INITIAL_SESSION.
      // Sin el token, el socket queda anónimo → la RLS auth.uid()=user_id de
      // user_festival_state no matchea → CERO eventos del plan (los retrasos, con
      // USING(true), tapaban el bug). Ref: supabase-js #1304 + docs Realtime Authorization.
      if(session?.access_token) try{ _sb.realtime.setAuth(session.access_token); }catch(e){}
      _sbUpdateUI();
      // Sign-in fresco: la nube gana (guard=false). Si está vacía Y hay plan local,
      // subirlo (primera vez). Anti-clobber: NO subir un plan vacío → un dispositivo
      // vacío no debe plantar una fila vacía que pise datos buenos de otro (F0.5).
      // Sin festival abierto (se entró a la cuenta desde el inicio, por el recap) no
      // hay nada hidratado que bajar ni subir: aplicar la fila acá pisaría lo guardado
      // en el teléfono. Al entrar al festival, loader.js baja con guard.
      // supabase-js también dispara SIGNED_IN cada vez que la app vuelve al frente. Ahí
      // no se está entrando: va con guard, o la nube pisaba lo marcado sin señal.
      if(event==='SIGNED_IN' && !session?.user?.is_anonymous && FILMS.length){
        await bajarOSubir({guard:_yaEstaba});
        subscribePlanCloud();      // sync EN VIVO desde ya
        // …y los retrasos: la suscripción se crea al CARGAR el festival, cuando
        // todavía no había sesión. Sin esto, quien inicia sesión después de
        // entrar se queda sin consenso hasta cambiar de festival — mudo, sin aviso.
        subscribeDelaysCloud();
        _renderAfterSync();
      }
      // INITIAL_SESSION (arranque con sesión restaurada): cubre la CARRERA del
      // boot-load — loader.js puede correr antes de que getSession resuelva _sbUser,
      // saltándose la bajada. Acá, con la sesión ya lista, bajamos con guard y
      // suscribimos en vivo. No-op si el festival aún no cargó (loader lo hará).
      // TOKEN_REFRESHED sin usuario previo = se abrió sin señal y la sesión recién revive.
      if((event==='INITIAL_SESSION' || (event==='TOKEN_REFRESHED' && !_antes)) && session?.user && !session.user.is_anonymous){
        // Con el festival sin cargar el state está vacío: aplicar la fila guardaría ese
        // vacío sobre lo del teléfono. loader.js baja al entrar.
        if(FILMS.length) await bajarOSubir({guard:true});
        subscribePlanCloud();
        subscribeDelaysCloud();   // si el festival cargó antes, cambia el sondeo sin cuenta por el canal en vivo
        _renderAfterSync();
      }
      if(event==='SIGNED_OUT'){ unsubscribePlanCloud(); _sbUpdateUI(); subscribeDelaysCloud(); }
    });
    _sb.auth.getSession().then(({data:{session}})=>{
      // Cerró sesión en las páginas del equipo: acá se termina de cerrar.
      if(storage.getCierreEquipo()){ if(session){ _sbSignOut(); return; } storage.olvidarCierreEquipo(); }
      _sbUser=session?.user??null;
      if(session?.access_token) try{ _sb.realtime.setAuth(session.access_token); }catch(e){} // token al socket de Realtime (cold start)
      _sbUpdateUI();
      // Sin sesión: el loader pudo correr antes de que _sb existiera, y entonces
      // nadie arrancó el sondeo del consenso (0006). Idempotente.
      if(!session) subscribeDelaysCloud();
      // Sin auth anónima (Camino A). La identidad es SOLO la sesión de email (opt-in).
      // Antes, signInAnonymously() abría una sesión de dispositivo que pisaba el slot
      // ÚNICO de sesión del cliente Supabase → clobbeaba la sesión de email → _cloudSave
      // quedaba gateado por is_anonymous y el plan NUNCA sincronizaba (user_festival_state
      // 0 filas pese a usuarios con email). Y en cada arranque sin sesión inundaba
      // /auth/v1/signup → 429 (rate-limit por IP) → 401 en todo REST. El plan/programa
      // funcionan sin sesión (local); el retraso colaborativo requiere firmar con email.
    });
  }catch(e){console.warn('Supabase init error:',e);}
}

export function _renderAfterSync(){
  // Re-renderiza la vista activa después de cargar datos de la nube
  if(typeof showDayView==='function') showDayView();
  if(typeof _renderProgramaContent==='function') _renderProgramaContent();
}

export function _getDisplayName(){
  if(_sbUser){
    const meta=_sbUser.user_metadata||{};
    if(meta.display_name) return meta.display_name;
  }
  const local=localStorage.getItem('otrofestiv_display_name');
  if(local) return local;
  if(_sbUser&&_sbUser.email) return _sbUser.email.split('@')[0];
  return null;
}

async function _saveDisplayName(name){
  const n=name.trim().slice(0,30);
  if(!n) return;
  localStorage.setItem('otrofestiv_display_name',n);
  if(_sb&&_sbUser){
    try{ await _sb.auth.updateUser({data:{display_name:n}}); }catch(e){console.warn('[auth] updateUser failed',e);}
  }
}

export function _promptDisplayName(onSave){
  const prev=document.getElementById('display-name-sheet');if(prev)prev.remove();
  const el=document.createElement('div');
  el.id='display-name-sheet';
  el.style.cssText='position:fixed;inset:0;background:var(--overlay-70);-webkit-backdrop-filter:blur(var(--blur-veil));backdrop-filter:blur(var(--blur-veil));z-index:9999;display:flex;align-items:flex-end;justify-content:center';
  el.innerHTML=`<div class="auth-sheet-body">
    <div class="sheet-title">${t('export_como_aparecer')}</div>
    <div class="sheet-subtitle">${t('export_aparecera')}</div>
    <input class="sheet-input" id="dname-input" type="text" maxlength="30" placeholder="${t('auth_nombre')}" autocomplete="name">
    <button class="sheet-cta" id="dname-save">${t('export_compartir_sin_nombre')}</button>
    <button type="button" class="auth-cancel" id="dname-cancel">${t('misc_cancelar')}</button>
  </div>`;
  document.body.appendChild(el);
  const input=document.getElementById('dname-input');
  input.focus();
  // El nombre es OPCIONAL y siempre lo fue: el subtítulo de la imagen se arma
  // con `(_dn?_dn+' · ':'')` (share.js), o sea que sin nombre sale «Mi Plan ·
  // Festival · N días», publicable. La compuerta decía lo contrario, y con el
  // campo vacío el botón solo pintaba el borde de rojo: sin mensaje, sin salida
  // visible y sin forma de compartir. Dos afirmaciones opuestas sobre el mismo
  // dato, y ganaba la que bloqueaba.
  // Un solo control cuyo rótulo dice qué va a pasar, según el campo — el patrón
  // que ya usa la fila de Mi Plan. Vacío deja de ser un estado inválido, así que
  // el borde rojo no tiene nada que señalar y se va con él.
  const cta=document.getElementById('dname-save');
  const _rotulo=()=>{cta.textContent=input.value.trim()
    ?t('export_guardar_compartir'):t('export_compartir_sin_nombre');};
  input.addEventListener('input',_rotulo);
  cta.onclick=async()=>{
    const v=input.value.trim();
    if(v) await _saveDisplayName(v);
    el.remove();
    if(onSave) onSave();
  };
  // Salida VISIBLE (2 sep 2026): la hoja solo se cerraba tocando el fondo, que no
  // se anuncia. Es el mismo `.auth-cancel` con que terminan los tres pasos de la
  // hoja de cuenta —de la que esta ya reusa `.auth-sheet-body`, el título, el
  // subtítulo, el input y el CTA—: mismo gris 136, mismo 11px, misma altura de
  // 33px, medido. Ni CSS ni copy nuevos; solo la pieza que faltaba de la anatomía.
  // Cancelar NO comparte: `onSave` no corre.
  document.getElementById('dname-cancel').onclick=()=>el.remove();
  el.addEventListener('click',e=>{if(e.target===el)el.remove();});
}
