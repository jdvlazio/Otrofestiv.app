// ── src/controller/handlers.js ────────────────────────────────────────────────
// p8 Step 7d-3 — Capa orquestadora del controller (último del controller-core):
// mutators (toggleWL/setDelay/...) + filters (filterByX/setProgramaX) + composites
// (_closePelAndRemove/_navTo/...) + scenario ops. Importa overlays + sheets-
// controller + pipeline + persistence + calc + view. normTitle/selectedIdx vía
// bridge. _ctaRemovedTimer module-local;

import { MAX_REMEMBERED_SLOTS } from '../config.js';
import { ICONS, escXML, parseProgramTitle } from '../view/components.js';
import { closeAuthSheet, closeCitySheet, closePrioLimit } from '../view/sheets.js';
import { showActionModal, showToast } from '../view/feedback.js';
import { _renderProgramaContent, lugarClose, render, renderNoticesBanner, _noticeKey, scrollDtabsToActive } from '../view/programa.js';
import { renderAgenda, updateCardState, updateHorarioPrioBtn, soloSinBoleta, setSoloSinBoleta, funcionesSinBoleta } from '../view/agenda.js';
import { dayLabel, keepCityOnly, planCityVenues, claveBoleta } from '../view/helpers.js';
import { runCalc, _planCityVenues } from './calc.js';
import { commitPlan, saveDelays, saveLastSlot, savePrio, saveSavedAgenda, saveState, saveWL, saveWatched, saveNotWatched, saveWatchedMeta, saveTicketed } from './persistence.js';
import { cloudReportDelay, cloudClearDelay, cloudScreeningKey } from './delays-cloud.js';
import { _getProgramaPhase, _reRenderIntereses, _updateProgramaActiveFilter, initProgramaModeBar, showAgView, showDayView, switchMainNav, updateAgTab, _syncPmodeTabs, primerDiaVigente, _hoyManana, _syncVistaIconos } from './pipeline.js';
import { searchReciente, seccionClose } from './overlays.js';
import { dayFullyPassed, festivalEnded, simNow, toMin } from '../domain/time.js';
import { scoreFilm, yaFue, screeningPassed, isShortFilm, prioLiveCount, effectiveWatched, seCalifica, screeningEndDate, abiertaFase, caida } from '../domain/film.js';
import { isScreeningBlocked, screensConflict, sortScreensByStrategy, plannableScreens, screeningPlannable, sameEntry, funcionMovida, loQueDesplaza, esLaQueSale } from '../domain/schedule.js';
import { state } from '../state/state.js';
import { storage } from '../storage/storage.js';
import { t } from '../i18n/i18n.js';
import { _refreshDiaryIfOpen, _removePlanItem, cerrarFichas, closePelSheet, openConflictSheet, openCortoSheet, openPelSheet, openPlanConfirm, openPostViewRating, openPrioLimit, openRatingSheet, repaintPelFoot, showActionToast } from './sheets-controller.js';

// ── module-local + const privado ─────────────────────────────────────────────
let _ctaRemovedTimer=null;

export function toggleWL(title,e){
  if(e) e.stopPropagation();
  // 1. READ
  const {FILMS, prioritized, savedAgenda, watched, watchlist} = state.snapshot();
  // ANCLAJE DE FUNCIÓN: obras programadas en la MISMA función (misma sala y
  // horario, una tras otra) comparten `_slotKey` — lo marca el loader en los
  // festivales que lo declaran. Se calcula acá para tenerlo en todo el flujo.
  // INTERSECCIÓN, no unión (26 ago 2026). Antes se juntaban los _slotKey de TODAS
  // las funciones del título y se arrastraba la UNIÓN de sus compañeras. Con una
  // obra que se repite en varias ciudades eso es una avalancha: «Más allá» de
  // FICDEH tiene 6 funciones en 4 ciudades, con 4-6 compañeras cada una → un solo
  // toque metía 15 obras ajenas en Intereses, incluidas las de ciudades canceladas
  // por el sismo. Y rompía la simetría: agregar y quitar dejaban de ser inversos.
  // La regla que el comentario de abajo siempre quiso decir es «la MISMA función»,
  // en singular. Cuando el título está en varias, la única respuesta honesta son
  // las que lo acompañan en TODAS: un programa de cortos que gira entero conserva
  // sus compañeras, y una obra que cada noche va con otras no arrastra a nadie.
  const _slots=[...new Set(FILMS.filter(f=>f.title===title&&f._slotKey).map(f=>f._slotKey))];
  const _porSlot=_slots.map(k=>new Set(FILMS.filter(f=>f._slotKey===k&&f.title!==title).map(f=>f.title)));
  const _hermanas=_porSlot.length
    ?[..._porSlot[0]].filter(x=>_porSlot.every(s=>s.has(x)))
    :[];
  // La función es UNA unidad en las dos direcciones. Si quitar sacara solo la
  // obra tocada, quien agrega una y se arrepiente queda con la compañera en
  // Intereses —que nunca eligió— reservándole la franja. (Con un corto no pasa:
  // su botón opera sobre el programa, así que ahí hay una sola entidad.)
  const _todas=[title, ..._hermanas];
  const _quitarTodas=(wl,wd,pr)=>{
    let a=wl,b=wd,c=pr;
    _todas.forEach(x=>{ a=state._delFromSet(a,x); b=state._delFromSet(b,x); c=state._delFromSet(c,x); });
    return {watchlist:a, watched:b, prioritized:c};
  };
  // 2. GUARD + 3. MUTATE — branch A: remove con modal si en savedAgenda
  // Una actividad ABIERTA (info:true) no se planifica: se lleva. Marcarla como
  // Interés la pone directo en Mi Plan —no choca con nada ni desplaza a nada,
  // no hay decisión que tomar— y quitarla del Interés la saca del Plan sin
  // preguntar: para ella las dos cosas son la misma (7 sep 2026).
  const _abierta=FILMS.some(f=>f.title===title&&f.info);
  if(watchlist.has(title)){
    if(_abierta){
      state.transaction(() => {
        commitPlan(a=>{if(!a) return a;const sch=a.schedule.filter(s=>s._title!==title);return sch.length?{...a,schedule:sch}:null;});
        state.batchUpdate(_quitarTodas(watchlist, watched, prioritized));
      });
      saveSavedAgenda();
      saveState('wl','watched','prio');updateCardState(title);
      showToast(t('toast_fuera_intereses'),'info');
      return;
    }
    if(savedAgenda&&savedAgenda.schedule.some(s=>s._title===title)){
      showActionModal(t('plan_quitar_intereses'),
        `<div><b>${title.length>36?title.slice(0,34)+'…':title}</b> ${t('plan_esta_en_tu_plan')}</div><div>${t('plan_quitar_tmb')}</div>`,
        t('plan_quitar_confirm'),()=>{
          // Modal callback variant — transaction agrupa las 3 mutaciones (p7d)
          state.transaction(() => {
            commitPlan(a=>{const sch=a.schedule.filter(s=>!_todas.includes(s._title));return sch.length?{...a,schedule:sch}:null;});
            state.batchUpdate(_quitarTodas(watchlist, watched, prioritized));
          });
          saveSavedAgenda();
          saveState('wl','watched','prio');updateCardState(title);   // render automático vía pipeline
          _hermanas.forEach(h=>updateCardState(h));
        });return;
    }
    // Branch B: remove directo (film NO en savedAgenda)
    // Con vuelta atrás (auditoría A-2, 2 sep 2026). Este quitar NO pregunta —el
    // modal es solo para lo que está en el Plan— así que un toque de más borraba
    // sin red: la obra, sus compañeras de función y su prioridad, en silencio.
    // Se guardan los TRES conjuntos antes de mutar (los Sets del snapshot son
    // inmutables: _delFromSet devuelve uno nuevo) y el deshacer los repone tal
    // cual, sin recalcular hermanas ni prioridades.
    // El quitar guarda 'prio' (26 dic 2026): sin eso la prioridad seguía escrita, y
    // al reabrir loadState devolvía a Intereses la obra que acababas de quitar.
    const _antes={watchlist, watched, prioritized};
    state.batchUpdate(_quitarTodas(watchlist, watched, prioritized));
    savePrio();
    showActionToast(_fuera('toast_fuera_intereses',title),t('cta_deshacer'),()=>{
      state.batchUpdate(_antes);
      saveState('wl','watched','prio');
      updateCardState(title);
      _hermanas.forEach(h=>updateCardState(h));
    });
  }
  else{
    // Branch C: add — con detección "todas funciones bloqueadas" + UI variants
    // Agregar una obra anclada suma sus compañeras: dejarlas fuera partiría una
    // función por la mitad. Misma regla que un corto arrastrando su programa
    // (meta_corto_incluye), y simétrica con el quitar de arriba.
    let _wl=state._addToSet(watchlist, title);
    _hermanas.forEach(h=>{ _wl=state._addToSet(_wl, h); });
    state.batchUpdate({
      watchlist: _wl,
      watched: state._delFromSet(watched, title),
    });
    // plannable-ok: la pregunta es POR QUÉ no se puede planear (todas bloqueadas
    // por tu disponibilidad). plannableScreens ya las filtró y no podría distinguir
    // «bloqueada» de «no existe».
    const _allScreens=FILMS.filter(f=>f.title===title&&!screeningPassed(f));
    const _allBlocked=_allScreens.length>0&&_allScreens.every(s=>isScreeningBlocked(s));
    if(_abierta){
      const _ventanas=FILMS.filter(f=>f.title===title&&f.info&&f.day&&f.time&&abiertaFase(f,simNow())!=='despues');
      if(_ventanas.length){
        commitPlan(a=>{const b=a||{schedule:[]};return {...b,
          schedule: [...b.schedule.filter(e=>e._title!==title), ..._ventanas.map(sc=>({...sc,_title:title}))]
            .sort((x,y)=>x.day_order!==y.day_order?x.day_order-y.day_order:toMin(x.time)-toMin(y.time))
        };});
        saveSavedAgenda();
        const{displayTitle:_dtA}=parseProgramTitle(title);
        showToast(`${ICONS.calendar} ${_dtA.length>20?_dtA.slice(0,18)+'…':_dtA} · ${t('plan_en_tu_plan')}`,'info');
      }
    } else if(_allBlocked){
      const{displayTitle}=parseProgramTitle(title);
      const _short=displayTitle.length>28?displayTitle.slice(0,26)+'…':displayTitle;
      setTimeout(()=>showToast(`"${_short}" ${t('plan_bloqueado_disp')}`,'warn',5000),300);
    } else if(_hermanas.length){
      // Desde la grilla no se ve el banner de la ficha: si sumamos obras que
      // el usuario no eligió, hay que decir CUÁNTAS y POR QUÉ (QA de ojos
      // frescos, 15 ago 2026: tocó UN corazón y aparecieron 5 marcados —
      // «Programa · Verás las otras obras» no explicaba ni el número ni la
      // causa). Cortos si todas las compañeras lo son (≤40 min); obras si no.
      const _n=_hermanas.length;
      const _todosCortos=_hermanas.every(h=>isShortFilm(FILMS.find(f=>f.title===h)));
      const _msg=_todosCortos
        ?`${t(_n===1?'toast_prog_uno':'toast_prog_n',{n:_n})} · ${t('toast_prog_juntos')}`
        :`${t(_n===1?'toast_prog_obra_uno':'toast_prog_obra_n',{n:_n})} · ${t('toast_prog_obra_juntas')}`;
      showToast(_msg,'info',4000);
    } else {
      // El atajo a Priorizar ya no depende de la pestaña (re-corrida del QA,
      // 16 ago): la ficha se abre desde cualquiera de las cuatro y el usuario
      // no tiene por qué recordar desde dónde venía para que se le ofrezca.
      showActionToast(`${ICONS.heartFill} ${t('cta_en_intereses')}`,`${ICONS.bookmark} ${t('cta_priorizar')}`,()=>togglePriority(title));
    }
  }
  // 4. PERSIST + surgical patch (branch B y C). Render automático vía pipeline.
  saveState('wl','watched');updateCardState(title);
  // Las compañeras de función también cambiaron de estado → repintar su card.
  _hermanas.forEach(h=>updateCardState(h));
}

// _vueltaA — el destino REAL de una obra que dejás de marcar como vista.
// Desmarcar la saca de `watched` y la devuelve a `watchlist`, pero NO toca la
// prioridad: una obra priorizada reaparece bajo «Prioridades», no bajo
// «Intereses». El toast decía «De vuelta en pendientes» —un conjunto que no
// existe en ninguna pantalla— y su propio EN ya decía «Interests» (revisión de
// UX Writer, 16 ago). Nombra la etiqueta de la SECCIÓN que el usuario va a ver,
// tomada de la misma clave que dibuja ese encabezado: si el encabezado cambia,
// el toast cambia con él.
function _vueltaA(title){
  return t(state.get('prioritized').has(title)?'lbl_prioridades':'lbl_intereses');
}

export function toggleWatched(title,e){
  title=normTitle(title);
  if(e) e.stopPropagation();
  // 1. READ
  const {FILMS, watched, notWatched, watchlist, savedAgenda} = state.snapshot();
  // 2. GUARD + 3. MUTATE — branch A: efectivamente vista (marcada O ASUMIDA por
  // el plan — decisión «vista asumida», 18 ago), desmarcar y devolver a Intereses.
  // Si era ASUMIDA, negarla requiere memoria propia: notWatched — sin ella la
  // asunción la re-marcaría en el próximo render.
  if(effectiveWatched().has(title)){
    const _now=simNow();
    const _asumida=!!(savedAgenda&&savedAgenda.schedule&&savedAgenda.schedule.some(s=>{
      const end=screeningEndDate(s); return s._title===title&&end&&end<_now; }));
    state.batchUpdate({
      watched: state._delFromSet(watched, title),
      notWatched: _asumida? state._addToSet(notWatched, title) : notWatched,
      watchlist: state._addToSet(watchlist, title),
    });
    // 4. PERSIST + surgical (render automático vía pipeline)
    saveState('wl','watched','notWatched');
    updateCardState(title);
    repaintPelFoot(title);
    _reRenderIntereses();
    showToast(t('plan_vuelta_a',{donde:_vueltaA(title)}),'info');
    return;
  }
  // Branch B: marcar como vista — modal confirm (closure variant)
  const _short=title.length>36?title.slice(0,34)+'…':title;
  showActionModal(
    t('modal_ya_viste_titulo'),
    `<div class="cm-subject">${_short}</div><div>${t('modal_ya_viste_body')}</div>`,
    t('modal_ya_viste_cta'),
    ()=>{
      state.batchUpdate({
        watched: state._addToSet(state.snapshot().watched, title),
        notWatched: state._delFromSet(state.snapshot().notWatched, title),
      });
      // Desde la ficha no sabemos en cuál función: con UNA sola se infiere; con
      // varias queda sin meta (no se adivina) — #1055.
      const _fns=FILMS.filter(fi=>fi.title===title&&fi.day&&fi.time);
      _guardarWatchedMeta(title, _fns.length===1?{day:_fns[0].day,time:_fns[0].time,venue:_fns[0].venue||''}:null);
      saveWatched();saveNotWatched();updateCardState(title);
      // la ficha abierta se entera: su pie pasa a Vista encendida + Calificar (#919)
      repaintPelFoot(title);
      _reRenderIntereses();
      showToast(t('toast_marcada_vista'),'info');
      const _f=FILMS.find(fi=>fi.title===title);
      if(_f?.is_cortos&&_f.film_list?.length){ closePelSheet(); setTimeout(()=>openPostViewRating(title),350); }
      else if(!_f?.is_cortos&&seCalifica(_f)) setTimeout(()=>openRatingSheet(title),350);
    }
  );
}

// El corazón de la ficha: principal en lo que falta, secundario en lo que ya pasó (data-fue).
const _wlCls=(b,on)=>'pel-sheet-action-btn'+(b.dataset.fue?(on?' act-prio':' btn-secondary'):(on?' act-on btn-primary':' btn-primary'));
export function togglePelPrio(title){
  title=normTitle(title);
  togglePriority(title);
  const btn=document.getElementById('pel-prio-btn')||document.getElementById('corto-prio-btn');
  if(!btn) return;
  const inPrio=prioritized.has(title);
  btn.innerHTML=(inPrio?ICONS.bookmarkFill:ICONS.bookmark)+' '+(inPrio?t('cta_priorizada'):t('cta_priorizar'));
  btn.className='pel-sheet-action-btn'+(inPrio?' act-prio':' btn-secondary');
  if(!inPrio&&yaFue(title)) btn.remove(); // soltada, ya no hay qué priorizar
  // Priorizar auto-añade a watchlist — sincronizar el botón de Intereses
  const inWL=watchlist.has(title);
  const pelWlBtn=document.getElementById('pel-wl-btn');
  if(pelWlBtn){
    pelWlBtn.innerHTML=(inWL?ICONS.heartFill:ICONS.heart)+' '+(inWL?t('cta_en_intereses'):t('cta_intereses'));
    pelWlBtn.className=_wlCls(pelWlBtn,inWL);
  }
  const cortoWlBtn=document.getElementById('corto-wl-btn');
  if(cortoWlBtn){
    cortoWlBtn.innerHTML=(inWL?ICONS.heartFill:ICONS.heart)+' '+(inWL?t('cta_en_intereses'):t('cta_intereses'));
    cortoWlBtn.className=_wlCls(cortoWlBtn,inWL);
  }
}

export function togglePelWL(title,e){
  title=normTitle(title);
  const wasInWL=watchlist.has(title);
  toggleWL(title,e);
  const _corto=document.getElementById('corto-wl-btn');
  const btn=document.getElementById('pel-wl-btn')||_corto;
  if(!btn) return;
  const inWL=watchlist.has(title);
  btn.innerHTML=(inWL?ICONS.heartFill:ICONS.heart)+' '+(inWL?t('cta_en_intereses'):t('cta_intereses'));
  btn.className=_wlCls(btn,inWL);
  if(wasInWL&&!inWL&&!_corto) closePelSheet(); // quitar de intereses → cerrar sheet
  // SIN toast propio: el dueño del mensaje es toggleWL, que ya distingue los
  // cuatro casos. Este envoltorio tiraba el suyo DESPUÉS y pisaba el verdadero:
  // agregar desde la ficha una obra que ancla a otras sumaba 12 y anunciaba solo
  // «En Intereses», mientras la grilla decía «+11 cortos del mismo programa»
  // (medido en la re-corrida del QA de ojos frescos, 16 ago 2026). Los otros dos
  // envoltorios del corazón —lista de Programa y cerrar-y-quitar— ya se callaban.
}

export function setDelay(title,day,time,addMins,venue){
  // 1. READ — state + args
  const {filmDelays, filmDelaysHistory} = state.snapshot();
  const k=title+'|'+day+'|'+time;
  const newVal=Math.max(0, (filmDelays[k]||0)+addMins);
  // 3. MUTATE
  state.batchUpdate({
    filmDelaysHistory: {...filmDelaysHistory, [k]: [...(filmDelaysHistory[k]||[]), filmDelays[k]||0]},
    filmDelays: newVal===0 ? state._omit(filmDelays, k) : {...filmDelays, [k]: newVal},
  });
  // 4. PERSIST (render automático vía pipeline)
  saveDelays();
  // 5. DUAL-WRITE colaborativo (Fase A) — reflejar mi retraso de esta función en la nube
  const sk=cloudScreeningKey(title,day,time,venue);
  if(newVal>0) cloudReportDelay(sk,newVal); else cloudClearDelay(sk);
}

export function undoDelay(title,day,time,venue){
  // 1. READ — state + args
  const {filmDelays, filmDelaysHistory} = state.snapshot();
  const k=title+'|'+day+'|'+time;
  // 2. GUARD — no history para esta key
  if(!filmDelaysHistory[k]||!filmDelaysHistory[k].length) return;
  const prev=filmDelaysHistory[k][filmDelaysHistory[k].length-1];
  const newHistArr=filmDelaysHistory[k].slice(0,-1);
  // 3. MUTATE
  state.batchUpdate({
    filmDelaysHistory: newHistArr.length ? {...filmDelaysHistory, [k]: newHistArr} : state._omit(filmDelaysHistory, k),
    filmDelays: prev===0 ? state._omit(filmDelays, k) : {...filmDelays, [k]: prev},
  });
  // 4. PERSIST (render automático vía pipeline)
  saveDelays();
  // 5. DUAL-WRITE colaborativo (Fase A) — reflejar el valor revertido en la nube
  const sk=cloudScreeningKey(title,day,time,venue);
  if(prev>0) cloudReportDelay(sk,prev); else cloudClearDelay(sk);
}

// applyOwnCloudDelay — un retraso TUYO que llega de afuera (14 oct 2026): lo
// marcaste en el reloj. Llega por el aviso del wrapper (__otfWatchDelay) o por tu
// propio reporte en screening_reports (Realtime / carga inicial). Total de
// minutos, no delta. Igual que setDelay pero SIN volver a escribir la nube (ya
// está escrito; reescribirlo gastaría el límite de 30 por hora en un eco).
export function applyOwnCloudDelay(screeningKey, mins){
  const {filmDelays, savedAgenda}=state.snapshot();
  const sch=(savedAgenda&&savedAgenda.schedule)||[];
  const s=sch.find(e=>cloudScreeningKey(e._title,e.day,e.time,e.venue)===screeningKey);
  if(!s) return false;
  const k=s._title+'|'+s.day+'|'+s.time;
  const m=Math.max(0,Math.min(240,Math.round(+mins||0)));
  if((filmDelays[k]||0)===m) return false;
  state.update('filmDelays', fd => m===0 ? state._omit(fd, k) : {...fd, [k]: m});
  saveDelays();
  return true;
}

export function clearDelay(title,day,time,venue){
  // 1. READ — args local
  const k=title+'|'+day+'|'+time;
  // 3. MUTATE
  state.update('filmDelays', fd => state._omit(fd, k));
  // 4. PERSIST (render automático vía pipeline)
  saveDelays();
  // 5. DUAL-WRITE colaborativo (Fase A) — borrar mi reporte en la nube
  cloudClearDelay(cloudScreeningKey(title,day,time,venue));
}

// _dropFromPlan — DUEÑO ÚNICO del quitar del Plan (mutación + recuerdo para
// deshacer + render + toast). Lo llaman el quitar normal (tras confirmar en el
// modal) y el arreglo de una función cancelada, que NO pide confirmación: el
// usuario está actuando sobre algo que ya no existe, y preguntarle "¿seguro?"
// sería pedirle que confirme la realidad.
// Con día y hora sale SOLO esa función: la obra puede estar en otra más.
// Qué salió, con nombre: deshacer a ciegas no sirve.
const _fuera=(k,title)=>`${t(k)}: ${escXML(parseProgramTitle(title).displayTitle)}`;
function _dropFromPlan(title,day,time){
  const _sale={title,day,time};
  const {savedAgenda} = state.snapshot();
  if(!savedAgenda) return;
  const rem=savedAgenda.schedule.find(s=>esLaQueSale(s,_sale));
  if(rem){state.update('lastRemovedSlots', arr => [{...rem,_isRestored:true}, ...arr.filter(r=>r._title!==rem._title)].slice(0,MAX_REMEMBERED_SLOTS));saveLastSlot();}
  commitPlan(a=>{const sch=a.schedule.filter(s=>!esLaQueSale(s,_sale));return sch.length?{...a,schedule:sch}:null;});
  saveSavedAgenda();
  // CTA B: mostrar aviso contextual post-eliminación
  _ctaRemovedVisible=true;
  if(_ctaRemovedTimer) clearTimeout(_ctaRemovedTimer);
  _ctaRemovedTimer=setTimeout(()=>{_ctaRemovedVisible=false;renderAgenda();},6000);
  renderAgenda();
  // Deshacer en vez de «¿seguro?» (7 oct 2026, Juan): quitar es un toque y el aviso
  // da 6 s de vuelta atrás. Se repone el Plan TAL CUAL estaba (snapshot inmutable)
  // y se olvida el recuerdo de sugerencia que el quitar acaba de dejar.
  showActionToast(_fuera('toast_fuera_plan',title),t('cta_deshacer'),()=>{
    commitPlan(()=>savedAgenda);
    state.update('lastRemovedSlots', arr => arr.filter(r=>r._title!==title));
    saveLastSlot();saveSavedAgenda();
    _ctaRemovedVisible=false;if(_ctaRemovedTimer) clearTimeout(_ctaRemovedTimer);
    renderAgenda();
  },6000);
}

export function removeFromAgenda(title,day,time){
  // 1. READ + 2. GUARD — el outer handler solo abre el modal de confirmación
  const {savedAgenda} = state.snapshot();
  if(!savedAgenda) return;
  const _s=title.length>36?title.slice(0,34)+'…':title;
  // Taller multi-día: el modal dice la CONSECUENCIA real —salen las N— y no la
  // promesa vieja. «Lo podés encontrar de nuevo en Sugerencias» dejó de ser cierto
  // para un taller: se quitaron de ahí justamente para que el bloque no se rompa.
  const _rec=(FILMS||[]).filter(f=>f.title===title&&f.is_recurring&&f.day&&f.time).length;
  const _cuerpo=_rec>1?t('bloque_quitar_aviso',{n:_rec}):t('plan_restaurar_suger');
  // Solo pregunta cuando quitar hace MÁS de lo que parece: un taller sale con
  // todas sus sesiones. Lo demás se quita directo, con Deshacer en el aviso.
  if(_rec<=1){ _dropFromPlan(title,day,time); return; }
  showActionModal(t('plan_quitar_plan'),`<div class="cm-subject">${_s}</div><div>${_cuerpo}</div>`,t('misc_sacar'),()=>_dropFromPlan(title));
}

// _planFixNotice — la salida para una entrada del Plan cuya función cambió. El
// aviso rojo dice QUÉ pasó; esto es el QUÉ HAGO, que faltaba: la entrada quedaba
// marcada y sin camino.
//
//   Reprogramada → se muda a la hora nueva. Reusa addSuggestion, que ya resuelve
//     el swap y REVALIDA conflictos: si la hora nueva choca con otra cosa del
//     plan, aparece el sheet de conflicto de siempre. No se mueve sola: mover
//     algo en la agenda de alguien sin preguntar es la misma falta que borrarlo.
//   Cancelada → se quita y se va a Sugerencias, con el hueco ya libre. Quitar
//     sola deja un agujero; el valor está en llenarlo, y el motor de sugerencias
//     ya sabe qué cabe ahí.
export function _planFixNotice(title, day, time){
  title=normTitle(title);
  const {FILMS, savedAgenda} = state.snapshot();
  if(!savedAgenda||!savedAgenda.schedule.some(s=>s._title===title)) return;
  const _es=s=>s._title===title&&(!day||s.day===day)&&(!time||s.time===time);
  // Cambio de hora o de sede el mismo día: el plan ya está al día (sincronizarPlan);
  // «Actualizar» acepta el cambio y retira la marca. Va antes que el taller: la
  // sesión ya está en su lugar y no hay bloque que rehacer.
  if(savedAgenda.schedule.some(s=>_es(s)&&!s._retirada&&(s._antes||s._antesSede)&&!FILMS.some(f=>f._cancelled&&sameEntry(f,s)))){
    commitPlan(a=>({...a, schedule:a.schedule.map(s=>{ if(!_es(s)) return s; const {_antes,_antesSede,...r}=s; void _antes; void _antesSede; return r; })}));
    saveSavedAgenda();
    renderAgenda();
    return;
  }
  // Un TALLER entra y sale ENTERO (regla de Juan, 8 ago): addSuggestion resuelve
  // el swap con filter(_title!==title)+insertar UNA, y sobre un bloque eso borraba
  // la sesión hermana —2→1, sin aviso y sin quedar restaurable—. Cubierto por T109.
  if(FILMS.some(f=>f.title===title&&f.is_recurring)){ addRecurringBlock(title); return; }
  const _e=savedAgenda.schedule.find(_es), _m=funcionMovida(_e,FILMS);
  // Misma hora en otra ciudad: por título y hora habría dos candidatas; manda el código.
  if(_m&&_m.day===_e.day&&_m.time===_e.time){
    const _chocan=loQueDesplaza(savedAgenda.schedule.filter(s=>s.id!==_m.id),_m);
    if(_chocan.length){ openConflictSheet(title,_m,_chocan); return; }
    commitPlan(a=>({...a, schedule:a.schedule.map(s=>_es(s)?{..._m,_title:title}:s)}));
    saveSavedAgenda();
    renderAgenda();
    return;
  }
  const moved=_m||FILMS.find(f=>f.title===title&&f._movedFrom&&!f._cancelled);
  // {mudar:true}: quien toca «Actualizar» sobre una función reprogramada YA declaró
  // su intención — preguntarle «¿verla dos veces?» sería inventarle una duda. Sin
  // la bandera, addSuggestion abre el modal y el aviso deja de mudar (lo cazaron
  // T52 y AV04: addSuggestion es dueño compartido, y cada llamador declara la suya).
  if(moved){ addSuggestion(title, moved.day, moved.time, {mudar:true}); return; }
  _dropFromPlan(title,day,time);
  setTimeout(_scrollToSuggestions, 350);
}

// ── TALLER MULTI-DÍA: el bloque entra o sale ENTERO ──────────────────────────
// addSuggestion NO sirve acá: antes de insertar hace filter(s._title!==title) para
// resolver el swap de función, y con un bloque eso BORRA las sesiones ya añadidas
// —al meter la segunda desaparecía la primera—. Por eso el conjunto entra en UN
// solo commitPlan: el chokepoint valida un estado coherente, no un intermedio.
//
// REGLA DURA (Juan, 8 ago): si una sola sesión no cabe, no entra NINGUNA. Un plan
// con «1 de 2» no es medio taller, es un plan que miente sobre un compromiso que
// nadie tomó. Y no se desplaza nada sin permiso: un taller puede chocar con varias
// cosas a la vez, y sacarlas de un toque es demasiado que decidir por el usuario.
export function addRecurringBlock(title){
  // TODAS las sesiones, no solo las futuras: el bloque es todo o nada, y verifyPlan
  // cuenta las del catálogo. Filtrar por pasadas dejaba el plan en «1 de 2» y el
  // propio chokepoint lo marcaba como bloque-incompleto. La ficha ya no ofrece un
  // taller empezado; este filtro es el cinturón por si se llega por otro camino.
  const ses=FILMS.filter(f=>f.title===title&&f.is_recurring&&f.day&&f.time&&!f._cancelled);
  if(ses.some(sc=>screeningPassed(sc))) return;
  if(!ses.length) return;
  const sa=savedAgenda||{schedule:[]};
  const otras=sa.schedule.filter(e=>e._title!==title&&!caida(e));
  // ¿alguna sesión choca con algo que YA está en el plan?
  const choque=ses.map(sc=>({sc, con:otras.find(e=>e.day===sc.day&&screensConflict(e,sc))})).find(x=>x.con);
  if(choque){
    const{displayTitle:conDT}=parseProgramTitle(choque.con._title||'');
    showToast(`${ICONS.alert} ${t('bloque_no_cabe',{obra:conDT,cuando:dayLabel(choque.con.day||'')+' · '+(choque.con.time||'')})}`,'warn',5000);
    return;
  }
  commitPlan(a=>{const b=a||{schedule:[]};return {...b,
    schedule: [...b.schedule.filter(e=>e._title!==title), ...ses.map(sc=>({...sc,_title:title}))]
      .sort((x,y)=>x.day_order!==y.day_order?x.day_order-y.day_order:toMin(x.time)-toMin(y.time))
  };});
  saveSavedAgenda();
  const{displayTitle:dt}=parseProgramTitle(title);
  showToast(`${ICONS.calendar} ${dt.length>20?dt.slice(0,18)+'…':dt} · ${t('bloque_anadido',{n:ses.length})}`,'info');
  renderAgenda();
  if(document.getElementById('pel-sheet')?.classList.contains('open')) openPelSheet(title);
}

// Quitar SIEMPRE saca el bloque completo — desde la ficha o desde Mi Plan. Dejar
// una sesión suelta reintroduciría el estado parcial que la regla prohíbe.
export function removeRecurringBlock(title){
  commitPlan(a=>{const b=a||{schedule:[]};return {...b, schedule:b.schedule.filter(e=>e._title!==title)};});
  saveSavedAgenda();
  const{displayTitle:dt}=parseProgramTitle(title);
  showToast(`${ICONS.undo} ${dt.length>20?dt.slice(0,18)+'…':dt} · ${t('bloque_quitado')}`,'info');
  renderAgenda();
  if(document.getElementById('pel-sheet')?.classList.contains('open')) openPelSheet(title);
}

// _pickScreen — resolver (título, día, hora) → LA función, prefiriendo la
// elegible. FICDEH programa la misma obra el mismo día a la misma hora en
// ciudades distintas (13 tripletas): un .find() a secas devolvía la PRIMERA
// del catálogo y un usuario de Bogotá agendaba la de Barranquilla (la otra
// cabeza del bug de #612: aquel protegía el plan guardado, esta protege la
// PUERTA DE ENTRADA). screeningPlannable = dueño único del predicado; el set
// de ciudad se publica acá porque este camino no pasa por Calcular.
function _pickScreen(title,day,time){
  globalThis.PLAN_CITY_VENUES=planCityVenues();
  const _cands=FILMS.filter(f=>f.title===title&&f.day===day&&f.time===time);
  return _cands.find(f=>screeningPlannable(f))||_cands[0];
}

export function addSuggestion(title,day,time,opts){
  opts=opts||{};
  title=normTitle(title);
  // 1. READ
  const {FILMS, watchlist, watched} = state.snapshot();
  // 2. GUARD
  if(festivalEnded()) return;
  // 3. MUTATE (step 1): Add to watchlist if not already there.
  // _sumoInt: si ESTA acción sumó a Intereses, el toast lo dice (revisión de UX
  // Writer, 16 ago). Agendar tocaba DOS conjuntos y solo nombraba uno; el usuario
  // se encontraba después con una lista que no armó. Solo cuando de verdad pasa:
  // si ya estaba en Intereses, el toast queda como siempre.
  // Se suma al AGENDAR, no antes de preguntar (26 dic 2026): cancelar un aviso
  // dejaba la obra en Intereses sin que nadie lo dijera.
  const _sumoInt=!watchlist.has(title);
  const _sumar=()=>{
    if(!_sumoInt) return;
    state.batchUpdate({
      watchlist:state._addToSet(watchlist,title),
      watched:state._delFromSet(watched,title),
    });
    saveState('wl','watched');updateCardState(title);updateAgTab();
  };
  // 3. MUTATE (step 2): Add specific screening to saved agenda
  const screen=_pickScreen(title,day,time);
  if(screen){
    const sa=state.get('savedAgenda')||{schedule:[]};
    // Un TALLER se toma ENTERO: «añadir esta sesión» no existe como intención.
    // Sin esto, el filter(_title!==title) de más abajo borra las sesiones
    // hermanas al insertar una — la misma pérdida que #763 arregló en el aviso.
    if(FILMS.some(f=>f.title===title&&f.is_recurring)){ _sumar(); addRecurringBlock(title); return; }
    // add / repetir / mudar / no-op. La identidad de una entrada la decide
    // sameEntry (título+día+hora+sede), NUNCA el título: `find(s._title===title)`
    // devolvía la PRIMERA entrada, así que al tocar «Agendar» sobre una función
    // que YA estaba, el guard comparaba contra la OTRA y la daba por nueva.
    const _esta={_title:title, title, day, time, venue:screen.venue};
    const _yaEstaEsta=sa.schedule.some(s=>sameEntry(s,_esta));
    const _otras=sa.schedule.filter(s=>s._title===title&&!caida(s)&&!sameEntry(s,_esta)); // la caída se reemplaza sin preguntar
    if(!_yaEstaEsta){
      // El título ya está en OTRA función y nadie declaró intención: preguntar.
      // Son DOS intenciones opuestas —verla dos veces o corregir el horario— y
      // el modal no puede resolverlas con un botón que solo cierra.
      if(_otras.length&&!opts.repetir&&!opts.mudar){
        // TODAS las que ya tiene, no la primera: nombrar una sola mentía sobre
        // el estado del plan justo cuando el usuario decide sobre él.
        const _una=o=>`${dayLabel(o.day||'')} · ${o.time||''}`;
        const _cuando=_otras.map(_una).join(' · ');
        // La boleta marcada es para ESA función: se dice antes de elegir.
        const _bol=_otras.filter(o=>ticketed.has(claveBoleta(o))).map(_una).join(` ${t('misc_y')} `);
        const{displayTitle:_dt}=parseProgramTitle(title);
        showActionModal(
          t('vov_titulo'),
          `<div class="cm-subject">${_dt}</div><div>${t('vov_cuerpo',{cuando:_cuando})}</div>${_bol?`<div class="cm-boleta ambar">${t('vov_boleta',{cuando:_bol})}</div>`:''}`,
          t('vov_repetir'), ()=>addSuggestion(title,day,time,{repetir:true}),
          t('misc_cancelar'),
          { altLabel:t('vov_mudar'), altCb:()=>addSuggestion(title,day,time,{mudar:true}) }
        );
        return;
      }
      // ── Re-validación en tiempo real ─────────────────────────────
      // getSuggestions verificó el hueco al renderizar, pero el plan
      // pudo haber cambiado desde entonces (otra sugerencia añadida
      // en la misma sesión). Revalidamos contra el estado actual. En swap,
      // EXCLUIMOS la función vieja del propio título (s._title!==title) para
      // no dar un falso positivo de conflicto consigo misma.
      // Excluir el propio título es correcto en el SWAP (no chocar consigo misma),
      // pero en `repetir` es justo lo que hay que mirar: dos funciones de la misma
      // obra el mismo día pueden solaparse, y sin esto se agenda un imposible.
      const _chocan=loQueDesplaza(sa.schedule, screen, opts.repetir?[]:[title]);
      if(_chocan.length){
        openConflictSheet(title, screen, _chocan, {sale:opts.repetir?null:{title}});
        return;
      }
      // En `repetir` la otra función SE QUEDA; en add/swap el filter no-opea
      // (título ausente) o quita la vieja (título presente en otra función).
      commitPlan(a=>{const b=a||{schedule:[]};return {...b,
        schedule: [...(opts.repetir?b.schedule:b.schedule.filter(s=>s._title!==title)), {...screen,_title:title}]
          .sort((x,y)=>x.day_order!==y.day_order?x.day_order-y.day_order:toMin(x.time)-toMin(y.time))
      };});
      saveSavedAgenda();
      // 5. UI EFFECT: toast informativo con día y hora
      const{displayTitle:dt}=parseProgramTitle(title);
      const shortT=dt.length>20?dt.slice(0,18)+'…':dt;
      const dayShort=dayLabel(day||'');
      showToast(`${ICONS.calendar} ${shortT} · ${dayShort} · ${time}${_sumoInt?' · '+t('toast_tambien_int'):''}`,'info');
    }
  }
  _sumar();
  // 3. MUTATE (step 3): Quitar de lista de restaurables
  state.update('lastRemovedSlots', arr => arr.filter(r=>r._title!==title));
  // 4. PERSIST
  saveLastSlot();
  // 5. RENDER + UI EFFECTS: jump al día de la sugerencia + re-render
  const jumpIdx=DAY_KEYS.indexOf(day);
  if(jumpIdx>=0) activeMiPlanDay=jumpIdx;
  renderAgenda();
  // Mitad B: si se añadió desde el sheet de película (abierto), re-renderizarlo
  // para que la fila pase a "En tu Plan". Desde Sugerencias el sheet no está
  // abierto → el guard lo salta.
  if(document.getElementById('pel-sheet')?.classList.contains('open')) openPelSheet(title);
}


export function forceInclude(title){
  // El botón "+ Incluir" en la sección No Incluidas solo se renderiza cuando
  // hay un conflicto con el schedule actual (ver agenda.js: canInclude=true
  // sii conflictWith != null). Reusamos el modal de confirmReplace con
  // isScenario=true: muta cachedResult, no toca savedAgenda. El commit ocurre
  // solo con "Usar este Plan".
  //
  // IMPORTANTE: matchear el mismo loop que la vista usa para detectar
  // conflictWith (agenda.js _excItems) — sin sortScreensByStrategy — para que
  // el (screening del excluido, conflicto) que muestra el modal coincida con
  // el que dice la razón en la UI ("Choca con X · DÍA HORA").
  if(festivalEnded()){showToast(t('notice_fest_term'),'info');return;}
  if(!cachedResult||!cachedResult.scenarios.length) return;
  const sc=cachedResult.scenarios[cachedResult.currentIdx||0];
  // plannableScreens (el dueño) y no una copia: «+ Incluir» insertaba en el
  // escenario una función de otra ciudad, justo lo que la regla de plan por
  // ciudad prohíbe. La vista SÍ usa el catálogo completo —necesita la función
  // de la otra ciudad para poder explicar el motivo— y por eso ya no ofrece el
  // botón en ese caso; esto es el cinturón por si se llega por otro camino.
  globalThis.PLAN_CITY_VENUES=_planCityVenues();
  const screens=plannableScreens(title);
  if(!screens.length){showToast(t('plan_sin_horario'),'info');return;}
  // Buscar el primer (screening del excluido, conflicto en schedule) y delegar.
  for(const s of screens){
    for(const c of sc.schedule){
      if(screensConflict(s,c)){
        confirmReplace(c._title, title, s.day, s.time, true, c);
        return;
      }
    }
  }
  // Edge case: ninguna función conflictúa. El planner debería haberla
  // incluido — pero por consistencia mostramos toast en lugar de fallar
  // silenciosamente.
  showToast(t('plan_sin_horario'),'info');
}

export function togglePriority(title,_cost){
  // 1. READ
  const {prioritized, watchlist, watched, PRIO_LIMIT} = state.snapshot();
  // 2. GUARD + 3. MUTATE — branch A: unprioritize
  if(prioritized.has(title)){
    // D3: quitar in-strip se queda en el tab actual (sin modal ni navegación) — el
    // toast alcanza. (El resultado del Planear se conserva SIEMPRE desde el 18 ago:
    // ya no hace falta pedirlo — ver planInputSignature.)
    state.update('prioritized', s=>state._delFromSet(s,title));
    // 4. PERSIST + surgical (render automático vía pipeline)
    savePrio();updateCardState(title);
    showToast(`${ICONS.bookmark} ${t('toast_prioridad_quitada')}`,'info');
  } else {
    // Branch B: prioritize (con limit check)
    // El cupo se mide sobre las VIVAS (prioLiveCount, dominio): una prioridad
    // cuyas funciones ya pasaron no puede materializarse y no debe bloquear.
    if(prioLiveCount()>=PRIO_LIMIT){
      openPrioLimit(title);return;
    }
    const _addWL=!watchlist.has(title);
    state.transaction(() => {
      state.update('prioritized', s=>state._addToSet(s,title));
      if(_addWL) state.batchUpdate({watchlist:state._addToSet(watchlist,title), watched:state._delFromSet(watched,title)});
    });
    savePrio();if(_addWL){saveWL();saveWatched();}updateCardState(title);
    showToast(`${ICONS.bookmarkFill} ${t('cta_priorizada')} · ${prioLiveCount()}/${PRIO_LIMIT}${_addWL?' · '+t('toast_tambien_int'):''}`,'info');
  }
  if(activeView==='day') updateHorarioPrioBtn(title);   // surgical: botón prio del pel-sheet
}

export function swapPriority(removeTitle, addTitle){
  state.update('prioritized', s => state._addToSet(state._delFromSet(s, removeTitle), addTitle));
  savePrio();
  updateCardState(removeTitle);
  updateCardState(addTitle);
  updateAgTab();
  closePrioLimit();
  const{displayTitle}=parseProgramTitle(addTitle);
  showToast(`${ICONS.bookmarkFill} ${t('toast_priorizada',{title:displayTitle})}`,'info');
}

// ── Boleta, nivel 1 (#1077) ──
// toggleBoleta — marca/desmarca «Tengo boleta» para UNA función (clave
// título|día|hora). Se guarda como lo visto (local + nube) y reprograma los
// avisos: marcar la última de mañana retira el de la víspera.
export function toggleBoleta(key){
  if(!key) return;
  state.update('ticketed', s=>{ const n=new Set(s); n.has(key)?n.delete(key):n.add(key); return n; });
  saveTicketed();
  // con el filtro puesto, la que se marcó sale de la lista; si no queda ninguna,
  // el filtro se cae solo (no deja una lista vacía con el filtro «prendido»)
  if(soloSinBoleta()&&!funcionesSinBoleta((savedAgenda&&savedAgenda.schedule)||[]).length) setSoloSinBoleta(false);
  renderAgenda();
}
// toggleSoloSinBoleta — «N sin boleta» en la banda de Mi Plan. Prender el filtro
// lleva al primer día que tiene alguna que falta.
export function toggleSoloSinBoleta(){
  const on=!soloSinBoleta();
  setSoloSinBoleta(on);
  if(on){
    const f=funcionesSinBoleta((savedAgenda&&savedAgenda.schedule)||[]).map(s=>DAY_KEYS.indexOf(s.day)).filter(i=>i>=0).sort((a,b)=>a-b)[0];
    if(f!==undefined) activeMiPlanDay=f;
  }
  renderAgenda();
}

// abrirAviso — destino de un aviso tocado (15 oct 2026). El de Boleta («2
// funciones de mañana sin boleta») abre Mi Plan EN ESE DÍA con «sin boleta»
// prendido: el aviso pide una acción, y la lista ya filtrada es esa acción. Si
// ya las marcaste todas, abre Mi Plan en ese día sin filtro (no una lista vacía).
// Lo llaman Android (extra del aviso) e iOS (userInfo → __otfAbrirAviso).
export function abrirAviso(a){
  if(!a||a.abrir!=='miplan') return false;
  switchMainNav('mnav-miplan'); showAgView();
  if(a.filtro==='sinboleta'){
    const faltan=funcionesSinBoleta((savedAgenda&&savedAgenda.schedule)||[]);
    const idx=DAY_KEYS.indexOf(a.dia);
    setSoloSinBoleta(faltan.length>0);
    if(idx>=0) activeMiPlanDay=idx;
    else if(faltan.length){ const f=faltan.map(s=>DAY_KEYS.indexOf(s.day)).filter(i=>i>=0).sort((x,y)=>x-y)[0]; if(f!==undefined) activeMiPlanDay=f; }
    renderAgenda();
  }
  return true;
}

export function markWatchedFromPlan(title, day, time, venue, duration, e){
  if(e) e.stopPropagation();
  // 1. READ
  const {watched, watchlist} = state.snapshot();
  // 2. GUARD + 3. MUTATE — branch A: desmarcar (ya watched)
  if(watched.has(title)){
    state.batchUpdate({
      watched: state._delFromSet(watched, title),
      watchlist: watchlist.has(title) ? watchlist : state._addToSet(watchlist, title),
    });
    // 4. PERSIST + surgical (render automático vía pipeline)
    saveState('wl','watched');
    updateCardState(title);
    showToast(t('plan_vuelta_a',{donde:_vueltaA(title)}),'info');
    return;
  }
  // Branch B: marcar como vista + post-view rating modal
  // 3. MUTATE
  state.update('watched', s=>state._addToSet(s, title));
  // La función en que la viste (#1055): el botón ya la trae y la descartaba.
  _guardarWatchedMeta(title, day&&time?{day,time,venue:venue||''}:null);
  // 4. PERSIST + surgical (render automático vía pipeline)
  saveWatched();
  updateCardState(title);
  // Post-view rating SIEMPRE (programa → cola obra por obra; ver checkinLaVi).
  if(seCalifica(FILMS.find(fi=>fi.title===title))) setTimeout(()=>openPostViewRating(title, day, time, venue, duration), 250);
}

// Títulos que saldrían del escenario visible de Planear si entra esa función.
function _salenDelEscenario(newTitle,day,time){
  const sc=cachedResult&&cachedResult.scenarios&&cachedResult.scenarios[cachedResult.currentIdx||0];
  const screen=sc&&_pickScreen(newTitle,day,time);
  return screen?loQueDesplaza(sc.schedule,screen,[newTitle]).map(s=>s._title):[];
}

// `rm`: día y hora de la función que se cambia (la obra puede estar en otra más).
export function confirmReplace(removedTitle,newTitle,day,time,isScenario,rm){
  const _sale=removedTitle?{title:removedTitle,day:rm&&rm.day,time:rm&&rm.time}:null;
  // 1. READ — args + state (snapshot del state se hace dentro del closure
  // porque el handler se ejecuta tras el user click, no inmediato)
  const{displayTitle:dt}=parseProgramTitle(newTitle);
  const shortNew=dt.length>22?dt.slice(0,20)+'…':dt;
  // En Planear el cambio saca TODO lo que choca: el aviso nombra eso mismo. En Mi
  // Plan solo sale la que se reemplaza; si choca con otras, pregunta la hoja.
  const _salen=[...new Set([removedTitle,...(isScenario?_salenDelEscenario(newTitle,day,time):[])].filter(Boolean))];
  const _b=x=>`<b>${escXML(parseProgramTitle(x).displayTitle)}</b>`;
  const _old=_salen.length>1?_salen.slice(0,-1).map(_b).join(', ')+` ${t('misc_y')} `+_b(_salen[_salen.length-1]):_salen.map(_b).join('');
  const existing=document.getElementById('conflict-modal');if(existing) existing.remove();
  const modal=document.createElement('div');
  modal.id='conflict-modal';modal.className='conflict-modal';
  modal.innerHTML=`<div class="conflict-modal-box">
    <div class="conflict-modal-hdr">${_salen.length>1?t('plan_reemplazar_n',{n:_salen.length}):removedTitle?t('plan_reemplazar_funcion'):t('plan_anadir_plan')}</div>
    <div class="conflict-modal-body"><div>${_salen.length>1?t('plan_reemplazar_n_body',{old:_old,new:_b(newTitle)}):removedTitle?t('plan_reemplazar_funcion_body',{old:_old,new:_b(newTitle)}):t('plan_anadir_plan_body',{new:_b(newTitle)})}</div></div>
    <div class="conflict-modal-btns">
      <button class="conflict-modal-btn confirm" id="replace-ok">${removedTitle?t('misc_si_reemplazar'):t('misc_si_anadir')}</button>
      <button class="conflict-modal-btn cancel" data-action="removeConflictModal">${t('search_cancelar')}</button>
    </div>
  </div>`;
  document.body.appendChild(modal);
  setTimeout(()=>{
    const btn=document.getElementById('replace-ok');
    if(btn) btn.onclick=()=>{
      // Handler real — fresh snapshot al ejecutarse (post user-click)
      const {watchlist} = state.snapshot();
      modal.remove();
      const screen=_pickScreen(newTitle,day,time);
      if(!screen){
        _expandedFilm='';
        renderAgenda();
        return;
      }
      if(isScenario){
        // Planear = espacio de exploración: muta SOLO cachedResult, no toca
        // savedAgenda ni watchlist. El commit ocurre al tocar "Usar este Plan".
        if(cachedResult&&cachedResult.scenarios&&cachedResult.scenarios.length){
          const idx=cachedResult.currentIdx||0;
          const sc=cachedResult.scenarios[idx];
          const _fuera=loQueDesplaza(sc.schedule,screen,[newTitle]);
          let newSchedule=sc.schedule.filter(s=>!esLaQueSale(s,_sale)&&s._title!==newTitle&&!_fuera.includes(s));
          newSchedule=[...newSchedule,{...screen,_title:newTitle}]
            .sort((x,y)=>DAY_KEYS.indexOf(x.day)-DAY_KEYS.indexOf(y.day)||toMin(x.time)-toMin(y.time));
          let newExcluded=(sc.excluded||[]).filter(t=>t!==newTitle);
          // Todas las que salen pasan a «No incluidas», no solo la nombrada.
          [removedTitle,..._fuera.map(s=>s._title)].forEach(x=>{
            if(x&&!newSchedule.some(s=>s._title===x)&&watchlist.has(x)&&!newExcluded.includes(x)) newExcluded.push(x);
          });
          cachedResult.scenarios[idx]={...sc,schedule:newSchedule,excluded:newExcluded};
          cachedResult._prioSnapshot=[...state.get('prioritized')];
        }
      } else {
        // Mi Plan (saved): escribe a savedAgenda.
        // REVALIDA antes de escribir (defecto verificado en prod, 20 sep 2026): la
        // función nueva puede chocar con OTRA del Plan, no solo con la que
        // reemplaza. Planear filtra lo que choca en silencio —es exploración—;
        // acá es SU agenda, y mover algo en la agenda de alguien sin preguntar es
        // la misma falta que borrarlo (doctrina de _planFixNotice). Se pregunta
        // con la hoja de siempre, la misma de addSuggestion. Sin esto: «18:30 The
        // Remotes hasta 21:03» + «21:00 The Secret Lives», mismo Lightbox, cero
        // avisos, y verifyPlan reportándolo a Sentry — escrito para nosotros, no
        // para ella. La rama de Planear lleva esta revalidación desde #243 y la
        // doctrina desde #485; esta rama nunca recibió ninguna de las dos.
        // Se pregunta ANTES de tocar nada (26 dic 2026): la vieja salía primero, y
        // cancelar en la hoja dejaba el Plan sin ella. Ahora la saca la hoja al
        // confirmar (`sale`); cancelar deja el Plan y los Intereses como estaban.
        const _sa=state.get('savedAgenda');
        const _chocan=loQueDesplaza(_sa&&_sa.schedule.filter(s=>!esLaQueSale(s,_sale)), screen, [newTitle]);
        if(_chocan.length){ _expandedFilm=''; renderAgenda(); openConflictSheet(newTitle, screen, _chocan, {sale:_sale}); return; }
        if(_sale) _removePlanItem(removedTitle, _sale);
        if(!watchlist.has(newTitle)){state.update('watchlist', s=>state._addToSet(s,newTitle));saveWL();}
        commitPlan(a=>{const b=a||{schedule:[]};return {...b,
          schedule: [...b.schedule.filter(s=>s._title!==newTitle), {...screen,_title:newTitle}]
            .sort((x,y)=>DAY_KEYS.indexOf(x.day)-DAY_KEYS.indexOf(y.day)||toMin(x.time)-toMin(y.time))
        };});
        saveSavedAgenda();
      }
      _expandedFilm='';
      showToast(removedTitle?`${t('plan_reemplazada_por')} ${shortNew}`:`${shortNew} ${t('plan_anadida_al_plan')}`,'info');
      renderAgenda();
    };
  },50);
}

export function removeFilmFromScenario(title,e){
  if(e) e.stopPropagation();
  const short=title.length>36?title.slice(0,34)+'…':title;
  showActionModal(
    t('plan_quitar_intereses'),
    `<div class="cm-subject">${short}</div><div>${t('plan_se_quitara')}.</div>`,
    t('misc_quitar'),
    ()=>{
      state.batchUpdate({
        watchlist: state._delFromSet(state.get('watchlist'), title),
        prioritized: state._delFromSet(state.get('prioritized'), title),
        watched: state._delFromSet(state.get('watched'), title),
      });
      saveState('wl','prio','watched');
      updateAgTab();
      showToast(t('toast_fuera_intereses'),'info');
      // Mutación local del cachedResult (evita rerun del worker ~1-2s):
      // 1) quitar el título del schedule, 2) sacarlo de excluded, 3) re-squeeze
      // las restantes en el slot liberado, 4) re-renderizar. Sin spinner.
      if(cachedResult&&cachedResult.scenarios&&cachedResult.scenarios.length){
        const idx=cachedResult.currentIdx||0;
        const sc=cachedResult.scenarios[idx];
        const filtered=sc.schedule.filter(s=>s._title!==title);
        const excludedLeft=(sc.excluded||[]).filter(t=>t!==title);
        const newSchedule=squeezeExcluded(filtered,excludedLeft);
        const inSched=new Set(newSchedule.map(s=>s._title));
        cachedResult.scenarios[idx]={
          ...sc,
          schedule:newSchedule,
          excluded:excludedLeft.filter(t=>!inSched.has(t))
        };
        // Snapshot de prioridades para el flag stale.
        cachedResult._prioSnapshot=[...state.get('prioritized')];
        renderAgenda();
      } else {
        runCalc();
      }
    }
  );
}

export function _dismissNotice(title){
  _dismissedNotices.add(_noticeKey(title)); // clave POR FESTIVAL (no oculta homónimos de otro)
  renderNoticesBanner();
}

export function selectMiPlanDay(idx){
  activeMiPlanDay=idx;
  // Clamp a [0, len-2] para que vs+1 (la 2ª columna de la nav) nunca desborde.
  if(idx<miPlanViewStart||idx>=miPlanViewStart+2) miPlanViewStart=Math.max(0,Math.min(idx,DAY_KEYS.length-2));
  renderAgenda();
  // Scroll to detail section below calendar
  setTimeout(()=>{
    _scrollToMplanDetail();
  },80);
}

export function miPlanNav(dir){
  // dir llega como string desde data-dir ("-1"/"1"). Coercionar a número: sin
  // esto, `miPlanViewStart + "-1"` concatena strings → "N-1" → NaN → DAYS[NaN]
  // crashea Mi Plan al navegar al día anterior.
  const _d=Number(dir)||0;
  const _cur=Number.isFinite(miPlanViewStart)?miPlanViewStart:0;
  miPlanViewStart=Math.max(0,Math.min(DAY_KEYS.length-2,_cur+_d));
  if(activeMiPlanDay<miPlanViewStart||activeMiPlanDay>=miPlanViewStart+2) activeMiPlanDay=miPlanViewStart;
  renderAgenda();
}

export function toggleMplanProg(btn,e){
  e.stopPropagation();
  const row=btn.closest('.mplan-row')||btn.closest('.saved-item');
  const list=row?.nextElementSibling;
  if(!list||!list.classList.contains('mplan-prog-list')) return;
  const open=list.classList.toggle('open');
  btn.innerHTML=(open?ICONS.chevronD:ICONS.chevronR)+' '+t('label_programa');
}

export function setActivePlanFilm(el){_activeMiPlanFilm=el.dataset.fkey||'';}

export function selectFromDetail(el){
  _activeMiPlanFilm=el.dataset.rkey||'';
  // Scroll to the matching calendar block
  setTimeout(()=>{
    const block=document.querySelector(`.mplan-wk-block[data-fkey="${CSS.escape(_activeMiPlanFilm)}"]`);
    if(block) block.scrollIntoView({behavior:'smooth',block:'center'});
  },50);
  renderAgenda();
}

export function toggleFilmAlternatives(key,_title,_day,_time){
  if(_expandedFilm===key){_expandedFilm='';renderAgenda();return;}
  _expandedFilm=key;
  // Marcar hint como visto la primera vez que se usa
  renderAgenda();
}

export function _toggleEveningFilms(btn){
  const extra=document.getElementById('eve-films-extra');
  if(!extra) return;
  const open=extra.style.display!=='none';
  extra.style.display=open?'none':'contents';
  btn.style.display='none'; // ocultar el botón al expandir — ya no hace falta
}

export function filterByVenue(venue){
  cerrarFichas();
  activeVenue=venue;activeSec='all';selectedIdx=null;
  programaSubMode='hoy';
  programaChip='all';_programaChipMatchFn=null;
  // Si el día activo ya pasó, ir al primer día vigente
  if(dayFullyPassed(activeDay)){
    const _ff=primerDiaVigente();   // de la ciudad elegida, si la hay
    if(_ff) activeDay=_ff;
  }
  // Regla global: navegación por día → lista por defecto
  // La ciudad nueva puede dejar el día fuera de la tira: corregir ANTES de pintar.
  _updateProgramaActiveFilter();
  programaViewMode=activeDay==='all'?'grid':'list';
  switchMainNav('mnav-cartelera');
  showDayView();
  // Actualizar label del filtro Lugar
  lugarClose();
}

export function filterByDay(day){
  closePelSheet();
  activeDay=day;activeVenue=keepCityOnly(activeVenue);selectedIdx=null;
  cartelaMode='horario';
  document.querySelectorAll('.dtab').forEach(t=>t.classList.toggle('on',t.dataset.day===day));
  _syncPmodeTabs(); // la píldora Hoy/Mañana espeja al día elegido (y se apaga si no es ninguno)
  requestAnimationFrame(scrollDtabsToActive);
  if(activeView!=='day') showDayView(); else switchMainNav('mnav-cartelera');   // desde Mi Plan quedaban dos pantallas a la vez
  _renderProgramaContent(true); // cambio de día → scroll al tope
  _updateProgramaActiveFilter();
}

export function filterBySection(section){
  // Navegar a Programa · Explorar con esa sección activa
  cerrarFichas();
  activeSec=section;activeVenue=keepCityOnly(activeVenue);selectedIdx=null;
  programaSubMode='hoy';
  programaChip='all';
  _programaChipMatchFn=null;
  // Si el día activo ya pasó, ir al primer día vigente
  if(dayFullyPassed(activeDay)){
    const _ff=primerDiaVigente();   // de la ciudad elegida, si la hay
    if(_ff) activeDay=_ff;
  }
  // Regla global: navegación por día → lista por defecto
  programaViewMode=activeDay==='all'?'grid':'list';
  switchMainNav('mnav-cartelera');
  showDayView();
  // Actualizar chips visualmente después del render
  setTimeout(()=>{
    document.querySelectorAll('.pchip').forEach(el=>{
      el.classList.toggle('on',el.dataset.chip===programaChip);
    });
    _updateProgramaActiveFilter();
  },50);
}

export function setProgramaMode(mode){
  programaSubMode=mode;
  // Reset filtros al cambiar modo y cerrar dropdowns
  activeSec='all';activeVenue=keepCityOnly(activeVenue);selectedIdx=null;
  programaChip='all';_programaChipMatchFn=null;
  lugarClose();seccionClose();
  // Set active day for hoy/mañana modes
  // DÍA HUECO EN MEDIO DEL FESTIVAL (Juan, 24 ago 2026 — CineAutopsia en curso).
  // Un festival puede tener días sin programación entre medio: CineAutopsia va
  // del 21 al 29 y no programa el 24. Ese día `findIndex` devuelve -1, y los
  // fallbacks viejos —DAY_KEYS[0] para «Hoy», el ÚLTIMO para «Mañana»— mandaban
  // a los extremos del array: «Hoy» abría el VIE 21, ya pasado, y «Mañana» el
  // SÁB 29 en vez del MAR 25. Medido en producción, no supuesto.
  //
  // El fallback correcto es el primer día que NO pasó, que es exactamente lo que
  // ya hacen filterByVenue y filterBySection en este mismo archivo. La respuesta
  // estaba escrita dos veces al lado; esta función no la usaba.
  // El cálculo vive en _hoyManana (pipeline.js), el mismo que enciende la
  // píldora, y corre sobre los días de la ciudad elegida.
  const _hm=_hoyManana();
  if(mode==='hoy') activeDay=_hm.hoy;
  else if(mode==='manana') activeDay=_hm.manana;
  // filter-row visibility handled by initProgramaModeBar() below
  // filter updates handled by lugarOpen()
  _updateProgramaActiveFilter();
  initProgramaModeBar();
  _renderProgramaContent(true); // cambio de modo (hoy/mañana) → scroll al tope
}

export function toggleProgramaView(){
  setProgramaView(programaViewMode==='grid'?'list':'grid');
}

export function setProgramaView(view){
  programaViewMode=view;
  _syncVistaIconos();
  _renderProgramaContent(true); // toggle grid/list → scroll al tope
}

export function setProgramaChip(chipId){
  // Toggle: tap active chip → deselect back to 'all'
  if(chipId!=='all'&&chipId===programaChip) chipId='all';
  programaChip=chipId;
  // Actualizar chips visuales
  document.querySelectorAll('.pchip').forEach(el=>{
    el.classList.toggle('on',el.dataset.chip===chipId);
  });
  // Guardar la función de match — soporta múltiples secciones
  // Chips ocultos — activeSec siempre directo
  _programaChipMatchFn=null;
  activeSec='all';
  _updateProgramaActiveFilter();
  _renderProgramaContent(true); // filtro chip → scroll al tope
}

export function clearProgramaChip(){
  _programaChipMatchFn=null;
  activeVenue=keepCityOnly(activeVenue);
  lugarClose();
  setProgramaChip('all');
}

export function _pafClearSec(){
  activeSec='all';seccionClose();_updateProgramaActiveFilter();
  if(activeMNav==='mnav-cartelera')_renderProgramaContent(true);else render(); // limpiar filtro sección → scroll al tope
}

// citySheetPick / citySheetAll — respuestas del sheet de ciudad (multiciudad).
// Ambas RECUERDAN la respuesta: elegir ciudad guarda 'city:X'; "ver todas"
// guarda 'all', que no filtra pero marca la pregunta como hecha para que no
// vuelva a aparecer. El '' (nunca preguntado) es el único estado que la dispara.
export function citySheetPick(city){
  activeVenue='city:'+city;
  storage.setCityFilter(activeVenue);
  closeCitySheet();
  _updateProgramaActiveFilter();
  _renderProgramaContent(true);
}

export function citySheetAll(){
  activeVenue='all';
  storage.setCityFilter('all');   // preguntado y respondido: ver todas
  closeCitySheet();
  _updateProgramaActiveFilter();
  _renderProgramaContent(true);
}

export function _pafClearVenue(){
  // quitar el chip es la acción EXPLÍCITA de salir de la ciudad → también la olvida
  activeVenue='all';storage.setCityFilter('');lugarClose();_updateProgramaActiveFilter();
  if(activeMNav==='mnav-cartelera')_renderProgramaContent(true);else render(); // limpiar filtro lugar → scroll al tope
}

export function _toggleWLFromList(title,btn){
  // Wrapper para el ♥ en la lista de Programa — usa el toggleWL existente
  const wasIn=watchlist.has(title);
  toggleWL(title,{stopPropagation:()=>{}});
  // Actualizar el botón visualmente después del toggle
  // Spring pop al agregar
  if(!wasIn){
    btn.style.transform='scale(1.25)';
    setTimeout(()=>btn.style.transform='',200);
  }
  setTimeout(()=>{
    const isIn=watchlist.has(title);
    if(btn){
      btn.innerHTML=isIn?ICONS.heartFill:ICONS.heart;
      btn.classList.toggle('empty',!isIn);
    }
  },50);
}

// _quedanFuera — lo que la opción en pantalla saca de tu Plan, por su nombre: primero
// las funciones con boleta, después las demás (Juan, 26 y 27 dic 2026). No cambia el
// cálculo: lo dice antes de reemplazar.
function _quedanFuera(){
  const sc=cachedResult.scenarios[cachedResult.currentIdx], nuevas=squeezeExcluded(sc.schedule,sc.excluded||[]);
  const plan=((savedAgenda&&savedAgenda.schedule)||[]).filter(s=>!caida(s)&&!screeningPassed(s));
  const conBoleta=plan.filter(s=>ticketed.has(claveBoleta(s))
    &&!nuevas.some(x=>claveBoleta(x)===claveBoleta(s)||(s.id&&x.id===s.id)));
  // Por OBRA: si entra en otro horario no queda fuera, y un taller se nombra una vez.
  const resto=plan.filter((s,i)=>!nuevas.some(x=>x._title===s._title)&&!conBoleta.some(x=>x._title===s._title)
    &&plan.findIndex(x=>x._title===s._title)===i);
  const una=s=>{ const d=dayLabel(s.day||'').toLowerCase(), {displayTitle:x}=parseProgramTitle(s._title||'');
    return `<b>${x.length>36?x.slice(0,34)+'…':x}</b> (${_lang==='en'?d.charAt(0).toUpperCase()+d.slice(1):d}, ${s.time})`; };
  const lista=fs=>{ const l=fs.length>3?[...fs.slice(0,2).map(una),t('aviso_boleta_mas',{k:fs.length-2})]:fs.map(una);
    if(l.length<2) return l[0];
    const u=l[l.length-1], y=_lang==='es'&&/^<b>[¡¿«"]*h?[ií](?![aeou])/i.test(u)?'e':t('misc_y');
    return `${l.slice(0,-1).join(', ')} ${y} ${u}`; };
  return (conBoleta.length?`<div class="cm-boleta">${t(conBoleta.length>1?'plan_boletas_fuera':'plan_boleta_fuera',{a:lista(conBoleta)})}</div>`:'')
    +(resto.length?`<div class="cm-fuera">${t('plan_quedan_fuera',{a:lista(resto)})}</div>`:'');
}

export function saveCurrentScenario(){
  if(!cachedResult||!cachedResult.scenarios.length) return;
  const _doSave=()=>{
    const _sc=cachedResult.scenarios[cachedResult.currentIdx];
    const _squeezed=squeezeExcluded(_sc.schedule,_sc.excluded||[]);
    // Preservar el PASADO del plan actual — recalcular es solo para los días que
    // aún no llegan (el algoritmo ya excluye funciones pasadas). Sin esto, "Usar
    // este plan" a mitad de festival amputaba los días cumplidos (y su marca de
    // Vista/calificación en el contexto del plan). Dedup por función exacta.
    const _past=(savedAgenda&&savedAgenda.schedule||[]).filter(s=>screeningPassed(s));
    const _key=s=>`${s._title}|${s.day}|${s.time}`;
    const _fresh=new Set(_squeezed.map(_key));
    const _merged=[..._past.filter(s=>!_fresh.has(_key(s))),..._squeezed];
    commitPlan(()=>({schedule:_merged}));
    saveSavedAgenda();
    openPlanConfirm(_merged);
  };
  // Si ya hay un plan FUTURO guardado, pedir confirmación (el pasado se conserva).
  const _futureN=(savedAgenda&&savedAgenda.schedule||[]).filter(s=>!screeningPassed(s)).length;
  if(_futureN){
    const n=_futureN;
    showActionModal(
      `${ICONS.calendar} ${t('plan_reemplazar_plan')}`,
      `<div>${t('plan_ya_tenes_n',{count:`<b>${n} ${n!==1?t('misc_peliculas'):t('misc_pelicula')}</b>`})}</div>${_quedanFuera()}<div>${t('plan_reemplazar')}</div>`,
      t('misc_si_reemplazar'),
      _doSave,
      t('plan_conservar_actual')
    );
  } else {
    _doSave();
  }
}

// includeAnyway — agrega una excluida cuyo ÚNICO choque es el Q&A estimado.
// No abre el modal de reemplazo (forceInclude) porque no hay nada que sacar: sin
// quedarse a la charla las dos funciones caben. Se marca `_squeezed`, que es el
// mecanismo ya existente para una violación DELIBERADA que el usuario aceptó —
// verifyPlan la respeta y por eso el plan resultante es válido.
// Muta cachedResult (el escenario en pantalla), no savedAgenda: el commit sigue
// ocurriendo solo con «Usar este Plan», igual que forceInclude.
export function includeAnyway(title, day, time){
  if(festivalEnded()){showToast(t('notice_fest_term'),'info');return;}
  if(!cachedResult||!cachedResult.scenarios.length) return;
  const sc=cachedResult.scenarios[cachedResult.currentIdx||0];
  globalThis.PLAN_CITY_VENUES=_planCityVenues();
  // plannableScreens (dueño único) y no una copia: mismo cinturón que forceInclude
  // contra reinsertar una función de otra ciudad, cancelada o ya pasada.
  const s=plannableScreens(title).find(x=>x.day===day&&x.time===time);
  if(!s){showToast(t('plan_sin_horario'),'info');return;}
  if(sc.schedule.some(c=>(c._title||c.title)===title)) return;
  sc.schedule.push({...s,_title:title,_squeezed:true});
  sc.schedule.sort((a,b)=>(a.day_order||0)-(b.day_order||0)||toMin(a.time)-toMin(b.time));
  sc.excluded=(sc.excluded||[]).filter(t2=>t2!==title);
  // Sin toast: la fila desaparece de «No incluidas» y la función aparece en el
  // escenario — el cambio de pantalla ES la confirmación. Un toast acá sería una
  // string nueva para decir lo que ya se ve.
  renderAgenda();
}

export function squeezeExcluded(schedule, excludedTitles){
  const result=[...schedule];
  // La restricción de ciudad se REPUBLICA acá: entre calcular y guardar el
  // usuario pudo cambiar el filtro, y este camino corre fuera de runCalc.
  globalThis.PLAN_CITY_VENUES=_planCityVenues();
  // Ordenar excluidas por score descendente — misma lógica que el algoritmo
  const scored=excludedTitles.map(t=>{
    // plannableScreens = DUEÑO ÚNICO de «qué funciones son planificables».
    // Acá vivía una segunda implementación (FILMS.filter con 2 de los 4
    // filtros) y por esa puerta el plan volvía a cruzar ciudades: el motor
    // excluía la función de Medellín y el squeeze la reinsertaba al guardar,
    // con el filtro Bogotá puesto (medido el 16 ago 2026, FICDEH). También
    // se saltaba `_cancelled` y la regla del taller entero.
    const screens=plannableScreens(t);
    return{title:t,screens,score:scoreFilm(t,screens,prioritized.has(t),[...watchlist])};
  }).filter(g=>g.screens.length>0).sort((a,b)=>b.score-a.score);

  scored.forEach(({title,screens})=>{
    // Ordenar funciones por estrategia — menos conflictos + fin temprano
    const sorted=sortScreensByStrategy(screens,[...scored]);
    for(const s of sorted){
      if(!result.some(c=>screensConflict(c,s))){
        result.push({...s,_title:title,_squeezed:true});
        break; // encontró slot, pasar al siguiente título
      }
    }
  });
  return result;
}

export function _setExpandedFilm(val) {
  _expandedFilm = val;
  renderAgenda();
}

export function _closePelAndRemove(title) {
  closePelSheet();
  removeFromAgenda(title);
}

export function _closePelAndRate(title) {
  closePelSheet();
  setTimeout(() => openRatingSheet(title), 100);
}

export function _navTo(tab) {
  if (tab === 'mnav-cartelera') {
    const _ph = _getProgramaPhase();
    programaSubMode = _ph.default;
    switchMainNav(tab);
    showDayView();
  } else {
    switchMainNav(tab);
    showAgView();
  }
}

export function _closeAuthAndReset() {
  closeAuthSheet();
  const step1 = document.getElementById('auth-sheet-step1');
  const step2 = document.getElementById('auth-sheet-step2');
  if (step1) step1.style.display = 'block';
  if (step2) step2.style.display = 'none';
}

export function _toggleCtxOlder() {
  const el = document.getElementById('ctx-older');
  if (!el) return;
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

// El ojo del Diario (24 sep 2026): saca una obra de lo visto —o la devuelve— y
// repinta el muro con su cuenta. Cualquier corrección retira la nota de «lo
// contamos por tu Plan»: ya entendió de dónde salen.
export function diaryToggleVista(title, e) {
  title=normTitle(title);
  // Devolver una negada es DESHACER, no «marcar como vista»: sin el modal de
  // confirmación ni la hoja de calificar (el tachado del Diario no hacía nada
  // visible: confirmaba detrás y el muro no se repintaba).
  if(state.snapshot().notWatched.has(title)){
    if(e) e.stopPropagation();
    state.batchUpdate({ notWatched: state._delFromSet(state.snapshot().notWatched, title) });
    saveNotWatched(); updateCardState(title);
  } else {
    // Sacar una VISTA del Diario siempre se puede deshacer (Juan, 12 oct: el ojo
    // gris se leía «apagado» y tocarlo borraba sin vuelta). Se guarda lo de antes
    // y el aviso ofrece «Deshacer», como al quitar de Intereses.
    const {watched:w0, notWatched:n0, watchlist:l0}=state.snapshot();
    const eraVista=effectiveWatched().has(title);
    toggleWatched(title, e);
    if(eraVista) showActionToast(t('plan_vuelta_a',{donde:_vueltaA(title)}),t('cta_deshacer'),()=>{
      state.batchUpdate({ watched:w0, notWatched:n0, watchlist:l0 });
      saveState('wl','watched','notWatched'); updateCardState(title); _reRenderIntereses();
      _refreshDiaryIfOpen();
    },6000);
  }
  storage.setDiarioNotaVista();
  _refreshDiaryIfOpen();
}
export function diaryNotaCerrar() {
  storage.setDiarioNotaVista();
  _refreshDiaryIfOpen();
}

export function _toggleWatchedAndClose(title, e) {
  diaryToggleVista(title, e); // con «Deshacer», y repinta el Diario si está detrás
  closePelSheet();
}

export function _toggleWLAndClose(title, e) {
  toggleWL(title, e);
  closePelSheet();
}

export function _activatePlanFilm(el) {
  setActivePlanFilm(el);
  const i = parseInt(el.dataset.dayIndex, 10);
  if (!isNaN(i)) selectMiPlanDay(i);
}

export function _scrollToSuggestions() {
  document.querySelector('.suggestion-wrap')?.scrollIntoView({behavior:'smooth', block:'start'});
}

export function _removeConflictModal() {
  document.getElementById('conflict-modal')?.remove();
}

export function _scrollToTop() {
  window.scrollTo({top:0, behavior:'smooth'});
}

// La ficha se abre ENCIMA del buscador: al cerrarla, tu búsqueda sigue ahí.
export function _searchOpenFilm(title) {
  document.getElementById('search-input')?.blur(); searchReciente(title);
  openPelSheet(title);
}

export function _searchOpenCorto(title, country, dur, section, flags) {
  document.getElementById('search-input')?.blur(); searchReciente(title);
  openCortoSheet(title, country, dur, section, flags);
}

function _scrollToMplanDetail(){
  const el=document.getElementById('mplan-detail');
  if(!el) return;
  const tb=document.querySelector('.topbar');
  const tbH=tb?Math.ceil(tb.getBoundingClientRect().height):86;
  window.scrollTo({top:Math.max(0,el.getBoundingClientRect().top+window.scrollY-tbH-8),behavior:'smooth'});
}

// _guardarWatchedMeta — dueño único de «en qué función la vi». null = no se sabe
// (varias funciones posibles): se borra lo que hubiera para no afirmar de más.
function _guardarWatchedMeta(title, meta){
  state.update('watchedMeta', m=>{ const o={...(m||{})}; if(meta) o[title]=meta; else delete o[title]; return o; });
  saveWatchedMeta();
}
