// ── src/controller/persistence.js ─────────────────────────────────────────────
// p8 Step 7b — Persistencia local + cloud sync + Supabase auth. UN módulo porque
// save↔cloud es un ciclo real (_cloudLoad llama saves; saves llaman _cloudSave).
// Leaf de controller (sin back-edges a dispatchers). _sbInit/_renderAfterSync se
// quedan en main.js (llaman dispatchers) → 7e. _sb (cliente) vía STATE BRIDGE
// (lo crea _sbInit en main.js). normTitle (util general) vía globalThis bridge.
// Roster (watchlist/watched/…) vía bridge.

import { FESTIVAL_CONFIG } from '../config.js';
import { _festDate, simNow, simTodayStr, toMin } from '../domain/time.js';
import { syncScheduleWithCatalog, verifyPlan, clavesMovidas, funcionMovida, obraRetirada, planVivo } from '../domain/schedule.js';
import { report } from '../telemetry.js';
import { FESTIVAL_STATE, deriveHydrate, deriveCloudSave, deriveCloudApply, deriveCloudMerge, migrarTitulosAnteriores } from '../state/festival-context.js';
import { closeAuthSheet, _esRevisionActiva } from '../view/sheets.js';
import { showToast } from '../view/feedback.js';
import { state } from '../state/state.js';
import { storage } from '../storage/storage.js';
import { t } from '../i18n/i18n.js';
import { blockDuration, delayMinOf, screeningPassed, caida } from '../domain/film.js';
import { mismaSede, otraCiudad } from '../domain/festival.js';
import { equipoAlEntrar, olvidarEquipo } from './equipo.js';
import { programarAvisoRecap } from './aviso-recap.js';
import { posterModel, faltaBoleta, claveBoleta } from '../view/helpers.js';
import { ICONS } from '../view/components.js';

// Debounce timer de _cloudSave — module-local (solo _cloudSave lo usa).
let _cloudSaveTimer=null;
// Campos (state keys) editados localmente desde la última subida exitosa. El upsert
// mergea POR CAMPO contra la fila remota (deriveCloudMerge): estos suben su valor local,
// los demás conservan el remoto → no se pisa la edición concurrente de otro dispositivo.
// Se limpia al confirmar la subida (solo los campos subidos; una edición durante el await
// queda dirty y se sube en el próximo ciclo).
let _dirtyFields=new Set();
// _subiendo: hay una subida en vuelo. _falloNube: la última del festival visible no
// llegó → punto rojo y aviso (una vez por corte) hasta que una subida confirme.
let _subiendo=false, _falloNube=false;
// Canal Realtime del sync del plan EN VIVO (F0.5) — module-local.
// _planLive: el canal está SUBSCRIBED → alimenta el estado base del sync-dot.
let _planChannel=null, _planChannelKey=null, _planRerenderCb=null, _planLive=false;

export function saveWL(){ storage.setWatchlist(watchlist); _cloudSave('watchlist'); }

export function saveWatched(){ storage.setWatched(watched); _cloudSave('watched'); }
export function saveWatchedMeta(){ storage.setWatchedMeta(watchedMeta); _cloudSave('watchedMeta'); }
// sincronizarPlan — DUEÑO ÚNICO del «plan contra el catálogo vivo» (loader y
// nube). Además del sync, si una función del plan cambió de título, día u hora
// (el festival la movió y el plan la siguió por su código estable, 18 oct 2026)
// lleva con ella su retraso y su boleta, que están atados a «título|día|hora».
// Sin código no hay movidas: el sync deja la entrada intacta, como siempre.
// CAMBIO DE HORA EL MISMO DÍA (Juan, 26 dic 2026): el plan pasa a la hora nueva y
// marca la vieja (`_antes`). Si cambió de DÍA no se muda sola —puede ser
// inaceptable para quien viaja—: la fila dice a dónde se fue y ofrece
// «Actualizar». Con la SEDE igual: sigue a la nueva y marca la vieja
// (`_antesSede`), salvo que sea en otra ciudad. Los días que ya pasaron no se tocan: son lo que viviste.
const _seguirMovida=(e,f)=>f.day===e.day&&(FESTIVAL_DATES[f.day]||'')>=simTodayStr()&&!otraCiudad(e.venue,f.venue);
export function sincronizarPlan(films, alDia){
  const antes=((state.get('savedAgenda')||{}).schedule)||[];
  if(!antes.length) return;
  // Obra retirada: se sella mientras la función no haya pasado (después pudo haberse
  // visto) y el sello se queda; si la obra vuelve, se va. Se mira el catálogo ENTERO:
  // con Prensa apagada una obra puede faltar en `films` y seguir en el festival.
  // El sello NUEVO exige `alDia` (recién bajado): contra una copia vieja, una obra
  // que el festival acaba de SUMAR —y agendaste en otro teléfono— parecería retirada.
  const todas=(FESTIVAL_CONFIG[_activeFestId]||{})._todasLasFunciones||[];
  const despues=syncScheduleWithCatalog(antes, films, _seguirMovida, mismaSede).map(e=>{
    const {_retirada,...r}=e;
    return obraRetirada(e, films)&&!(todas.length&&!obraRetirada(e, todas))&&(_retirada||(alDia&&!screeningPassed(e)))?{...r,_retirada:true}:_retirada?r:e;
  });
  const mov=clavesMovidas(antes, despues);
  // clavesMovidas compara 1 a 1: el orden por hora se rehace DESPUÉS.
  const orden=mov.length?[...despues].sort((x,y)=>DAY_KEYS.indexOf(x.day)-DAY_KEYS.indexOf(y.day)||toMin(x.time)-toMin(y.time)):despues;
  state.update('savedAgenda', a=>({...a, schedule: orden}));
  // El recordatorio ya programado en el teléfono suena a la hora vieja: se rehace.
  if(mov.length||despues.some((e,i)=>caida(e)||e.venue!==antes[i].venue||funcionMovida(e, films))) setTimeout(_scheduleNotifications,0);
  _avisarCanceladas();
  if(!mov.length) return;
  const {filmDelays, ticketed}=state.snapshot();
  let fd=null, tk=null;
  mov.forEach(([v,n])=>{
    // Un retraso se reportó contra SU hora: con otra hora ya no dice nada.
    if(filmDelays&&filmDelays[v]!=null&&filmDelays[n]==null&&v.split('|').pop()===n.split('|').pop()){ fd=fd||{...filmDelays}; fd[n]=fd[v]; delete fd[v]; }
    if(ticketed&&ticketed.has(v)&&!ticketed.has(n)){ tk=tk||new Set(ticketed); tk.delete(v); tk.add(n); }
  });
  if(fd){ state.set('filmDelays', fd); saveDelays(); }
  if(tk){ state.set('ticketed', tk); saveTicketed(); }
}
// _avisarCanceladas — una función del plan se canceló: se dice UNA vez. Lo ya
// dicho se recuerda en el teléfono: el plan que baja de la nube llega sin el
// sello, y sin esa memoria el aviso saldría en cada apertura.
// Espera su turno: hay UN aviso en pantalla, y si otro la pisara quedaría dicha sin
// que nadie la leyera. Se anota recién al mostrarla.
let _cancelTo=0;
function _avisarCanceladas(){
  const pend=()=>{ const dichas=storage.getCanceladasDichas();
    return (((state.get('savedAgenda')||{}).schedule)||[]).filter(e=>e._cancelled&&!screeningPassed(e)&&!dichas.has(claveBoleta(e))); };
  clearTimeout(_cancelTo);
  if(!pend().length) return;
  const decir=()=>{
    const nuevas=pend(); if(!nuevas.length) return;
    if(+(document.getElementById('prio-toast')?.style.opacity||0)){ _cancelTo=setTimeout(decir,500); return; }
    storage.setCanceladasDichas(new Set([...storage.getCanceladasDichas(),...nuevas.map(claveBoleta)]));
    showToast(nuevas.length===1?t('refresco_plan_cancelada',{t:nuevas[0]._title||''}):t('refresco_plan_varias',{n:nuevas.length}),'info',7000);
  };
  _cancelTo=setTimeout(decir,600);
}
const _planVivo=()=>planVivo(savedAgenda&&savedAgenda.schedule,FILMS); // de acá salen avisos y tarjeta
export function saveTicketed(){ storage.setTicketed(ticketed); _cloudSave('ticketed'); _scheduleNotifications(); }
export function saveNotWatched(){ storage.setNotWatched(notWatched); _cloudSave('notWatched'); }

export function saveRating(title,rating){
  state.update('filmRatings', o => rating>0 ? {...o, [title]: rating} : state._omit(o, title));
  storage.setFilmRatings(filmRatings); _cloudSave('filmRatings');
}

export function saveAV(){ storage.setAvailability(availability); _cloudSave('availability'); }

// ── commitPlan — CHOKEPOINT de escritura del plan (PR 2, 31 jul 2026) ─────────
// TODA mutación de savedAgenda pasa por acá (guardián [plan-write-chokepoint]);
// las únicas escrituras directas permitidas son las 2 puertas de HIDRATACIÓN
// (loader + nube), que normalizan vía syncScheduleWithCatalog.
// El resultado se certifica con verifyPlan (el mismo del oráculo del planeador):
//   - en producción REPORTA y deja pasar (telemetría Sentry) — un plan raro no
//     puede brickear al usuario; el dato manda y el radar avisa.
//   - en tests (globalThis.__PLAN_STRICT__) TIRA — un flujo que produce un plan
//     inválido es un bug y el CI lo tiene que ver.
// `mutate` recibe el plan actual (puede ser null) y devuelve el siguiente
// (o null para "sin plan"). La persistencia sigue siendo del caller
// (saveSavedAgenda) — algunos flujos agrupan varias mutaciones por transacción.
export function commitPlan(mutate){
  const next=mutate(state.get('savedAgenda'));
  // El catálogo entra al certificado para que verifyPlan pueda exigir el invariante
  // del taller multi-día: están TODAS sus sesiones o ninguna. Sin él ese chequeo no
  // corre — el schedule por sí solo no sabe cuántas sesiones tiene el bloque.
  const cert=verifyPlan((next&&next.schedule)||[], {catalog:(typeof FILMS!=='undefined'&&FILMS)||null});
  if(!cert.ok){
    const msg='commitPlan: plan inválido: '+cert.violations.map(v=>v.kind+':'+(v.title||'')).join(' · ');
    if(globalThis.__PLAN_STRICT__) throw new Error(msg);
    report(new Error(msg), 'commitPlan');
  }
  state.set('savedAgenda', next);
  return next;
}

export function saveSavedAgenda(){ storage.setSavedAgenda(savedAgenda); _cloudSave('savedAgenda'); _scheduleNotifications(); }

export function savePrio(){ storage.setPrioritized(prioritized); _cloudSave('prioritized'); }

export function saveLastSlot(){ storage.setLastRemovedSlots(lastRemovedSlots); }

export function saveDelays(){ storage.setFilmDelays(filmDelays); storage.setFilmDelaysHistory(filmDelaysHistory); pushLiveActivity(); }

export function saveState(...keys){
  const all=!keys.length;
  if(all||keys.includes('wl'))      saveWL();
  if(all||keys.includes('watched')) saveWatched();
  if(all||keys.includes('notWatched')) saveNotWatched();
  if(all||keys.includes('ticketed')) saveTicketed();
  if(all||keys.includes('prio'))    savePrio();
  if(all||keys.includes('agenda'))  saveSavedAgenda();
  if(all||keys.includes('av'))      saveAV();
  if(all||keys.includes('lastslot'))saveLastSlot();
}

export function loadState(){
  try{
    // Los 9 estados por-festival se hidratan DERIVADOS de FESTIVAL_STATE
    // (festival-context.js): cada hydrate captura su lógica fina (normTitle en los
    // Sets, merge de ratings, merge por-día de availability, normalización de
    // venues). batchUpdate atómico. Fuente única con el clear de batch1.
    state.batchUpdate(deriveHydrate());
    // Heal: garantiza que todo lo que está en prioritized esté en watchlist
    state.update('watchlist', s => { let n=s; prioritized.forEach(t=>{ if(!n.has(t)) n=state._addToSet(n,t); }); return n; });
    saveWL();
    const _v = storage.getViewmodes(); if(_v.miPlan) miPlanViewMode=_v.miPlan; 
  }catch(e){report(e,'loadState');}
}

export function _cloudSave(field){
  // Qué campo cambió → merge por-campo en la subida. SIN campo = push de fila entera
  // (sign-in con nube vacía, o re-push al boot con cloudDirty persistido): la intención
  // del caller es "el plan local es la verdad" → TODOS los campos cloud quedan dirty.
  // CRÍTICO para el re-push: _dirtyFields vive en memoria y tras un reload está vacío;
  // sin esto, el merge tomaba el remoto para todo, subía la fila sin cambios y LIMPIABA
  // el flag dirty → ediciones offline perdidas en silencio (regresión cazada en auditoría).
  // RESTRICCIÓN 1 — un festival en revisión no sube nada a la nube. Su
  // programación es provisional: si el plan de un revisor se sincronizara, se
  // mezclaría con el suyo real y sobreviviría a la revisión. Queda en local, y
  // desaparece cuando el permiso caduca.
  if(_esRevisionActiva()) return;
  if(field) _dirtyFields.add(field);
  else FESTIVAL_STATE.forEach(e=>{ if(e.cloud) _dirtyFields.add(e.key); });
  if(!_sb||!_sbUser){
    // Tiene cuenta, pero sin señal la sesión no se pudo renovar: el cambio queda
    // marcado para subir. Antes no se anotaba y la nube lo pisaba después.
    if(storage.getCuenta()){ storage.setCloudDirty(true); if(navigator.onLine===false) _avisarFalloNube(); }
    return;
  }
  if(_sbUser.is_anonymous) return; // anon = solo identidad de reportes, no sync de plan
  // Hay mutación local pendiente de subir → dirty. El boot-load no debe pisarla.
  storage.setCloudDirty(true);
  _sbShowSyncDot('dirty'); // ámbar mientras hay cambio local sin subir
  clearTimeout(_cloudSaveTimer);
  _cloudSaveTimer=setTimeout(_doCloudSave,2000);
}

// _doCloudSave — sube el plan del festival ACTIVO AL MOMENTO de invocarse. El
// festival_id y los arrays (watchlist/…) se capturan síncronamente al construir el
// objeto (antes del primer await) → si se llama con los globals correctos, sube esos.
async function _doCloudSave(){
  _cloudSaveTimer=null;
  if(!_sb||!_sbUser||_sbUser.is_anonymous) return;
  // Capturar festival + su storageKey ANTES del await. El upsert async puede
  // resolver tras un cambio de festival (garantizado por _flushCloudSave, que
  // dispara esto al tope de loadFestival). Los flags cloud_at/cloud_dirty se
  // escriben al festival QUE SE GUARDÓ (_sk), no al activo actual — si no, se
  // marcaba el festival equivocado y el otro quedaba dirty para siempre.
  const _fest=_activeFestId, _sk=FESTIVAL_CONFIG[_fest]?.storageKey;
  // Snapshot SÍNCRONO (antes de todo await): la fila local y qué campos venían dirty.
  // Un edit durante el await NO entra en este snapshot → re-marca _dirtyFields y sube en
  // el próximo ciclo (no se pierde, no se limpia de más).
  const _localRow=deriveCloudSave(), _uid=_sbUser.id;
  // Capturar el SET vivo (no solo su binding): _flushCloudSave lo reasigna a uno nuevo en
  // la frontera de festival → la limpieza-al-éxito de esta subida saliente debe tocar SU
  // set, no el del festival entrante (si no, borraba un campo que el entrante acaba de marcar).
  const _dirtySet=_dirtyFields;
  const _dirtySnap=new Set(_dirtySet);
  // Se vacía al SALIR, no al llegar: un segundo cambio al mismo campo durante el viaje
  // queda anotado y sube después. Si la subida falla, lo que iba vuelve al set.
  _dirtySet.clear();
  _subiendo=true;
  try{
    const _ts=new Date().toISOString();
    // Merge por-campo contra la fila remota fresca: releer lo que hay en la nube y subir
    // local solo en los campos que ESTE dispositivo tocó; los demás conservan el valor
    // remoto → una edición concurrente de otro dispositivo a OTRO campo no se pisa. Si la
    // lectura falla NO se sube a ciegas (pisaría lo del otro dispositivo): queda pendiente.
    // supabase-js no lanza: el fallo viene en `error`, y sin mirarlo parecía guardado.
    const{data:_remote,error:_e1}=await _sb.from('user_festival_state').select('*')
      .eq('user_id',_uid).eq('festival_id',_fest).maybeSingle();
    if(_e1) throw _e1;
    const _row=deriveCloudMerge(_localRow, _remote||null, _dirtySnap);
    const{error:_e2}=await _sb.from('user_festival_state').upsert({
      user_id:_uid,
      festival_id:_fest,
      ..._row,
      updated_at:_ts
    },{onConflict:'user_id,festival_id'});
    if(_e2) throw _e2;
    storage.setCloudSyncedAt(_ts, _sk);
    if(!_dirtySet.size) storage.setCloudDirty(false, _sk);
    if(_fest===_activeFestId){ _falloNube=false; _sbShowSyncDot('ok'); } // el dot refleja el festival visible
    // El plan ya está en la nube → el reloj puede releerlo (solo si subió savedAgenda)
    if(_dirtySnap.has('savedAgenda')) window.__otfPushWatchPlan?.(_fest);
  }catch(e){
    _dirtySnap.forEach(f=>_dirtySet.add(f));
    if(navigator.onLine!==false&&!_falloNube) report(e,'cloudSave'); // sin señal es lo esperado; y una vez por corte
    if(_fest===_activeFestId){ // queda dirty → reintenta solo (online, volver a la app, 30 s)
      _avisarFalloNube();
      if(!_cloudSaveTimer) _cloudSaveTimer=setTimeout(_doCloudSave,30000);
    }
  }finally{ _subiendo=false; }
}

function _avisarFalloNube(){
  if(!_falloNube) showToast(`${ICONS.cloudOff}<span>${t('nube_falta_guardar')}</span>`,'info',6000);
  _falloNube=true;
  _sbShowSyncDot('err');
}

// reintentarNube — sube ya lo pendiente del festival abierto (volvió la señal o la
// app). Si se sabe qué campos cambiaron, solo esos; tras reabrir no se sabe → todos.
export function reintentarNube(){
  if(_subiendo||!storage.getCloudDirty()) return;
  if(!_dirtyFields.size||!_sb||!_sbUser) return _cloudSave();
  clearTimeout(_cloudSaveTimer);
  _cloudSaveTimer=setTimeout(_doCloudSave,500);
}

// bajarOSubir — dueño único del encuentro con la nube al abrir o iniciar sesión: baja
// y, si no aplicó nada, sube lo que falte. Con error de red (null) NO se sube el plan
// del teléfono: antes «no pude leer» valía igual que «la nube está vacía» y lo pisaba.
export async function bajarOSubir(opts){
  const r=await _cloudLoad(opts);
  if(r===true) return true;
  if(storage.getCloudDirty()) reintentarNube();
  else if(r===false&&_hasLocalPlan()) _cloudSave();
  return false;
}

// _flushCloudSave — dispara YA el save pendiente (si hay timer armado) con los
// globals ACTUALES. Se llama al TOPE de loadFestival, antes de swapear el estado:
// así una edición del festival que estás dejando se sube a SU fila y no se pierde
// (el debounce de 2s dispararía luego con los globals del festival nuevo → subía
// una fila redundante y la edición vieja quedaba sin subir). Bug cazado en la
// auditoría de festivales simultáneos.
export function _flushCloudSave(){
  if(_cloudSaveTimer){
    clearTimeout(_cloudSaveTimer); _cloudSaveTimer=null;
    _doCloudSave(); // captura festival_id + arrays + _dirtySet actuales (aún los del saliente)
  }
  // Slate limpio de campos dirty para el festival entrante. La subida saliente en vuelo
  // ya capturó SU set (arriba) → esta reasignación no la afecta. Se corre siempre (aun sin
  // timer), para no arrastrar dirty de un upload saliente fallido al festival entrante.
  _dirtyFields=new Set();
  _falloNube=false; // el punto habla del festival visible
}

// _cloudGuardSkip — decisión PURA del boot-load multi-dispositivo. true = NO
// aplicar la nube. Aislada para testear la matriz de conflictos sin Supabase.
//   guard=false (SIGN-IN) → nunca skip: la nube gana (restaurar cuenta).
//   guard=true (BOOT):
//     · dirty (ediciones locales sin subir) → skip (que _cloudSave las empuje).
//     · local ya al día/adelante (cloudUpdatedAt <= localSyncedAt) → skip.
//     · si no hay localSyncedAt (primera vez) o la nube es más nueva → aplicar.
export function _cloudGuardSkip({guard, dirty, cloudUpdatedAt, localSyncedAt}){
  if(!guard) return false;
  if(dirty) return true;
  if(localSyncedAt && cloudUpdatedAt && cloudUpdatedAt<=localSyncedAt) return true;
  return false;
}

// _cloudLoad — baja el plan de la nube. true = aplicó datos; false = la nube está
//   VACÍA (se puede subir el plan local); null = no se sabe o no toca (error de red,
//   el guard saltó, cambió el festival). Se usa vía bajarOSubir.
//   opts.guard=true (BOOT): multi-dispositivo. Ver _cloudGuardSkip.
//   Sin guard (SIGN-IN): la nube gana siempre — el usuario firma para restaurar.
export async function _cloudLoad(opts){
  if(!_sb||!_sbUser) return null;
  const _guard = !!(opts&&opts.guard);
  // Festival al momento de disparar la consulta. Se re-verifica tras el await: si el
  // usuario cambió de festival mientras la nube respondía (red lenta de cine), NO
  // aplicar — si no, el plan del festival A se escribiría bajo las claves del B.
  // Bug cazado en la auditoría de festivales simultáneos (mismo guard que delays-cloud).
  const _fest=_activeFestId;
  try{
    const{data,error}=await _sb
      .from('user_festival_state')
      .select('*')
      .eq('user_id',_sbUser.id)
      .eq('festival_id',_fest)
      .maybeSingle();
    if(_fest!==_activeFestId) return null; // el usuario cambió de festival durante el await
    if(error) return null;
    if(!data) return false; // Sin datos en nube — conservar local y subirlo
    if(_cloudGuardSkip({guard:_guard, dirty:storage.getCloudDirty(), cloudUpdatedAt:data.updated_at, localSyncedAt:storage.getCloudSyncedAt()})) return null;
    // Boot/sign-in: aplicar solo campos NO vacíos (defensivo — una fila incompleta
    // no debe borrar datos locales). El Realtime usa wholesale (ver _applyCloudRow).
    const _sueltos=storage.getCloudSyncedAt()?null:{watchlist:[...watchlist],watched:[...watched],prioritized:[...prioritized]};
    // Ya sincronizado, sin cambios propios y con la nube más nueva: la fila es la verdad,
    // vacíos incluidos (si no, lo quitado en otro teléfono volvía). Columna nula = nunca
    // se subió → vale lo local; el Plan nulo sí es un Plan vaciado.
    const _manda=_guard&&!!storage.getCloudSyncedAt();
    if(_manda){ const _aca=deriveCloudSave(); Object.keys(_aca).forEach(k=>{ if(data[k]==null&&k!=='saved_agenda') data[k]=_aca[k]; }); }
    const _ok=_applyCloudRow(data, {wholesale:_manda});
    if(_ok&&_sueltos) _sumarSueltos(_sueltos);
    return _ok;
  }catch(e){report(e,'cloudLoad');return null;}
}

// _sumarSueltos — lo marcado SIN cuenta se suma a lo que la cuenta ya tenía; antes la
//   nube lo reemplazaba sin avisar. Solo si este teléfono nunca sincronizó el festival:
//   si ya lo hizo, un título que falta en la nube es uno que se quitó. El Plan guardado
//   de la cuenta manda, y las prioridades se suman hasta el tope.
export function _sumarSueltos(antes){
  const wl=new Set([...watchlist,...antes.watchlist]);
  const w=new Set([...watched,...antes.watched.filter(x=>!notWatched.has(x))]);
  const pr=new Set(prioritized);
  antes.prioritized.forEach(x=>{ if(pr.size<PRIO_LIMIT) pr.add(x); });
  const _set={watchlist:[wl,watchlist],watched:[w,watched],prioritized:[pr,prioritized]};
  for(const [k,[nuevo,actual]] of Object.entries(_set)){
    if(nuevo.size===actual.size) continue;
    state.set(k,nuevo);
    storage['set'+k[0].toUpperCase()+k.slice(1)](nuevo);
    _cloudSave(k);
  }
}

// _applyCloudRow — aplica una fila de user_festival_state al estado local y persiste
//   SIN eco a la nube (no llama saveX → _cloudSave). Deja el dispositivo en sync con
//   data.updated_at.
//   wholesale=false (boot/sign-in): solo pisa campos NO vacíos — una fila incompleta
//     no borra datos locales.
//   wholesale=true (Realtime): la fila es el estado AUTORITATIVO del otro dispositivo
//     → refleja también los borrados (campos que quedaron vacíos).
export function _applyCloudRow(data, opts){
  if(!data) return false;
  const whole=!!(opts&&opts.wholesale);
  // Qué aplicar DERIVADO de FESTIVAL_STATE (festival-context.js): cada entrada con
  // cloud decide su valor según whole (Realtime autoritativo) vs parcial (boot: solo
  // no-vacíos, con merge para ratings/availability). Mismo comportamiento previo.
  const _u=deriveCloudApply(data, whole);
  if(Object.keys(_u).length) state.batchUpdate(_u);
  // La nube puede traer lo guardado bajo un título que el festival ya cambió.
  if(FILMS&&FILMS.length) migrarTitulosAnteriores(FILMS);
  // El plan que llega de la nube es una copia congelada de OTRO momento (u otro
  // dispositivo con catálogo viejo). Se re-deriva contra el catálogo vivo — la
  // misma normalización del loader; ver syncScheduleWithCatalog. Solo si FILMS
  // ya existe (en boot temprano no hay catálogo todavía; el loader la corre después).
  if(_u.savedAgenda&&_u.savedAgenda.schedule&&FILMS&&FILMS.length) sincronizarPlan(FILMS);
  // Persistir en local (identidad de arrays/Sets vía globals bridgeados).
  storage.setWatchlist(watchlist);storage.setWatched(watched);storage.setNotWatched(notWatched);storage.setWatchedMeta(watchedMeta);storage.setTicketed(ticketed);
  storage.setPrioritized(prioritized);storage.setSavedAgenda(savedAgenda);
  storage.setAvailability(availability);storage.setFilmRatings(filmRatings);
  storage.setCloudSyncedAt(data.updated_at||new Date().toISOString());
  storage.setCloudDirty(false);
  // Reprogramar notificaciones locales del plan aplicado. Idempotente.
  _scheduleNotifications();
  return true;
}

// ── Sync del plan EN VIVO (F0.5) — Realtime de user_festival_state ─────────────
// Base para festival en tiempo real + Apple Watch. Espeja el patrón de delays-cloud.

export function setPlanRerender(cb){ _planRerenderCb=cb; }
function _planRerender(){ if(typeof _planRerenderCb==='function'){ try{ _planRerenderCb(); }catch(e){ /* noop */ } } }

// _shouldApplyRealtimeRow — decisión PURA para un evento Realtime entrante. true =
//   aplicar la fila. Evita el eco de la propia escritura y filas viejas, y NO pisa
//   ediciones locales sin subir (dirty → la nuestra gana y se sube en su debounce).
//   Aislada para testear sin Supabase (como _cloudGuardSkip).
export function _shouldApplyRealtimeRow({rowUpdatedAt, localSyncedAt, dirty}){
  if(!rowUpdatedAt) return false;
  if(dirty) return false;                                        // edición local pendiente → no pisar
  if(localSyncedAt && rowUpdatedAt<=localSyncedAt) return false; // eco propio / fila vieja
  return true;
}

// subscribePlanCloud — (re)suscribe a los cambios del plan del propio usuario. La RLS
//   own_select (auth.uid()=user_id) ya scope las filas al usuario; el handler filtra
//   además por festival activo. Idempotente por (user, festival). Requiere email.
//   Lo llaman loader.js (al cargar festival) y auth.js (INITIAL_SESSION/SIGNED_IN).
export async function subscribePlanCloud(){
  if(!_sb||!_sbUser||_sbUser.is_anonymous||!_activeFestId) return;
  const key=_sbUser.id+'|'+_activeFestId;
  if(_planChannelKey===key && _planChannel) return; // ya suscrito a este (user,festival)
  if(_planChannel){ try{ _sb.removeChannel(_planChannel); }catch(e){ /* noop */ } _planChannel=null; }
  _planChannelKey=key;
  const fest=_activeFestId, uid=_sbUser.id;
  // CRÍTICO: el socket de Realtime necesita el JWT ANTES de suscribir, o la RLS
  // auth.uid()=user_id lo trata como anónimo y entrega CERO eventos (docs: "set the
  // token before connecting to a Channel"). setAuth aquí garantiza el orden aunque el
  // handler de auth aún no haya corrido (carrera de arranque en WKWebView).
  try{ const{data:{session}}=await _sb.auth.getSession(); if(session?.access_token) await _sb.realtime.setAuth(session.access_token); }catch(e){ /* noop */ }
  // CARRERA (mismo patrón que delays-cloud, cazado por T39): si (user,festival)
  // cambió durante el await, abortar — si no, quedaba un canal zombie suscrito y
  // el próximo _sb.channel() del mismo topic fallaba con ".on() after subscribe()".
  if(_planChannelKey!==key) return;
  try{
    const _zombie=_sb.getChannels && _sb.getChannels().find(c=>c.topic==='realtime:ufs-'+key);
    if(_zombie) _sb.removeChannel(_zombie);
  }catch(e){ /* noop */ }
  _planChannel=_sb.channel('ufs-'+key)
    .on('postgres_changes',
      { event:'*', schema:'public', table:'user_festival_state', filter:'user_id=eq.'+uid },
      (payload)=>{
        const row=payload.new;
        if(!row||row.festival_id!==fest) return; // otro festival del mismo usuario
        // El canal es de `fest`; si ese festival ya NO es el activo (el usuario cambió
        // y este canal viejo aún no se tumbó), NO aplicar — _applyCloudRow persiste con
        // las claves del festival ACTIVO → escribiría datos de `fest` bajo otro festival.
        if(fest!==_activeFestId) return;
        if(!_shouldApplyRealtimeRow({rowUpdatedAt:row.updated_at, localSyncedAt:storage.getCloudSyncedAt(), dirty:storage.getCloudDirty()})) return;
        if(_applyCloudRow(row,{wholesale:true})) _planRerender();
      })
    .subscribe((status)=>{
      // Estado del canal → sync-dot: verde fijo solo mientras está SUBSCRIBED.
      // realtime-js reintenta solo tras TIMED_OUT/CLOSED; el punto refleja cada transición.
      _planLive=(status==='SUBSCRIBED');
      _sbShowSyncDot('live');
    });
}

// unsubscribePlanCloud — teardown del canal (sign-out). Apaga el punto.
export function unsubscribePlanCloud(){
  if(_planChannel){ try{ _sb.removeChannel(_planChannel); }catch(e){ /* noop */ } }
  _planChannel=null; _planChannelKey=null; _planLive=false;
  _sbShowSyncDot('live'); // recomputa el base → oculto (sin canal)
}

// _hasLocalPlan — ¿hay algo en el plan local? Anti-clobber: en el primer sign-in NO
//   subimos un plan vacío (evita plantar una fila vacía que pise datos buenos de otro
//   dispositivo — el bug del "dispositivo vacío gana").
export function _hasLocalPlan(){
  return watchlist.size>0 || watched.size>0 || prioritized.size>0 || !!(savedAgenda&&savedAgenda.schedule&&savedAgenda.schedule.length);
}

// ── Cuenta demo para la revisión de App Store (21 sep 2026) ───────────────────
// Guideline 2.1: el login es un código por email y el revisor no puede recibirlo.
// Para ESTE email el código es fijo y lo canjea la Edge Function demo-auth por un
// pase de un solo uso (mismo mecanismo que el reloj); la sesión que resulta es
// normal. Ningún otro email pasa por acá. La cuenta solo tiene un plan de muestra.
const DEMO_REVIEW_EMAIL='demo@otrofestiv.app';
const _esDemo=email=>String(email||'').trim().toLowerCase()===DEMO_REVIEW_EMAIL;

async function _sbSignIn(email){
  if(!_sb) return {error:'no client'};
  storage.olvidarCierreEquipo(); // quiere entrar: un cierre que quedó a medias ya no corre
  if(_esDemo(email)) return {error:null}; // no se manda ningún email: el código es fijo
  const{error}=await _sb.auth.signInWithOtp({
    email,
    options:{shouldCreateUser:true}
  });
  return{error};
}

export async function _sbSignOut(){
  if(!_sb) return;
  olvidarEquipo();
  const r=await _sb.auth.signOut();
  // Sin red la sesión sigue guardada: la marca queda y se cierra al volver a abrir.
  if(!r?.error) storage.olvidarCierreEquipo();
  storage.setCuenta(''); _falloNube=false;
  _sbUser=null;
  _sbUpdateUI();
}

export function _sbUpdateUI(){
  const btn=document.getElementById('auth-btn');
  const av=document.getElementById('auth-avatar');
  if(!btn) return;
  if(_sbUser && !_sbUser.is_anonymous){
    const initial=(_sbUser.email||'?')[0].toUpperCase();
    if(av) av.textContent=initial;
    btn.title=_sbUser.email;
    btn.classList.add('signed-in');
  } else {
    if(av) av.textContent='';
    btn.title=t('aria_sincronizar');
    btn.classList.remove('signed-in');
  }
}

// _sbShowSyncDot — punto de estado en el botón de cuenta (F0.5).
//   'live' (verde) = canal Realtime conectado · 'dirty' (ámbar) = cambio local
//   pendiente de subir · 'err' (rojo) = la última subida falló · 'ok' = subida
//   exitosa → vuelve al estado BASE (verde si el canal sigue vivo, oculto si no).
//   _planLive lo mantiene el status callback de subscribePlanCloud.
export function _sbShowSyncDot(state){
  const dot=document.getElementById('sync-dot');
  if(!dot) return;
  if(_falloNube){ dot.className='sync-dot sync-err'; return; } // el rojo se va solo cuando sube
  if(state==='ok'||state==='live'){ dot.className=_planLive?'sync-dot sync-live':'sync-dot'; return; }
  dot.className='sync-dot sync-'+state;
}

export async function submitAuthEmail(){
  const inp=document.getElementById('auth-email-inp');
  const btn=document.getElementById('auth-send-btn');
  const msg=document.getElementById('auth-msg');
  const email=(inp?.value||'').trim();
  if(!email||!email.includes('@')){msg.textContent=t('auth_email_hint');return;}
  btn.disabled=true;btn.textContent=t('auth_enviando');
  const{error}=await _sbSignIn(email);
  if(error){
    msg.textContent=t('toast_envio_err');
    btn.disabled=false;btn.textContent=t('auth_enviar_cod');
  } else {
    msg.textContent='';
    // Guardar email para verificación OTP
    document.getElementById('auth-otp-email').textContent=email;
    document.getElementById('auth-sheet-step1').style.display='none';
    document.getElementById('auth-sheet-step2').style.display='block';
    setTimeout(()=>document.getElementById('auth-otp-inp')?.focus(),300);
  }
}

export async function submitOTP(){
  const email=document.getElementById('auth-otp-email').textContent;
  const token=(document.getElementById('auth-otp-inp')?.value||'').trim();
  const btn=document.getElementById('auth-otp-btn');
  const msg=document.getElementById('auth-otp-msg');
  if(!token||token.length<6){msg.textContent=t('auth_cod_hint');return;}
  btn.disabled=true;btn.textContent=t('auth_verificando');
  try{
    let error;
    if(_esDemo(email)){
      const r=await _sb.functions.invoke('demo-auth',{body:{email,code:token}});
      const th=r?.data?.token_hash;
      ({error}=th?await _sb.auth.verifyOtp({token_hash:th,type:'email'}):{error:r?.error||new Error('demo')});
    } else {
      ({error}=await _sb.auth.verifyOtp({email,token,type:'email'}));
    }
    if(error){
      msg.textContent=t('toast_cod_mal');
      btn.disabled=false;btn.textContent=t('av_confirmar');
    } else {
      closeAuthSheet();
      // Reset steps
      document.getElementById('auth-sheet-step1').style.display='block';
      document.getElementById('auth-sheet-step2').style.display='none';
      document.getElementById('auth-otp-inp').value='';
      equipoAlEntrar();
    }
  }catch(e){
    msg.textContent=t('toast_algo_mal');
    btn.disabled=false;btn.textContent=t('av_confirmar');
  }
}

export async function deleteAccount(){
  if(!_sb||!_sbUser) return;
  const btn=document.getElementById('auth-delete-btn');
  if(!btn) return;
  // Confirmación inline
  if(!btn.dataset.confirmed){
    btn.dataset.confirmed='1';
    btn.textContent=t('auth_eliminar_confirm');
    btn.style.fontWeight='var(--w-bold)'; const pierde=document.getElementById('auth-eliminar-aviso'); if(pierde) pierde.hidden=false; // qué se borra, justo al confirmar
    setTimeout(()=>{
      if(btn.dataset.confirmed){
        delete btn.dataset.confirmed;
        btn.textContent=t('auth_eliminar');
        btn.style.fontWeight=''; if(pierde) pierde.hidden=true;
      }
    },4000);
    return;
  }
  // Segunda pulsación — ejecutar
  btn.disabled=true;
  btn.textContent=t('auth_eliminando');
  try{
    const{error}=await _sb.rpc('delete_user');
    if(error) throw error;
    olvidarEquipo(true);
    await _sbSignOut();
    closeAuthSheet();
    showToast(t('toast_cuenta_eliminada'),'info');
  }catch(e){
    btn.disabled=false;
    btn.textContent=t('auth_eliminar');
    delete btn.dataset.confirmed;
    btn.style.fontWeight='';
    showToast(t('toast_error_generico',{msg:e.message}),'err');
  }
}

export async function signOutAndClose(){
  await _sbSignOut();
  closeAuthSheet();
  // Reset steps
  document.getElementById('auth-sheet-step1').style.display='block';
  document.getElementById('auth-sheet-step3').style.display='none';
}

// _notifBase — rango de IDs de notificación PROPIO de cada festival (bloque de 100).
// Antes todos compartían 1000–1999 → guardar el plan de un festival CANCELABA los
// recordatorios del otro (auditoría de festivales simultáneos). El índice en
// FESTIVAL_CONFIG (orden de declaración, estable) da un base determinista y sin
// colisión hasta ~90 festivales. Fuera del wrapper nativo esto es inerte.
const _NOTIF_SLOT=100;
function _notifBase(festId){
  const idx=Object.keys(FESTIVAL_CONFIG).indexOf(festId);
  return 1000+(idx<0?0:idx)*_NOTIF_SLOT; // festId desconocido → base 1000 (defensivo)
}

// _planAvisos — DUEÑO ÚNICO de qué avisos genera el Plan (Android e iPhone leen
// de acá; copy aprobado por Juan, 26 sep 2026). Dos tipos:
//   · 30 min antes de cada actividad: título = la obra, cuerpo = «Empieza en 30 min · sede».
//   · «Ir a las dos»: a la hora de SALIDA, «Es hora de salir» + la siguiente con su hora.
// Instantes ABSOLUTOS en la zona del festival (_festDate aplica TZ_OFFSET — bug de
// Argentina, 21 jul 2026: sin offset sonaban corridos desde otra zona).
function _planAvisos(){
  const out=[];
  const sch=_planVivo();
  const now=simNow().getTime(); // = Date.now() en producción; el reloj simulado en tests
  const at=(day,time)=>{ const d=FESTIVAL_DATES[day]; if(!d||!time) return null; const x=_festDate(d,time); return isNaN(x.getTime())?null:x; };
  sch.forEach((s,i)=>{
    if(i>=_NOTIF_SLOT/2) return; // mitad para «30 min antes», mitad para salidas
    const start=at(s.day,s.time); if(!start) return;
    const n=new Date(start.getTime()-30*60000);
    if(n.getTime()>now) out.push({slot:i, title:s._title||'', body:t('aviso_empieza',{venue:s.venue||''}), at:n});
    if(s.salida){
      const sal=at(s.day,s.salida); if(!sal||sal.getTime()<=now) return;
      // la siguiente = la primera del mismo día que empieza después de la salida
      const sig=sch.filter(x=>x!==s&&x.day===s.day).map(x=>({x,st:at(x.day,x.time)}))
        .filter(o=>o.st&&o.st>=sal).sort((a,b)=>a.st-b.st)[0];
      if(sig&&_NOTIF_SLOT/2+i<_SLOT_BOLETA0) out.push({slot:_NOTIF_SLOT/2+i, title:t('aviso_salir'),
        body:t('aviso_salir_body',{title:sig.x._title||'',h:sig.x.time,venue:sig.x.venue||''}), at:sal});
    }
  });
  // «Tu festival» (#1055, F3): UN aviso al día siguiente del cierre, 10:00 hora
  // del festival, que abre Mi Plan. Solo si habrá algo que contar: lo visto
  // previsto (marcado ∪ Plan − «no la vi») > 0. Se recalcula con cada cambio,
  // así que negar todo lo del Plan lo retira. Copy aprobado por Juan (9 oct).
  const rec=_avisoRecap(now);
  if(rec) out.push(rec);
  out.push(..._avisosBoleta(now));
  return out;
}

const _SLOT_RECAP=_NOTIF_SLOT-1;   // último del bloque del festival; las salidas no lo pisan
// Boleta (#1077): un aviso por día del festival, en los 12 slots antes del recap
// (las salidas se cortan en _SLOT_BOLETA0; un festival de más de 12 días deja
// sin víspera a los últimos, y se cuenta en el comentario y no en silencio).
const _DIAS_BOLETA=12, _SLOT_BOLETA0=_SLOT_RECAP-_DIAS_BOLETA;

// _avisosBoleta — la víspera de cada día, 20:00 hora del festival: «2 funciones
// de mañana sin boleta» y los títulos. Solo pagas, sin marcar y vivas
// (faltaBoleta, el mismo dueño que la banda de Mi Plan). Se recalcula con cada
// cambio: marcar la última retira el aviso. Copy aprobado por Juan (#1077).
function _avisosBoleta(now){
  const out=[], sch=((savedAgenda&&savedAgenda.schedule)||[]).filter(s=>!caida(s));
  const dias=Object.keys(FESTIVAL_DATES||{}).filter(k=>FESTIVAL_DATES[k]).sort((a,b)=>FESTIVAL_DATES[a].localeCompare(FESTIVAL_DATES[b]));
  const films=(typeof FILMS!=='undefined'?FILMS:[]);
  dias.slice(0,_DIAS_BOLETA).forEach((k,idx)=>{
    const vistos=new Set();
    const faltan=sch.filter(s=>{ if(s.day!==k) return false; const c=claveBoleta(s); if(vistos.has(c)) return false; vistos.add(c);
      return faltaBoleta(s, films.find(f=>f.title===s._title&&f.day===s.day&&f.time===s.time)||films.find(f=>f.title===s._title)); });
    if(!faltan.length) return;
    // la víspera, sin pasar por zonas: aritmética sobre la fecha del festival
    const [y,m,dd]=FESTIVAL_DATES[k].split('-').map(Number), ant=new Date(Date.UTC(y,m-1,dd-1));
    const p2=n=>String(n).padStart(2,'0');
    const at=_festDate(`${ant.getUTCFullYear()}-${p2(ant.getUTCMonth()+1)}-${p2(ant.getUTCDate())}`,'20:00');
    if(isNaN(at.getTime())||at.getTime()<=now) return;
    const tit=faltan.map(s=>s._title||'');
    const cuerpo=tit.length<=3
      ? (tit.length===1?tit[0]:`${tit.slice(0,-1).join(', ')} ${t('misc_y')} ${tit[tit.length-1]}`)
      : `${tit.slice(0,2).join(', ')} ${t('misc_y')} ${t('aviso_boleta_mas',{k:tit.length-2})}`;
    out.push({slot:_SLOT_BOLETA0+idx, title:faltan.length===1?t('aviso_boleta_1'):t('aviso_boleta_n',{n:faltan.length}),
      body:cuerpo+'.', at, abrir:'miplan', filtro:'sinboleta', dia:k});
  });
  return out;
}
function _avisoRecap(now){
  const dias=Object.values(FESTIVAL_DATES||{}).filter(Boolean).sort();
  const ultimo=dias[dias.length-1]; if(!ultimo) return null;
  const sch=((savedAgenda&&savedAgenda.schedule)||[]).filter(s=>!caida(s));
  const previstas=new Set([...watched, ...sch.map(s=>s._title).filter(Boolean)]);
  notWatched.forEach(x=>previstas.delete(x));
  if(!previstas.size) return null;
  // El día siguiente sin pasar por zonas: aritmética sobre la fecha del festival.
  const [y,m,dd]=ultimo.split('-').map(Number), sig=new Date(Date.UTC(y,m-1,dd+1));
  const p2=n=>String(n).padStart(2,'0');
  const at=_festDate(`${sig.getUTCFullYear()}-${p2(sig.getUTCMonth()+1)}-${p2(sig.getUTCDate())}`,'10:00');
  if(isNaN(at.getTime())||at.getTime()<=now) return null;
  const nombre=(FESTIVAL_CONFIG[_activeFestId]||{}).name||'';
  return {slot:_SLOT_RECAP, title:t('aviso_recap'), body:t('aviso_recap_body',{festival:nombre}), at, abrir:'miplan'};
}

// ── Live Activity del iPhone (fase 1, aprobada por Juan el 28 sep 2026) ──────
// DUEÑO ÚNICO de «qué función va en la tarjeta»: la que está EN CURSO o, si no hay,
// la próxima del festival activo que empiece dentro de 1 h (Juan, 14 oct 2026:
// 2 h ocupaba la pantalla mientras veías otra cosa; Apple pide que aparezca cuando se espera). Horas REALES (con el
// retraso marcado): las mismas cuentas que Mi Plan y el reloj, así que nunca se
// contradicen. Sin función → item null y el iPhone cierra la tarjeta.
// Solo existe en el wrapper de iOS (messageHandler «liveActivity»); en el resto no hace nada.
export function _planLiveActivity(){
  const sch=_planVivo();
  const now=simNow().getTime();
  const cands=[];
  for(const s of sch){
    const d=FESTIVAL_DATES[s.day]; if(!d||!s.time) continue;
    const st0=_festDate(d,s.time); if(isNaN(st0.getTime())) continue;
    const dl=delayMinOf(s);
    const start=st0.getTime()+dl*60000;
    const end=start+(blockDuration(s)||90)*60000;
    if(end<=now||start-now>3600*1000) continue;
    cands.push({s,start,end,dl,st0:st0.getTime()});
  }
  cands.sort((a,b)=>a.start-b.start);
  const c=cands[0];
  if(!c) return null;
  const f=(typeof FILMS!=='undefined'?FILMS:[]).find(x=>x.title===c.s._title&&x.day===c.s.day&&x.time===c.s.time)||c.s;
  // El marco lo decide el dueño único del póster (posterModel): mismo criterio que la app.
  const pm=posterModel(f)||{};
  const src=pm.src||f.poster||'';
  const poster=src&&!/^data:/.test(src)?new URL(src,location.origin).href:null;
  return { key:`${c.s._title}|${c.s.day}|${c.s.time}`, title:c.s._title||f.title||'', venue:c.s.venue||'',
    start:c.start, end:c.end, delayMin:c.dl, poster, posterEditorial:pm.kind==='editorial',
    kindLabel:f.type==='event'&&f.event_kind?String(f.event_kind).toUpperCase():null };
}
export function pushLiveActivity(){
  const _wk=window.webkit?.messageHandlers?.liveActivity;
  if(!_wk) return;
  try{ _wk.postMessage({festival:_activeFestId||'', lang:(typeof _lang==='string'?_lang:'es'), item:_planLiveActivity()}); }
  catch(e){ console.warn('liveActivity:',e); }
}

async function _scheduleNotifications(){
  pushLiveActivity();
  programarAvisoRecap();
  // iPhone (wrapper SwiftUI, sin Capacitor): el puente «notifications» programa
  // los avisos con UNUserNotificationCenter. Le pasamos la lista entera del
  // festival y él reemplaza la anterior (27 sep 2026).
  const _wk=window.webkit?.messageHandlers?.notifications;
  if(_wk){
    try{
      _wk.postMessage({festival:_activeFestId||'', avisos:_planAvisos().map(a=>({id:String(a.slot),title:a.title,body:a.body,at:a.at.getTime(),...(a.abrir?{abrir:a.abrir}:{}),...(a.filtro?{filtro:a.filtro,dia:a.dia}:{})}))});
    }catch(e){console.warn('Notifications (iOS) error:',e);}
    return;
  }
  if(!window.Capacitor?.isNativePlatform()) return;
  try{
    const {LocalNotifications}=window.Capacitor.Plugins;
    // Solicitar permiso si no se tiene
    const perm=await LocalNotifications.requestPermissions();
    if(perm.display!=='granted') return;
    // Cancelar solo los recordatorios de ESTE festival (no los del otro simultáneo)
    await _cancelNotifications();
    if(!savedAgenda?.schedule?.length&&!watched.size) return;
    const _base=_notifBase(_activeFestId);
    const notifications=_planAvisos().map(a=>({
      id:_base+a.slot, title:a.title, body:a.body,
      schedule:{at:a.at,allowWhileIdle:true}, sound:null, extra:a.abrir?{abrir:a.abrir,...(a.filtro?{filtro:a.filtro,dia:a.dia}:{})}:null
    }));
    if(notifications.length){
      await LocalNotifications.schedule({notifications});
    }
  }catch(e){console.warn('Notifications error:',e);}
}

async function _cancelNotifications(){
  if(!window.Capacitor?.isNativePlatform()) return;
  try{
    const {LocalNotifications}=window.Capacitor.Plugins;
    const pending=await LocalNotifications.getPending();
    // Solo el rango de ESTE festival — no tocar los recordatorios de otro simultáneo.
    const _base=_notifBase(_activeFestId);
    const toCancel=pending.notifications.filter(n=>n.id>=_base&&n.id<_base+_NOTIF_SLOT);
    if(toCancel.length) await LocalNotifications.cancel({notifications:toCancel});
  }catch(e){}
}
