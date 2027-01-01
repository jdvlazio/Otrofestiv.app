// ── src/view/agenda.js ────────────────────────────────────────────────────────
// p8 Step 6f — Render de agenda + miplan (selección/planner/Mi Plan).
// 18 fns. Closure AST = 20 (incl. emptyState/DAYS → helpers.js).
// View-state lets (_activeMiPlanFilm/_expandedFilm/activeMiPlanDay/miPlanViewStart/
// _ctaRemovedVisible) viven en main.js, leídos/escritos vía STATE
// BRIDGE (globalThis) — patrón 6c (D-6F-1). Roster (FILMS/watchlist/...) idem.
// runCalc NO es dep de este árbol (va a Wave 7 controller).

import {
  FESTIVAL_BUFFER, FESTIVAL_QA_MIN, FESTIVAL_CONFIG,
} from '../config.js';
import { datosFila, sedeFila, 
  ICONS, seccionFila, escXML, hayBloqueos, makeEventPoster, parseProgramTitle, renderAvBlocksHTML, renderAvFilaHTML, renderFlowProgress
} from './components.js';
import { familiaActividad, CLASE_BOLETA } from './actividades.js';
import { emptyStateHero, asentarVacio } from './vacios.js';
import {
  DAYS, DAY_SHORT_EN, _dayChips, _lblLocalized, _minFmt, _mkCortoItemHtml, _afiche, _posterThumb, hayEvento, getCortoItemPoster, dayLabel, dayLabelLong, dayEnFrase, durFmt, emptyState, getFilmPoster, getFilmPosterUntitled, isToday, keepCityOnly, mplanBlockType, mplanEndStr, programParts, planCityVenues, planInputSignature, sala, starsText, travelWarn, vcfg, ciudadAparte, venueCity, venueMatches, delayConsensusBadge, conflictAccount,
 tituloCortes, tituloHTML, tituloPartes, tituloFrase, obrasDeMas, abiertaLabel, funcionPaga, urlCompra, claveBoleta, faltaBoleta } from './helpers.js';
import {
  _festNowMin, dayFullyPassed, durEstimada, festivalEnded, minToStr, simNow, simTodayStr, toMin,
} from '../domain/time.js';
// Consenso colaborativo de retraso (Fase B): renderAgenda (impura/exenta) lo lee
// del controller y lo pasa como dato a las funciones puras del view.
import { cloudScreeningKey } from '../domain/delays.js';
import { storage } from '../storage/storage.js';
// getConsensusMap lee el cache vivo de la suscripción Realtime (controller-owned):
// es una lectura de estado derivado view→controller, no una llamada a orquestador.
// Es la ÚNICA dependencia view→controller permitida (fijada en validate.py [view-purity]).
import { getConsensusMap } from '../controller/delays-cloud.js';
import {
  screeningPassed, screeningEnded, screeningNow, screeningQaOnly, blockDuration, delayedEndMin, _delayKey, delayMinOf, seCalifica, _endedStats, prioLiveCount, effectiveWatched, screeningBlockEndMin, abiertaFase, abiertaVigente,
  screeningEndDate, caida, nowMinDe, yaVistas,
} from '../domain/film.js';
import { sameEntry, funcionMovida,
  isScreeningBlocked, screeningPlannable, screensConflict, screensConflictReason,
} from '../domain/schedule.js';
import { _lugar,
  _getFestivalPhase, travelMins, festivalRecap,
} from '../domain/festival.js';
import { recapTitular, renderRecapExtraHTML } from './recap.js';
import {
  state,
} from '../state/state.js';
import {
  t,
} from '../i18n/i18n.js';

export function renderAgenda(){
  // Group II Tier 3 (p6c): 3 branches (seleccion/miplan/planner) con follow-ups
  // branch-específicos (_scrollMiPlanToNow, renderAvBlocks,
  // _agHi.style.display, requestAnimationFrame(_fixStickyOffset)). Split impráctico
  // — body se queda monolítico con state.snapshot() destructure al top.
  const {savedAgenda, FILMS, _activeFestId, watchlist} = state.snapshot();
  const view=document.getElementById('ag-view');
  if(activeMNav==='mnav-seleccion'){
    // ── Modo Recuerdo (RFC docs/RFC-modo-recuerdo.md): Intereses deja de ser
    // redirect — watchlist partida en "Vistas" (con estrellas, arriba) y
    // "Te quedaste con ganas" (abajo, atenuadas, con marca Vista retroactiva
    // reutilizando toggleWatched — el par Vista/Luego ya aprendido). ──
    if(festivalEnded()){
      requestAnimationFrame(_fixStickyOffset);
      const {filmRatings}=state.snapshot();
      const _wl=[...new Set([...watchlist,...effectiveWatched()])]; // lo marcado cuenta aunque nunca fuera interés
      if(!_wl.length){
        view.innerHTML=emptyStateHero(ICONS.eye,t('empty_fin'),t('empty_fin_sub'),t('plan_ir_programa'),'mnav-cartelera');
        return;
      }
      const _row=(title,seen)=>{
        const f=FILMS.find(x=>x.title===title);
        // Obra CANCELADA (ninguna función viva): APARECE en el Diario —borrarla
        // sería otra forma de mentir— pero marcada, y SIN el botón «Vista»:
        // ofrecer calificar algo que no ocurrió es la misma mentira al revés.
        // Aprobado por Juan (11 ago 2026) tras el sismo: 10 de las 116 obras de
        // FICDEH solo se veían en las ciudades canceladas. La condición es sobre
        // TODAS sus funciones — misma regla que la marca de la vista TODO.
        const _fs=FILMS.filter(x=>x.title===title);
        const _canc=_fs.length>0&&_fs.every(x=>x._cancelled);
        const stars=seen&&filmRatings&&filmRatings[title]?`<span class="txt-amber-sm">${starsText(filmRatings[title])}</span>`:'';
        // La línea de metadatos dice lo que SABEMOS de la obra; el estado «vista»
        // ya lo dicen el botón, la marca ✓ y el atenuado de la fila. Cuando la
        // obra estaba vista y SIN calificar caía en la misma cadena que el botón
        // y la fila tartamudeaba: «Madres de nacimiento | Vista | Vista»
        // (auditoría 4 sep 2026). Con estrellas se veía bien; sin ellas, no.
        // Sin calificación se muestra la sección, igual que en una obra no vista:
        // el dato que hay, en el lugar del dato. Las estrellas siguen ganando
        // cuando existen, así que la rama de `seen` sobraba.
        const meta=_canc?`<span class="txt-amber-sm">${t('notice_cancelada')}</span>`
          :(stars||seccionFila(f));
        const poster=f?`<div class="js-open-pel" data-title="${title.replace(/"/g,'&quot;')}" style="cursor:pointer">${_posterThumb(f,'lb-poster')}</div>`:'';
        return`<div class="saved-item${seen&&!_canc?' done':''}" style="opacity:${seen&&!_canc?1:'.65'}">
          ${poster}
          <div class="saved-info">
            <div class="saved-title">${tituloHTML(title)}</div>
            <div class="saved-venue">${meta}</div>
          </div>
          ${_canc?'':`<button class="saved-check${seen?' done':''}" data-title="${title.replace(/"/g,'&quot;')}" data-action="toggleWatched">${seen?ICONS.check+' '+t('cta_vista'):t('cta_vista')}</button>`}
        </div>`;
      };
      // effectiveWatched, el DUEÑO ÚNICO (film.js): una función del plan que ya
      // terminó SE ASUME vista. Acá se preguntaba por el `watched` crudo y las dos
      // pantallas se contradecían a dos toques: Mi Plan titulaba «Viste 4
      // actividades» —ese sí usa el dueño, vía _endedStats— mientras Intereses
      // archivaba dos de ellas bajo «Te quedaste con ganas» (auditoría 4 sep).
      // Esta rama vive dentro de festivalEnded(), así que no cambia nada en vivo.
      const _eff=effectiveWatched();
      const _vistas=_wl.filter(x=>_eff.has(x));
      const _ganas=_wl.filter(x=>!_eff.has(x));
      view.innerHTML=`<div class="ag-section">
        ${_vistas.length?`<div class="sec-hdr sm">${ICONS.eye} <span>${t('int_vistas_hdr')}</span></div>${_vistas.map(x=>_row(x,true)).join('')}`:''}
        ${_ganas.length?`<div class="sec-hdr sm">${ICONS.heart} <span>${t('int_ganas')}</span></div>${_ganas.map(x=>_row(x,false)).join('')}`:''}
      </div>`;
      return;
    }
    // ── Mi Lista: buscador + lista de películas ──
    const _progressHtml=(!savedAgenda||!savedAgenda.schedule||!savedAgenda.schedule.length)?renderFlowProgress(state,'seleccion'):'';
    view.innerHTML=`${_progressHtml}
      <div class="ag-section">
        <div id="ag-film-list">${renderFilmListHTML(state)}</div>
      </div>`;

  } else if(activeMNav==='mnav-miplan'){
    // ── Mi Plan: stepper de progreso + calendario + sugerencias ──
    const _progressHtmlPlan=(!festivalEnded()&&(!savedAgenda||!savedAgenda.schedule||!savedAgenda.schedule.length))?renderFlowProgress(state,'miplan'):'';
    // Festival aplazado: Mi Plan NO pinta su propia banda. La del header
    // (#hdr-programa) sigue visible en esta pestaña —medido navegando, no supuesto—,
    // así que un segundo aviso idéntico sería repetir lo que ya está en pantalla.
    // Lo que Mi Plan sí garantiza es lo de abajo: el plan RINDE (festivalEnded()
    // respeta el estado, así que no cae en Modo Recuerdo) y no queda un hueco.
    view.innerHTML=_progressHtmlPlan+renderSavedAgendaHTML(state, getConsensusMap());
    _fitMiPlanBlocks(view);
    _scrollMiPlanToNow();
  } else {
    // ── Planear: stepper de progreso + prio strip + disponibilidad + opciones ──
    if(festivalEnded()){
      // Post-festival: Planear no tiene función. Con algo vivido manda a Mi Plan; sin
      // nada, Mi Plan también está vacía: la salida es otro festival. Que terminó lo dice la banda.
      requestAnimationFrame(_fixStickyOffset);
      // Modo Recuerdo (RFC docs/RFC-modo-recuerdo.md): el planeador se retira
      // con gracia — copy de cierre con la voz del splash.
      const _hay=effectiveWatched().size||savedAgenda?.schedule?.length;
      view.innerHTML=emptyStateHero(ICONS.sliders,t('vacio_planear_fin'),t('vacio_planear_fin_sub'),..._hay?[t('cta_mi_plan'),'mnav-miplan']:[t('cta_otro_festival'),'festivales']);
      return;
    }
    const _progressHtml=(!savedAgenda||!savedAgenda.schedule||!savedAgenda.schedule.length)?renderFlowProgress(state,'planner'):'';
    // Una actividad ABIERTA (info:true) no se planifica: se lleva. Sale de
    // `pending` —no cuenta como «por planear»— y se cuenta aparte mientras su
    // ventana siga abierta, para que el vacío no diga «ya pasó» a las 11 de la
    // mañana de una maratón que cierra a las 6 (7 sep 2026).
    const _vistas=yaVistas();
    const pending=[...watchlist].filter(titleStr=>!_vistas.has(titleStr)&&FILMS.some(f=>f.title===titleStr&&!f.info&&!screeningPassed(f)));
    const abiertas=[...watchlist].filter(titleStr=>!_vistas.has(titleStr)&&FILMS.some(f=>f.title===titleStr&&f.info&&abiertaFase(f,simNow())!=='despues'));

    // ── Estado A: nada que planear ────────────────────────────────────────
    // `pending` vacío tenía UNA sola pantalla: la de primer uso («Tu Plan
    // aparece aquí · Agregá lo que no querés perderte»). Pero hay tres
    // situaciones distintas detrás de ese cero, y dos de ellas la vuelven
    // mentira. Medido en FINCA la última noche (19 AGO 23:00): 12 obras en el
    // plan, 0 funciones futuras EN TODO EL CATÁLOGO, y la app invitando a
    // «agregar lo que no querés perderte» para armar un plan imposible.
    // A.1 — no queda NADA por ver en el festival. El calendario todavía dice que
    // va (FINCA termina el 19), pero el dato manda sobre la fecha: se despide
    // igual que cuando el festival terminó y manda a Mi Plan, donde está lo
    // vivido. Va ANTES del gate de cachedResult y sin él: si no queda una sola
    // función, ningún plan calculado es accionable — mostrarlo sería ofrecer
    // opciones sobre un festival que ya no tiene ninguna.
    if(!pending.length&&!FILMS.some(f=>!screeningPassed(f))){
      const _fName=(FESTIVAL_CONFIG[_activeFestId]||{}).name||t('misc_festival_default');
      requestAnimationFrame(_fixStickyOffset);
      view.innerHTML=emptyStateHero(ICONS.sliders,`${_fName} ${t('plan_fest_terminado')}`,
        t('planear_descansa'),t('cta_mi_plan'),'mnav-miplan');
      return;
    }
    if(!pending.length&&!cachedResult){
      // A.2 — el festival sigue, pero TUS intereses se acabaron (los viste o se
      // te pasaron). Mandar a Intereses sería mandarte a una lista agotada; lo
      // que queda por hacer está en el Programa.
      if(watchlist.size){
        view.innerHTML=`${_progressHtml}
          <div class="ag-section">
            ${abiertas.length
              ?emptyStateHero(ICONS.calendar,t('plan_nada_por_planear'),t('plan_nada_sin_hora_fija'),t('cta_mi_plan'),'mnav-miplan')
              :emptyStateHero(ICONS.calendar,t('plan_nada_por_planear'),t('plan_nada_por_planear_sub'),t('plan_ir_programa'),'mnav-cartelera')}
          </div>`;
        return;
      }
      // A.3 — primer uso de verdad: nunca hubo intereses. El titular NO puede ser
      // «Tu Plan aparece aquí»: acá el Plan se ARMA, aparece en Mi Plan — y esa
      // pantalla usaba la misma frase con el mismo icono, así que dos de los tres
      // pasos que promete el stepper se presentaban como el mismo lugar.
      // El CTA manda al PROGRAMA y no a Intereses (2 sep 2026): en esta rama
      // watchlist está vacía por construcción —A.2 se llevó el caso contrario—,
      // así que Intereses es otra pantalla vacía. Medido: Mi Plan → Planear →
      // Intereses → Programa, tres vacíos y tres toques antes de poder agregar
      // nada. Queda igual que el vacío de Intereses, que ya es corazón + «Ir al
      // Programa»: el icono nombra lo que vas a hacer allá, no el tab destino.
      view.innerHTML=`${_progressHtml}
        <div class="ag-section">
          ${emptyStateHero(ICONS.heart,t('plan_falta_intereses'),t('empty_intereses_3'),t('plan_ir_programa'),'mnav-cartelera')}
        </div>`;
      return;
    }

    // ── Estado B: con Intereses — herramienta completa ──
    // Pre-cálculo limpio: solo stepper + Disponibilidad + botón Calcular.
    // Stale + resumen post-cálculo viven en buildResultHTML.
    const _stale=!!cachedResult&&cachedResult._inputSnapshot!==planInputSignature();
    const _conTitular=!!cachedResult&&!_stale&&!!(cachedResult.scenarios||[]).length; // ahí va «Recalcular»
    const resultContent=cachedResult
      ?buildResultHTML(cachedResult.scenarios)
      :'';
    view.innerHTML=`${_progressHtml}
      <div class="ag-section">
        <!-- El acordeón murió (Juan, 18 ago): informaba el estado con la puerta
             cerrada. La fila del VALOR queda siempre visible, «Editar» hereda el
             objeto de la fila (misma regla que «Exportar»), y los bloques
             configurados se ven — con su × — en vez de esconderse. El estado no
             se dice en palabras: los bloques visibles SON el estado (Juan:
             el «Sin restricciones» confundía). -->
        <!-- La fila Y la lista las pinta renderAvBlocks (dueño único de la
             superficie): con dos renders separados, agregar el primer bloque
             actualizaba la lista y dejaba la fila en su estado vacío —medido:
             «¿Cuándo NO podés ir? · Marcar» encima de un bloque ya puesto—,
             porque invalidateCalcResult no repinta la fila. -->
        <div id="av-disponibilidad"></div>
        <div class="av-previa">${(()=>{
          // Las líneas que faltaban (auditoría 18 ago): la pantalla pedía
          // calcular sin decir QUÉ iba a procesar. Insumo y pre-diagnóstico,
          // en texto — comunicar mejor sin agregar un solo control.
          if(!pending.length) return '';
          const _fresco=_conTitular; // el titular del resultado ya cuenta lo que entró y lo que no
          // Lo que ya está en tu Plan no está «por planear»: se cuenta aparte.
          const _plan=new Set((savedAgenda?.schedule||[]).filter(s=>!caida(s)).map(s=>s._title));
          const _nP=pending.filter(x=>!_plan.has(x)).length, _ya=pending.length-_nP;
          const _prio=prioLiveCount();
          const _cr=_crucesEntrePendientes(pending);
          // Una sola línea (Juan, 18 ago): la advertencia sube a la misma fila
          // con la fórmula «texto · texto» del resultado. Gana ~21px verticales
          // y las dos mitades se leen como un solo dato con su matiz.
          // Esta cifra y la del resultado usaban la MISMA clave —«N obras»— a 113px
          // una de otra, y cuentan cosas distintas: acá es lo que vas a planear;
          // abajo, lo que entró («5 obras · 5 días · 1 quedó fuera»). Con los números
          // iguales se leen como el mismo dato, y con distintos como una contradicción.
          // Esta se nombra con el vocabulario que la app YA usa para este conjunto
          // cuando está vacío: «Nada por planear».
          // El sustantivo sale del DUEÑO (hayEvento): con un taller o una charla
          // en la cuenta, «obras» sería falso — «actividad» es el paraguas.
          const _ev=hayEvento(pending,FILMS);
          const _clave=_nP===1
            ?(_ev?'pre_actividad_planear':'pre_obra_planear')
            :(_ev?'pre_actividades_planear':'pre_obras_planear');
          const _yaTxt=_ya?t(_nP?'pre_ya_en_plan':_ev?(_ya===1?'pre_actividad_ya':'pre_actividades_ya'):_ya===1?'pre_obra_ya':'pre_obras_ya',{n:_ya}):'';
          const _tit=_nP&&!cachedResult?t(_clave,{n:_nP}):''; // antes de calcular es el titular; con resultado a la vista, el titular es el resultado
          const _obras=[_nP&&!_fresco&&!_tit?t(_clave,{n:_nP}):'',_yaTxt].filter(Boolean).join(' · ')+(_prio&&!_fresco?t('pre_con_prio',{m:_prio}):'')+(abiertas.length?` · ${t('pre_sin_hora_fija',{n:abiertas.length})}`:'');
          // La alerta vive SOLO antes de calcular (auditoría 18 ago): es un
          // PRE-diagnóstico —«esto va a costar»— y sobrevivía al cálculo, en
          // ámbar y con ícono, justo encima del resultado. Ahí se leía como «tu
          // Plan tiene N cruces», que es lo contrario de lo que acababa de
          // pasar. Peor: su N (pares) y el del resultado (obras) coincidían de
          // casualidad e invitaban a una causalidad 1:1 que no existe. Con el
          // resultado en pantalla la explicación ya no es agregada: cada fila de
          // «No incluidas» dice la suya.
          const _aviso=(_cr&&!cachedResult)?`<span class="dato-alerta">${ICONS.alert} ${_cr===1?t('pre_cruce'):t('pre_cruces',{n:_cr})}</span>`:'';
          if(_fresco&&!_obras) return '';
          const _resto=_obras.replace(/^ · /,'');
          return`<div class="pre-resumen">${_tit?`<div class="pre-titular">${_tit}</div>`:''}${_resto||_aviso?`<div class="dato-linea">${_resto?`<span>${_resto}</span>`:''}${_aviso}</div>`:''}</div>`;
        })()}
        ${_conTitular?'':`<div class="av-calc-wrap">
          ${(()=>{
            // Con un resultado en pantalla este botón deja de ser el paso
            // siguiente: el paso siguiente es confirmarlo («Usar este Plan»), y
            // dos primarios ámbar en la misma pantalla no dicen cuál es cuál.
            // Además el cálculo puede haber ocurrido SOLO (pipeline.js: al
            // entrar con intereses y sin Plan guardado), así que un botón que
            // ofrece «Calcular» sobre un plan ya calculado describe mal lo que
            // pasó. «Recalcular» nombra el estado real y baja a secundario.
            // …SALVO cuando el plan quedó DESACTUALIZADO (30 ago 2026). Ahí
            // «Usar este Plan» se pinta `disabled` (línea ~1528: no se guarda un
            // plan viejo), así que el primario de la pantalla está apagado Y el
            // único botón vivo se veía apagado también: fondo transparente y
            // texto al 60%, que es la convención de deshabilitado. La app avisaba
            // «tu Plan está desactualizado» y pintaba el remedio como inactivo.
            // La regla no cambia —UN primario, y dos ámbar juntos no dicen cuál
            // es cuál—: cambia CUÁL es. Si «Usar este Plan» no se puede tocar,
            // el primario es Recalcular.
            // Todo lo pendiente YA está en el Plan: el paso siguiente es verlo, no
            // calcular. Ver opciones queda, secundario, para quien quiera rearmarlo.
            const _enPlan=new Set((savedAgenda?.schedule||[]).filter(s=>!caida(s)).map(s=>s._title));
            const _listo=!cachedResult&&pending.length>0&&pending.every(x=>_enPlan.has(x));
            return`${_listo?`<button class="empty-state-cta" data-action="navTo" data-tab="mnav-miplan">${t('cta_mi_plan')}</button>`:''}<button class="av-calc-btn${_listo||cachedResult&&!_stale?' recalc':''}" data-action="runCalc">
              ${cachedResult?t('av_recalcular'):t('av_ver_opciones')}
            </button>`;
          })()}
        </div>`}</div>
      </div>
      <div class="ag-section${_stale?' stale':''}" id="ag-result-wrap"${cachedResult?'':' style="display:none"'}>
        <div id="ag-result">${resultContent}</div>
      </div>`;
    renderAvBlocks();
  }
}

// _crucesEntrePendientes — cuántas PAREJAS de la selección chocan en TODAS sus
// combinaciones de funciones: el cruce que ninguna alternativa salva y que el
// motor va a tener que desempatar. Usa el dueño (screensConflict) sobre
// funciones futuras no bloqueadas. Es el pre-diagnóstico de Planear (18 ago):
// saber DÓNDE va a decidir el algoritmo cambia cómo priorizás antes de calcular.
function _crucesEntrePendientes(pending){
  const por={};
  FILMS.forEach(f=>{ if(pending.includes(f.title)&&!screeningPassed(f)&&!isScreeningBlocked(f)) (por[f.title]=por[f.title]||[]).push(f); });
  const ts=Object.keys(por); let n=0;
  // SOLO solapes de reloj (kind 'solape'): dos funciones que se pisan es un
  // DATO del programa, afirmable sin tilde. Los cruces por viaje salen de
  // nuestra estimación (traslado + margen) y no se anuncian como hecho aquí —
  // ya tienen su cadena honesta después del cálculo («llegarías ~21:15»).
  const _pisan=(x,y)=>{const r=screensConflictReason(x,y);return !!r&&r.kind==='solape';};
  for(let i=0;i<ts.length;i++)for(let j=i+1;j<ts.length;j++){
    if(por[ts[i]].every(x=>por[ts[j]].every(y=>_pisan(x,y)))) n++;
  }
  return n;
}

// ── ANCLAJE en Mi Plan ────────────────────────────────────────────────────────
// Dos obras del MISMO slot son UNA sola función: el festival las programa seguidas
// bajo una única hora (FINCA 2026: 6 casos). El dominio ya lo sabía —screensConflict
// no las declara en conflicto, effectiveDuration usa _slotMin— pero Mi Plan seguía
// tratándolas como funciones rivales: medía el hueco entre ellas, avisaba "Q&A · si
// te quedás no llegás a la siguiente" (el Q&A es UNO, al final de la función
// completa) y mostraba el fin de cada obra por separado, así que un corto de 5 min
// decía que salías 18:05 cuando la función terminaba 19:51. (Bug visto por Juan en
// producción, 30 jul 2026.)
// _sesionDeBloque — «Sesión 1 de 2» para un taller multi-día. Sin esto sus filas
// se leían como funciones sueltas del mismo título —lectura falsa— y sorprendía
// que quitar una las sacara todas. Se lee como una coordenada más, junto al día y
// la hora. Vacío para todo lo que no sea un bloque. Lo usan las DOS listas donde
// aparecen sesiones: .mplan-row (Mi Plan) y .saved-item (plan guardado/Planear).
function _sesionDeBloque(s){
  const _t=s&&(s._title||s.title);
  if(!_t) return '';
  const _ses=FILMS.filter(x=>x.title===_t&&x.is_recurring&&x.day&&x.time)
    .sort((a,b)=>a.day_order-b.day_order||toMin(a.time)-toMin(b.time));
  if(_ses.length<2) return '';
  const _i=_ses.findIndex(x=>x.day===s.day&&x.time===s.time);
  return _i<0?'':`<div class="saved-sesion">${t('bloque_sesion_n',{i:_i+1,n:_ses.length})}</div>`;
}

function _slotKeyOf(e){
  if(e&&e._slotKey) return e._slotKey;
  // Las entradas guardadas antes de que existiera _slotKey no lo traen: se resuelve
  // contra FILMS, que es donde el loader lo sella.
  const f=FILMS.find(fi=>sameEntry(fi,e));
  return (f&&f._slotKey)||null;
}
function _slotMembers(k){ return k?FILMS.filter(f=>f._slotKey===k):[]; }
function _slotHasQa(e){
  const m=_slotMembers(_slotKeyOf(e));
  return m.length?m.some(f=>f.has_qa):!!e.has_qa;
}
function _mismaFuncion(a,b){
  const ka=_slotKeyOf(a); return !!ka&&ka===_slotKeyOf(b);
}

// ── Boleta, nivel 1 (#1077) ─────────────────────────────────────────────────
// El filtro «sin boleta» vive acá (vista): tocar «N sin boleta» en la banda de
// Mi Plan deja en la lista solo las funciones pagas sin marcar. Otro toque lo saca.
let _soloSinBoleta=false;
// El ajuste de hora de la función en curso arranca PLEGADO (Juan, 16 dic 2026: en
// Mi Plan el calendario va primero). Lo abierto se recuerda por función y fuera
// del DOM: cada toque en − / + redibuja la tarjeta y la cerraría a mitad del ajuste.
let _ajusteAbierto='';
export function toggleAjusteHora(btn){
  const abre=_ajusteAbierto!==btn.dataset.key;
  _ajusteAbierto=abre?btn.dataset.key:'';
  btn.closest('.ctx-header').classList.toggle('abierta',abre);
  btn.setAttribute('aria-expanded',abre);
}
export const soloSinBoleta=()=>_soloSinBoleta;
export function setSoloSinBoleta(v){ _soloSinBoleta=!!v; }
const _filmDe=s=>FILMS.find(fi=>sameEntry(fi,s));
const _familiaDe=s=>{ const f=_filmDe(s)||s; return familiaActividad(f.event_kind,f.title||s._title,f.section); };
// funcionesSinBoleta(schedule) — las entradas del Plan que faltan, una vez cada una.
export function funcionesSinBoleta(schedule){
  const vistas=new Set();
  return (schedule||[]).filter(s=>{ const k=claveBoleta(s); if(vistas.has(k)) return false; vistas.add(k); return faltaBoleta(s,_filmDe(s)); });
}
// _filaBoleta(s) — debajo de la sede: «Ya tengo boleta» + «Comprar →», o, ya
// marcada, «Tengo boleta» en gris (tocar de nuevo desmarca). Solo pagas y vivas.
function _filaBoleta(s){
  const f=_filmDe(s);
  if(!f||!funcionPaga(f)||screeningPassed(s)) return '';
  const k=claveBoleta(s).replace(/"/g,'&quot;');
  if(ticketed.has(claveBoleta(s)))
    return `<div class="mplan-boleta"><button class="mplan-prog-toggle boleta-marcar" data-action="toggleBoleta" data-key="${k}" data-stop="1">${ICONS.check} ${t('boleta_tengo')}</button></div>`;
  const url=urlCompra(f);
  return `<div class="mplan-boleta"><button class="mplan-prog-toggle boleta-marcar" data-action="toggleBoleta" data-key="${k}" data-stop="1">${ICONS.ticket} ${t('boleta_ya_tengo')}</button>${url?`<a class="boleta-comprar" href="${url.replace(/"/g,'&quot;')}" target="_blank" rel="noopener" data-stop="1">${t('boleta_comprar')}</a>`:''}</div>`;
}

// _horaInicial — primera hora del calendario: 9:00, o la de tu primera función si es antes.
function _horaInicial(min){ return Math.min(Math.floor(min/60),Math.max(9,Math.floor((min-30)/60))); }

export function renderMiPlanCalendar(state){
  const {savedAgenda, FILMS, prioritized, watched, filmRatings, FESTIVAL_DATES} = state.snapshot();
  if(!savedAgenda||!savedAgenda.schedule.length) return'';
  const schedule=savedAgenda.schedule;
  const todayStr=simTodayStr();
  const nowDayIdx=DAY_KEYS.findIndex(d=>FESTIVAL_DATES[d]===todayStr);
  const nowMin=_festNowMin();
  if(activeMiPlanDay===null){
    const firstDayWithFilm=DAY_KEYS.findIndex(d=>schedule.some(s=>s.day===d));
    const _enCurso=nowDayIdx>=0?schedule.find(s=>!s.info&&!caida(s)&&screeningNow(s,nowMinDe(s))):null; // la de anoche puede seguir
    activeMiPlanDay=_enCurso?DAY_KEYS.indexOf(_enCurso.day):nowDayIdx>=0?nowDayIdx:Math.max(0,firstDayWithFilm);
    // Alinear viewport con el día activo — replicable en futuros festivales
    miPlanViewStart=Math.max(0,Math.min(activeMiPlanDay,DAY_KEYS.length-2));
  }

  // ── Layout constants ──
  let PHDR=44;     // px for sticky day header (+26 si hay carril de actividades abiertas, abajo)
  const PPH=window.innerWidth<=600?48:64; // celular: en una función de una hora respiran la hora y el nombre (29 dic 2026)

  // REGLA: rango dinámico — calcular desde los días visibles solamente.
  // Si los días visibles están vacíos, fallback al plan completo.
  // Buffer 30min en cada extremo, snapped a hora entera.
  // Límites absolutos: las 9:00 (o la hora de tu primera función, si es antes) y nunca después de las 26:00.
  // Clamp defensivo: vs/ve siempre dentro de [0, DAYS.length-1]. Si
  // miPlanViewStart quedó fuera de rango (festival más corto, estado restaurado,
  // race en el switch), no debe romper la pantalla. ve colapsa a vs en el último
  // día / festivales de 1 día → se renderiza un solo label de navegación.
  if(!DAYS.length) return '';
  const _maxDay=DAYS.length-1;
  // Coercionar a número finito: si miPlanViewStart quedó NaN/null/fuera de rango
  // (dir string, estado restaurado, festival más corto), no debe romper el render.
  const _mvs=Number.isFinite(miPlanViewStart)?miPlanViewStart:0;
  const vs=Math.max(0,Math.min(_mvs,_maxDay));
  const ve=Math.min(vs+1,_maxDay);
  const _visDays=new Set([DAY_KEYS[vs],DAY_KEYS[ve]]);
  const _visSched=schedule.filter(s=>_visDays.has(s.day));
  const _src=_visSched.length?_visSched:schedule;
  // Las actividades ABIERTAS (info:true) no viven en la grilla de horas: van en
  // un carril bajo la cabecera del día, como los eventos de todo el día de un
  // calendario. Si entraran a la grilla, una ventana de 8 a 18 mediría diez
  // horas, ocuparía la columna entera y diría algo falso: que estás ahí todo el
  // día. Por eso tampoco fijan el rango de horas.
  const _laneH=_src.some(s=>s.info)?26:0;
  PHDR+=_laneH;
  const _conHora=_src.filter(s=>!s.info);
  const _allMins=(_conHora.length?_conHora:[{time:'10:00',duration:'120 min'}]).flatMap(s=>{
    const st=toMin(s.time), en=st+blockDuration(s);
    return[st,en];
  });
  const _minStart=Math.min(..._allMins);
  const _maxEnd=Math.max(..._allMins);
  const SH=_horaInicial(_minStart);
  // Ninguno de los dos días visibles tiene funciones con hora: la grilla no
  // tendría nada que ubicar. Se pliega a la cabecera (más el carril, si hay).
  const _sinHoras=window.innerWidth<=600&&!_visSched.some(s=>!s.info);
  if(_sinHoras) PHDR=_visSched.length?26:0;
  const EH=_sinHoras?SH:Math.min(26, Math.ceil((_maxEnd+30)/60));

  const TOTAL=(EH-SH)*PPH;
  function toPx(min){return(min-SH*60)/60*PPH;}

  // ── Time axis labels (every hour, on the left) ──
  const axisHtml=Array.from({length:EH-SH+1},(_,k)=>{
    const h=SH+k;
    const top=PHDR+toPx(h*60);
    const lbl=String(h%24).padStart(2,'0')+':00';   // columna: con cero, como las horas de las funciones
    return`<div class="mplan-wk-htick" style="top:${top.toFixed(0)}px">${lbl}</div>`;
  }).join('');

  // ── Navigation header ──
  // En overview: no paginador
  const isPastVs=nowDayIdx>=0&&vs<nowDayIdx;
  const isPastVe=nowDayIdx>=0&&ve<nowDayIdx;
  const navHtml=`<div class="mplan-nav">
    <div class="mplan-nav-btn-wrap">
      <button class="mplan-nav-btn" aria-label="${t('aria_dia_ant')}" data-action="miPlanNav" data-dir="-1" ${vs===0?'disabled':''}>${ICONS.chevronL}</button>
    </div>
    <div class="mplan-nav-labels">
      <div class="mplan-nav-day${isPastVs?' past':''}" data-action="selectMiPlanDay" data-index="${vs}">
        <div class="mplan-nav-day-name">${_lblLocalized((DAY_SHORT_EN[DAYS[vs].k]||DAYS[vs].lbl).split(' ')[0])}</div>
        <div class="mplan-nav-day-num${vs===activeMiPlanDay?' wk-active-num':''}">${DAYS[vs].d}</div>
        ${vs===activeMiPlanDay?'<div class="mplan-nav-day-arrow">'+ICONS.chevronD+'</div>':''}
      </div>
      ${ve!==vs?`<div class="mplan-nav-day${isPastVe?' past':''}" data-action="selectMiPlanDay" data-index="${ve}">
        <div class="mplan-nav-day-name">${_lblLocalized((DAY_SHORT_EN[DAYS[ve].k]||DAYS[ve].lbl).split(' ')[0])}</div>
        <div class="mplan-nav-day-num${ve===activeMiPlanDay?' wk-active-num':''}">${DAYS[ve].d}</div>
        ${ve===activeMiPlanDay?'<div class="mplan-nav-day-arrow">'+ICONS.chevronD+'</div>':''}
      </div>`:''}
    </div>
    <div class="mplan-nav-btn-wrap right">
      <button class="mplan-nav-btn" data-action="miPlanNav" data-dir="1" aria-label="${t('aria_dia_sig')}" ${ve>=_maxDay?'disabled':''}>${ICONS.chevronR}</button>
    </div>
  </div>`;

  // ── Desktop: all 6 columns; Mobile: 2 columns via nav ──
  const renderCol=(i,extraClass='')=>{
    const day=DAY_KEYS[i];
    const dayFilms=schedule.filter(s=>s.day===day).sort((a,b)=>toMin(a.time)-toMin(b.time));
    const isToday=i===nowDayIdx;
    const isActive=i===activeMiPlanDay;

    // Hour grid lines
    let gridHtml='';
    for(let h=SH;h<EH;h++){
      const top=PHDR+toPx(h*60);
      gridHtml+=`<div class="mplan-wk-hline mp-major" style="top:${top.toFixed(0)}px"></div>`;
      gridHtml+=`<div class="mplan-wk-hline" style="top:${(top+PPH/2).toFixed(0)}px"></div>`;
    }

    // «Ahora»: un punto en el borde del día. Sin línea: la boleta en curso ya se va llenando.
    const nowHtml=isToday&&nowMin>=SH*60&&nowMin<EH*60?`<div class="mplan-wk-nowdot" style="top:${(PHDR+toPx(nowMin)).toFixed(0)}px"></div>`:'';

    // Film blocks
    // ANCLAJE: las obras del MISMO slot son UNA función → UN bloque. Antes se
    // dibujaba un bloque por obra: dos bloques encimados arrancando a la misma
    // hora, uno de 106 min y otro de 5 min montado encima. La función se dibuja
    // completa —el bloque mide lo que dura el conjunto— y lista TODAS sus obras,
    // que es lo único que le dice al usuario a qué está entrando.
    const _abiertasDia=dayFilms.filter(s=>s.info);
    const _laneHtml=_laneH?`<div class="mplan-wk-lane">${_abiertasDia.map(s=>{
      const fase=caida(s)?'antes mp-void':abiertaFase(s,simNow())||'abierta';
      const{displayTitle:_dt}=parseProgramTitle(s._title||'');
      return`<div class="mplan-wk-open ${fase} js-open-pel" data-title="${escXML(s._title||'')}" data-stop="1">${fase==='abierta'?'<span class="live-dot"></span>':''}${_dt} · ${(l=>l.charAt(0).toLowerCase()+l.slice(1))(abiertaLabel(s))}</div>`;
    }).join('')}</div>`:'';
    const _bloques=[];
    dayFilms.filter(s=>!s.info).forEach(fx=>{
      const k=_slotKeyOf(fx);
      const g=k?_bloques.find(x=>x.k===k):null;
      if(g) g.items.push(fx); else _bloques.push({k:k||null,items:[fx]});
    });
    const blocksHtml=_bloques.map(_grp=>{
      const s=_grp.items[0];
      // Retraso v2: el bloque se CORRE a su inicio real; donde estaba programado
      // queda una boleta vacía, DETRÁS (se ve de dónde se movió).
      const _dly=delayMinOf(s);
      const fMin=toMin(s.time)+_dly,dur=blockDuration(s);
      const top=PHDR+toPx(fMin);
      const blockH=Math.max(dur/60*PPH-4,20);
      const isPast=nowDayIdx>=0&&screeningEnded(s,nowMinDe(s));
      const _cae=_grp.items.every(caida);
      const isNow=!_cae&&nowDayIdx>=0&&screeningNow(s,nowMinDe(s));
      const type=mplanBlockType(s);
      const filmKey=(s._title||'')+s.time;
      const isActive=filmKey===_activeMiPlanFilm;
      const stateClass=isPast?' mp-past':isNow?' mp-now':isActive?' mp-active':'';
      const isPrio=type==='mp-priority';
      const isEvent=type==='mp-event';
      const showVenue=blockH>44;
      const vc2=vcfg(s.venue);
      // Dos funciones con el mismo nombre en el Plan: lo que las distingue va junto a la hora.
      const _yo=_nombreEn(s), cual=_grp.items.length===1&&_yo.sub&&!obrasDeMas(_yo.sub)&&savedAgenda.schedule.some(o=>{ const n=_nombreEn(o); return n.main===_yo.main&&n.sub!==_yo.sub; })?_yo.sub:'';
      return`${_dly?`<div class="mplan-wk-ghost" style="top:${(PHDR+toPx(fMin-_dly)).toFixed(0)}px;height:${blockH.toFixed(0)}px"></div>`:''}<div class="mplan-wk-block ${type}${isEvent?CLASE_BOLETA[_familiaDe(s)]:''}${stateClass}${_cae&&!isPast?' mp-void':''}" style="top:${top.toFixed(0)}px;height:${blockH.toFixed(0)}px${isNow&&!isPast?`;--va:${((nowMinDe(s)-fMin)/60*PPH).toFixed(0)}px`:''}" data-fkey="${(s._title||'')}${s.time}" data-action="activatePlanFilm" data-day-index="${i}" data-stop="1" title="${(s._title||'').replace(/"/g,'&quot;')}">
        ${isPrio?`<div class="mplan-wk-badge">${ICONS.bookmarkFill}</div>`:''}
        <div class="mplan-wk-time${_cae?' mp-void-t':''}">${_dly?minToStr(fMin):(s._antes&&!isPast?`<s class="mp-late-orig">${s._antes}</s>`:'')+s.time}${cual?` · ${escXML(cual)}`:''}</div>
        ${_grp.items.map(it=>{ const p=_nombreEn(it), mas=obrasDeMas(p.sub); // un compuesto cuenta lo que trae
          return `<div class="mplan-wk-title${_grp.items.length>1?' mp-multi':''}">${escXML(tituloCortes(p.main))}${mas?`&nbsp;<span class="dw-strip-mas">+${mas}</span>`:''}</div>${p.sub&&!mas&&!cual&&_grp.items.length===1?`<div class="mplan-wk-sub">${escXML(p.sub)}</div>`:''}`; }).join('')}
        ${showVenue?`<div class="mplan-wk-venue">${ICONS.pin} ${vc2.short}</div>`:''}
        ${_dly?`<span class="mplan-wk-late">${t('retraso_tag',{n:_dly})}</span>`:''}
      </div>${s.salida?(()=>{
        // Lo que te perdés: contorno tenue y angosto bajo el bloque recortado.
        const _full=blockDuration({...s,salida:undefined});
        const _tailH=(_full-dur)/60*PPH;
        return _tailH>2?`<div class="mplan-wk-tail" style="top:${(top+blockH+4).toFixed(0)}px;height:${(_tailH-4).toFixed(0)}px"></div>`:'';
      })():''}`;
    }).join('');

    const colClass=['mplan-wk-col',isToday?'wk-today':'',isActive?'wk-active':'',extraClass].filter(Boolean).join(' ');
    return`<div class="${colClass}" style="height:${PHDR+TOTAL}px" data-action="selectMiPlanDay" data-index="${i}">
      <div class="mplan-wk-col-hdr">
        <div class="mplan-wk-col-day"><span class="mplan-wk-day-name">${_lblLocalized((DAY_SHORT_EN[DAYS[i].k]||DAYS[i].lbl).split(' ')[0])}</span><span class="mplan-wk-col-date${dayFilms.length?' wk-has':''}">${DAYS[i].d}</span></div>
        ${dayFilms.length?(isActive?'<div class="mplan-wk-col-arrow">'+ICONS.chevronD+'</div>':'<div class="mplan-wk-col-dot"></div>'):''}
      </div>
      ${_laneHtml}
      ${gridHtml}${nowHtml}${blocksHtml}
    </div>`;
  };
  const desktopCols=DAY_KEYS.map((_,i)=>renderCol(i,'mplan-col-desktop')).join('');
  const mobileCols=[vs,ve].map(i=>renderCol(i,'mplan-col-mobile')).join('');
  const colsHtml=desktopCols+mobileCols;

  // ── Detail list for active day ──
  const activeKey=DAY_KEYS[activeMiPlanDay];
  const dayFilms=schedule.filter(s=>s.day===activeKey&&(!_soloSinBoleta||faltaBoleta(s,_filmDe(s)))).sort((a,b)=>toMin(a.time)-toMin(b.time));
  const isPastDay=nowDayIdx>=0&&activeMiPlanDay<nowDayIdx;

  // Día landmark en formato largo (mismo patrón que Planear/buildResultHTML).
  let listHtml=`<div class="mplan-list" id="mplan-detail"><div class="mplan-list-hdr"><span class="mplan-day-name">${dayLabelLong(activeKey)}</span>${dayFilms.length?`<span class="count-badge cb-neutral">${dayFilms.length}</span>`:''}</div>`;
  if(!dayFilms.length){
    // La promesa se verifica antes de hacerse: la caja mandaba «mirá abajo» sin
    // mirar si abajo había algo, y el usuario aterrizaba en un Sugerencias vacío.
    const _haySugs=!dayFullyPassed(activeKey)&&(getSuggestions()[activeKey]||[]).length>0;
    if(!isPastDay&&_haySugs){
      // CTA C: día futuro sin películas — invita a explorar sugerencias o recalcular.
      // SIN chevron (Juan, 3 ago 2026): chevron-abajo + caja se leía como acordeón
      // ("viene expandido y no cierra") — promesa falsa. El tap sigue siendo el
      // atajo (scroll a Sugerencias); el borde ámbar marca accionable y el copy
      // dice a dónde ir. plan_empty_dia es UNA frase (la costura ". o" era la
      // concatenación de dos claves vestigiales; plan_recalcular_suffix retirada).
      listHtml+=`<div class="cta-ctx cta-ctx-c" data-action="scrollToSuggestions">
        <div class="cta-ctx-ico">${ICONS.calendar}</div>
        <div class="cta-ctx-body">
          <div class="cta-ctx-title cta-ctx-title-c">${t('plan_dia_libre')}</div>
          <div class="cta-ctx-sub">${t('plan_empty_dia')}</div>
        </div>
      </div>`;
    } else if(!isPastDay){
      // Sin nada que ofrecer: se dice el hecho y no se ofrece un destino vacío.
      // Nota, no CTA — sin borde ámbar ni tap, para no prometer con la forma lo
      // que el texto ya no promete.
      listHtml+=emptyState(ICONS.calendar, t('plan_dia_libre'), t('plan_sin_opciones_dia',{day:dayEnFrase(activeKey)}));
    } else {
      listHtml+=emptyState(ICONS.calendar, t('plan_nada_dia'));
    }
  } else {
    // Las abiertas encabezan el día: donde las demás dicen su hora, ésta dice
    // su fase («Hasta las 18:00») y debajo «Vas cuando quieras». Sin botón de
    // alternativas —no tiene otra función— y con el mismo botón de sacar.
    const dayTimed=dayFilms.filter(s=>!s.info);
    const dayAbiertas=dayFilms.filter(s=>s.info);
    if(dayAbiertas.length) listHtml+=`<div class="sec-hdr sm mp-abierta-hdr">${ICONS.calendar} <span>${t('sin_hora_fija')}</span></div>`;
    dayAbiertas.forEach(s=>{
      const _mf=FILMS.find(fi=>fi.title===s._title);
      const safeT=(s._title||'').replace(/"/g,'&quot;');
      const{displayTitle:_dt}=parseProgramTitle(s._title||'');
      const _cae=caida(s), _lbl=isPastDay?t('ya_paso'):abiertaLabel(s);
      const _isPastRow=isPastDay||abiertaFase(s,simNow())==='despues';
      listHtml+=`<div class="mplan-row mp-abierta-row${_isPastRow?' mp-seen':''}" data-rkey="${safeT}">
        <div class="js-open-pel" data-title="${escXML(s._title||'')}" style="flex-shrink:0;cursor:pointer" data-stop="1">${_posterThumb(_mf||s,'lb-poster')}</div>
        <div class="mplan-ri">
          <div class="mplan-hora"><div class="mplan-t1 mp-abierta${_isPastRow?' mp-past':''}${_cae?' mp-void-t':''}">${_lbl}</div>
          <div class="mplan-t2">${_cae?`<span class="notice-badge">${t(s._retirada?'notice_retirada':'notice_cancelada')}</span>${_isPastRow?'':`<button class="suggestion-add mplan-fix" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-action="planFixNotice" data-stop="1">${t('plan_fix_cancelada')}</button>`}`:(!_isPastRow&&abiertaFase(s,simNow())==='antes'?t('plan_hasta',{h:minToStr(screeningBlockEndMin(s))})+' · ':'')+t('vas_cuando_quieras')}</div></div>
          <div class="mplan-rtitle"><span class="mplan-rtitle-txt">${tituloHTML(_dt)}</span></div>
          <div class="mplan-rvenue" data-action="openVenueSheet" data-venue="${String(s.venue||'').replace(/"/g,'&quot;')}">${ICONS.pin} ${vcfg(s.venue).short||s.venue}${ciudadAparte(s.venue)?` · <span class="plist-city">${ciudadAparte(s.venue)}</span>`:''}</div>
        </div>
        <div class="col-end">
          <button class="icon-btn-circle ag-fi-btn del" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-action="removeFromAgenda" data-stop="1" aria-label="${t('plan_sacar')}">${ICONS.x}</button>
        </div>
      </div>`;
    });
    dayTimed.forEach((s,idx)=>{
      const fMin=toMin(s.time),dur=blockDuration(s);
      const isPast=nowDayIdx>=0&&screeningEnded(s,nowMinDe(s));
      const isNow=!caida(s)&&nowDayIdx>=0&&screeningNow(s,nowMinDe(s));
      // F1 (Diario, 17 jul): el estado Vista vive EN LA FILA (in-situ, modelo
      // calendario) — atenuada + ✓ verde + estrellas. El Historial colapsable que
      // duplicaba esto se retiró; el repaso cross-día es el Diario (openDiary).
      const isSeen=watched.has(s._title);
      const _rowStars=(isSeen&&filmRatings[s._title])?starsText(filmRatings[s._title]):'';
      const safeT=(s._title||'').replace(/"/g,'&quot;');
      // Entre dos obras de la MISMA función no hay hueco que medir, ni traslado, ni
      // "no llegás a la siguiente": la siguiente ES la misma función.
      if(idx>0&&!_mismaFuncion(dayTimed[idx-1],s)){
        const prev=dayTimed[idx-1];
        const gap=fMin-(toMin(prev.time)+blockDuration(prev));
        // Un solapamiento es un hueco NEGATIVO: caía por debajo del rango [0,25)
        // y la fila callaba (20 sep 2026: dos funciones encimadas en el mismo
        // Lightbox, sin una palabra). Ahora se nombra, con los minutos.
        // «Ir a las dos»: la salida ya descuenta traslado + margen y el usuario
        // decidió irse (sin Q&A) — avisarle del hueco o del Q&A sería repetirle
        // lo que eligió a sabiendas.
        // Una caída no ocupa tu tiempo: ni solapa, ni tiene Q&A, ni hay que viajar.
        const _nada=caida(prev)||caida(s), _salio=!!prev.salida||_nada;
        if(_salio){ /* nada: la fila ya dice «Salís HH:MM», o la función no va */ }
        else if(gap<0){
          listHtml+=`<div class="mplan-warn-row" style="color:var(--red)">${ICONS.alert} ${t('warn_se_solapan',{n:-gap})}</div>`;
        } else if(gap<25){
          const _isCritical=gap<=5;
          listHtml+=`<div class="mplan-warn-row" style="${_isCritical?'color:var(--red)':''}">${ICONS.alert} ${_isCritical?t('warn_sin_tiempo'):`~${gap} ${t('warn_min_hasta_sig')}`}</div>`;
        }
        // El Q&A se DECLARA: sus minutos son una estimación nuestra que hasta hoy
        // no se mostraba, así que el «te quedan ~20 min» era irreconstruible desde
        // la pantalla. Y el veredicto va en condicional — donde estimamos,
        // sugerimos (regla de Juan, 15 ago).
        // El caso «no cabe» dice CUÁNTO se cruza (Juan, 18 ago): «no te daría
        // el tiempo» era un veredicto sobre tu futuro. La línea describe la
        // aritmética de la estimación —la charla contra el reloj— y el usuario
        // decide. Nunca afirmamos: sugerimos, presupuestamos.
        if(!_salio&&_slotHasQa(prev)){const qaGap=gap-FESTIVAL_QA_MIN;qaGap<0?listHtml+=`<div class="mplan-warn-row" style="color:var(--red)">${t('warn_qa_cruza',{qa:FESTIVAL_QA_MIN,n:Math.abs(qaGap)})}</div>`:listHtml+=`<div class="mplan-warn-row">${t('warn_qa_tiempo',{qa:FESTIVAL_QA_MIN,n:qaGap})}</div>`;}
        const tw=_nada?'':travelWarn(prev,s);
        if(tw) listHtml+=`<div class="mplan-warn-row">${tw}</div>`;
      }
      const _rowKey=(s._title||'')+s.time;
      const _safeRowKey=_rowKey.replace(/"/g,'&quot;');
      const _mf=FILMS.find(fi=>fi.title===s._title)||{...s,title:s._title,_movedFrom:undefined};const _mp=_mf?getFilmPoster(_mf):null;
      // ── La función de tu Plan ya no existe ──────────────────────────────────
      // El loader sella el aviso en la función: una cancelada queda con
      // `_cancelled`, y una reprogramada MUEVE su día/hora (la verdad es la
      // nueva). Así que una entrada guardada que no encuentra su función exacta
      // es una que se movió, y una que la encuentra cancelada es una que se cayó.
      // NUNCA se borra en silencio: se marca y el usuario decide. Sacarle a
      // alguien una función del Plan sin avisar es peor que el aviso mismo.
      const _scr=FILMS.find(fi=>sameEntry(fi,s)), _movida=_scr?null:funcionMovida(s,FILMS), _void=_scr?!!_scr._cancelled:!!s._retirada||!!(_movida&&!isPast)||!!(_mf&&(_mf._movedFrom||FILMS.some(fi=>fi.title===s._title&&fi._movedFrom)));
      const _voidCanc=!!(_scr&&_scr._cancelled);
      const _reprog=!!s._antes&&!_void&&!isPast;   // misma fecha, otra hora: ya está en la nueva
      // Otra sede a la misma hora. En la misma ciudad el plan ya la sigue; en otra,
      // la fila lo muestra igual y el plan se muda solo con «Actualizar».
      const _mudada=_void&&_movida&&_movida.day===s.day&&_movida.time===s.time?_movida:null;
      const _sedeVieja=_mudada?s.venue:(!_void&&!isPast&&s._antesSede)||'', _sv=_mudada||s;
      const _tacha=_void&&!_mudada;
      const _voidBadge=_void||_reprog||_sedeVieja
        ?`<span class="notice-badge">${_voidCanc?t('notice_cancelada'):s._retirada?t('notice_retirada'):_sedeVieja&&!_reprog?t('notice_otra_sede'):t('notice_reprog_short')}</span>`:'';
      // La salida, en la propia fila: el badge dice QUÉ pasó, el botón dice QUÉ
      // HAGO. Sin él la entrada quedaba marcada y sin camino.
      const _voidFix=_void||_reprog||_sedeVieja
        ?`<button class="suggestion-add mplan-fix" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-action="planFixNotice" data-stop="1">${_voidCanc||s._retirada?t('plan_fix_cancelada'):t('plan_fix_movida')}</button>`:'';
      const _isEventRow=_mf&&_mf.type==='event';
      const _mphInner=_mp
          ?_posterThumb(_mf,'lb-poster')
          :_isEventRow
            ?`<img class="lb-poster" src="${makeEventPoster(state,_mf.title,_mf.duration,_mf.event_kind,_mf.section)}" alt="" loading="lazy" data-err="quitar">`
            :_posterThumb(_mf,'lb-poster');
      // Retirada: ya no hay ficha que abrir; el toque queda para la fila.
      const _mph=`<div class="${s._retirada?'':'js-open-pel'}" data-title="${escXML(s._title||'')}" style="flex-shrink:0;cursor:pointer" data-stop="1">${_mphInner}</div>`
      listHtml+=`<div class="mplan-row${_rowKey===_activeMiPlanFilm?' active':''}${isSeen?' mp-seen':''}" style="cursor:pointer" data-rkey="${_safeRowKey}" data-action="selectFromDetail">
        ${_mph}
        <div class="mplan-ri">
          <div class="mplan-hora"><div class="mplan-t1${isPast?' mp-past':''}${_tacha?' mp-void-t':''}" ${!isPast?`data-action="toggleFilmAlternatives" data-key="${(s._title||'')+(s.day||'')+(s.time||'')}" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-stop="1"`:''} title="${!isPast?t('tooltip_cambiar_horario'):''}">${delayMinOf(s)?`<s class="mp-late-orig">${s.time}</s>${minToStr(toMin(s.time)+delayMinOf(s))}`:(_reprog?`<s class="mp-late-orig">${s._antes}</s>`:'')+s.time}${!isPast?ICONS.chevronD:''}</div>
          <div class="mplan-t2">${_voidBadge}${(()=>{
            // «hasta 16:00» y no un «16:00» suelto (revisión de UX Writer, 16 ago):
            // la fila muestra dos horas y no decía cuál era cuál — y la duración,
            // que es lo único que las conectaría, no está en la fila. No repite el
            // inicio porque ya vive arriba, grande y en ámbar.
            // La `~` marca lo ESTIMADO — misma convención que la cuenta del cruce
            // (helpers.js: «llegarías ~21:15»). Sin duración publicada, la hora de
            // salida NO es dato: sale de rellenar el hueco con DEFAULT_DURATION_MIN.
            const _durEst=durEstimada((FILMS.find(fi=>sameEntry(fi,s))||s).duration);
            // «Ir a las dos»: la fila dice a qué hora SALÍS, no a qué hora termina;
            // tocarla ofrece «Quedarme hasta el final».
            if(s.salida&&!_void) return `<button class="mp-salida" data-action="quedarmeHastaFinal" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-stop="1">${t('salir_tag',{h:s.salida})}</button>`;
            // Retraso v2: la fila dice el final REAL y cuánto tarde empezó.
            const _dl=delayMinOf(s);
            const _fin=t('plan_hasta',{h:(_durEst?'~':'')+mplanEndStr(s.time,dur+_dl)})+(_dl?` · <span class="mp-late">${t('retraso_fila',{n:_dl})}</span>`:'');
            if(!_tacha) return _fin;
            // REPROGRAMADA: DÓNDE quedó, no dónde estaba (30 ago 2026). La fila
            // mostraba la hora VIEJA («17:00 · REPROG. · hasta 18:30») y el día y
            // la hora nuevos no aparecían en ningún lado: «Actualizar» era un botón
            // a ciegas, y una función que se movió del domingo al miércoles a las
            // 20:00 puede ser inaceptable para quien viaja. La doctrina ya estaba
            // escrita cuatro líneas arriba —«una reprogramada MUEVE su día/hora: la
            // verdad es la nueva»—, solo que la fila no la honraba. La cancelada no
            // se movió a ninguna parte, así que conserva su hora tachada.
            const _mv=_movida||!_voidCanc&&_mf&&FILMS.find(fi=>fi.title===s._title&&fi._movedFrom);
            if(_mv&&(_mv.day!==s.day||_mv.time!==s.time)){
              const _dest=`${dayLabel(_mv.day||'')} · ${_mv.time||''}`;
              return `<span class="mp-void-t">${_fin}</span> <span class="txt-amber60-xs">→ ${_dest}</span>`;
            }
            return `<span class="mp-void-t">${_fin}</span>`;
          })()}${prioritized.has(s._title)?` <span class="txt-amber60-xs">${ICONS.bookmarkFill}</span>`:''}${_rowStars?` <span class="txt-amber-sm">${_rowStars}</span>`:''}${isNow?` <span class="txt-green-semi">${t('label_en_curso_min')}</span>`:''}</div></div>
          <div>${(()=>{const{displayTitle:_dt,progSuffix:_ps}=parseProgramTitle(s._title||'');const _mfqa=FILMS.find(fi=>sameEntry(fi,s));const _qab=_mfqa?.has_qa?`<div class="plist-badges"><span class="meta-badge sm">Q&A</span></div>`:'';return`<div class="mplan-rtitle"><span class="mplan-rtitle-txt">${tituloHTML(_dt)}</span></div>${_qab}${_ps?`<div class="prog-suffix">${_ps}</div>`:''}`;})()} </div>
          ${_sedeVieja?`<div class="mplan-rvenue"><s class="mp-late-orig">${_lugar(_sedeVieja).short}</s></div>`:''}
          <div class="mplan-rvenue" data-action="openVenueSheet" data-venue="${String(_sv.venue||'').replace(/"/g,'&quot;')}">${sedeFila([vcfg(_sv.venue).short||_sv.venue,sala(_sv),ciudadAparte(_sv.venue)&&`<span class="plist-city">${ciudadAparte(_sv.venue)}</span>`])}</div>
          ${_voidFix}
          ${_sesionDeBloque(s)}
          ${_filaBoleta(s)}
          ${(()=>{const _mf=FILMS.find(fi=>sameEntry(fi,s));if(!_mf||!_mf.is_cortos||!_mf.film_list||!_mf.film_list.length) return'';return`<button class="row-xs mplan-prog-toggle" data-action="toggleMplanProg">${t('label_programa')} ${ICONS.chevronD}</button>`;})()}
        </div>
        <div class="col-end">
          ${isSeen
            ?`<button class="icon-btn-circle ag-fi-btn seen" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-venue="${(s.venue||'').replace(/"/g,'&quot;')}" data-dur="${s.duration||''}" data-action="markWatchedFromPlan" data-stop="1" aria-label="${t('aria_quitar_vista')}">${ICONS.check}</button>`
            :`<button class="icon-btn-circle ag-fi-btn del" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-action="removeFromAgenda" data-stop="1" aria-label="${t('plan_sacar')}">${ICONS.x}</button>`}
        </div>
      </div>${_expandedFilm===(s._title||'')+(s.day||'')+(s.time||'')?`<div class="film-alts">${renderFilmAlternatives(state,s._title,s.day,s.time)}</div>`:''}${(()=>{const _mf=FILMS.find(fi=>sameEntry(fi,s));if(!_mf||!_mf.is_cortos||!_mf.film_list||!_mf.film_list.length) return'';return`<div class="mplan-prog-list">${_mf.film_list.map(item=>_mkCortoItemHtml(item,{section:_mf.section||'',ratingEl:filmRatings[item.title]?`<span class="corto-rating-stars">${starsText(filmRatings[item.title])}</span>`:''})).join('')}</div>`;})()}`;
    });
  }
  listHtml+='</div>';

  // El calendario es UNA pieza (auditoría de Juan, 18 ago): grilla, día y lista
  // comparten el perímetro bordeado (.mplan-wrap), unidas por hairline — el
  // principio de Fantastical/Apple Calendar: la selección vive UNA vez (el
  // ticker), el día de abajo es caption, no separador. Las acciones son el
  // FOOTER de la pieza (patrón Wallet/Things): el footer declara el alcance —
  // «esto actúa sobre este plan» — en vez de flotar bajo la tarjeta.
  // El hint «Tocá la hora…» murió con la affordance: la hora lleva chevron y
  // lee como control sin necesitar una frase que lo confiese.
  return `<div class="mplan-wrap">
    ${navHtml}
    <div class="mplan-wk-outer${_sinHoras?' mp-plegado':''}" style="height:${PHDR+TOTAL}px">
      <div class="mplan-wk-inner" style="height:${PHDR+TOTAL}px">
        <div class="mplan-wk-axis" style="height:${PHDR+TOTAL}px">${axisHtml}</div>
        <div class="mplan-wk-cols">${colsHtml}</div>
      </div>
    </div>
    <div class="mplan-div"></div>
    ${listHtml}
    <div class="mplan-foot">
      <button class="mplan-foot-btn" data-action="abrirCompartirPlan">${ICONS.share} ${t('plan_compartir_plan')}</button>
      <button class="mplan-foot-btn" data-action="exportICS">${ICONS.calendarPlus} ${t('plan_exportar_cal')}</button>
    </div>
  </div>`
}


export function renderFilmAlternatives(state,title,day,time){
  const {FILMS, watched, savedAgenda} = state.snapshot();
  const fStart=toMin(time);
  const safeT=title.replace(/"/g,'&quot;').replace(/'/g,"&#39;");
  const plannedTitles=new Set(savedAgenda?savedAgenda.schedule.map(s=>s._title):[]);
  // ±15 min window — direct competition in the same slot
  const WINDOW=15;
  // screeningPlannable = dueño único del predicado por función (cancelada ·
  // pasada · franja vetada · ciudad). Este panel tenía su propia copia con 2 de
  // los 4 chequeos y ofrecía funciones de otras ciudades (436 de 836 con filtro
  // Bogotá) y canceladas por el sismo (118) — re-corrida del QA, 16 ago 2026.
  // Acá queda solo lo que es PROPIO del panel: la ventana ±15, el mismo título,
  // lo ya planificado y lo visto.
  // Publicar la restricción de ciudad ANTES de filtrar: screeningPlannable la
  // lee de PLAN_CITY_VENUES, y sin esto solo estaba fresca tras pasar por
  // Calcular — quien armaba el plan a mano veía el panel sin filtro.
  globalThis.PLAN_CITY_VENUES=planCityVenues();
  // Las hermanas de BLOQUE no son alternativas: son la misma función. Cambiar
  // una por otra no cambia nada real —misma sala, misma hora, seguís sentado en
  // el mismo sitio— y el plan igual registraba el cambio, así que después
  // Sugerencias ofrecía «Restaurar» lo recién sacado. Medido con «Sukua» (FICDEH,
  // 13 AGO 11:00): 5 alternativas ofrecidas, 4 eran sus propias compañeras.
  // El concepto ya tiene dueño: screensConflict devuelve false entre hermanas de
  // _slotKey por esta misma razón; este panel no lo estaba consultando.
  const _base=FILMS.find(f=>f.title===title&&f.day===day&&f.time===time);
  const _baseSlot=_base&&_base._slotKey;
  const opts=FILMS.filter(f=>{
    if(f.day!==day) return false;
    if(f.title===title) return false;
    if(_baseSlot&&f._slotKey===_baseSlot) return false;
    if(plannedTitles.has(f.title)) return false;
    if(watched.has(f.title)) return false;
    if(!screeningPlannable(f)) return false;
    return Math.abs(toMin(f.time)-fStart)<=WINDOW;
  }).sort((a,b)=>toMin(a.time)-toMin(b.time));

  const optsHtml=opts.map(f=>{
    const vc2=vcfg(f.venue);
    const{displayTitle}=parseProgramTitle(f.title);
    const safeTNew=f.title.replace(/"/g,'&quot;').replace(/'/g,"&#39;");
    return`<div class="checkin-opt">
      <div class="js-open-pel" data-title="${safeTNew}" data-stop="1" style="flex-shrink:0;cursor:pointer">${_posterThumb(f,'lb-poster')}</div>
      <div class="checkin-opt-info">
        <div class="checkin-opt-time">${f.time} · ${f.info?abiertaLabel(f,true):durFmt(f.duration)}</div>
        <div class="checkin-opt-title">${tituloHTML(displayTitle)}</div>
        <div class="checkin-opt-venue">${sedeFila([vc2.short,sala(f)])}</div>
      </div>
      <button class="suggestion-add checkin-opt-add" data-action="confirmReplace" data-rmtitle="${safeT}" data-rmday="${day}" data-rmtime="${time}" data-newtitle="${safeTNew}" data-day="${f.day}" data-time="${f.time}">${t('misc_cambiar')}</button>
    </div>`;
  }).join('');

  return`<div class="film-alts">
    ${optsHtml||`<div class="scenario-label">${(getSuggestions()[day]||[]).length
      ?t('plan_no_alts_horario'):t('plan_no_alts_solo')}</div>`}
    <div class="scenario-footer">
      <button class="w-full-sm checkin-result-btn secondary" data-action="clearExpandedFilm">${t('misc_cerrar')}</button>
    </div>
  </div>`;
}



// renderDiaryHTML — el DIARIO del festival (patrón Letterboxd/Things; rediseño 17 jul
// por crítica de Juan): la vista es de PELÍCULAS y calificaciones — lo que el usuario
// VIO. Un programa no es una card: se disuelve en sus obras (cada una con su póster y
// sus estrellas, como dentro de la card de programa) y su nombre queda como
// sub-etiqueta del grupo. Cronológico por día + "fuera del plan".
export function renderDiaryHTML(state){
  // El cuerpo del overlay ES el muro (anatomía única) — completo, sin cap.
  // Sin modo «retro»: con la vista ASUMIDA, todo lo que el plan ya pasó es
  // vista salvo negación explícita — el Recuerdo ve exactamente el mismo muro.
  return renderDiaryWall(state)||emptyState(ICONS.eye, t('diary_vacio'));
}

export function renderContextualHeader(state, consensus){
  const {savedAgenda, FILMS, filmRatings, filmDelays, _activeFestId, _lang} = state.snapshot();
  globalThis.PLAN_CITY_VENUES=planCityVenues(); // el hueco usa screeningPlannable, que lee de acá
  const ph=_getFestivalPhase();
  if(!ph) return '';

  // ── ENDED ─────────────────────────────────────────────────
  if(ph.phase==='ended'){
    const{totalWatched,pendingRatings}=ph;
    const _rec=festivalRecap();
    const mainTitle=totalWatched===0
      ?((FESTIVAL_CONFIG[_activeFestId]||{}).name||t('misc_festival_default'))+` ${t('plan_fest_terminado')}`
      // ACTIVIDADES y no «obras»: la cuenta incluye los talleres y charlas que
      // marcaste (son lo que el Diario muestra, y el chip ya los contaba). Un
      // taller no es una obra, pero sí es una actividad — el paraguas correcto.
      // «obras» si todo se califica, «actividades» si hubo eventos (recapTitular,
      // dueño único con la historia 9:16 — #1055).
      :(()=>{ const T=recapTitular(_rec); return `${T.verbo} ${T.n} ${T.unidad}`; })();
    // Header del Recuerdo (rediseño 21 jul 2026): título + el estado de calificación
    // como CHIP semántico en la MISMA línea, no un subtítulo suelto debajo. Verde
    // "Todo calificado" (logrado) / ámbar "N sin calificar" (pendiente) — mismos tokens
    // que .count-badge cb-green/cb-amber. SIN eyebrow de nombre+fecha (ya lo da el
    // selector de festival) y alineado al ritmo de los días (no indentado de más).
    // Solo se renderiza con vistas>0 (guard en _renderSavedAgendaHTML) → siempre hay chip.
    const _chip = totalWatched===0 ? '' : (pendingRatings>0
      ? `<span class="recap-chip pend">${pendingRatings} ${t('plan_sin_calificar')}</span>`
      : `<span class="recap-chip done">${ICONS.check} ${t('empty_todo_calif')}</span>`);
    // Sin aviso «Festival terminado» (Juan, 28 sep 2026): la banda «TERMINÓ ·
    // … ha terminado» ya lo dice justo arriba, y eran dos líneas seguidas con el
    // mismo dato. El recap abre directo con lo que viste.
    return`<div class="recap-hdr">
      <span class="ctx-main-title">${mainTitle}</span>
      ${_chip}
    </div>${totalWatched?renderRecapExtraHTML(_rec):''}`;
  }

  // ── BEFORE ─────────────────────────────────────────────────
  // Pre-festival: sin card de prioridad ni countdown. La zona arranca directo
  // con el calendario, que ya comunica qué viene primero. (La cuenta regresiva
  // ya vive en el topbar; la prio flotante mezclaba "prioridades" con "Mi Plan".)
  if(ph.phase==='before'){
    return '';
  }

  // ── NEXT ────────────────────────────────────────────────────
  if(ph.phase==='next'){
    const{next,minsUntil,isNow}=ph;
    // Una cancelada o retirada no llega acá: _getFestivalPhase salta a la siguiente
    // que sí va (Juan, 26 dic 2026). La marca la lleva su fila.
    const{displayTitle:dt}=parseProgramTitle(next._title||'');
    const vc=vcfg(next.venue);
    const src=getFilmPosterUntitled(FILMS.find(f=>f.title===next._title)||next)||'';
    // REGLA — badge ctx-header: solo cuando aporta info específica que el eyebrow no tiene.
    //   ✅ "En X min"        — tiempo hasta inicio; eyebrow solo dice "Próxima función"
    //   ❌ "Ahora"           — redundante con eyebrow
    //   En curso, "Termina en X min" (o Q&A) va en la línea del eyebrow, no en
    //   badge: así el título se lee completo (Juan, 16 dic 2026).
    //   Todo estado nuevo debe pasar este filtro antes de añadir badge.
    const _nowMin=nowMinDe(next);
    const _endMin=delayedEndMin(next); // fin de bloque + retraso (dueño único)
    const _leftMin=Math.max(0,_endMin-_nowMin);
    // Horas + minutos cuando pasa de 59 min ("En 5 h 35"), minutos pelados por debajo
    // ("En 45 min") — pedir "335 min" obliga a calcular (regla de Juan, 17 jul).
    // _minFmt es el formateador único (mismo del detalle de conflictos).
    // «Termina en 0 min» durante media hora: el rótulo EN CURSO contaba con Q&A
    // (fin efectivo) y la cuenta sin él (fin de bloque) — dos relojes en una
    // frase. Medido en FINCA con «¿Cuán profundo es tu amor?» (19:00, película
    // hasta 20:41, función hasta 21:11): a las 20:50 y a las 21:05 decía cero.
    // En esa ventana el aviso dice Q&A, que es lo único cierto que queda.
    const _qaAhora=isNow&&screeningQaOnly(next,_nowMin);
    const badge=isNow?''
      :`<span class="ctx-next-badge">${t('plan_en_min')} ${_minFmt(minsUntil)}</span>`;
    const _resta=!isNow?''
      :_qaAhora
        ?`<span class="ctx-resta qa-only">${t('label_qa_ahora')}</span>`
        :`<span class="ctx-resta">${t('plan_termina_en')} ${_minFmt(_leftMin)}</span>`;
    const _filmObj=FILMS.find(f=>f.title===next._title);
    const _isEvent=_filmObj&&_filmObj.type==='event';
    const eyebrowLabel=isNow?t('label_en_curso'):(_isEvent?t('misc_prox_evento'):t('misc_prox_funcion'));

    // ── Delay controls — solo cuando está en curso ──
    let delayHtml='';
    let tardeHtml='';
    let abierta=false;
    let warnHtml='';
    let consensusHtml='';
    if(isNow){
      const safeT=(next._title||'').replace(/"/g,'&quot;').replace(/'/g,"&#39;");
      const safeV=(next.venue||'').replace(/"/g,'&quot;');
      const _dk=_delayKey(next);
      const delayMins=filmDelays[_dk]||0;
      abierta=_ajusteAbierto===_dk;
      // Plegado, la pregunta (o el retraso ya marcado) vive en la línea del aviso.
      const _tarde=delayMins?t('retraso_fila',{n:delayMins}):t('retraso_pregunta');
      tardeHtml=`<button class="ctx-tarde${delayMins?' on':''}" data-action="toggleAjusteHora" data-key="${escXML(_dk)}" aria-expanded="${abierta}" aria-controls="ctx-ajuste" aria-label="${_tarde}"><span>${_tarde}</span>${ICONS.chevronD}</button>`;
      // RETRASO v2 (aprobado por Juan, 25 sep 2026): el retraso CORRE la función,
      // no la alarga. La barra lo muestra en el tiempo —tramo rayado = la espera—
      // y las horas van reales, con la programada tachada al lado. Un solo control
      // − / + (de a 5 min) reemplaza los cuatro botones sueltos.
      {
        const _st0=toMin(next.time), _st=_st0+delayMins, _fin=delayedEndMin(next);
        const _span=Math.max(1,_fin-_st0);
        const _w=delayMins/_span*100, _p=Math.max(0,Math.min(_fin,_nowMin)-_st)/_span*100;
        const _h=m=>minToStr(m);
        const _dl=`data-title="${safeT}" data-day="${next.day}" data-time="${next.time}" data-venue="${safeV}"`;
        delayHtml=`<div class="ctx-ajuste" id="ctx-ajuste"><div class="ctx-live">
          <div class="ctx-bar"><i class="w" style="width:${_w.toFixed(1)}%"></i><i class="p" style="width:${_p.toFixed(1)}%"></i></div>
          <div class="ctx-ticks"><span>${delayMins?`<s>${next.time}</s> `:''}<b>${_h(_st)}</b></span><span>${delayMins?`<s>${_h(_fin-delayMins)}</s> `:''}<b>${_h(_fin)}</b></span></div>
        </div>
        <div class="delay-ask">
          <div class="delay-ask-l${delayMins?' on':''}">${delayMins?t('retraso_estado'):t('retraso_pregunta')}<span>${delayMins?t('retraso_programada',{h:next.time}):t('retraso_ayuda')}</span></div>
          <div class="delay-step${delayMins?' on':''}">
            <button data-action="setDelay" ${_dl} data-mins="-5" aria-label="${t('aria_restar_5')}"${delayMins?'':' disabled'}>−</button>
            <em>${delayMins} min</em>
            <button data-action="setDelay" ${_dl} data-mins="5" aria-label="${t('aria_sumar_5')}">+</button>
          </div>
        </div></div>`;
      }
      // Consenso colaborativo (Fase B) — informativo, NO toca el plan ("solo informa").
      // Se muestra aunque uno no haya reportado: es la señal de los demás asistentes.
      const _con = consensus && consensus[cloudScreeningKey(next._title, next.day, next.time, next.venue)];
      consensusHtml = delayConsensusBadge(_con);
      if(delayMins>0){
        // Warning si el retraso come el buffer
        const schedule=savedAgenda&&savedAgenda.schedule||[];
        // Por DÍA y después por hora (20 sep 2026): ordenaba solo por hora, así
        // que en un Plan de varios días upcoming[0] era la función más temprana
        // de TODO el festival —una 10:30 del sábado— y el `day===day` de abajo
        // descartaba el aviso entero. Con Magazine +90 y Clarissa 14:45 el aviso
        // salía con un plan de un día y CALLABA con el sábado agregado (medido).
        // Reportar un retraso sirve para saber si seguís llegando a lo que viene;
        // esa consecuencia era lo único que no se mostraba nunca. Mismo orden que
        // computeScenarios y commitPlan; los otros seis sort por hora de src/ ya
        // vienen filtrados a un día antes de ordenar.
        const upcoming=schedule.filter(s=>!screeningPassed(s)&&!caida(s)&&s._title!==next._title)
          .sort((a,b)=>DAY_KEYS.indexOf(a.day)-DAY_KEYS.indexOf(b.day)||toMin(a.time)-toMin(b.time));
        const nextFilm=upcoming[0];
        if(nextFilm&&nextFilm.day===next.day){
          const _tv=travelMins(next.venue,nextFilm.venue);
          // delayedEndMin = doctrina del Q&A + retraso reportado (dueño único)
          const effectiveEndMin=delayedEndMin(next,_tv);
          const travel=_tv;
          const margin=toMin(nextFilm.time)-(effectiveEndMin+FESTIVAL_BUFFER+travel);
          const nShort=escXML(tituloFrase(nextFilm._title));
          if(margin<0){
            warnHtml=`<div class="delay-warn"><span class="delay-warn-ico">${ICONS.alert}</span><span>${t('plan_delay_warn_critico',{end:minToStr(effectiveEndMin),min:`<b>${toMin(nextFilm.time)-effectiveEndMin}</b>`,film:`<b>${nShort}</b>`,travel:travel>0?t('plan_delay_travel',{n:travel}):''})}</span></div>`;
          }else if(margin<15){
            warnHtml=`<div class="delay-warn warn-amber"><span class="delay-warn-ico">${ICONS.alert}</span><span>${t('plan_delay_warn_ajustado',{end:minToStr(effectiveEndMin),margin:`<b>${margin}</b>`,film:`<b>${nShort}</b>`})}</span></div>`;
          }
        }
      }
    }

    return`<div class="ctx-header ctx-funcion${isNow?' en-curso':''}${abierta?' abierta':''}">
      <div class="ctx-aviso ${isNow?'grn':'amb'}">
        <span>${eyebrowLabel}</span>
        ${isNow?`<span class="live-dot row-dot" role="img" aria-label="${t('aria_en_curso')}"></span>`:''}
        ${_resta}${tardeHtml}
      </div>
      <div class="ctx-next-row js-open-pel" data-title="${escXML(next._title||'')}" style="cursor:pointer">
        ${src
          ?programParts(_filmObj)?_posterThumb(_filmObj,'ctx-next-poster'):`<img class="ctx-next-poster" src="${src}" data-title="${(next._title||'').replace(/"/g,'&quot;')}" data-err="poster" alt="" loading="lazy">`
          :_isEvent
            ?makeEventPoster(state,next._title,next.duration,_filmObj?.event_kind,_filmObj?.section).replace('<svg','<svg class="bg-surf-3 poster-sm ctx-next-poster"')
            :`<div class="ctx-next-poster"></div>`}
        <div style="flex:1;min-width:0">
          <div class="ctx-next-title-row">
            <div class="ctx-next-title">${tituloHTML(dt)}</div>
            ${badge}
          </div>
          <div class="ctx-next-detail">${datosFila([(next._antes&&!isNow?`<s class="mp-late-orig">${next._antes}</s>`:'')+next.time,vc.short,sala(next)])}</div>
        </div>
      </div>
      ${consensusHtml}${delayHtml}${warnHtml}
    </div>`;
  }

  // ── BETWEEN ─────────────────────────────────────────────────
  if(ph.phase==='between'){
    const{gapToMin,gapSuggestion,next}=ph;
    // Cuenta regresiva DESDE AHORA hasta la siguiente actividad (decisión Juan
    // 18 jul 2026): la etiqueta dice "hasta tu siguiente actividad" → debe medir
    // desde ahora, NO el largo total del hueco (que arrancaba en el fin de la
    // última función y hacía parecer "ahora = esa hora vieja"). No se muestra la
    // hora actual —el reloj lo tiene cada quien en su celular—: solo la hora de
    // la función y este contador. _minFmt = formateador único ("2 h 40" / "45 min").
    const nowMin=_festNowMin();
    const untilNextMin=Math.max(0,gapToMin-nowMin);
    const gapLabel=_minFmt(untilNextMin);
    // Sugerencia SOLO cuando algo cabe en el hueco (decisión Juan 18 jul 2026):
    // sin sugerencia no se dice nada — "No hay actividades disponibles" era ruido
    // que anunciaba una ausencia. La info precisa ya está en el contador + próxima.
    const suggest=gapSuggestion?(()=>{
      const{displayTitle:dt}=parseProgramTitle(gapSuggestion.title);
      const vc2=vcfg(gapSuggestion.venue);
      return`<div class="txt-gray-sm-mb1">${t('plan_cabe_hueco')}</div>
        <div class="ctx-suggest-card js-open-pel" data-title="${gapSuggestion.title.replace(/"/g,'&quot;')}" style="cursor:pointer">
          <div class="ctx-suggest-badge">${gapSuggestion.time}</div>
          <div class="ctx-suggest-info">
            <div class="ctx-suggest-title">${tituloHTML(dt)}</div>
            <div class="ctx-suggest-venue">${vc2.short}${sala(gapSuggestion)?' \u00b7 '+sala(gapSuggestion):''}</div>
          </div>
        </div>`;
    })():'';
    return`<div class="ctx-header">
      <div class="ctx-aviso grn">
        ${ICONS.clock}
        <span>${t('misc_tiempo_libre')}</span>
      </div>
      <div class="ctx-main-title">${gapLabel} ${t('misc_hasta_sig')}</div>
      <div class="txt-gray-sm-vm ctx-sigue">${next._antes?`<s class="mp-late-orig">${next._antes}</s>`:''}${next.time} · ${tituloCortes(parseProgramTitle(next._title||'').displayTitle)}</div>
      ${suggest?`<div class="mt-3">${suggest}</div>`:''}
    </div>`;
  }

  // ── EVENING ─────────────────────────────────────────────────
  if(ph.phase==='evening'){
    const{todayScreenings,todayWatched}=ph;
    // "Calificado": film suelto → su rating; PROGRAMA → alguna de sus obras calificada
    // (las estrellas van por obra, no al paquete — el aviso no debe quedar pegado
    // para siempre en un programa cuyo usuario ya calificó/omitió obra por obra).
    const _isRated=s=>{
      if(filmRatings[s._title]) return true;
      const f=FILMS.find(fi=>fi.title===s._title);
      return !!(f&&f.is_cortos&&f.film_list&&f.film_list.some(it=>filmRatings[it.title]));
    };
    // «Qué se vio» lo decide effectiveWatched (dueño único, film.js:242) y la
    // fase ya lo resolvió en todayWatched; acá se recontaba con el set explícito
    // `watched` — dos dueños, y con el plan cumplido sin marcar nada a mano la
    // tarjeta de cierre del día no aparecía nunca.
    const allWatched=todayWatched||[];
    const pendingRating=allWatched.filter(s=>!_isRated(s));
    const total=allWatched.length;
    if(!total) return '';
    // Máximo 2 posters visibles — el resto se expande con "Ver todo (N)"
    // Consistente con el sistema: link-gray-xs, misc_ver_todo existente
    const MAX_VISIBLE=2;
    const mkChip=s=>{
      const f=FILMS.find(fi=>fi.title===s._title);
      // El plan guardado puede referenciar títulos que ya no existen en FILMS
      // (JSON del festival corregido/renombrado post-guardado) — sin chip, sin crash.
      if(!f) return '';
      const r=filmRatings[s._title];
      const safeT=(s._title||'').replace(/"/g,'&quot;').replace(/'/g,"&#39;");
      const stars=r?starsText(r):'';
      return`<div class="prio-chip-wrap js-open-pel" data-title="${escXML(f.title)}">
        ${getFilmPoster(f)?_posterThumb(f,'prio-chip-poster','lazy',true):`<div class="prio-chip-ph" aria-hidden="true">🎬</div>`}
        ${r?`<div class="prio-overlay-label">${stars}</div>`:''}
        ${!r?`<div class="prio-overlay-center">
          <button class="prio-star-pill" data-action="openPostViewRating" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-venue="${(s.venue||'').replace(/"/g,'&quot;')}" data-duration="${s.duration||''}" data-stop="1">★</button>
        </div>`:''}
      </div>`;
    };
    const visible=allWatched.slice(0,MAX_VISIBLE).map(mkChip).join('');
    const hidden=allWatched.length>MAX_VISIBLE
      ?`<span id="eve-films-extra" style="display:none">${allWatched.slice(MAX_VISIBLE).map(mkChip).join('')}</span>`
      :'';
    const verTodas=allWatched.length>MAX_VISIBLE
      ?`<div class="sim-hdr-pad"><button class="link-gray-xs" data-action="toggleEveningFilms">${t('misc_ver_todo')} (${allWatched.length})</button></div>`
      :'';
    // Día COMPLETO: la abreviatura en minúscula decía «tu mar en FICDEH» — el
    // MAR de martes leído como océano (cazado en el inventario del 18 ago).
    // ES/PT escriben los días en minúscula; EN los capitaliza.
    // Un taller no es obra pero sí actividad ([vocab]): con un evento adentro el titular usa el paraguas, como _endedStats.
    const _hayEvento=hayEvento(allWatched,FILMS);
    const _dayWord=(dayLabelLong(todayScreenings[0]?.day)||'').split(' ')[0]||t('bar_hoy');
    const dayName=_lang==='en'?_dayWord:_dayWord.toLowerCase();
    return`<div class="ctx-header">
      <div class="ctx-aviso">
        ${ICONS.moon}
        <span>${t('plan_tu_dia_en',{dia:dayName})} ${(FESTIVAL_CONFIG[_activeFestId]||{}).name||''}</span>
      </div>
      <div class="ctx-main-title">${total} ${_hayEvento?(total!==1?t('misc_actividades'):t('misc_actividad')):(total!==1?t('misc_peliculas'):t('misc_pelicula'))} ${total===1?t('plan_vista_hoy'):t('plan_vistas_hoy')}</div>
      ${pendingRating.length?`<div class="mb-3 ctx-sub">${pendingRating.length===1?t('plan_una_pendiente'):t('empty_calificar')}</div>`:`<div class="mb-3"></div>`}
      <div class="hscroll-strip">${visible}${hidden}</div>
      ${verTodas}
    </div>`;
  }

  return '';
}

export function renderPrioStrip(state, opts={}){
  const {FILMS, PRIO_LIMIT, prioritized} = state.snapshot();
  if(!prioritized.size) return '';
  const mode = opts.mode || 'intent';          // 'intent' (Estado 1/3) | 'resolved' (Estado 2)
  const included = opts.included;              // Set<title> de funciones en el plan (mode resolved)
  // Chip individual. rm: botón quitar (solo intent, no en .past). dim: opacity .4
  // (grupo "No entró"). grayTitle: título en var(--gray) (grupo "Entró").
  const _chip=(title,{rm=false,dim=false,grayTitle=false}={})=>{
    const f=FILMS.find(fi=>fi.title===title);
    const p=getFilmPoster(f);
    const img=p?_posterThumb(f,'prio-chip-poster'):`<div class="prio-chip-ph">${ICONS.bookmark}</div>`;
    const{progSuffix}=parseProgramTitle(title);
    const short=escXML(tituloCortes(tituloFrase(title,60)));
    const allPast=!festivalEnded()&&!FILMS.some(f=>f.title===title&&!screeningPassed(f));
    const safeT=title.replace(/"/g,'&quot;');
    const rmBtn=(rm&&!allPast)?`<button class="prio-chip-rm" data-title="${safeT}" data-action="togglePriority" data-stop="1" title="${t('aria_quitar_prio')}">${ICONS.x}</button>`:'';
    // «Sin actividades disponibles» hablaba del INVENTARIO —sonaba a que el
    // festival nunca la programó— cuando el hecho era temporal. Medido en los 3
    // festivales activos (564 entradas): CERO obras sin función, así que esa
    // frase solo se leía sobre obras que ya pasaron. La rama «nunca tuvo función»
    // se conserva muda (ver excluidas) para no afirmar «ya pasó» sobre algo que
    // nunca ocurrió el día que un festival mande una obra sin programar.
    const pastLbl=allPast?`<div class="prio-chip-past-lbl">${t('ya_paso')}</div>`:'';
    const titleStyle=grayTitle?' style="color:var(--gray)"':'';
    return`<div class="prio-chip${allPast?' past':''}"${dim?' style="opacity:.4"':''}>
      ${img}${rmBtn}${pastLbl}
      <div class="prio-chip-title"${titleStyle}>${short}${progSuffix?`<span class="poster-label-amber">${progSuffix}</span>`:''}</div>
    </div>`;
  };
  // ── Estado 2: agrupado en "Entró" / "No entró" (sin overlays en el póster) ──
  if(mode==='resolved'){
    const list=[...prioritized];
    const inT=list.filter(x=>included&&included.has(x));
    const outT=list.filter(x=>!(included&&included.has(x)));
    let body='';
    if(inT.length) body+=`<div class="group-label ok">${ICONS.checkCircle} ${t('prio_in')}</div><div class="prio-strip-row">${inT.map(x=>_chip(x,{grayTitle:true})).join('')}</div>`;
    if(outT.length) body+=`<div class="group-label fail">${ICONS.x} ${t('prio_out')}</div><div class="prio-strip-row">${outT.map(x=>_chip(x,{dim:true})).join('')}</div>`;
    return`<div class="prio-strip">
      <div class="sec-hdr">${ICONS.bookmark} ${t('lbl_prioridades')}</div>
      ${body}
    </div>`;
  }
  // ── Estado 1 / 3: intención (chips con botón quitar) ──
  const chips=[...prioritized].map(x=>_chip(x,{rm:true})).join('');
  return`<div class="prio-strip">
    <div class="sec-hdr">${ICONS.bookmark} ${t('lbl_prioridades')} <span class="count-badge cb-amber">${prioLiveCount()}/${PRIO_LIMIT}</span></div>
    <div class="prio-strip-row">${chips}</div>
  </div>`;
}

export function renderFilmListHTML(state){
  const {FILMS, filmRatings, PRIO_LIMIT, prioritized, savedAgenda, watchlist} = state.snapshot();
  const vistas=yaVistas(); // también lo de tu Plan que ya terminó, como la ficha
  const prioList=[...prioritized].filter(titleStr=>!vistas.has(titleStr));
  const nonPrioList=[...watchlist].filter(titleStr=>!vistas.has(titleStr)&&!prioritized.has(titleStr));
  const watchedList=[...vistas];

  if(!prioList.length&&!nonPrioList.length&&!watchedList.length){
    return emptyStateHero(ICONS.heart,t('empty_lo_que_agg'),t('empty_intereses_2'),t('plan_ir_programa'),'mnav-cartelera');
  }

  // _vigentes — las funciones que todavía se pueden ver: ni pasadas ni canceladas.
  // plannable-ok: es el dato de la obra (días, sede), no lo que cabe en el plan.
  const _vigentes=title=>FILMS.filter(f=>f.title===title&&!f._cancelled&&!screeningPassed(f));

  // ── Próxima función futura de un film ──────────────────────────────────
  function _nextScreening(title){
    // plannable-ok: la próxima función del CATÁLOGO (dato de la obra), no del
    // plan — filtrarla por ciudad escondería que la obra existe en otra parte.
    const future=_vigentes(title)
      .sort((a,b)=>{ const d=(a.day_order||0)-(b.day_order||0); return d||toMin(a.time)-toMin(b.time); });
    // …PERO si la obra tiene función viva EN TU CIUDAD, esa es la próxima que
    // te importa (auditoría B-5, 2 sep 2026). Con Bogotá elegida, «Sukua» decía
    // «Centro Cultural Panóptico de Ibagué» por ser la más temprana del
    // catálogo, teniendo función en Bogotá ese mismo día — la que estaba en el
    // Plan. Se prefiere la de tu ciudad (venueMatches, el dueño del predicado de
    // lugar) y solo si no hay ninguna se cae al catálogo entero: la obra sigue
    // existiendo en otra parte, que es lo que el comentario de arriba protegía.
    return _deTuLugar(future)[0]||null;
  }
  // _deTuLugar — las del lugar elegido; si ahí no queda ninguna, todas. Lo usan la
  // próxima función y los días de la fila: con Bogotá, «MIÉ 19» era de Barranquilla.
  function _deTuLugar(fs){
    const aqui=(typeof activeVenue!=='undefined'&&activeVenue&&activeVenue!=='all')
      ?fs.filter(f=>venueMatches(f.venue,activeVenue)):[];
    return aqui.length?aqui:fs;
  }


  // ── Detecta conflicto con agenda guardada ──────────────────────────────
  function _hasConflict(title){
    if(!savedAgenda?.schedule?.length) return null;
    const plan=savedAgenda.schedule.filter(s=>!caida(s)), vivas=_vigentes(title);
    if(!vivas.length||plan.some(s=>s._title===title)) return null;
    // Solo si chocan TODAS: con una libre, la obra todavía te cabe. Un taller se toma
    // entero, así que le basta con una.
    const con=vivas.map(f=>plan.find(s=>screensConflict(f,s)));
    const s=vivas[0].is_recurring?con.find(Boolean):con.every(Boolean)&&con[0];
    return s?parseProgramTitle(s._title||'').displayTitle:null;
  }

  // ── Item de lista ──────────────────────────────────────────────────────
  function _mkItem(title){
    const f=FILMS.find(fi=>fi.title===title);
    const{displayTitle,progSuffix}=parseProgramTitle(title);
    const isPrio=prioritized.has(title);
    const next=_nextScreening(title);
    const conflict=_hasConflict(title);

    const posterHtml=_posterThumb(f,'int-item-poster');
    // p8: jerarquía aprobada (mismo orden que Programa lista) — Título / Días
    // disponibles (ámbar) / Venue·Duración (gris) / Sección+flags (blanco 60%).
    // plannable-ok: días del CATÁLOGO para los chips de la obra (informativo).
    const future=_deTuLugar(_vigentes(title)); // días disponibles = futuras y sin cancelar
    const _canc=!next&&FILMS.some(fi=>fi.title===title&&fi._cancelled&&!screeningPassed(fi));
    // Si todo queda en un solo día, va con su hora (o sus horas): es toda la decisión.
    const _hora=!f?.info&&new Set(future.map(s=>s.day)).size===1?[...new Set(future.map(s=>s.time))].filter(Boolean).sort().map(h=>`<span class="int-item-hora">${h}</span>`):[];
    const daysHtml=_dayChips(future,_hora);                                 // ámbar "THU 4 · FRI 5"
    // `short||venue`: sin el respaldo, una sede sin `short` pintaba la palabra
    // «undefined» en la ficha. Toda otra superficie va por venueLabel(), que ya
    // cae al nombre completo; estas dos —Mi Plan y esta— leían el campo crudo.
    const _sede=f=>vcfg(f.venue).short||f.venue;
    const _otras=new Set(future.map(_sede)).size-1;                          // varios días, varias sedes: se dice
    const venueStr=next?_sede(next):'', masStr=_otras>0?t(_otras===1?'mas_sede':'mas_sedes',{n:_otras}):''; // la próxima + cuántas más
    const durStr=f?.info?abiertaLabel(abiertaVigente(FILMS.filter(x=>x.title===title),simNow())):durFmt(f?.duration);                // abierta: la fase, no los minutos
    const conflictHtml=conflict
      ?`<div class="int-item-conflict">
          ${ICONS.alert}
          ${t('conflict_con')} ${conflict}
        </div>`
      :'';
    return`<div class="int-item js-open-pel${!next&&!_canc?' gone':''}" style="${!next&&!_canc&&!festivalEnded()?'opacity:.35':''}" data-title="${escXML(title)}">
      ${posterHtml}
      <div class="int-item-info">
        <div class="int-item-title"><span class="int-item-name">${tituloHTML(displayTitle)}</span>${progSuffix?`<span class="txt-amber-xs">${progSuffix}</span>`:''}</div>
        ${next?`<div class="int-item-days">${daysHtml}</div>`:_canc?`<div class="int-item-days"><span class="notice-badge">${t('notice_cancelada')}</span></div>`:`<div class="int-item-gone">${t(FILMS.some(fi=>fi.title===title)?'ya_paso':'empty_sin_funciones')}</div>`}
        <div class="int-item-meta">${datosFila([durStr,venueStr,masStr])}</div>
        <div class="int-item-sec">${seccionFila(f)}</div>
        ${conflictHtml}
      </div>
      <div class="int-item-actions">
        <button class="int-prio-btn${isPrio?' on':''}" data-title="${escXML(title)}" data-action="togglePriority" data-stop="1" aria-label="${t('aria_priorizar')}">${ICONS.bookmarkFill}</button>
        <button class="int-wl-btn" data-title="${escXML(title)}" data-action="toggleWL" data-stop="1" aria-label="${t('plan_quitar_intereses')}">${ICONS.heartFill}</button>
      </div>
    </div>`;
  }

  // ── Item simplificado para Ya vistas ─────────────────────────────────
  function _mkItemWatched(title){
    const f=FILMS.find(fi=>fi.title===title);
    const{displayTitle,progSuffix}=parseProgramTitle(title);

    const posterHtml=_posterThumb(f,'int-item-poster');
    // Modelo POR OBRA: un programa nunca tiene rating propio — su estado es el
    // agregado de sus obras (misma regla que _isRated del bloque nocturno y el
    // Diario). Completo → "★ N/N". Parcial → avance + Calificar a la COLA por
    // obra (openPostViewRating), nunca al rating del contenedor.
    let ratingHtml;
    if(f&&f.is_cortos&&f.film_list&&f.film_list.length){
      const _tot=f.film_list.length;
      const _rated=f.film_list.filter(it=>filmRatings[it.title]).length;
      const safeT=escXML(title);
      ratingHtml=_rated>=_tot
        ?`<div class="int-item-rating">★ ${_rated}/${_tot}</div>`
        :`<div class="int-item-rating-empty" data-title="${safeT}" data-day="${f.day||''}" data-time="${f.time||''}" data-venue="${escXML(f.venue||'')}" data-duration="${f.duration||''}" data-action="openPostViewRating" data-stop="1">${_rated?`★ ${_rated}/${_tot} · `:''}${t('cta_calificar')} →</div>`;
    } else {
      const rating=filmRatings[title]||0;
      const stars=rating>0?'★'.repeat(Math.floor(rating))+(rating%1?'½':''):'';
      ratingHtml=stars
        ?`<div class="int-item-rating">${stars}</div>`
        :f&&!seCalifica(f)?'' // una charla no lleva estrellas: el enlace no abría nada
        :`<div class="int-item-rating-empty" data-title="${escXML(title)}" data-action="openRatingSheet" data-stop="1">${t('cta_calificar')} →</div>`;
    }
    return`<div class="int-item js-open-pel" data-title="${escXML(title)}">
      ${posterHtml}
      <div class="int-item-info">
        <div class="int-item-title"><span class="int-item-name">${tituloHTML(displayTitle)}</span>${progSuffix?`<span class="txt-amber-xs">${progSuffix}</span>`:''}</div>
        <div class="int-item-sec">${seccionFila(f)}</div>
        ${ratingHtml}
      </div>
      <div class="int-item-actions">
        <button class="int-seen-btn" data-title="${escXML(title)}" data-action="toggleWatched" aria-label="${t('aria_quitar_vista')}">${ICONS.eyeOff}</button>
      </div>
    </div>`;
  }

  // ── Ordenar cronológicamente: primero por próxima función (futuras antes que pasadas),
  // luego por day_order + time dentro del mismo grupo ────────────────────────────────
  function _chronoSort(titles){
    return [...titles].sort((a,b)=>{
      const nA=_nextScreening(a), nB=_nextScreening(b);
      // Títulos sin función futura van al final
      if(nA&&!nB) return -1;
      if(!nA&&nB) return 1;
      if(!nA&&!nB) return 0;
      // Ambos tienen función futura: ordenar por day_order luego por hora
      const dayDiff=(nA.day_order||0)-(nB.day_order||0);
      if(dayDiff!==0) return dayDiff;
      return toMin(nA.time)-toMin(nB.time);
    });
  }

  // ── Render secciones ───────────────────────────────────────────────────
  let html='';

  // Las obras de OTRA ciudad no se esconden —tus intereses son tuyos, no de la
  // ciudad donde estás parado hoy— pero tampoco pueden parecer iguales a las
  // demás: con filtro de ciudad el planificador no las agenda (#594), y hasta
  // ahora eso solo se sabía DESPUÉS de calcular, en la lista de excluidas. El
  // aviso llega antes, una vez y con el número: dice la consecuencia, no la
  // ciudad (la sede ya está en cada fila). Pasivo a propósito: el selector de
  // ciudad está a un toque arriba, y convertir un aviso en botón ya nos costó
  // caro («mirá abajo» apuntando a un Sugerencias vacío).
  const _cityInt=keepCityOnly(activeVenue);
  if(_cityInt!=='all'){
    const _fuera=[...prioList,...nonPrioList].filter(tt=>{
      const _scr=FILMS.filter(f=>f.title===tt&&f.venue);
      return _scr.length&&!_scr.some(f=>venueMatches(f.venue,_cityInt));
    }).length;
    // Vive en el diseño de AVISOS (píldora + texto), el mismo que ya advierte en
    // las fichas: esto ES un aviso —un estado que dejó una elección anterior—. La
    // píldora carga el contexto («OTRA CIUDAD») y el texto solo la consecuencia,
    // así la línea entra sin cortarse. Medido: con Bogotá puesto el Programa
    // muestra 141 tarjetas y NINGUNA de otra ciudad, o sea que estas obras solo
    // pudieron entrar antes de elegir ciudad o al cambiarla.
    if(_fuera) html+=`<div class="avisos-body">`
      +`<span class="aviso-pill">${t('badge_otra_ciudad')}</span>`
      +`<span class="aviso-txt">${_fuera===1?t('int_fuera_ciudad_1'):t('int_fuera_ciudad',{n:_fuera})}</span>`
      +`</div>`;
  }

  if(prioList.length){
    html+=`<div class="sec-hdr">${ICONS.bookmark} <span>${t('lbl_prioridades')}</span>
      <span class="count-badge cb-amber">${prioLiveCount()}/${PRIO_LIMIT}</span>
    </div>
    <div>${_chronoSort(prioList).map(_mkItem).join('')}</div>`;
  }

  if(nonPrioList.length){
    html+=`<div class="sec-hdr">${ICONS.heart} <span>${t('lbl_intereses')}</span>
      <span class="count-badge cb-neutral">${nonPrioList.length}</span>
    </div>
    <div>${_chronoSort(nonPrioList).map(_mkItem).join('')}</div>`;
  }

  if(watchedList.length){
    // Ya vistas: ordenar cronológicamente por la primera función del film
    const _sortedW=[...watchedList].sort((a,b)=>{
      const fA=FILMS.filter(f=>f.title===a).sort((x,y)=>(x.day_order||0)-(y.day_order||0)||toMin(x.time)-toMin(y.time))[0];
      const fB=FILMS.filter(f=>f.title===b).sort((x,y)=>(x.day_order||0)-(y.day_order||0)||toMin(x.time)-toMin(y.time))[0];
      if(!fA&&!fB) return 0;
      if(fA&&!fB) return -1;
      if(!fA&&fB) return 1;
      const dayDiff=(fA.day_order||0)-(fB.day_order||0);
      return dayDiff||toMin(fA.time)-toMin(fB.time);
    });
    html+=`<div class="sec-hdr">${ICONS.eye} <span>${t('misc_ya_vistas')}</span>
      <span class="count-badge cb-neutral">${watchedList.length}</span>
    </div>
    <div>${_sortedW.map(_mkItemWatched).join('')}</div>`;
  }

  return html;
}

export function renderSavedAgendaHTML(state, consensus){
  // ⚠️ FIX CRÍTICO — NO REMOVER (Apr 2026)
  // try/catch permanente: un error en renderMiPlanCalendar u otras subfunciones
  // causaba que Mi Agenda quedara en blanco sin ningún mensaje de error visible.
  // Este wrapper aísla el fallo y muestra el error en pantalla en lugar de silencio.
  try{ return _renderSavedAgendaHTML(state, consensus); }
  catch(err){
    /* renderSavedAgendaHTML error — silent in production */
    return`<div class="error-box">
      <strong>${t('error_cargar_miplan')}</strong><br>
      <code class="txt-xs-dim">${err.message}</code>
    </div>`;
  }
}

function _renderSavedAgendaHTML(state, consensus){
  const {savedAgenda, watched, watchlist, FESTIVAL_DATES, lastRemovedSlots} = state.snapshot();
  if(festivalEnded()){
    // ── Modo Recuerdo (RFC docs/RFC-modo-recuerdo.md) ──
    // El plan vivido NO desaparece: recap (si hay vistas) + calendario read-only
    // con marca Vista retroactiva por ítem (toggleWatched — par ya aprendido).
    const _plan=(savedAgenda&&savedAgenda.schedule)?savedAgenda.schedule:[];
    // Las tres puertas de abajo preguntaban por el `watched` CRUDO, y el recap que
    // abren cuenta con effectiveWatched (vía _endedStats). Quien armó su plan, fue
    // a todo y no volvió a tocar la app —el uso más natural— entraba y encontraba
    // sus afiches pintados, «Marcá lo que viste», y NINGÚN botón de compartir: se
    // le escondía justo lo que el modo Recuerdo promete (auditoría 4 sep).
    const _eff=effectiveWatched();
    // Con vistas: hero recap existente (pósters + estrellas)
    const _recap=_eff.size>0?(renderContextualHeader(state, consensus)||''):'';
    // Sin vistas pero con plan: hero "Tu festival" invitando a marcar
    const _hero=(!_recap&&_plan.length)?`<div class="ag-section">
      <div class="mb-2 sec-hdr">${ICONS.sparkles} ${t('recap_tu_festival')}</div>
      <div class="hint">${t('recap_marca_sub')}</div>
    </div>`:'';
    // Cuerpo: el DIARIO — el mismo muro que la sección (anatomía única; los
    // vistos, por obra) + los del plan sin marcar (atenuados, ✓ Vista). El póster
    // prima: mismo modelo del share del Diario.
    const _vivido=(_plan.length||_eff.size)?`<div class="ag-section">
      <div class="mb-2 sec-hdr">${ICONS.bookOpen} <span>${t('diary_eyebrow')}</span></div>
      ${renderDiaryHTML(state)}</div>`:'';
    // Compartir mi festival (RFC F2): reutiliza el export del Diario.
    const _shareBtn=_eff.size>0?`<button class="ag-save-btn" data-action="abrirCompartirFestival">${ICONS.share} ${t('recap_compartir')}</button>`:'';
    // Sin sesión, una línea debajo: el Diario recién completado es lo que más
    // vale guardar (invitación a la cuenta, la menos invasiva posible).
    const _invita=_eff.size>0&&!_sbUser?`<button class="link-gray-xs invitar-cuenta" data-action="openAuthSheet">${t('invita_diario')}</button>`:'';
    // «Tu festival» (#1055): compartir sube debajo del recorrido, antes del Diario.
    if(_recap||_vivido) return`<div class="saved-agenda">${_recap}${_shareBtn}${_invita}${_hero}${_vivido}</div>`;
    // Sin vistas NI plan: empty state canónico
    return emptyStateHero(ICONS.bookOpen,t('vacio_diario'),t('vacio_diario_sub'),t('plan_ir_programa'),'mnav-cartelera');
  }
  // El vacío manda al primer lugar donde SE PUEDE hacer algo, no al siguiente
  // nodo del grafo (2 sep 2026). Sin intereses, Planear también está vacío y su
  // vacío mandaba a Intereses, que también lo está: medido, eran TRES pantallas
  // vacías y tres toques antes de poder tocar una obra. Con intereses, en cambio,
  // Planear sí tiene qué calcular y el salto vale. Es el mismo criterio que ya
  // usa A.2 más arriba («mandarte a una lista agotada»), aplicado al eslabón.
  if(!savedAgenda||!savedAgenda.schedule.length) return watchlist.size
    ? emptyStateHero(ICONS.calendar,t('plan_tu_plan_empty'),t('empty_intereses'),t('cta_ir_planear'),'mnav-planner')
    : emptyStateHero(ICONS.calendar,t('plan_tu_plan_empty'),t('empty_intereses'),t('plan_ir_programa'),'mnav-cartelera');
  const all=savedAgenda.schedule;   // la abierta de varios días (_ventana en FILMS: el plan guardado no la trae) cuenta UNA vez
  // Películas marcadas vistas FUERA del plan — en watched pero no en savedAgenda
  const upcoming=all.filter(s=>!screeningPassed(s)&&!watched.has(s._title));
  const futureItems=upcoming.filter(s=>!isToday(s.day));
  const byDay={};
  futureItems.forEach(s=>{if(!byDay[s.day])byDay[s.day]=[];byDay[s.day].push(s);});

  const today=simTodayStr();
  const dayIdx=DAY_KEYS.findIndex(d=>FESTIVAL_DATES[d]===today);
  const currentDayNum=dayIdx>=0?dayIdx+1:null;
  const totalDays=Math.max(1,DAY_KEYS.length);
  // Total del Diario en PELÍCULAS vistas: un programa cuenta por sus obras (lo que
  // el usuario vio), un film suelto por sí mismo. Plan + fuera del plan, títulos únicos.
  // La cuenta la da _endedStats (dominio, dueño único). Tenía su propia suma
  // acá y divergía del titular del Recuerdo: aquella descartaba los eventos y
  // esta no. Medido con FICDEH: 2 contra 3 con un taller marcado — dos números
  // para lo mismo, a dos centímetros uno del otro.
  // ── Banda del Plan (auditoría de jerarquía, 18 ago 2026) ────────────────────
  // El calendario era la única zona funcional de la app sin identidad de
  // sección: hero, fila de progreso, grilla y botones sin un solo separador,
  // mientras la mitad de abajo (Sin confirmar, Sugerencias) ya hablaba el
  // idioma de Intereses. La banda reusa el patrón del resultado de Planear
  // (sec-hdr + calendar + count-badge). «Día 7 de 8» viaja como elemento
  // derecho (hdr-end, el patrón de «opcional» en Disponibilidad): es un dato,
  // no un destino. Con esto muere .festival-progress y su subrayado ámbar de
  // 3px — el único de la app, y no era una barra de progreso (progressPct se
  // calculaba y nadie lo leía; retirado el 17 ago).
  // El chip del Diario vive DENTRO de la banda (decisión de Juan, 18 ago:
  // minimalista y compacta — el calendario arranca una fila antes). La
  // distinción tocable/legible la carga el ACENTO, no la posición: el chip va
  // en ámbar con chevron, «Día 7 de 8» en gris — solo uno invita al tacto.
  // El chip del Diario murió (18 ago): la sección DIARIO al final del tab lo
  // reemplaza — la banda del Plan queda solo con su cuenta y el día.
  // «N sin boleta» (#1077): a la derecha de «Mi Plan · 18», en ámbar; tocar filtra.
  const _nSin=funcionesSinBoleta(all).length;
  const _sinBoleta=(_nSin||_soloSinBoleta)?`<button class="boleta-falta${_soloSinBoleta?' on':''}" data-action="toggleSoloSinBoleta">${ICONS.ticket} ${t('boleta_sin',{n:_nSin})}</button>`:'';
  const progressBar=`<div class="sec-hdr">${ICONS.calendar} <span>${t('label_mi_plan_hdr')}</span> <span class="count-badge cb-neutral">${new Set(all.map(s=>FILMS.some(f=>f._ventana&&f.title===s._title)?'v|'+s._title:s)).size}</span>${_sinBoleta}<span class="hdr-end">${currentDayNum?`<span class="sec-hdr-opt">${t('label_dia_prog')} <b>${currentDayNum}</b> ${t('label_de_dias')} ${totalDays}</span>`:''}</span></div>`;

  const _ctxHeader=renderContextualHeader(state, consensus);
  let html=`<div class="saved-agenda">
    ${_ctxHeader}
    ${progressBar}
`;

  // ── CTA B: post-eliminación (temporal, auto-dismiss 6s) ──
  // El aviso habla de un HUECO. Si el usuario lo tapó —restaurando lo que sacó,
  // el camino que la propia pantalla le ofrece— el hueco no existe y el aviso
  // señala nada. Vivía SOLO de un setTimeout de 6s, y un temporizador no es un
  // estado: se apagaba por reloj, no porque el motivo desapareciera.
  const _ultimoSacado=lastRemovedSlots?lastRemovedSlots[0]:null;
  const _huecoTapado=!!(_ultimoSacado&&(savedAgenda&&savedAgenda.schedule||[]).some(s=>sameEntry(s,_ultimoSacado)));
  if(_ctaRemovedVisible&&!_huecoTapado){
    html+=`<div class="cta-ctx cta-ctx-b" data-action="navTo" data-tab="mnav-planner">
      <div class="flex-center cta-ctx-ico">${ICONS.undo}</div>
      <div class="cta-ctx-body">
        <div class="cta-ctx-title cta-ctx-title-b">${t('plan_otra_cosa')}</div>
        <div class="cta-ctx-sub">${t('plan_cta_removido_sub')}</div>
      </div>
      <div class="cta-ctx-arr cta-ctx-arr-b">${ICONS.chevronR}</div>
    </div>`;
  }

    html+=renderMiPlanCalendar(state);

  // (El Historial colapsable vivía acá: duplicaba in-situ + no tenía identidad.
  // Retirado 17 jul — lo reemplaza el DIARIO (renderDiaryHTML/openDiary), patrón
  // Letterboxd/Things: destino propio desde el chip "N vistas" del progreso.)


  // Sugerencias solo durante el festival
  // Sugerencias SOLO del día donde el usuario está parado (activeMiPlanDay), no de la
  // semana entera: menos ruido y se lee como "más para este día", no como otro plan.
  const _selKey=DAY_KEYS[activeMiPlanDay];
  // Un día que ya terminó no tiene nada que sugerir: el bloque NO se dibuja.
  // Medido (FICDEH, 17 AGO 09:00): los cinco días pasados mostraban «Día
  // cubierto · No hay más actividades que quepan hoy» — tres afirmaciones falsas
  // en dos líneas (no era hoy, no estaba cubierto, y no había nada que ofrecer).
  if(!festivalEnded()&&!dayFullyPassed(_selKey)){
  const suggsByDay=getSuggestions();
  const suggDays=(_selKey&&suggsByDay[_selKey]&&suggsByDay[_selKey].length>0)?[_selKey]:[];
  html+=`<div class="suggestion-wrap">
    <div class="mb-2 sec-hdr">${ICONS.sparkles} ${t('misc_sugerencias')}</div>`;
  if(suggDays.length){
    suggDays.forEach(day=>{
      html+=`<div class="suggestion-day-lbl">${dayLabelLong(day)}</div>`;
      html+=suggsByDay[day].map(f=>{
        const vc2=vcfg(f.venue),sl=sala(f);
        const _sph=_posterThumb(f,'lb-poster');
        // El botón va en la fila de la hora: al costado le quitaba ancho al título y lo cortaba.
        const _btn=`<button class="suggestion-add" data-action="addSuggestion"${f._isRestored?' data-restaurar="1"':''} data-title="${f.title.replace(/"/g,'&quot;')}" data-day="${f.day}" data-time="${f.time}" data-stop="1" style="${f._isRestored?'border-color:var(--amber);color:var(--amber);background:var(--amber-10)':''}">
            ${f._isRestored?`${ICONS.undo} ${t('misc_restaurar')}`:`${t('plan_agendar')}`}
          </button>`;
        return`<div class="suggestion-item js-open-pel" data-title="${escXML(f.title)}">
          ${_sph}
          <div class="suggestion-info">
            <div class="suggestion-top"><div class="suggestion-time">${f.time}${_hasta(f)}</div>${_btn}</div>
            <div class="suggestion-title">${(()=>{const{displayTitle:_dt}=parseProgramTitle(f.title);return tituloHTML(_dt);})()}</div>
            <div class="suggestion-meta">${datosFila([f.info&&abiertaLabel(f),vc2.short,vc2.short&&sl])}</div>
            <div class="suggestion-sec">${seccionFila(f)}</div>
          </div>
        </div>`;
      }).join('');
    });
    html+='</div>'; // close suggestion-wrap content
  } else {
    // El vacío NOMBRA el día: la sección se calcula sobre el día seleccionado,
    // así que decir «hoy» era falso en cualquier día que no fuera hoy. Y no dice
    // «cubierto»: muchas veces el día está vacío porque no había con qué, no
    // porque el usuario lo llenara.
    // El vacío de Sugerencias colapsa a UNA línea (Juan, 18 ago): gastaba 114px
    // y una lupa de 20 para una frase de 31 caracteres — el vacío pesaba más
    // que el contenido real. Y la lupa era la metáfora equivocada: sugiere
    // búsqueda fallida, no catálogo agotado; el icono de la sección (sparkles)
    // ya está en la banda, así que la línea va sola.
    html+=`<div class="sug-vacio">${t('plan_sin_opciones_dia',{day:dayEnFrase(_selKey)})}</div>`;
  }
  html+='</div>'; // close suggestion-wrap
  } // end !festivalEnded

  html+=renderDiarioSection(state);

  html+='</div>';
  return html;
}

// ── DIARIO — anatomía ÚNICA del muro (revisión del depto. de diseño, 18 ago).
// Sección y overlay son EL MISMO objeto a distinta profundidad: la sección lo
// recorta (2 filas) y el overlay lo completa — abrir es EXPANSIÓN, no cambio
// de app. Un solo tamaño de póster (4 col), un solo label de día, estrellas
// SIEMPRE bajo el afiche (Letterboxd), un solo ojo. Las 13 violaciones del
// muro doble murieron aquí de raíz.
function _dwCard(state,{title,duena=title,poster,posterSVG,rating,off,califica=true},conFila=true){
  // `duena`: un corto no es entrada de FILMS; su ficha y su «vista» son las del programa.
  const safe=escXML(title||''), safeD=escXML(duena||'');
  // El AFICHE es solo afiche (Juan, 18 ago): nada encima, y su tap abre la
  // ficha como en toda la app. Estado y acciones viven en la fila de control,
  // centrada bajo el póster, a la altura de las estrellas: la negada ofrece
  // el ojo tachado (devolverla a vista) y la no calificada, la estrella
  // opaca. Ambos son INVITACIONES (misma opacidad), no estados afirmados.
  // La fila reserva su alto siempre → los pósters de una fila no bailan.
  // Solo las estrellas GANADAS, centradas (Juan, 27 dic 2026): crecen con la nota.
  // El ojo ámbar salió: con cinco estrellas no cabía en el póster. Sacar una obra
  // se hace en su ficha («Vista»), con «Deshacer»; la nota de arriba lo dice.
  const ctrl=off
    ?`<button class="dw-ctrl" data-action="diaryToggleVista" data-title="${safeD}" data-stop="1" aria-label="${t('aria_marcar_vista')}">${ICONS.eyeOff}</button>`
    :(!califica?''
      :rating
      ?`<div class="dw-stars">${`<span class="dw-star on">${ICONS.starFill}</span>`.repeat(Math.floor(rating))}${rating%1?`<span class="dw-star on dw-media">${ICONS.starFill}</span>`:''}</div>`
      :`<button class="dw-ctrl dw-ctrl-star" data-action="openRatingSheet" data-title="${safe}" data-stop="1" aria-label="${t('aria_calificar')}">${ICONS.star}</button>`);
  return`<div class="dw-card">
    <div class="dw-poster${off?' dw-off':''} js-open-pel" data-title="${safeD}">
      ${posterSVG
        // SVG INLINE y no <img src>: la forma C lleva <image> con afiches
        // remotos, y dentro de un <img> un SVG es documento aislado que tiene
        // prohibido cargar recursos externos — saldrían rotos.
        ? `<div class="img-cover dw-svg">${posterSVG}</div>`
        : poster?`<img class="img-cover" src="${poster}" loading="lazy" data-err="quitar" alt="">`:''}
    </div>
    ${conFila?`<div class="dw-row">${ctrl}</div>`:''}
  </div>`;
}

// renderDiaryWall — el muro CONTINUO de lo visto (Juan, 18 ago: los días
// «limitan la visual y generan muchos espacios»). Una sola retícula en orden
// cronológico, sin separadores: la tapa manda y los afiches casi se tocan.
function renderDiaryWall(state){
  const {FILMS, savedAgenda, filmRatings, notWatched} = state.snapshot();
  const eff=effectiveWatched();
  const all=(savedAgenda&&savedAgenda.schedule)||[];
  const _seen=new Set();
  const cards=[];
  const _push=(title)=>{
    const f=FILMS.find(fi=>fi.title===title);
    if(!f) return;
    const off=notWatched.has(title);
    // el Diario cuenta por OBRAS: el programa se explota en sus películas
    if(f.is_cortos&&f.film_list&&f.film_list.length){
      f.film_list.forEach(it=>cards.push({title:it.title,duena:title,poster:getCortoItemPoster(it),rating:filmRatings[it.title]||0,off}));
    } else {
      // Programa legacy «A + B»: getFilmPoster devuelve el afiche de la PRIMERA
      // obra, así que la tarjeta se hacía pasar por esa obra sola. Con la forma C
      // se ven las dos. Si no califica (afiches incompletos), sigue el camino viejo.
      const _lp=programParts(f);
      const califica=seCalifica(f);
      cards.push(_lp
        ? {title,posterSVG:_lp.svg,rating:filmRatings[title]||0,off,califica}
        : {title,poster:getFilmPoster(f),rating:filmRatings[title]||0,off,califica});
    }
  };
  DAY_KEYS.forEach(day=>{
    all.forEach(sc=>{
      if(sc.day!==day||_seen.has(sc._title)) return;
      if(!(eff.has(sc._title)||notWatched.has(sc._title))) return;
      _seen.add(sc._title); _push(sc._title);
    });
  });
  [...eff].filter(tt=>!_seen.has(tt)&&FILMS.some(f=>f.title===tt)).forEach(_push);
  if(!cards.length) return '';
  // La nota sale solo si hay obras CONTADAS por el Plan (no marcadas a mano) y
  // hasta que se cierre, se saque una o se comparta (storage, por festival).
  const {watched}=state.snapshot();
  const _deducidas=[...eff].some(tt=>!watched.has(tt));
  const nota=_deducidas&&!storage.getDiarioNotaVista()
    ?`<div class="dw-nota"><div><div class="dw-nota-1">${t('diary_nota_plan')}</div><div class="dw-nota-2">${t('diary_nota_ojo')}</div></div><button class="dw-nota-x" data-action="diaryNotaCerrar" aria-label="${t('misc_cerrar')}">${ICONS.x}</button></div>`
    :'';
  // Una fila entera sin nada que calificar ni devolver no reserva el alto de control.
  const _fila=i=>cards.slice(i-i%4,i-i%4+4).some(c=>c.off||c.califica!==false);
  return`${nota}<div class="dw-grid">${cards.map((c,i)=>_dwCard(state,c,_fila(i))).join('')}</div>`;
}

function renderDiarioSection(state){
  // Estado REPLEGADO dentro de Mi Plan (Juan, 18 ago): alto FIJO — no crece con
  // lo visto, así no le come el scroll al calendario ni a Sugerencias, que son
  // lo único accionable. La tira insinúa la colección; el Diario vive detrás.
  const {FILMS, savedAgenda} = state.snapshot();
  const eff=effectiveWatched();
  if(!eff.size) return '';
  const all=(savedAgenda&&savedAgenda.schedule)||[];
  const _seen=new Set(); const posters=[];
  DAY_KEYS.forEach(day=>{
    all.forEach(sc=>{
      if(sc.day!==day||_seen.has(sc._title)||!eff.has(sc._title)) return;
      _seen.add(sc._title);
      const f=FILMS.find(fi=>fi.title===sc._title);
      if(f) posters.push(f);
    });
  });
  [...eff].filter(tt=>!_seen.has(tt)).forEach(tt=>{
    const f=FILMS.find(fi=>fi.title===tt); if(f) posters.push(f);
  });
  if(!posters.length) return '';
  const MAX=6;
  const tira=posters.slice(0,MAX).map((f,i)=>_afiche(f,'dw-strip-p',getFilmPoster(f)).replace(' ',` style="${i?'margin-left:-20px;':''}z-index:${MAX-i}" `)).join('');
  const resto=posters.length>MAX?`<span class="dw-strip-mas">+${posters.length-MAX}</span>`:'';
  return`<div class="diario-wrap">
    <div class="sec-hdr dw-band" data-action="openDiary">${ICONS.bookOpen} <span>${t('diary_eyebrow')}</span> <span class="count-badge cb-neutral">${_endedStats().totalWatched}</span><span class="hdr-end">${ICONS.chevronR}</span></div>
    <div class="dw-strip" data-action="openDiary">${tira}${resto}</div>
  </div>`;
}

export function renderAvBlocks(){
  const el=document.getElementById('av-disponibilidad');
  if(!el) return;
  el.innerHTML=renderAvFilaHTML()+`<div id="av-blocks-list">${renderAvBlocksHTML(state, dayLabel)}</div>`;
}

// p8 (fix urgente): buildResultHTML reubicado desde view/components.js — usa
// mkAgendaRow (local) + helpers + domain, todos ya importados aquí; cero ciclos.
export function buildResultHTML(scenarios){
  if(!scenarios||!scenarios.length){
    // Solo se culpa a la disponibilidad si HAY bloqueos puestos: sin ellos no es
    // la causa. La costura de dos claves («…disponibilidad. o agregá…») dejaba
    // un punto en medio de la frase — mismo patrón del «revisá Sugerencias..».
    const _conBloqueos=hayBloqueos();
    return`<div class="ag-calc-prompt">${t(_conBloqueos?'plan_sin_combos_av':'plan_sin_combos')}</div>`;
  }
  const{currentIdx}=cachedResult;
  const sc=scenarios[currentIdx];
  // `total` y `bad` alimentaban el banner «Los títulos no incluidos se solapan
  // con otros en tu Plan», retirado el 17 ago: solo podía ser cierto cuando TODAS
  // las filas compartían causa, y se mostraba con 7 de 9 que ni siquiera habían
  // competido. Cada fila ya dice su razón.
  // OBRAS, no entradas (30 ago 2026): `sc.schedule.length` cuenta FUNCIONES, y
  // un taller de dos sesiones son dos entradas de UNA obra. Salía «3 obras · 1
  // quedó fuera» sobre 3 intereses — 3+1=4—, y el badge de Intereses, que sí
  // cuenta obras, decía 3. Dos contadores de la misma cosa con reglas distintas.
  const ok=new Set(sc.schedule.map(s=>s._title)).size;
  // Stale banner (movido aquí desde pre-cálculo): se calcula a partir de cachedResult._prioSnapshot vs prioritized actual.
  // Desactualizado = cambió CUALQUIER insumo desde el cálculo, no solo las
  // prioridades (Juan, 18 ago). El Plan en pantalla no se reemplaza solo: se
  // marca, y el usuario decide cuándo recalcular.
  const _stale=cachedResult._inputSnapshot!==planInputSignature();
  const _staleBanner=_stale
    // Sin enlace propio (Juan, 18 ago): «Recalculá →» duplicaba, 40px más abajo,
    // el botón que ya dice «Recalcular». Una acción, un solo lugar. Y el aviso
    // en 2 palabras, la escala de la familia («Festival terminado»).
    ?`<div class="prio-stale">${ICONS.alert} ${t('prio_stale_banner')}</div>`
    :'';
  // Fila "Prioridades N/N" RETIRADA del resumen (decisión Juan, 17 jul 2026):
  // el dato confundía — el usuario no sabe qué significa "1/1" junto al plan.
  // El estado de prioridades ya se comunica donde importa: el banner stale y
  // las incompatibilidades (abajo) cuando algo NO entró.

  // ── Header: Plan óptimo vs Variación ──
  // «Opción» y no «Tu Plan» (revisión de UX Writer, 16 ago): esto es una
  // PROPUESTA — no existe como plan hasta tocar «Usar este Plan», y el tab que
  // sí lo contiene se llama «Mi Plan». Dos objetos con el mismo nombre hacían
  // creer que ya estaba hecho, y quien se iba sin confirmar perdía el cálculo.
  // «Opción» es además la palabra que el glosario del proyecto (main.js) ya
  // había elegido para los resultados del algoritmo.
  // Sin «N de M»: el motor devuelve UNA opción en los casos reales (medido) y
  // la UI no navega entre variaciones — un contador prometería lo que no hay.

  // Modelo de "plan único": sin dots ni navegación entre variaciones.
  // Si existen escenarios custom (forceInclude), `cachedResult.currentIdx` puede
  // apuntar a uno; rendereamos ese. La navegación entre múltiples scenarios la
  // sacamos junto con la Phase 3 del motor.
  // Con el Plan desactualizado el CTA no confirma: comprometería un resultado
  // calculado con insumos que el usuario ya cambió (p. ej. quitó un interés y la
  // obra entraría igual a Mi Plan). El camino queda uno solo: recalcular.
  const saveBtnHtml=`<button class="ag-save-btn" data-action="saveCurrentScenario"${_stale?' disabled':''}>${ICONS.calendar} ${t('plan_usar_plan')}</button>`;
  // Summary como filas-header (patrón Intereses): icono + label + count-badge.
  // El conteo de films y el estado de prioridades viven en badges, no en prosa.
  // "X no incluidas" se omite — ya vive en el header de la sección No Incluidas.
  // La banda «Opción N» murió (Juan, 18 ago): un badge junto a un sustantivo
  // CONTABLE se lee como su índice — «Opción 5» parecía la quinta opción cuando
  // el 5 eran las obras del plan. Ya pasamos por «Plan Óptimo» y volvimos: el
  // problema no era la palabra, era el badge. En su lugar, la misma línea de
  // dato que la pantalla usa antes de calcular: «6 obras · 2 días» — sin badge,
  // sin sustantivo enumerable, y el usuario ya sabe qué está mirando porque
  // acaba de pulsar Calcular. El nombre del objeto sigue distinguiéndose de
  // «Mi Plan» por el CTA que lo confirma («Usar este Plan»).
  const _nDias=new Set((sc.schedule||[]).map(s=>s.day)).size;
  // Auditoría 18 ago (Juan): insumo y resultado eran la MISMA línea gris con la
  // misma fórmula, separadas solo por el botón — el desenlace del cálculo pesaba
  // menos que la advertencia de arriba. El resultado sube a blanco; el matiz se
  // queda en el canon gris (.dato-linea reusada, no una variante nueva).
  // «N sin cupo» dice el salto 7→3 en el momento en que aparece: el número sale
  // del MISMO _excVivas que alimenta el badge de «No incluidas», no de otro
  // conteo. Las obras que el festival ya se llevó no cuentan — nunca compitieron.
  const _excVivas=sc.excluded.filter(_t=>FILMS.some(fi=>fi.title===_t&&!screeningPassed(fi)));
  let _htmlNoIncl='',_htmlCiudad='',_nFuera=0;
  // ── No incluidas — lista con razón + botón Incluir ──────────────────
  // «No incluida» describe a la que COMPITIÓ y perdió. Una obra cuyas funciones
  // ya pasaron nunca fue candidata —el festival se la llevó, no el motor— y
  // llamarla así es un reproche sin sujeto. Medido con el auditor de fin de
  // festival (FINCA, 17 AGO 21:00): 9 excluidas, 7 ya pasadas y solo 2 reales,
  // y las 7 salían PRIMERO, enterrando las dos decisiones de la noche detrás de
  // una pantalla de lápidas. Su lugar es el Diario y el Modo Recuerdo, y en
  // Intereses ya aparecen con «Ya pasó»: repetirlas en Planear es ruido en la
  // pantalla donde el usuario decide el futuro (decisión de Juan, 17 ago).
  // plannable-ok: acá NO se usa el dueño (plannableScreens) a propósito — solo
  // interesa si el festival ya se las llevó, no si tu filtro de ciudad o tu
  // franja vetada las descartan; esas SÍ se siguen mostrando con su razón.
  // _excVivas se calcula ARRIBA, junto al resumen: la línea de resultado dice
  // «N sin cupo» y ese N tiene que ser el MISMO que el badge de esta sección.
  // Un segundo filtro acá sería un camino duplicado esperando divergir.
  if(_excVivas.length){
    const _excItems=_excVivas.map(excTitle=>{
      // El motivo sale del MISMO lugar que la razón que se muestra (abajo), no
      // de un segundo cálculo: es lo que decide en qué sección cae la fila.
      let _kind='otro', _ciudadFn='', _ciudadPlan='';
      const{displayTitle:dt}=parseProgramTitle(excTitle);
      const f=FILMS.find(fi=>fi.title===excTitle);
      const safeT=excTitle.replace(/"/g,'&quot;').replace(/'/g,"&#39;");
      const posterHtml=_posterThumb(f,'int-item-poster');
      // _cancelled entra al filtro (30 ago 2026): esta lista ofrecía como
      // alternativa obras con TODAS sus funciones caídas — 10 en FICDEH, entre
      // ellas «Si La Escombrera hablara» (3 de 3), de una ciudad del sismo. Y con
      // la ciudad puesta en otra, el banner del sismo no se muestra: no había
      // ninguna pista. No se ocultan —el usuario merece saber que la obra existe—
      // pero la fila lo DICE, con la misma marca que lleva en el Programa.
      // Detectar razón usando screensConflict contra el schedule activo
      // plannable-ok: acá el catálogo completo es OBLIGATORIO — hay que ver la
      // función de la otra ciudad para poder decir por qué quedó fuera. Con el
      // dueño (que ya la filtró) diríamos «sin funciones», que es falso.
      const screens=FILMS.filter(fi=>fi.title===excTitle&&!screeningPassed(fi)&&!isScreeningBlocked(fi));
      const _excCanc=screens.length>0&&screens.every(fi=>fi._cancelled);
      // Una función CANCELADA nunca compitió: no explica por qué la obra quedó
      // fuera, y menos puede ofrecerse como la función a la que ir. Auditoría
      // B-1 (2 sep 2026): «Honorablé» tiene una función cancelada por el sismo
      // (SÁB 15 · Cali) y una viva (MIÉ 19 · Barranquilla); el bucle tomaba la
      // primera que chocaba con el Plan —la de Cali, por ser el mismo día que
      // una obra de Bogotá— y la fila decía «SÁB 15 17:00 · Cali», en ámbar y
      // sin marca. Las candidatas son las VIVAS; solo si no queda ninguna se
      // mira el resto, y esa fila ya lleva CANCELADA (_excCanc).
      const _vivas=screens.filter(fi=>!fi._cancelled);
      const _cand=_vivas.length?_vivas:screens;
      // Distinguir «ya pasó» de «nunca tuvo función»: screens ya filtró las
      // pasadas, así que la lista vacía no dice por sí sola cuál de las dos es.
      let _qaOnlySlot=null;
      // La función PROPIA con su fecha y hora, en el sitio de siempre (Juan,
      // 18 ago): la fila del póster ya la lleva, así que la razón de abajo no
      // la repite. Antes la única hora visible era la de la función AJENA con
      // la que choca — el usuario leía una cuenta sin saber a qué hora era ESTA.
      let _cuando='';
      const _tuvoAlguna=FILMS.some(fi=>fi.title===excTitle);
      const _yaPaso=_tuvoAlguna?'ya_paso':'empty_sin_funciones';
      let reason='',canInclude=false;
      if(!screens.length){
        reason=`<div class="excl-reason">${t(_yaPaso)}</div>`;
      } else if(_cand.every(fi=>fi.by_invitation)){
        // El motor no propone una función con invitación (screeningPlannable): esa es
        // la razón, no un choque. Quien está invitado la agenda desde la ficha.
        reason=`<div class="excl-reason">${t('aviso_invitacion')}</div>`;
        _cuando=`${dayLabel(_cand[0].day)||_cand[0].day||''}${_cand[0].time?' '+_cand[0].time:''}`;
      } else {
        // Buscar conflicto con el schedule actual
        let conflictWith=null,conflictWhen=null;
        let conflictReason=null,conflictPair=null;
        for(const s of _cand){
          for(const c of sc.schedule){
            const _r=screensConflictReason(s,c);
            if(_r){
              const{displayTitle:ct}=parseProgramTitle(c._title||'');
              conflictWith=ct;
              conflictReason=_r;
              conflictPair={s,c};
              _cuando=`${dayLabel(s.day)||s.day||''}${s.time?' '+s.time:''}`;
              const _ds=dayLabel(c.day)||c.day||'';
              // 'solape' lleva día+hora; las frases con cuenta ya dicen las
              // horas → solo el día, para no repetir.
              conflictWhen=_r.kind==='solape'?(c.day===s.day?'':_ds+' ')+(c.time||''):_ds;  // el día ya está arriba: solo si es otro
              break;
            }
          }
          if(conflictWith) break;
        }
        if(conflictWith){
          // Convención: 🕐 solape (dato → afirmamos) · 🗺️ viaje (estimación → sugerimos
          // y mostramos los minutos, que el usuario juzgue). Antes ambos decían "Choca
          // con X" — mismo mensaje para dos problemas distintos, y no decía ninguno.
          const _k=conflictReason?conflictReason.kind:'solape';
          _kind=_k;
          if(_k==='ciudad'){ _ciudadFn=conflictReason.cityFrom||''; _ciudadPlan=conflictReason.city||''; }
          // 'ciudad' (multiciudad): pin, dice la CIUDAD y NO da minutos — nuestra
          // estimación de traslado usa velocidad urbana y a escala intermunicipal
          // se equivoca 3× (Bogotá→Ibagué: dice 13 h, son ~4). Decimos el dato
          // (la ciudad) y que el usuario juzgue.
          const _ico=_k==='ciudad'?ICONS.pin:_k==='viaje'?ICONS.route:ICONS.clock;
          // 'ciudad': el sujeto es TU PLAN, no la película — «Es en Medellín»
          // nombraba la ciudad del plan como si fuera la de la obra y le hizo
          // descartar al agente obras que sí estaban en su ciudad (QA 15 ago).
          // 'viaje'/'ajustado': la cuenta completa (conflictAccount, dueño
          // único) en vez de «muy justo» — donde estimamos, sugerimos.
          const _msg=_k==='ciudad'
            ? t('conflict_ciudad_plan',{cityPlan:conflictReason.city,time:conflictPair.c.time||'',cityFn:conflictReason.cityFrom,timeFn:conflictPair.s.time||''})
            : _k==='solape'
            ? t('conflict_solapa',{title:escXML(tituloFrase(conflictWith)).replace(/ (\d+)$/,'\u00a0$1')})
            : conflictAccount(conflictPair.s,conflictPair.c,conflictReason);
          // La cola con el día ajeno muere: el día propio ya vive arriba, en la
          // línea de la función. 'solape' conserva la hora del choque DENTRO de
          // su frase («Se solapa con Yintah · MAR 18 18:30» → esa hora es de
          // Yintah y es el dato que explica el solape).
          const _cola=_k==='solape'&&conflictWhen?'&nbsp;· '+conflictWhen:'';
          reason=`<div class="excl-reason conflict">${_ico}<span>${_msg}${_cola}</span></div>`;
          // 'ciudad' NO ofrece «+ Incluir»: el plan por ciudad (#594) prohíbe
          // exactamente eso, así que el botón prometía algo que el motor iba a
          // rechazar. La fila igual explica el motivo — informar sí, ofrecer no.
          canInclude=_k!=='ciudad';
          // Choque SOLO por el Q&A: no hay nada que reemplazar —las dos caben si
          // salís al final de la película—, así que el botón AGREGA en vez de
          // abrir el modal de sustituir. Va marcada `_squeezed`, el mecanismo que
          // ya existe para «violación DELIBERADA que el usuario aceptó»
          // (verifyPlan la respeta). El planificador automático sigue siendo
          // conservador: no arma tu plan alrededor de una charla estimada.
          if(conflictReason.qaOnly){ _qaOnlySlot=conflictPair.s; }
        } else if(_cand.length){
          // Sin choque de reloj con nadie. ¿Quedó fuera por la CIUDAD del Plan?
          // Se le pregunta al dueño (screeningPlannable): una función viva, no
          // pasada y no bloqueada que igual NO es planificable solo puede serlo
          // por PLAN_CITY_VENUES — el motor no cruza ciudades (#594). Antes esta
          // rama decía «Choca con otras obras de tu Plan», que era falso: la de
          // Barranquilla cae el MIÉ 19, un día libre. La fila va a «En otra
          // ciudad», que es la verdad, y sin botón, que es la regla de ahí.
          const _fc=_cand.find(x=>!screeningPlannable(x));
          const _cityFn=_fc?venueCity(_fc.venue):'';
          const _cityPlan=(sc.schedule[0]&&venueCity(sc.schedule[0].venue))||'';
          if(_fc&&_cityFn&&_cityPlan&&_cityFn!==_cityPlan){
            _kind='ciudad'; _ciudadFn=_cityFn; _ciudadPlan=_cityPlan;
            _cuando=`${dayLabel(_fc.day)||_fc.day||''}${_fc.time?' '+_fc.time:''}`;
          } else {
            // Un taller se toma entero: con una sesión en un horario bloqueado no entra.
            const _tallerBloq=_cand[0].is_recurring&&FILMS.some(fi=>fi.title===excTitle&&!fi._cancelled&&isScreeningBlocked(fi)); // plannable-ok: busca justo la bloqueada
            reason=`<div class="excl-reason">${t(_tallerBloq?'plan_choca_dispo':'plan_choca')}</div>`;
          }
        } else {
          reason=`<div class="excl-reason">${t(_yaPaso)}</div>`;
        }
      }
      // La disponibilidad no es «ya pasó» (#1060): `screens` descarta las
      // funciones que caen en un bloque de «¿Cuándo NO podés ir?», y una obra
      // con todas sus funciones vivas bloqueadas llegaba a la rama de arriba y
      // decía «Ya pasó» — Fjord en BIFF, con funciones el 12 y el 14. Sin botón:
      // «Agendar» busca entre las funciones planificables y estas no lo son; el
      // camino es editar la disponibilidad, que está arriba en la misma pantalla.
      // plannable-ok: se buscan justo las que el dueño descarta por disponibilidad.
      const _bloq=!screens.length?FILMS.filter(fi=>fi.title===excTitle&&!screeningPassed(fi)&&isScreeningBlocked(fi)):[];
      if(_bloq.length){
        reason=`<div class="excl-reason">${t('plan_choca_dispo')}</div>`;
        _cuando=`${dayLabel(_bloq[0].day)||_bloq[0].day||''}${_bloq[0].time?' '+_bloq[0].time:''}`;
      }
      const includeBtn=canInclude
        ?(_qaOnlySlot
          ?`<button class="excl-include-btn" data-action="includeAnyway" data-title="${safeT}" data-day="${_qaOnlySlot.day}" data-time="${_qaOnlySlot.time}" data-stop="1">${t('plan_agendar')}</button>`
          :`<button class="excl-include-btn" data-action="forceInclude" data-title="${safeT}" data-stop="1">${t('plan_agendar')}</button>`)
        :'';
      const opacity=!screens.length&&!_bloq.length?'opacity:.45;':'';
      // En «En otra ciudad» la razón se dice UNA vez, en el encabezado de la
      // sección: repetirla en cada fila era la misma frase cuatro veces, con una
      // hora que además era de OTRA función. Acá la fila solo aporta su ciudad.
      const _esCiudad=_kind==='ciudad';
      const _when=_esCiudad
        ?(_cuando?`${_cuando} · ${_ciudadFn}`:_ciudadFn)
        :_cuando;
      return{k:_kind,ciudad:_ciudadPlan,prio:prioritized.has(excTitle)?1:0,html:`<div class="int-item js-open-pel" style="${opacity}" data-title="${escXML(f.title)}">
        ${posterHtml}
        <div class="int-item-info">
          <div class="int-item-title"><span class="int-item-name">${tituloHTML(dt)}</span>${prioritized.has(excTitle)?` <span class="txt-amber60-xs">${ICONS.bookmarkFill}</span>`:''}${_excCanc?`<span class="notice-badge">${t('notice_cancelada')}</span>`:''}</div>
          ${_when?`<div class="int-item-when">${_when.replace(/ (\d\d:\d\d)/,' · <span class="int-item-hora">$1</span>')}</div>`:''}
          ${_esCiudad?'':reason}
          <div class="int-item-sec">${seccionFila(f)}</div>
        </div>
        ${includeBtn}
      </div>`};
    });
    const _ciudad=_excItems.filter(i=>i.k==='ciudad');
    // Las prioridades que quedaron fuera van PRIMERO (#1060): son lo que el
    // usuario dijo que no se quería perder, y no pueden quedar enterradas.
    const _compiten=_excItems.filter(i=>i.k!=='ciudad').sort((a,b)=>b.prio-a.prio);
    _nFuera=_compiten.length;
    if(_compiten.length) _htmlNoIncl=`<div class="ag-excl-block">
      <div class="sec-hdr sm">
        ${ICONS.x} <span>${t('plan_no_incluidas')}</span>
        <span class="count-badge cb-neutral">${_compiten.length}</span>
      </div>
      ${_compiten.map(i=>i.html).join('')}
    </div>`;
    // Replegada por defecto (Juan, 18 ago): acá no hay NADA que hacer —el motor
    // no cruza ciudades (#594), así que ni siquiera hay botón— y una sección sin
    // acciones no puede costar medio viewport en la pantalla donde se decide.
    // <details> nativo: sin estado propio que sincronizar ni acción que registrar.
    if(_ciudad.length){
      const _cp=_ciudad.find(i=>i.ciudad)?.ciudad||'';
      _htmlCiudad=`<details class="ag-excl-city">
        <summary class="sec-hdr sm">
          ${ICONS.pin} <span>${t('plan_otra_ciudad')}</span>
          <span class="count-badge cb-neutral">${_ciudad.length}</span>
          <span class="excl-city-chev">${ICONS.chevronR}</span>
        </summary>
        ${_cp?`<div class="dato-linea excl-city-sub">${t('plan_otra_ciudad_sub',{city:_cp})}</div>`:''}
        ${_ciudad.map(i=>i.html).join('')}
      </details>`;
    }
  }

  // «sin cupo» murió (auditoría de traducción, 18 ago): en un festival «cupo»
  // es AFORO, y la línea le atribuía al mundo real —entradas agotadas— una
  // consecuencia que produjo nuestro algoritmo. «Quedó fuera» dice lo que pasó
  // sin inventar una causa. El inglés ya estaba bien («didn't fit»).
  // El titular cuenta solo las que COMPITIERON (Juan, 18 ago): el planificador
  // no cruza ciudades (#594), así que una obra de otra ciudad nunca fue
  // candidata — contarla como costo del Plan inflaba el número al doble. Mismo
  // argumento que ya sacó del conteo a las que el festival se llevó.
  // El titular NOMBRA la ciudad cuando el filtro la restringe (auditoría 4 sep
  // 2026). El planificador no cruza ciudades, y el comentario de arriba ya lo
  // usaba para no inflar «quedaron fuera» — o sea que la ciudad era un insumo del
  // resultado que el resultado no decía. Medido en FICDEH con la MISMA lista de
  // intereses y el mismo reloj, cambiando solo el filtro: «7 obras · 4 días»
  // (Bogotá), «7 obras · 2 días» (Ibagué) y «7 obras · 5 días» (todas). Tres
  // planes sin nada en común y el mismo titular. La barra de Lugar vive en
  // Programa, así que en Planear no hay dónde leerlo.
  // Una SOLA línea gris con la cola del titular: la ciudad y las que quedaron
  // fuera. Iban en dos `.dato-linea` y T93 —que busca «cuántas quedaron fuera»
  // como la primera línea gris del resultado— encontraba la ciudad y no veía
  // ningún número. Juntas también se leen mejor: son la misma aclaración.
  const _selCiudad=keepCityOnly(typeof activeVenue!=='undefined'?activeVenue:'all');
  const _cola=[
    _selCiudad==='all'?'':t('res_en_ciudad',{c:_selCiudad.slice(5)}),
    _nFuera?(_nFuera===1?t('res_fuera_1'):t('res_fuera',{n:_nFuera})):'',
  ].filter(Boolean).join(' · ');
  const _fuera=_cola?`<span class="dato-linea">${_cola[0].toUpperCase()+_cola.slice(1)}</span>`:'';
  // Cuántas prioridades entraron (#1060): «· 3 prioridades» o «· 2 de 3
  // prioridades». Las vistas no cuentan: el planificador tampoco las busca.
  const _vistas=yaVistas(), _prioVivas=[...prioritized].filter(x=>!_vistas.has(x)&&FILMS.some(fi=>fi.title===x&&!screeningPassed(fi)));
  const _prioDentro=_prioVivas.filter(x=>sc.schedule.some(s=>s._title===x)).length;
  const _prioTxt=!_prioVivas.length?''
    :_prioDentro===_prioVivas.length
      ?t(_prioDentro===1?'res_prio_1':'res_prio',{n:_prioDentro})
      :t('res_prio_de',{n:_prioDentro,tot:_prioVivas.length});
  let html=`${_staleBanner}<div class="ag-summary ag-summary-res">
    <div class="dato-resultado"><div class="res-titular">${datosFila([hayEvento(sc.schedule,FILMS)
      ?`${ok} ${ok!==1?t('misc_actividades'):t('misc_actividad')}`
      :t(ok===1?'pre_obra':'pre_obras',{n:ok}), _nDias===1?t('res_dia'):t('res_dias',{n:_nDias}), _prioTxt])}</div>${_stale?'':`<button class="av-calc-btn recalc" data-action="runCalc">${t('av_recalcular')}</button>`}${_fuera}</div>
    ${sc.incompatiblePriorities?(()=>{
      const pairs=sc.conflictingPriorityPairs||[];
      const pairMsg=pairs.length
        ?pairs.map(([a,b])=>{const{displayTitle:da}=parseProgramTitle(a);const{displayTitle:db}=parseProgramTitle(b);return`<span class="txt-white60">${da}</span> ${t('misc_y')} <span class="txt-white60">${db}</span>`;}).join(', ')
        :t('plan_incompat_generico');
      return`<div class="meta-banner" style="margin-top:var(--sp-2)"><div class="meta-banner-dot"></div><div class="meta-banner-text">${pairMsg} ${t('plan_solapan')} ${t('plan_incompat_cta')}</div></div>`;
    })():''}
  </div>
`;

  // ── Film list by day ──
  // Day landmark: nombre completo lang-aware + badge con cantidad de films.
  // Mismo patrón que Mi Plan (.mplan-list-hdr): nombre del día + count-badge
  // cb-neutral. Sin total de horas — info no relevante y potencialmente abrumadora.
  const byDay={};
  sc.schedule.forEach(s=>{if(!byDay[s.day])byDay[s.day]=[];byDay[s.day].push(s);});
  let _firstDay=true;
  DAY_KEYS.forEach(day=>{
    const films=byDay[day];if(!films||!films.length) return;
    // dayLabelLong = formateador ÚNICO del nombre largo de día (mismo de Mi Plan);
    // antes esto reimplementaba el mismo array + new Date inline.
    // El divisor (border-top) separa días: el primero no lo lleva.
    // Anatomía del separador de HORAS de Programa (.plist-time-hdr): banda a
    // sangre, ámbar, mayúsculas con tracking — el día ancla la lista igual que
    // «18:30» ancla las funciones. Muere el «Día N» en blanco (Juan, 18 ago).
    html+=`<div class="ag-day-band${_firstDay?' first':''}"><span>${dayLabelLong(day).toUpperCase()}</span><span class="count-badge cb-neutral">${films.length}</span></div>`;
    _firstDay=false;
    films.forEach((s,i)=>{
      if(i>0){const warn=travelWarn(films[i-1],s);if(warn) html+=`<div class="mplan-warn-row">${warn}</div>`;}
      html+=mkAgendaRow(s,'scenario');
    });
  });

  // Las dos secciones de excluidas se ARMAN arriba (necesitan el conteo para
  // el resumen) y se emiten acá, en su lugar de siempre.
  html+=_htmlNoIncl+_htmlCiudad;

  // ── CTA al pie — patrón UX formulario largo ──
  html+=`<div class="mt-4 ag-summary">
    ${saveBtnHtml}
  </div>`;
  return html;
}

export function mkAgendaRow(s, mode='saved'){
  const title=s._title||'';
  const{displayTitle,progSuffix}=parseProgramTitle(title);
  const f=FILMS.find(fi=>fi.title===title);
  const _phInner=_posterThumb(f,'lb-poster');
  const _ph=`<div class="js-open-pel" data-title="${escXML(title)}" style="flex-shrink:0;cursor:pointer">${_phInner}</div>`;
  const vc2=vcfg(s.venue),sl=sala(s);
  const safeT=(s._title||'').replace(/"/g,'&quot;');
  const isDone=watched.has(title);
  // altBadge ("X alt.") eliminado del template — rediseño visual: las
  // alternativas son un affordance de interacción (PR de editabilidad),
  // no info pasiva en la venue line.
  const filmKey=(s._title||'')+(s.day||'')+(s.time||'');
  const isExpanded=_expandedFilm===filmKey;
  // altsHtml: panel de alternativas (mismo render para ambos modos).
  // En Planear (scenario) confirma vía el mismo confirmReplace que en Mi Plan.
  const altsHtml=isExpanded?renderFilmAlternatives(state,title,s.day,s.time):'';
  // Programa expandible (cortos con film_list): se renderiza en ambos modos
  // (saved Y scenario). El handler toggleMplanProg opera por DOM sibling
  // (.saved-item → .mplan-prog-list) y no depende del contexto Mi Plan.
  const _progBtn=(()=>{const _mf=f;if(!_mf||!_mf.is_cortos||!_mf.film_list||!_mf.film_list.length)return'';return`<button class="row-xs mplan-prog-toggle" data-action="toggleMplanProg">${t('label_programa')} ${ICONS.chevronD}</button>`;})();
  const _progList=(()=>{const _mf=f;if(!_mf||!_mf.is_cortos||!_mf.film_list||!_mf.film_list.length)return'';return`<div class="mplan-prog-list">${_mf.film_list.map(item=>_mkCortoItemHtml(item,{section:_mf.section||''})).join('')}</div>`;})();
  // Layout: en Planear (scenario) la hora vive ARRIBA del título dentro de .saved-info
  // (jerarquía vertical: hora → título → venue). En Mi Plan (saved) la hora sigue como
  // columna lateral (layout familiar para usuarios del plan guardado).
  // La prioridad se ve en el plan (#1060): la misma marca que ya llevan la fila
  // y el bloque de Mi Plan, junto a la hora. Faltaba solo acá, en Planear.
  const _prioMark=prioritized.has(title)?` <span class="txt-amber60-xs">${ICONS.bookmarkFill}</span>`:'';
  const _timeHTML=`<div class="saved-time">${s.time}${mode==='scenario'?_hasta(s):''}${_prioMark}</div>`;
  // Affordances de la fila de Planear: Cambiar (switch) + el CORAZÓN.
  // El corazón y no una ✕ (revisión de UX Writer, 16 ago 2026): este control
  // saca de Intereses, prioridades y vistas —no del plan—, y con la ✕ era
  // idéntico al de Mi Plan, que solo saca del plan. Dos mutaciones muy
  // distintas con el mismo icono, y la destructiva era la que menos avisaba.
  // Ahora el gesto es el mismo de Programa y la ficha: corazón lleno = está en
  // tus Intereses, tocá para sacarlo. La ✕ queda reservada para «sale de esta
  // lista». Solo si el festival no terminó.
  const _scenarioActions=mode==='scenario'&&!festivalEnded()
    ?`<div class="col-end">
        <button class="icon-btn-circle ag-fi-btn" data-action="toggleFilmAlternatives" data-key="${filmKey}" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-stop="1" title="${t('misc_cambiar')}">${ICONS.switch}</button>
        <button class="icon-btn-circle ag-fi-btn wl" data-action="removeFilmFromScenario" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-stop="1" title="${t('plan_quitar_intereses')}">${ICONS.heartFill}</button>
      </div>`
    :'';
  return`<div class="saved-item${isDone?' done':''}">
    ${_ph}
    ${mode==='saved'?_timeHTML:''}
    <div class="saved-info">
      ${mode==='scenario'?_timeHTML:''}
      <div class="saved-title">${tituloHTML(displayTitle)}</div>${progSuffix?`<div class="film-sub-label">${progSuffix}</div>`:''}
      <div class="saved-venue">${datosFila([vc2.short,sl,ciudadAparte(s.venue)&&`<span class="plist-city">${ciudadAparte(s.venue)}</span>`])}</div>
      ${_sesionDeBloque(s)}
      ${_progBtn}
    </div>
    ${mode==='saved'?`<button class="row-xs saved-check${isDone?' done':''}" data-title="${safeT}" data-day="${s.day||''}" data-time="${s.time||''}" data-venue="${(s.venue||'').replace(/"/g,'&quot;')}" data-dur="${s.duration||''}" data-action="${isDone?'toggleWatched':'markWatchedFromPlan'}">${ICONS.check+' '+t('cta_vista')}</button>`:''}
    ${_scenarioActions}
  </div>${_progList}${altsHtml?`<div class="film-alts">${altsHtml}</div>`:''}`;
}

// «hasta 18:18» junto a la hora, como en Mi Plan: la duración nunca queda suelta en un renglón.
const _hasta=f=>f.info||!f.duration?'':`<span class="hora-fin">${t('plan_hasta',{h:(durEstimada(f.duration)?'~':'')+mplanEndStr(f.time,blockDuration(f))})}</span>`;

export function updateCardState(title){
  const inWL=watchlist.has(title),inW=watched.has(title),inPrio=prioritized.has(title);
  // .card (legacy) + .poster-card (grid) + .poster-wl-dot (grid heart button)
  document.querySelectorAll(`.poster-wl-dot`).forEach(btn=>{
    if(btn.closest('[data-title="'+CSS.escape(title)+'"]')){
      btn.innerHTML=inWL?ICONS.heartFill:ICONS.heart;
      btn.classList.toggle('wl-on',inWL);
    }
  });
  document.querySelectorAll(`.card[data-title="${CSS.escape(title)}"],.poster-card[data-title="${CSS.escape(title)}"]`).forEach(card=>{
    card.classList.toggle('in-wl',inWL&&!inW);
    card.classList.toggle('in-watched',inW&&!festivalEnded());
    const wlBtn=card.querySelector('.wl-btn');
    const wBtn=card.querySelector('.w-btn');
    const prioBtn=card.querySelector('.prio-btn');
    if(wlBtn){wlBtn.innerHTML=inWL?ICONS.heartFill:ICONS.heart;wlBtn.classList.toggle('wl-on',inWL);wlBtn.title=inWL?t('plan_quitar_intereses'):t('cta_anadir');}
    if(wBtn){wBtn.classList.toggle('w-on',inW);wBtn.title=inW?t('aria_marcar_pendiente'):t('aria_marcar_vista');}
    if(prioBtn){prioBtn.classList.toggle('prio-on',inPrio);prioBtn.title=inPrio?t('plan_quitar_prioridad'):t('cta_priorizar');}
  });
}

export function updateHorarioPrioBtn(title){
  const inPrio=prioritized.has(title);
  document.querySelectorAll('.horario-prio-btn[data-title="'+CSS.escape(title)+'"]').forEach(btn=>{
    btn.className='card-strip-btn horario-prio-btn'+(inPrio?' prio-on':'');
    btn.innerHTML=(inPrio?ICONS.bookmarkFill:ICONS.bookmark)+' '+t('lbl_prio_corto');
  });
}


export function getSuggestions(){
  if(!savedAgenda||!savedAgenda.schedule.length) return{};
  // Misma restricción de ciudad que el planificador (QA 15 ago: con filtro
  // Bogotá, las sugerencias ofrecían Casa Aparte y el Socorro — otras ciudades —
  // y «Día cubierto» se calculaba contra un universo que el usuario no pidió).
  const _citySel=keepCityOnly(activeVenue);
  const _cityOk=f=>_citySel==='all'||!f.venue||venueMatches(f.venue,_citySel);
  globalThis.PLAN_CITY_VENUES=planCityVenues(); // screeningPlannable (Recuperación) lee de acá
  // Lo que sigue en el Plan = lo que aún NO TERMINÓ, no lo que «ya no llegás».
  // screeningPassed es arranque+10 (misma trampa que #916): con Bedford Park en
  // curso (TIFF sáb 12, 14:30–16:31) a las 16:20 la función salía del Plan, su
  // franja quedaba libre y Sugerencias ofrecía Wavelengths 2 de las 16:15 —
  // «+ Agendar» sobre algo a lo que no se puede llegar. La que está en curso no
  // deja hueco ni se puede pisar; la que terminó sale como siempre.
  const _now=simNow();
  const _sigue=s=>{ if(!screeningPassed(s)) return true; const e=screeningEndDate(s); return !!e&&_now<e; };
  // Una caída tampoco: libera su hora, y la obra se vuelve a ofrecer en otra función.
  const saved=savedAgenda.schedule.filter(s=>!caida(s)&&_sigue(s));
  // OJO: NO early-return si saved quedó vacío. "Todo mi plan ya pasó" ≠ "no tengo
  // plan": en el último día de festival, con el plan de días anteriores ya cumplido,
  // el return {} dejaba CERO sugerencias (y el copy "plan cubierto" mintiendo)
  // mientras el Programa del día estaba lleno. Con saved vacío el resto del código
  // hace lo correcto: cada día futuro queda como slot "Día libre" completo y sin
  // conflictos → se sugiere todo lo que aún se puede ver.

  const savedTitles=new Set(saved.map(s=>s._title));
  const byDay={};

  // Excluir siempre: ya en agenda o ya vistas
  const hardExclude=new Set([...savedTitles,...yaVistas()]);
  // Para descubrimiento (Bloque 1): también excluir watchlist (ya las conoces)
  const seenDiscover=new Set([...hardExclude,...watchlist]);
  // Para recuperación (Bloque 2): solo excluir hardExclude
  const seenRecovery=new Set([...hardExclude]);

  // ── Slots reservados: todas las películas recientemente quitadas ──
  // Solo muestra "← Restaurar" si el slot original está libre (sin conflicto)
  // Si el slot está ocupado, la película cae a Bloque 2 para buscar slot alternativo
  const currentSaved=savedAgenda.schedule.filter(s=>!caida(s));
  lastRemovedSlots.forEach(rs=>{
    if(savedTitles.has(rs._title)||screeningPassed(rs)) return;
    if(!FILMS.some(f=>sameEntry(f,rs)&&!f._cancelled)) return; // cancelada, movida o retirada: esa función ya no está
    const slotFree=!currentSaved.some(s=>screensConflict(s,rs));
    if(!slotFree) return; // slot ocupado — cae a Bloque 2
    const day=rs.day;
    if(!byDay[day]) byDay[day]=[];
    byDay[day].push({...rs,_isRestored:true});
    hardExclude.add(rs._title);
    seenDiscover.add(rs._title);
    seenRecovery.add(rs._title);
  });

  DAY_KEYS.forEach(day=>{
    const dayItems=saved.filter(s=>s.day===day).sort((a,b)=>toMin(a.time)-toMin(b.time));

    // Calcular huecos del día
    const slots=[];
    if(dayItems.length===0){
      // Día completamente libre — la noche no se corta: una función de las 23:59 es de este día
      slots.push({start:0,end:Infinity});
    } else {
      // Antes de la primera
      if(toMin(dayItems[0].time)>60)
        slots.push({start:0,end:toMin(dayItems[0].time)-FESTIVAL_BUFFER});
      // Entre funciones — cualquier hueco positivo (el chequeo fStart/fEnd filtra lo imposible)
      for(let i=0;i<dayItems.length-1;i++){
        const a=dayItems[i],b=dayItems[i+1];
        const aEnd=toMin(a.time)+blockDuration(a)+FESTIVAL_BUFFER;
        const bStart=toMin(b.time)-FESTIVAL_BUFFER;
        if(bStart>aEnd)
          slots.push({start:aEnd,end:bStart});
      }
      // Después de la última — siempre se crea, sin tope: la función de medianoche termina a las 2:00
      // Bug fix: el if(lastEnd<22*60) cortaba noches con película tardía (ej: 20:00+90min=22:10 → sin slot)
      const last=dayItems[dayItems.length-1];
      const lastEnd=toMin(last.time)+blockDuration(last)+FESTIVAL_BUFFER;
      slots.push({start:lastEnd,end:Infinity});
    }

    // Bloque 1 — Descubrimiento: películas del festival que quepan en huecos
    // Usa screensConflict — mismo criterio que el algoritmo, incluye travel time entre venues
    if(slots.length){
      FILMS.forEach(f=>{
        if(!_cityOk(f)) return; // fuera de la ciudad filtrada: no se sugiere
        // Un taller multi-día NO se sugiere: se toma entero, y el botón de la
        // sugerencia añade UNA función (addSuggestion) — eso dejaría el bloque a
        // medias, que es justo lo que el invariante prohíbe. Además sugerir «meté
        // estas 9 horas en tu hueco» no es una sugerencia, es otro plan.
        // Su camino es el control de bloque de la ficha.
        if(f.is_recurring) return;
        if(f.info) return; // abierta: no se sugiere en un hueco, se lleva desde Interés
        if(seenDiscover.has(f.title)||f.day!==day||!screeningPlannable(f)) return;
        const fStart=toMin(f.time),fEnd=fStart+blockDuration(f);
        // Verificar que hay un slot de tiempo (check rápido)
        // gapCtx retirado (31 jul 2026): se calculaba un rótulo por slot ("Antes de
        // X…", en ES hardcodeado) que NINGÚN consumidor renderizaba. Payload muerto.
        const slot=slots.find(sl=>fStart>=sl.start&&fEnd<=sl.end&&fEnd-fStart>=20);
        if(!slot) return;
        // Verificar que no conflictúa con ningún item del plan activo (incluye travel time)
        const noConflict=!saved.some(s=>screensConflict(s,f));
        if(noConflict){
          seenDiscover.add(f.title);seenRecovery.add(f.title);
          if(!byDay[day]) byDay[day]=[];
          byDay[day].push({...f});
        }
      });
    }

    // Bloque 2 — Recuperación: watchlist no en agenda
    // Usa screensConflict (±10 min) — mismo criterio que el algoritmo de planificación
    // Solo aparece si genuinamente cabe sin conflicto en el plan actual
    [...watchlist].filter(wlTitle=>!seenRecovery.has(wlTitle)).forEach(wlTitle=>{
      // mismo motivo que arriba: el bloque no entra por sugerencia
      // screeningPlannable cubre ciudad+cancelada+pasada+bloqueada — la copia
      // local se saltaba _cancelled y Sugerencias podía ofrecer una función
      // que el festival canceló (lo cazó el guardián al perder su punto ciego).
      FILMS.filter(f=>f.title===wlTitle&&!f.is_recurring&&f.day===day&&screeningPlannable(f)).forEach(f=>{
        if(seenRecovery.has(f.title)) return;
        const noConflict=!saved.some(s=>screensConflict(s,f));
        if(noConflict){
          seenRecovery.add(f.title);seenDiscover.add(f.title);
          if(!byDay[day]) byDay[day]=[];
          byDay[day].push({...f,_isFromWL:true});
        }
      });
    });
  });
  // ── Ordenar cronológicamente dentro de cada día ──
  Object.keys(byDay).forEach(d=>{
    byDay[d].sort((a,b)=>{
      // 1. Restaurar siempre primero
      if(a._isRestored!==b._isRestored) return a._isRestored?-1:1;
      // 2. Watchlist antes que descubrimiento
      if(a._isFromWL!==b._isFromWL) return a._isFromWL?-1:1;
      // 3. Cronológico
      return toMin(a.time)-toMin(b.time);
    });
  });
  return byDay;
}


export function _fixStickyOffset(){
  asentarVacio();
  const tb=document.querySelector('.topbar');
  if(!tb) return;
  const isMobile=window.innerWidth<768;
  // Sin Math.ceil (15 sep 2026): redondear hacia ARRIBA dejaba la variable por
  // encima del borde real del chrome (medido: 261 contra 260.95) y ese lado es el
  // que se ve — una costura por donde asoma el contenido. Si hay que errar, que
  // sea hacia adentro: un encabezado medio píxel BAJO el chrome no se nota.
  const tbH=tb.getBoundingClientRect().height||(isMobile?80:86);
  const navH=44;
  const modeH=38;
  const r=document.documentElement.style;
  if(isMobile){
    // Mobile: topbar is the single sticky container (contains hdr-programa).
    // tbH now includes the full chrome height — use it for --sticky-top-lista.
    r.setProperty('--sticky-top-carta',tbH+'px'); // kept for desktop-compat
    r.setProperty('--sticky-top-lista',tbH+'px');
    r.setProperty('--sticky-top-chips',tbH+'px');
    // iOS non-scrollable page fix: cuando el contenido es corto (ej. Leviza "Hoy": 5 films),
    // la página no tiene scroll y iOS coloca position:fixed;bottom:0 de forma incorrecta.
    // Garantizar que #grid siempre sea al menos tan alto como el viewport restante (+ 1px).
    r.setProperty('--min-content-h',(window.innerHeight-tbH+1)+'px');
  } else {
    r.setProperty('--tb-no-nav',tbH+'px');
    r.setProperty('--tb-total',(tbH+navH)+'px');
    r.setProperty('--sticky-top-carta',(tbH+navH)+'px');
    r.setProperty('--sticky-top-modebar',(tbH+navH+modeH)+'px');
    const hdrH=document.getElementById('hdr-programa')?.offsetHeight||(tbH+navH);
    r.setProperty('--sticky-top-chips',hdrH+'px');
  }
}

// El bloque de la grilla dice cuántas obras NO le caben (auditoría B-3, 3 sep
// 2026). Un bloque compartido mide lo que dura la función y lista todas sus
// obras; cuando son más de las que entran, `overflow:hidden` las cortaba en
// silencio —y a la última, por la mitad—. Medido en FICDEH a 390px:
//   7 obras / 98 min → bloque de 61px: 3 enteras, 1 partida, 3 invisibles
//   4 obras / 60 min → bloque de 36px: 1 entera, 1 partida, 2 invisibles
// Se MIDE después de pintar, no se calcula con constantes que espejen el CSS:
// las que entran se quedan, las demás se retiran y la última visible termina en
// «+N» (el mismo contador que usan las tiras de pósters). Si no entra ni una,
// el «+N» va junto a la hora. La sede corre la misma suerte: si no cabe, no
// queda escondida debajo del borde.
const _nombreEn=s=>tituloPartes(parseProgramTitle(s._title||'').displayTitle);
function _fitMiPlanBlocks(view){
  view.querySelectorAll('.mplan-wk-block').forEach(b=>{
    if(!b.offsetParent) return;                       // columna no visible en este ancho
    // el borde útil se RECALCULA en cada consulta: el modo compacto cambia el
    // padding, así que un `lim` cacheado mentiría después de aplicarlo
    const entra=el=>el.getBoundingClientRect().bottom
      <=b.getBoundingClientRect().bottom-parseFloat(getComputedStyle(b).paddingBottom)+0.5;
    const titles=[...b.querySelectorAll('.mplan-wk-title')];
    // UNA sola obra: el bloque mide lo que dura, y por debajo de ~61 min no le
    // entra hora + una línea de título (auditoría del bloque corto, 3 sep 2026).
    // Censo a 390px: 148 bloques cortados en 14 de los 15 festivales, 21 de
    // ellos en Cinemancia, en curso. El umbral no es «obras cortas»: con un
    // título de dos líneas hacen falta 76 min, así que caían debates de una hora.
    // La altura mínima se midió y NO sirve: arregla el bloque de 16 min y falla
    // en los de 43 y 60 —ya son altos, lo que no entra es la segunda línea— y
    // para cubrirlos habría que fijar 51px, con lo que 16 min se dibujaría del
    // alto de 76. El bloque dejaría de decir cuánto dura.
    // Salida: hora y título comparten UNA línea, con elipsis. Solo donde hace
    // falta —un bloque alto conserva sus dos líneas y su sede— y en dos escalones,
    // porque el piso de 20px del bloque no admite el interlineado normal.
    // Orden en que se cede, midiendo cada vez: la sede, el subtítulo, el segundo renglón
    // del nombre y al final la línea única. El aviso de retraso no se sacrifica.
    const tarde=b.querySelector('.mplan-wk-late'), falta=()=>!entra(titles[0])||(tarde&&!entra(tarde));
    const sub=b.querySelector('.mplan-wk-sub');
    if(tarde&&!entra(tarde)) b.querySelector('.mplan-wk-venue')?.remove();
    if(sub&&(!entra(sub)||falta())) sub.remove();
    if(titles.length===1&&falta()){
      b.classList.add('mp-uno');
      if(falta()){
        b.classList.replace('mp-uno','mp-linea');
        if(!entra(titles[0])) b.classList.add('mp-linea-corta');
      }
    }
    if(titles.length>1){
      const fits=titles.filter(entra).length;
      if(fits<titles.length){
        const mas=`<span class="dw-strip-mas">+${titles.length-fits}</span>`;
        titles.slice(fits).forEach(t=>t.remove());
        if(fits){
          const last=titles[fits-1];
          last.classList.add('mp-mas');
          last.innerHTML=`<span class="mplan-wk-title-txt">${last.innerHTML}</span>${mas}`;
        } else {
          b.querySelector('.mplan-wk-time')?.insertAdjacentHTML('beforeend',mas);
        }
      }
    }
    const v=b.querySelector('.mplan-wk-venue');
    if(v&&!entra(v)) v.remove();
  });
}

export function _scrollMiPlanToNow(){
  // Festival aplazado: no hay «ahora» al que anclar — el plan se muestra desde
  // arriba, no centrado en una hora que no va a ocurrir.
  if(globalThis.FESTIVAL_POSTPONED) return;
  requestAnimationFrame(()=>{
    const outer = document.querySelector('.mplan-wk-outer');
    if(!outer) return;
    // Replicar constantes de renderMiPlanCalendar
    const PHDR = 44;
    const PPH  = window.innerWidth <= 600 ? 48 : 64;
    const todayStr = simTodayStr();
    const nowDayIdx = DAY_KEYS.findIndex(d => FESTIVAL_DATES[d] === todayStr);
    if(nowDayIdx < 0) return; // festival no en curso — no scrollear
    const _viva = savedAgenda && savedAgenda.schedule.find(s => !s.info && !caida(s) && screeningNow(s, nowMinDe(s)));
    const nowMin = _viva ? nowMinDe(_viva) : _festNowMin(); // la de anoche: al final de su día
    // Calcular SH igual que renderMiPlanCalendar (usamos plan completo como fallback)
    if(!savedAgenda || !savedAgenda.schedule.length) return;
    const allMins = savedAgenda.schedule.flatMap(s => {
      const st = toMin(s.time), en = st + blockDuration(s);
      return [st, en];
    });
    const SH = _horaInicial(Math.min(...allMins));
    const nowTop = PHDR + (nowMin - SH * 60) / 60 * PPH;
    const viewH  = outer.clientHeight;
    // Centrar la nowline en el viewport, con un margen superior de 20%
    const target = nowTop - viewH * 0.30;
    outer.scrollTo({ top: Math.max(0, target), behavior: 'smooth' });
  });
}

