// ── src/controller/festival.js ────────────────────────────────────────────────────
// p8 Step 7e — Lifecycle de splash/selector de festival + auto-resolve posters. POSTERS/CUSTOM_POSTERS vía bridge.

import { FESTIVAL_CONFIG, TMDB_API_BASE, TMDB_API_KEY, TMDB_POSTER_BASE, _DEFAULT_FEST_ID, _POSTER_CACHE_PFX, festivalLocationLabel } from '../config.js';
import { festivalEnded } from '../domain/time.js';
import { _renderFestivalSelectorHTML, _renderSplashRailHTML, _classifyFestival, endedBannerHTML, festivalShortName, festivalTagline, festivalSeasonYear, postponedBannerHTML } from '../view/components.js';

import { _langDates, setPosters } from '../view/helpers.js';
import { render } from '../view/programa.js';
import { state } from '../state/state.js';
import { idsDelRiel, textosSplash, verTodosHTML } from '../view/splash.js';

// _renderFestivalSelector — el chooser del sheet, con la MISMA estructura del splash
// (20 jul 2026): riel de afiches + bloque .splash-info de 4 líneas que se actualiza
// al desplazar. Aquí NO hay "Entrar": tocar una card carga directo (data-action del
// riel), así que el info es una PREVISUALIZACIÓN de lo centrado, no una selección.
export function _renderFestivalSelector(activeFestId){
  const container=document.getElementById('fs-festival-list');
  if(!container) return;
  // _renderSplashRailHTML devuelve SOLO las cards + el divisor (en el splash, el
  // contenedor .splash-rail es estático en el markup) → aquí hay que envolverlas
  // para heredar el mismo scroll/snap/gutters del riel de la entrada.
  container.innerHTML=`<div class="splash-rail" role="listbox">${_renderFestivalSelectorHTML(state, activeFestId)}</div>`;
  const rail=container.querySelector('.splash-rail');
  const info=document.getElementById('fs-info');
  // Centrar la card activa (misma razón que el splash: si el centro del scroll y la
  // marca .on divergen, el próximo gesto pisa lo que se está mostrando).
  _centrarRiel(rail);
  if(info) _fillFestInfo(activeFestId||rail?.querySelector('.splash-card')?.dataset.fest||null, info);
  // Scroll → actualizar el info con la card centrada. Mismo GATE DE GESTO del splash:
  // solo un arrastre real del usuario cuenta, para que el re-snap programático del
  // render no dispare un cambio de info sin interacción.
  if(rail && info && !rail.dataset.snapWired){
    rail.dataset.snapWired='1';
    let _tmo, _armed=false;
    const _arm=()=>{ _armed=true; };
    rail.addEventListener('pointerdown',_arm,{passive:true});
    rail.addEventListener('touchstart',_arm,{passive:true});
    rail.addEventListener('scroll',()=>{
      if(!_armed) return;
      clearTimeout(_tmo);
      _tmo=setTimeout(()=>{
        _armed=false;
        // El riel se REEMPLAZA entero al cambiar de festival (loadFestival →
        // _renderFestivalSelector), pero este handler quedó atado al nodo viejo y
        // su debounce de 90 ms dispara DESPUÉS. Su `.on` va a un nodo huérfano
        // —invisible— y su `info` apunta a #fs-info, que vive FUERA del contenedor
        // reemplazado y sigue vivo: escribía el festival centrado en el riel muerto
        // encima del que acababa de cargarse. La hoja quedaba con la marca en uno y
        // el texto en otro (V-B11). Un listener zombi no habla por la pantalla.
        if(!rail.isConnected) return;
        const best=_centeredCard(rail);
        if(!best || best.classList.contains('on')) return;
        // Mover la marca .on a la card centrada. NO es cosmético: el zoom+opacidad
        // del riel salen de `.splash-card:not(.on){transform:scale(.9);opacity:.5}`,
        // así que sin esto el sheet se sentía muerto al desplazar (solo cambiaba el
        // texto). Aquí .on significa "lo que estás mirando", igual que en el splash.
        rail.querySelectorAll('.splash-card').forEach(c=>{
          c.classList.remove('on'); c.setAttribute('aria-selected','false');
        });
        best.classList.add('on'); best.setAttribute('aria-selected','true');
        _fillFestInfo(best.dataset.fest, info);
      },90);
    },{passive:true});
  }
  // Año de temporada: ancla única en el header del sheet.
  const seasonEl=document.getElementById('fs-season');
  if(seasonEl){ const y=festivalSeasonYear(); seasonEl.textContent=y?String(y):''; }
}

// _fillFestInfo — puebla el bloque de info de UN chooser (4 líneas: nombre /
// tagline / CIUDAD / FECHAS · AÑO-si-pasado) desde el festId. El punto verde marca
// "en curso". Fuente única: FESTIVAL_CONFIG + festivalTagline.
// `scope` permite reusarlo en las DOS superficies (20 jul 2026): el splash y el
// sheet "cambiar festival" comparten las clases .splash-info-* — se busca por CLASE
// dentro del scope, no por id global, para que ambos bloques convivan en el DOM.
function _fillFestInfo(festId, scope){
  const root=scope||document;
  const cfg=festId&&FESTIVAL_CONFIG[festId];
  const nameEl=root.querySelector('.splash-info-name');
  const tagEl=root.querySelector('.splash-info-tag');
  const cityEl=root.querySelector('.splash-info-city');
  const datesEl=root.querySelector('.splash-info-dates');
  if(!cfg){ [nameEl,tagEl,cityEl,datesEl].forEach(el=>{if(el)el.textContent='';}); return; }
  const cls=_classifyFestival(cfg);
  if(nameEl) nameEl.textContent=festivalShortName(cfg);
  // El slot del tagline se mantiene SIEMPRE en flujo (aunque vacío) — su min-height
  // reserva una línea para que CIUDAD/FECHA no brinquen entre festivales. Se pasa el
  // idioma para los taglines localizados (Tribeca: ES descriptor / EN nombre original).
  if(tagEl) tagEl.textContent=festivalTagline(cfg, state.snapshot()._lang);
  if(cityEl){
    // CIUDAD, PAÍS — lo arma festivalLocationLabel (dueño único): resuelve el país
    // por ISO, lo localiza, y NO lo repite cuando la ciudad ya ES el país (los
    // festivales nacionales, como FICDEH, declaran «Colombia» en `city`).
    const _loc=festivalLocationLabel(cfg, state.snapshot()._lang);
    // Aplazado: punto ÁMBAR (el idioma de los avisos) donde iría el verde de «en
    // curso» — mismo slot, otra verdad.
    const _dot=cls==='ongoing'?'<span class="live-dot"></span>'
      :cls==='postponed'?'<span class="live-dot postponed-dot"></span>':'';
    cityEl.innerHTML=_dot+_loc.toUpperCase();
  }
  if(datesEl){
    // El año NO se repite en cada fecha: vive UNA vez como divisor de temporada en el
    // riel (festivalSeasonYear). La fecha solo muestra su año si DIFIERE de la temporada
    // (desambiguar un pasado de otro año). Misma regla que el título de fila del selector.
    const dates=_langDates(cfg);
    const _season=festivalSeasonYear();
    const _showYear=cfg.year && cfg.year!==_season;
    // Aplazado: `dates` ya viene del dueño («FECHAS POR ANUNCIAR») y NO se le
    // antepone el estado — la card del riel ya dice APLAZADO justo encima.
    // Regla de Juan (10 ago): no repetir lo que la superficie de al lado ya dijo.
    // El año también sobra: no hay año que prometer.
    datesEl.textContent=cls==='postponed'
      ? dates.toUpperCase()
      : (dates+(_showYear?' · '+cfg.year:'')).toUpperCase();
  }
}

// _fillSplashInfo — el info del SPLASH: nombre, frase en uno o dos renglones y UNA
// línea con lugar y fecha. Los renglones tienen alto fijo: nada brinca al deslizar.
// `suave` lo desvanece antes de cambiarlo, para que el texto siga al dedo.
let _tInfo;
function _fillSplashInfo(festId, suave){
  const info=document.getElementById('splash-info'), cfg=FESTIVAL_CONFIG[festId];
  if(!info||!cfg) return;
  clearTimeout(_tInfo);
  if(suave){ info.classList.add('cambia'); _tInfo=setTimeout(()=>_fillSplashInfo(festId),80); return; }
  const x=textosSplash(cfg, state.snapshot()._lang), cls=_classifyFestival(cfg);
  info.querySelector('.splash-info-name').textContent=x.nombre;
  info.querySelector('.splash-info-tag').innerHTML=x.frase;
  const linea=info.querySelector('.splash-info-linea');
  linea.textContent=x.linea;
  if(cls==='ongoing'||cls==='postponed') linea.insertAdjacentHTML('afterbegin',`<span class="live-dot${cls==='postponed'?' postponed-dot':''}"></span>`);
  info.querySelector('.sr-only').textContent=x.voz;
  info.classList.remove('cambia');
}

// _cardDeArranque — la elegida o, sin elección, lo que está pasando o lo próximo; si
// todo terminó, lo más reciente, que es lo último de los pasados.
const _cardDeArranque=rail=>rail.querySelector('.splash-card.on')||rail.querySelector('.splash-card:not(.past,.review)')
  ||[...rail.querySelectorAll('.splash-card:not(.review)')].pop();
function _centrarRiel(rail){
  const card=rail&&_cardDeArranque(rail);
  if(card) card.scrollIntoView({inline:'center',block:'nearest'});
}

// _centeredCard — la card más cercana al centro del riel. Ignora el divisor (no es
// card). FUENTE ÚNICA para las dos superficies con riel: el splash (donde centrar =
// elegir) y el sheet "cambiar festival" (donde centrar = previsualizar).
function _centeredCard(rail){
  const mid=rail.getBoundingClientRect().left+rail.clientWidth/2;
  let best=null,bd=Infinity;
  rail.querySelectorAll('.splash-card').forEach(c=>{
    const r=c.getBoundingClientRect();
    const d=Math.abs(r.left+r.width/2-mid);
    if(d<bd){bd=d;best=c;}
  });
  return best;
}

// _renderSplashRail — pinta el riel corto y deja SIEMPRE un festival elegido: el
// que se pide o, si no, el primero (Juan, 24 dic 2026: «Entrar» siempre encendido).
// Devuelve su id. Cablea (idempotente) la selección por scroll, GATEADA por gesto.
export function _renderSplashRail(activeFestId){
  const rail=document.getElementById('splash-rail');
  if(!rail) return null;
  rail.innerHTML=_renderSplashRailHTML(state, activeFestId, 'selectSplashFest', true, idsDelRiel(activeFestId));
  if(rail.querySelector('.splash-card.past')) rail.insertAdjacentHTML('afterbegin',verTodosHTML());
  _centrarRiel(rail);
  if(!rail.dataset.snapWired){
    rail.dataset.snapWired='1';
    // GATE DE GESTO: solo un ARRASTRE real elige por scroll. El re-snap del render,
    // el foco del teclado y el centrado de un toque también mueven el riel, y no
    // son una elección. Se elige MIENTRAS se desliza: el afiche del centro manda.
    for(const x of ['pointerdown','touchstart','wheel']) rail.addEventListener(x,()=>{ _gestoRiel=true; },{passive:true});
    rail.addEventListener('keydown',()=>{ _gestoRiel=false; });
    rail.addEventListener('scroll',()=>{
      if(!_gestoRiel) return;
      const q=_centeredCard(rail);
      if(q&&!q.classList.contains('on')) _marcarSplash(rail,q,true);
    },{passive:true});
  }
  return activeFestId||_cardDeArranque(rail)?.dataset.fest||null;
}
let _gestoRiel=false;
function _marcarSplash(rail,card,suave){
  rail.querySelectorAll('.splash-card').forEach(c=>{ const si=c===card; c.classList.toggle('on',si); c.setAttribute('aria-selected',String(si)); });
  _splashSelectedFestId=card.dataset.fest;
  _fillSplashInfo(card.dataset.fest,suave);
}

// selectSplashFest — el usuario (o la preselección) elige un festival. Marca la
// card, la centra en el riel, puebla el info y habilita "Entrar". CENTRAR vive
// aquí (única dueña de la selección): así todo caller —tap, preselección de boot,
// TEST BRIDGE, futuros deep-links— deja el centro del scroll alineado con la .on
// sin tener que recordarlo (si divergen, el próximo scroll pisaría la selección).
// name/meta se conservan en la firma (dispatcher data-action + TEST BRIDGE + tests)
// aunque el info se deriva del festId.
// renderPostponedBanner — banda APLAZADO en el header del Programa. DUEÑO ÚNICO:
// la llaman loadFestival (al entrar) y setLang (la banda es persistente y el cambio
// de idioma no pasa por loadFestival — sin esto la etiqueta quedaba horneada en el
// idioma de entrada; cazado en QA visual EN, 10 ago). Las palabras son del FESTIVAL:
// `note` verbatim del comunicado; `note_en` es traducción NUESTRA aprobada por Juan
// (10 ago: «es corto, emotivo, sencillo» — dejarla opaca al usuario EN pesa más que
// el escrúpulo de traducir). Sin note_en, el fallback es el ES intacto — nunca se
// traduce en runtime. Etiqueta y enlace pasan por t(). Sin botón de cerrar.
// renderFestBar — el chip del encabezado (nombre + fechas). DUEÑO ÚNICO.
// Vivía inline en loadFestival, así que solo se pintaba al CARGAR un festival y
// el cambio de idioma no lo tocaba: en inglés el selector decía «SEP 3–12»
// (dates_en) y el encabezado seguía en «3–12 SEP 2026», la misma fecha en dos
// órdenes a dos toques de distancia. Es la misma trampa que ya tenía resuelta su
// hermana renderPostponedBanner —persiste, no pasa por loadFestival— y por eso
// vive al lado y la llaman los mismos dos sitios.
export function renderFestBar(cfg){
  if(!cfg) return;
  const _fn=document.querySelector('.hdr-fest-name');
  const _fd=document.querySelector('.hdr-fest-dates');
  const _postponed=!!(cfg.status&&cfg.status.kind==='postponed');
  if(_fn) _fn.textContent=festivalShortName(cfg);
  // El año se une con la MISMA separación que usa el bloque del splash (' · ').
  // Solo en inglés: ahí las fechas terminan en número («SEP 3–12») y un espacio
  // dejaba «3–12 2026», dos cifras pegadas. En español la fecha termina en mes
  // («3–12 SEP 2026») y se lee bien — no se toca una superficie ya aprobada.
  const _sep=(state.snapshot()._lang==='en')?' · ':' ';
  if(_fd) _fd.textContent=' · '+_langDates(cfg)+(cfg.year&&!_postponed?_sep+cfg.year:'');
}

export function renderPostponedBanner(cfg){
  document.getElementById('fest-postponed-banner')?.remove();
  const _hdrP=document.getElementById('hdr-programa');
  // 'postponed' y 'moved': las dos pintan banda. Lo demás sigue atado SOLO a
  // 'postponed' — un festival trasladado está en curso y muestra sus fechas.
  if(!cfg||!cfg.status||!['postponed','moved'].includes(cfg.status.kind)||!_hdrP) return;
  _hdrP.insertAdjacentHTML('beforeend', postponedBannerHTML(cfg,{id:'fest-postponed-banner'}));
}

// renderEndedBanner — banda TERMINÓ en el header del Programa. DUEÑO ÚNICO, y
// hermana de renderPostponedBanner: la llaman los MISMOS dos sitios y por la misma
// razón (persiste, y el cambio de idioma no pasa por loadFestival).
// Un festival APLAZADO no dice «terminó»: su estado declarado le gana a la
// aritmética de fechas, igual que en _classifyFestival.
export function renderEndedBanner(cfg){
  document.getElementById('fest-ended-banner')?.remove();
  const _hdrP=document.getElementById('hdr-programa');
  if(!_hdrP||!cfg) return;
  // REDUNDANTE hoy, y dicho a propósito: `festivalEnded()` ya devuelve false para
  // un festival aplazado (medido con FICMA, cerrado el 17 AGO por calendario y
  // aplazado por estado: festivalEnded=false). Ninguna mutación mueve esta línea.
  // Se conserva porque son DOS dueños distintos —el estado declarado y la
  // aritmética de fechas— y el día que uno cambie, esta banda no debe ser la que
  // se entere tarde.
  if(cfg.status&&cfg.status.kind==='postponed') return;
  if(!festivalEnded()) return;
  _hdrP.insertAdjacentHTML('beforeend', endedBannerHTML(cfg,{id:'fest-ended-banner'}));
}

export function selectSplashFest(name,meta,festId,tocado){
  const id=_splashSelectedFestId=festId||_DEFAULT_FEST_ID;
  _gestoRiel=false;
  // ACOTADO al riel del splash: hay DOS rieles en el DOM (el otro es el del sheet
  // «cambiar festival», que se renderiza en el boot).
  const rail=document.getElementById('splash-rail'), busca=()=>rail?.querySelector('.splash-card[data-fest="'+id+'"]');
  let card=busca();
  // Elegido fuera del riel corto (memoria o vista por meses): se le hace lugar.
  if(rail&&!card&&FESTIVAL_CONFIG[id]?.group!=='test'){ _renderSplashRail(id); card=busca(); }
  if(card){
    _marcarSplash(rail,card,tocado);
    const quieto=matchMedia('(prefers-reduced-motion:reduce)').matches;
    rail.scrollTo({left:card.offsetLeft-rail.offsetLeft-(rail.clientWidth-card.offsetWidth)/2,behavior:tocado&&!quieto?'smooth':'instant'});
  } else _fillSplashInfo(id);
  const enterBtn=document.getElementById('splash-enter-btn');
  if(enterBtn) enterBtn.disabled=false;
}

export async function _autoResolveFestivalPosters(){
  if(!LB_SLUGS||!TMDB_API_KEY) return;
  const seen=new Set();
  const candidates=[];
  for(const f of FILMS){
    if(seen.has(f.title)) continue;
    if(f.type==='event'||f.is_cortos) continue;
    if(!LB_SLUGS[f.title]) continue;
    if(CUSTOM_POSTERS&&CUSTOM_POSTERS[f.title]) continue; // customPosters tienen prioridad
    seen.add(f.title);
    candidates.push(f);
  }
  if(!candidates.length) return;
  let updated=0;
  for(const film of candidates){
    const slug=LB_SLUGS[film.title];
    const cacheKey=_POSTER_CACHE_PFX+slug;
    let posterPath=null;
    try{posterPath=localStorage.getItem(cacheKey);}catch(e){}
    if(!posterPath){
      try{
        const q=encodeURIComponent(film.title_en||film.title);
        const yr=film.year?'&year='+film.year:'';
        const url=TMDB_API_BASE+'/search/movie?api_key='+TMDB_API_KEY+'&query='+q+yr+'&language=en-US';
        const resp=await fetch(url);
        if(!resp.ok) continue;
        const data=await resp.json();
        posterPath=data.results?.[0]?.poster_path||null;
        if(posterPath){try{localStorage.setItem(cacheKey,posterPath);}catch(e){}}
      }catch(e){continue;}
      await new Promise(r=>setTimeout(r,120)); // rate limit ~8 req/s
    }
    if(posterPath){
      const fullUrl=TMDB_POSTER_BASE+posterPath;
      if(POSTERS[film.title]!==fullUrl){POSTERS[film.title]=fullUrl;updated++;}
    }
  }
  if(updated>0){
    setPosters(POSTERS);
    requestAnimationFrame(()=>{try{render();}catch(e){console.warn('[render] rAF render failed',e);}});
  }
}
