// ── src/controller/overlays.js ────────────────────────────────────────────────
// p8 Step 7d-2 — Overlays del controller (leaf): seccion + search + lugar
// dropdowns; el motor de búsqueda vive en domain/busqueda.js. No llama a mutators/
// filters (7d-3); importa view + pipeline + sheets-controller. normTitle vía
// globalThis bridge. Roster/viewstate vía bridge.

import { FILM_CATEGORY_LABEL, FILM_CATEGORY_ORDER, SECTION_ORDER_LIST } from '../config.js';
import { ICONS, _secLabelFull, _secDosCol, parseProgramTitle, SEC_GRATIS, SEC_QA, SEC_FILTRO_EMOJI } from '../view/components.js';
import { _afiche, emptyState, vcfg, venueMatches, isCitySel, festivalCities, filterCity, SEDE_SEP, dayLabelLong, dayLabel, secMatches, sala, venueCity, isToday, abiertaLabel, tituloCortes } from '../view/helpers.js';
import { storage } from '../storage/storage.js';
import { _quitarVelo, _renderProgramaContent, lugarClose, lugarOutside, render } from '../view/programa.js';
import { t } from '../i18n/i18n.js';
import { buscar, crearIndice, gentilicios, limpia } from '../domain/busqueda.js';
import { isShortFilm, screeningPassed } from '../domain/film.js';
import { festivalEnded, simTodayStr } from '../domain/time.js';
import { _updateProgramaActiveFilter } from './pipeline.js';
import { countryToFlags, _genreEN } from './sheets-controller.js';
import { paisesEn } from '../domain/banderas.js';

// _dropRight — posición horizontal de un panel de filtro, ACOTADA al viewport.
// Bug (FICDEH, 6 ago 2026): el panel se anclaba al borde derecho de su botón sin
// tope, así que con el botón a media pantalla (Sección termina en x=274 de 375)
// y el panel en su ancho máximo de 300px, el borde izquierdo caía en -26px: se
// leía "odo el programa" sin la T y los emojis salían partidos. Le pasa a
// cualquier festival cuyo panel llegue al máximo — con secciones de nombre largo
// es sistemático. El clamp deja al menos MARGEN px de aire a la izquierda.
// El ancho llega MEDIDO, no supuesto (auditoría A-6, 3 sep 2026). Antes esta
// función espejaba el tope de `.filter-drop` (300px) y se posicionaba por el peor
// caso, así que un panel angosto se anclaba como si midiera 300 y uno ancho
// desperdiciaba lo que le sobraba: medido en Sección con TODO, el panel quedaba
// de 8 a 308 en un viewport de 390 —82px sin usar— y 4 de 15 secciones salían
// cortadas, una perdiendo el 45% del nombre. Con el ancho real, el panel angosto
// sigue pegado a su botón y el ancho usa la pantalla.
function _dropRight(btnRight, ancho){
  const MARGEN=8;
  const _a=ancho||Math.min(300, window.innerWidth*0.9);
  const right=window.innerWidth-btnRight;
  return Math.max(MARGEN, Math.min(right, window.innerWidth-_a-MARGEN))+'px';
}

// _velaElCorte — DUEÑO ÚNICO del desvanecido al pie de un dropdown de filtro.
// El panel se corta donde llega su max-height, y eso caía a MEDIA LETRA: medido
// en Sección (max-height 464,2 · scrollHeight 660), la fila 11 quedaba con 23 de
// sus 44px y se leía como error de render, no como «hay más abajo».
//
// La máscara NO puede ser fija: al llegar al final de la lista se come la última
// opción —medido: «Función de clausura» a 1px de la base, dentro del degradado—,
// que es peor que el corte. Se enciende solo mientras queda algo por debajo.
// Lo usan los DOS dropdowns (sección y lugar): un solo listener, un solo dueño.
function _velaElCorte(drop){
  if(!drop) return;
  const _sync=()=>drop.classList.toggle('hay-mas',
    drop.scrollTop + drop.clientHeight < drop.scrollHeight - 2);
  drop.addEventListener('scroll', _sync, {passive:true});
  _sync();
}

// _ponerVelo — DUEÑO ÚNICO del fondo desenfocado de los dos paneles. Lo quitan
// seccionClose y lugarClose (_quitarVelo, en programa.js).
function _ponerVelo(btn){
  _quitarVelo();
  const velo=document.createElement('div');
  velo.id='filter-velo'; velo.className='filter-velo';
  velo.style.top=(btn.closest('.programa-mode-bar')||btn).getBoundingClientRect().bottom+'px';
  document.body.appendChild(velo);
}

// _filasQueVeras — DUEÑO ÚNICO del número de una fila de filtro. El contrato lo
// fijó Juan (7 ago, citado en sheets.js): «en el filtro el número dice vas a ver
// N si filtrás por esto — es la consecuencia de la acción». Entonces la unidad
// no la elige el menú, la elige la VISTA: con un día activo pinta una fila por
// FUNCIÓN; en «todas» pinta una tarjeta por OBRA. Medido en FICDEH: día 15 → 88
// filas (88 funciones, 55 obras); todas → 118 tarjetas (118 obras, 447
// funciones). Sin esto la fila de ciudad prometía 136 —la suma de sus sedes, que
// cuenta dos veces la obra proyectada en dos salas— y pintaba 79.
function _filasQueVeras(films){
  return activeDay==='all' ? new Set(films.map(f=>f.title)).size : films.length;
}

function seccionOpen(){
  const btn = document.getElementById('seccion-btn');
  const r = btn.getBoundingClientRect();
  const drop = document.createElement('div');
  drop.id = 'seccion-drop';
  drop.className = 'filter-drop'; // anatomía única; el build solo aporta posición
  drop.style.top = (r.bottom+4)+'px';
  drop.style.right = _dropRight(r.right);

  const baseFilms = activeDay==='all' ? FILMS : FILMS.filter(f=>f.day===activeDay);
  const films = activeVenue!=='all' ? baseFilms.filter(f=>venueMatches(f.venue,activeVenue)) : baseFilms;

  const secFilms={}, secCatMap={}, secMap={};
  films.forEach(f=>{
    const s=f.section||'';
    if(!s) return;
    (secFilms[s]||(secFilms[s]=[])).push(f);
    if(f.filmCategory) secCatMap[s]=f.filmCategory;
  });
  Object.keys(secFilms).forEach(s=>{ secMap[s]=_filasQueVeras(secFilms[s]); });

  // data-s SIEMPRE = section ES (clave de filtro/orden); solo el <span> visible se localiza.
  const _opt=(s,cnt,isActive)=>'<div class="lugar-opt'+(isActive?' on':'')+'" data-s="'+s.replace(/"/g,'&quot;')+'">'
    +'<span>'+_secDosCol(_secLabelFull(s))+'</span><span class="lugar-cnt">'+cnt+'</span>'+(isActive?'<span class="txt-amber-ml">✓</span>':'')+'</div>';

  // La opción "todo el programa" NO lleva conteo: el total general sin contexto
  // confunde (no hay referencia). Las opciones individuales sí lo mantienen.
  let html='<div class="lugar-opt'+(activeSec==='all'?' on':'')+'" data-s="all">'
    +'<span>'+t('filter_todo_programa')+'</span>'
    +'</div>';

  const hasCategories=Object.keys(secCatMap).length>0;
  const orderedSecs=Object.keys(secMap).sort((a,b)=>{
    const ia=SECTION_ORDER_LIST.indexOf(a),ib=SECTION_ORDER_LIST.indexOf(b);
    return (ia<0?999:ia)-(ib<0?999:ib);
  });

  if(hasCategories){
    const groups={};
    orderedSecs.forEach(s=>{ const cat=secCatMap[s]||''; if(cat){if(!groups[cat])groups[cat]=[];groups[cat].push(s);} });
    const uncategorized=orderedSecs.filter(s=>!secCatMap[s]);
    FILM_CATEGORY_ORDER.forEach(cat=>{
      if(!groups[cat]) return;
      html+='<div class="sec-drop-hdr">'+(FILM_CATEGORY_LABEL[cat]||cat)+'</div>';
      groups[cat].forEach(s=>{ html+=_opt(s,secMap[s],activeSec===s); });
    });
    uncategorized.forEach(s=>{ html+=_opt(s,secMap[s],activeSec===s); });
  } else {
    orderedSecs.forEach(s=>{ html+=_opt(s,secMap[s],activeSec===s); });
  }

  // Gratis y Con Q&A AL FINAL, después de las secciones (opción B, Juan 7 oct):
  // «pesan más las secciones del festival que este tipo de filtro específico».
  // Gratis solo en un festival MIXTO —con todo gratis no separaría nada— y
  // cada uno solo si el festival tiene alguna; con 0 en este día se atenúa.
  const _reales=FILMS.filter(f=>!f.info&&f.day&&f.time);
  const _hayLibre=_reales.some(f=>f.is_free===true), _hayPaga=_reales.some(f=>f.is_free!==true);
  const _filtros=[];
  if(_hayLibre&&_hayPaga) _filtros.push(SEC_GRATIS);
  if(_reales.some(f=>f.has_qa)) _filtros.push(SEC_QA);
  if(_filtros.length) html+='<div class="sec-drop-sep"></div>';
  _filtros.forEach(k=>{
    const n=_filasQueVeras(films.filter(f=>secMatches(f,k)));
    html+=_opt(k,n,activeSec===k).replace('class="lugar-opt','class="lugar-opt'+(n?'':' vacia'));
  });

  drop.innerHTML=html;
  drop.addEventListener('click',e=>{
    const opt=e.target.closest('.lugar-opt');
    if(!opt) return;
    const s=opt.dataset.s;
    activeSec=(s==='all'||s===activeSec)?'all':s;
    _programaChipMatchFn=null; programaChip='all';
    seccionClose(); _updateProgramaActiveFilter();
    if(activeMNav==='mnav-cartelera') _renderProgramaContent(true); else render(); // selección sección → scroll al tope
  });
  _ponerVelo(btn);
  document.body.appendChild(drop);
  // Recién acá el panel tiene ancho: se posiciona con el REAL, no con el tope.
  drop.style.right = _dropRight(r.right, drop.offsetWidth);
  _velaElCorte(drop);
  btn.classList.add('on');
  setTimeout(()=>{ document.addEventListener('click',seccionOutside); },0);
}

export function seccionClose(){
  const drop = document.getElementById('seccion-drop');
  if(drop) drop.remove();
  _quitarVelo();
  document.removeEventListener('click', seccionOutside);
  const btn = document.getElementById('seccion-btn');
  if(btn) btn.classList.toggle('on', activeSec!=='all');
  const lbl = document.getElementById('seccion-lbl');
  if(lbl) lbl.textContent = _seccionLabel(activeSec);
}

function seccionOutside(e){
  const drop = document.getElementById('seccion-drop');
  const btn = document.getElementById('seccion-btn');
  if(drop && !drop.contains(e.target) && e.target!==btn && !btn?.contains(e.target)){
    seccionClose();
  }
}

export function seccionToggle(){
  if(document.getElementById('lugar-drop')) lugarClose();
  if(document.getElementById('seccion-drop')) seccionClose();
  else seccionOpen();
}

function _seccionLabel(sec){
  // Botón mode bar: solo el emoji que ya viene en el nombre de sección
  // Las secciones tienen formato "🏆 Nombre" en todos los festivales
  if(!sec||sec==='all') return t('label_seccion');
  if(SEC_FILTRO_EMOJI[sec]) return SEC_FILTRO_EMOJI[sec];
  return sec.match(/^\S+/)?.[0] || sec.slice(0,4);
}

// Dónde estaba la lista al abrir el buscador: cerrarlo te devuelve ahí. Elegir un
// lugar o un día NO (searchClose(false)): cambia la lista.
let _searchDesde=null;
export function searchOpen(){
  const overlay = document.getElementById('search-overlay');
  const inp = document.getElementById('search-input');
  if(!overlay) return;
  if(getComputedStyle(overlay).display==='none'){
    _searchDesde={y:window.scrollY, nav:activeMNav};
    try{history.pushState({sheet:true},'','');}catch(e){}   // «Atrás» lo cierra, como a las hojas
  }
  window.scrollTo({top:0, behavior:'instant'});
  // Posicionar ANTES de mostrar para evitar flash sin top
  const tb = document.querySelector('.topbar');
  const top = tb ? Math.ceil(tb.getBoundingClientRect().bottom) : 88;
  overlay.style.top = top + 'px';
  overlay.style.bottom = '0';
  overlay.style.display = 'flex';
  requestAnimationFrame(()=>{
    overlay.style.opacity = '1';
    searchPositionOverlay();
    if(inp){
      inp.focus();
      // Si hay texto previo, disparar búsqueda inmediatamente
      _pintado=null; searchQuery();   // sin texto pinta las recientes
    }
  });
}

export function searchClose(volver=true){
  const overlay = document.getElementById('search-overlay');
  const inp = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  if(overlay){
    overlay.style.opacity = '0';
    setTimeout(()=>{ overlay.style.display = 'none'; }, 150);
  }
  if(inp){ inp.value = ''; inp.blur(); }
  _sIdx=null; _personaSel=null; _pintado=null;
  if(results) results.innerHTML = '';
  if(volver&&_searchDesde&&_searchDesde.nav===activeMNav) window.scrollTo({top:_searchDesde.y, behavior:'instant'});
  _searchDesde=null;
}

export function searchPositionOverlay(){
  const overlay = document.getElementById('search-overlay');
  const results = document.getElementById('search-results');
  if(!overlay || overlay.style.display==='none') return;
  // Overlay: desde topbar hasta el borde inferior de la pantalla (bottom:0)
  // El teclado es UI del sistema — siempre por encima, no interfiere con el overlay
  const tb = document.querySelector('.topbar');
  const top = tb ? Math.ceil(tb.getBoundingClientRect().bottom) : 88;
  overlay.style.top = top + 'px';
  overlay.style.bottom = '0';
  overlay.style.height = 'auto';
  // Padding-bottom en resultados = altura del teclado para que nada quede oculto
  if(results){
    const vv = window.visualViewport;
    const kbH = vv ? Math.max(0, window.innerHeight - vv.height - (vv.offsetTop||0)) : 0;
    const nav = document.getElementById('main-nav')?.offsetHeight || 0; // la barra tapa el final de la lista
    results.style.paddingBottom = (Math.max(kbH, nav) + 16) + 'px';
  }
}


// ── Buscador ampliado (7 oct 2026, aprobado por Juan) ────────────────────────
// Además de obras, el buscador encuentra PERSONAS (dirección), LUGARES (sedes) y
// DÍAS, cada grupo con su conteo. Obra → abre la ficha; persona → muestra sus
// obras; lugar y día → aplican el filtro que ya existe en Programa. El índice se
// arma una vez por catálogo (FILMS cambia de identidad al cargar un festival).
let _sIdx=null, _sIdxFilms=null;
const _corto=(prog,item)=>({_isCortoItem:true,_prog:prog,title:item.title,country:item.country,duration:item.duration,
  flags:item.flags||countryToFlags(item.country||''),section:prog.section,is_cortos:false});
function _searchIndex(){
  if(_sIdx&&_sIdxFilms===FILMS) return _sIdx;
  const personas={}, lugares={}, dias={}, obras=new Map();
  // «A, B y C» → tres personas.
  const _dirs=d=>String(d||'').split(/\s*(?:,|;|\sy\s|\s&\s|\sand\s)\s*/).map(x=>x.trim()).filter(x=>x.length>2);
  const _suma=(n,k,x)=>{ (personas[n]=personas[n]||new Map()).set(k,x); };
  const _campos=(o,sec)=>({persona:o.director,pais:[o.country,paisesEn(o.country,_lang),gentilicios(o.country)],genero:[o.genre,_genreEN(o.genre)],seccion:sec});
  const _dia=d=>{const m=+(FESTIVAL_DATES[d]||d).slice(5,7);
    return dayLabelLong(d)+' '+(m?['es-CO','en-US'].map(l=>new Date(2026,m-1,15).toLocaleDateString(l,{month:'long'})).join(' '):'');};
  FILMS.forEach(f=>{
    const cortos=f.film_list||[];
    // Una vez por obra (no por función).
    if(!obras.has(f.title)){
      const etiqueta=[cortos.length||f.is_cortos||isShortFilm(f)?'cortos '+t('label_cortos'):''];
      obras.set(f.title,{x:f,titulos:[f.title,f.title_en,f.title_es],funciones:[],
        campos:{..._campos(f,f.section),etiqueta,programa:cortos.flatMap(i=>[i.title,i.title_en,i.title_es,i.director,i.genre])}});
      if(!cortos.length) _dirs(f.director).forEach(n=>_suma(n,f.title,f));
    }
    // Los cortos cuentan con su propia dirección: en Popayán los 116 créditos están
    // ahí y ninguno en el programa. Su título en inglés también se busca.
    cortos.forEach(i=>{
      const k='c:'+i.title;
      _dirs(i.director).forEach(n=>_suma(n,k,_corto(f,i)));
      if(!obras.has(k)&&!obras.has(i.title)) obras.set(k,{x:_corto(f,i),titulos:[i.title,i.title_en,i.title_es],funciones:[],
        campos:{..._campos(i,f.section),etiqueta:'cortos '+t('label_cortos')}});
    });
    (f.screenings?.length?f.screenings.map(s=>({...f,...s})):[f]).forEach(s=>{
      const v=s.venue, c=v?vcfg(v):{}, city=v?filterCity(v):'';
      if(v){
        const short=c.short||v, k=city+SEDE_SEP+short;
        (lugares[k]=lugares[k]||{key:'sede:'+k,label:short,city,n:0}).n++;
      }
      if(s.day) dias[s.day]=(dias[s.day]||0)+1;
      const fn={x:s,campos:{sede:v?[c.short||v,sala(s)]:[],ciudad:[c.city,city],dia:s.day?_dia(s.day):[],
        etiqueta:[s.is_free===true?'gratis free':'',s.has_qa?'qa':'']}};
      if(!s._cancelled) [f.title,...cortos.map(i=>'c:'+i.title)].forEach(k=>obras.get(k)?.funciones.push(fn));
    });
  });
  _sIdx=crearIndice([...obras.values()],{
    personas:Object.entries(personas).map(([name,m])=>({x:{name,n:m.size,obras:[...m.values()]},n:m.size,texto:name})),
    lugares:Object.values(lugares).map(l=>({x:l,n:l.n,texto:l.label+' '+l.city})),
    dias:Object.entries(dias).map(([key,n])=>({x:{key,label:dayLabelLong(key),n},texto:_dia(key)})),
  });
  _sIdx.porObra=new Map([...obras].map(([k,o])=>[k,o.funciones.map(fn=>fn.x)]));
  _sIdxFilms=FILMS;
  return _sIdx;
}
const _cnt=(n,uno,varios)=>n===1?t(uno):t(varios,{n});
let _personaSel=null;
export function searchPersona(name){
  _personaSel=name;
  const inp=document.getElementById('search-input');
  if(inp) inp.value=name;
  searchQuery();
}

export function _searchAll(q){ return buscar(_searchIndex(),q).obras.map(o=>o.x); }

// _proxima — cuándo y dónde se ve: la primera función que todavía alcanzás, en tu
// ciudad si elegiste una. Si lo escrito nombra un día o un lugar, la de ese día o lugar.
function _siguiente(f,funciones){
  const todas=funciones||_searchIndex().porObra.get((f._isCortoItem?'c:':'')+f.title)||[];
  if(!todas.length) return 'cancelada';          // el índice solo guarda las que siguen en pie
  let l=todas.filter(s=>s.day&&s.time&&!screeningPassed(s));
  if(!l.length) return todas.some(s=>s.day&&s.time)?'paso':null;
  if(isCitySel(activeVenue)&&!funciones){ const aca=l.filter(s=>venueMatches(s.venue,activeVenue)); if(aca.length) l=aca; }
  return l.sort((a,b)=>_cuando(a).localeCompare(_cuando(b)))[0];
}
function _proxima(s){
  if(!s||festivalEnded()) return '';
  if(typeof s==='string') return t(s==='paso'?'ya_paso':'notice_cancelada');
  const lugar=[s.venue?vcfg(s.venue).short||s.venue:'',venueCity(s.venue)].filter(Boolean).join(' · ');
  return [isToday(s.day)?t('bar_hoy'):dayLabel(s.day),s.info?abiertaLabel(s):s.time,lugar].filter(Boolean).join(' · ');
}
const _cuando=s=>(FESTIVAL_DATES[s.day]||s.day)+' '+s.time.padStart(5,'0');

// Recientes: lo último que ABRISTE desde el buscador (no cada letra). Solo en este
// teléfono y por festival.
export function searchReciente(texto){
  storage.setBuscadas([texto,...storage.getBuscadas().filter(x=>x!==texto)].slice(0,5));
}
export function searchUsar(texto){ const i=document.getElementById('search-input'); if(i) i.value=texto; searchQuery(); }
export function searchBorrar(){ storage.setBuscadas([]); _pintado=null; searchQuery(); }

// _ejemplos — el buscador sin nada escrito enseña qué entiende, con datos de ESTE
// festival: quien más obras trae, el lugar con más funciones, el país que más se
// repite (sin contar Colombia) y el próximo día. La cuenta es la del propio buscador.
function _ejemplos(){
  const ix=_searchIndex(), {personas,lugares,dias}=ix.grupos, max=l=>l.reduce((a,b)=>!a||b.x.n>a.x.n?b:a,null)?.x;
  const p=max(personas), l=max(lugares), paises={};
  FILMS.forEach(f=>String(f.country||'').split(/\s*,\s*/).forEach(c=>{ if(c&&limpia(c)!=='colombia') (paises[c]=paises[c]||new Set()).add(f.title); }));
  const c=Object.entries(paises).sort((a,b)=>b[1].size-a[1].size)[0]?.[0];
  const pais=c&&(_lang==='en'?paisesEn(c,_lang)||c:c), n=pais?buscar(ix,pais).obras.length:0;
  const hoy=simTodayStr(), d=dias.map(o=>o.x).filter(o=>(FESTIVAL_DATES[o.key]||o.key)>hoy).sort((a,b)=>(FESTIVAL_DATES[a.key]||a.key).localeCompare(FESTIVAL_DATES[b.key]||b.key))[0];
  return [p&&p.n>1&&{texto:p.name,icono:ICONS.user,meta:_cnt(p.n,'search_1_obra','search_n_obras')},
    l&&{texto:l.label,icono:ICONS.pin,meta:_cnt(l.n,'search_1_funcion','search_n_funciones')},
    n>1&&{texto:pais,icono:countryToFlags(c),meta:_cnt(n,'search_1_obra','search_n_obras')},
    d&&{texto:d.label,icono:ICONS.calendar,meta:_cnt(d.n,'search_1_funcion','search_n_funciones')}].filter(Boolean);
}

// «Ver las N obras»: vale para lo que está escrito; al cambiarlo, vuelve el corte.
let _searchTodas=null, _pintado=null;
export function searchTodas(){
  _searchTodas=document.getElementById('search-input')?.value.trim()||null;
  searchQuery();
}

export function searchQuery(){
  const inp = document.getElementById('search-input');
  const results = document.getElementById('search-results');
  if(!inp || !results) return;
  const q = inp.value.trim();
  if(_personaSel&&q!==_personaSel) _personaSel=null;
  // El campo avisa hasta tres veces por tecla (sin-inline.js): se pinta una.
  const _pide=[q,_searchTodas===q,_personaSel].join('|');
  if(_pide===_pintado) return;
  _pintado=_pide;

  const _q=s=>String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
  // Grupos sin póster: el ícono ocupa su lugar, mismo renglón que una obra.
  const _row=(attrs,icon,label,meta)=>'<div class="search-item" role="button" '+attrs+'>'
    +'<div class="search-item-icon">'+icon+'</div>'
    +'<div class="search-item-info"><div class="search-item-title">'+_q(label)+'</div>'
    +(meta?'<div class="search-item-meta">'+meta+'</div>':'')+'</div>'
    +'<div class="search-item-arrow">›</div></div>';
  const _proba=()=>`<div class="search-section-hdr">${t('search_proba')}</div>`+_ejemplos().map(e=>_row(`data-action="searchUsar" data-texto="${_q(e.texto)}"`,e.icono,e.texto,e.meta)).join('');
  if(!q){
    const rec=storage.getBuscadas();
    results.innerHTML = rec.length?`<div class="search-section-hdr search-rec">${t('search_recientes')}<button data-action="searchBorrar">${t('search_borrar')}</button></div>`
      +rec.map(x=>_row(`data-action="searchUsar" data-texto="${_q(x)}"`,ICONS.history,x,'')).join('')
      :_proba();
    return;
  }

  // Persona elegida → sus obras, y nada más (ya se sabe a quién busca).
  const idx=_searchIndex();
  const _pf=_personaSel&&idx.grupos.personas.find(p=>p.x.name===_personaSel);
  const r=_pf?{obras:_pf.x.obras.map(x=>({x,titulo:true})),personas:[],lugares:[],dias:[]}:buscar(idx,q);
  const g=r;
  // Con grupos, 5 obras: con 10 los grupos quedaban fuera de la pantalla.
  // El corte se DICE: «colombia» en MIDBO mostraba 5 de 26 como si fueran todas.
  // Un lugar o un día trae obras por su función: primero la que sigue, al final las que ya pasaron.
  const _sig=o=>o.sig===undefined?(o.sig=_siguiente(o.x,o.funciones)):o.sig;
  const _orden=o=>_sig(o)&&typeof o.sig!=='string'?_cuando(o.sig):'9999';
  if(r.obras.length&&r.obras.every(o=>o.soloFuncion)) r.obras.sort((a,b)=>_orden(a).localeCompare(_orden(b)));
  // Lo que ya no se puede ver va después, salvo que se busque por su nombre.
  else if(!festivalEnded()){ const _atras=o=>typeof _sig(o)==='string'&&!o.nombre; r.obras.sort((a,b)=>_atras(a)-_atras(b)); }
  const _total=r.obras.length, _tope=(g.personas.length||g.lugares.length||g.dias.length)?5:10;
  const _corta=!_pf&&_searchTodas!==q&&_total>_tope;
  const vistas=_corta?r.obras.slice(0,_tope):r.obras;
  const matches=vistas.map(o=>o.x);
  // Lo que se escribió es una persona, un lugar o un día, no un título: va primero.
  const _gruposAntes=!vistas.some(o=>o.titulo);

  if(!matches.length&&!g.personas.length&&!g.lugares.length&&!g.dias.length){
    results.innerHTML = `<div class="search-empty">${emptyState(ICONS.search,t('search_sin_res_para')+' “'+_q(q)+'”')}</div>`+_proba(); // sin salida no: lo que sí entiende el buscador
    return;
  }

  // Una charla no es una obra: el rótulo dice lo que trae la lista ENTERA (no solo lo
  // que se ve antes de «Ver las…»). Un programa de cortos, aunque sea evento, trae obras.
  const _tipo=f=>f._isCortoItem?'label_cortos':f.type==='event'&&!f.film_list?.length?'':'planear_peliculas';
  const _tipos=new Set(r.obras.map(o=>_tipo(o.x))), _solo=_tipos.size===1&&[..._tipos][0];
  const hdr=t(_solo||'search_resultados');
  const obras = !matches.length ? '' : `<div class="search-section-hdr">${hdr}</div>`
    + vistas.map(o=>{
      const f=o.x;
      const{displayTitle,progSuffix}=parseProgramTitle(f.title);
      const _dur=f.duration!=null?String(f.duration):'';
      const meta=f._isCortoItem
        ?t('label_cortometraje')+(f._prog?' · '+parseProgramTitle(f._prog.title).displayTitle:'')
        :(_dur?_dur.replace(/\s*min\s*$/i,'')+' min':'')+(f.section?' · '+tituloCortes(f.section.replace(/^[^ ]+ /,'')):'');
      const prox=_proxima(_sig(o));
      const _siAttrs=f._isCortoItem
        ?`data-action="searchOpenCorto" data-title="${_q(f.title)}" data-country="${_q(f.country||'')}" data-dur="${_q(_dur)}" data-section="${_q(f.section||'')}" data-flags="${_q(f.flags||'🌍')}"`
        :`data-action="searchOpenFilm" data-title="${_q(f.title)}"`;
      return '<div class="search-item'+(_sig(o)==='paso'&&prox?' search-paso':'')+'" role="button" '+_siAttrs+'>'
        +_afiche(f,'search-item-poster')
        +'<div class="search-item-info">'
        +'<div class="search-item-title">'+tituloCortes(displayTitle)
        +(progSuffix?'<span class="txt-amber-sm"> '+progSuffix+'</span>':'')
        +'</div>'
        +'<div class="search-item-meta">'+meta+'</div>'
        +(prox?'<div class="search-item-meta search-item-prox">'+_q(prox)+'</div>':'')
        +'</div>'
        +'<div class="search-item-arrow">›</div>'
        +'</div>';
    }).join('');
  const _grp=(key,items)=>items.length?`<div class="search-section-hdr">${t(key)}</div>`+items.join(''):'';
  const _mas=_corta?`<div class="search-item search-todas" role="button" data-action="searchTodas"><div class="search-item-info"><div class="search-item-title">${t(_tipos.has('')?'search_ver_res':'search_ver_todas',{n:_total})}</div></div><div class="search-item-arrow">${ICONS.chevronD}</div></div>`:'';
  const _bloqueObras=obras+_mas;
  const _bloqueGrupos=_grp('search_grp_personas', g.personas.map(p=>_row(`data-action="searchPersona" data-name="${_q(p.name)}"`,ICONS.user,p.name,_cnt(p.n,'search_1_obra','search_n_obras'))))
    + _grp('search_grp_lugares', g.lugares.map(l=>_row(`data-action="searchVenue" data-venue="${_q(l.key)}"`,ICONS.pin,l.label,(l.city&&festivalCities(FILMS).length>1?_q(l.city)+' · ':'')+_cnt(l.n,'search_1_funcion','search_n_funciones'))))
    + _grp('search_grp_filtrar', g.dias.map(d=>_row(`data-action="searchDay" data-day="${_q(d.key)}"`,ICONS.calendar,d.label,_cnt(d.n,'search_1_funcion','search_n_funciones'))));
  results.innerHTML=(r.parecido?`<div class="search-parecido">${t('search_parecido')}</div>`:'')
    +(_gruposAntes?_bloqueGrupos+_bloqueObras:_bloqueObras+_bloqueGrupos);
}

export function lugarOpen(){
  const btn = document.getElementById('lugar-btn');
  const r = btn.getBoundingClientRect();

  // Build dropdown
  const drop = document.createElement('div');
  drop.id = 'lugar-drop';
  drop.className = 'filter-drop'; // anatomía única; el build solo aporta posición
  drop.style.top = (r.bottom+4)+'px';
  drop.style.right = _dropRight(r.right);

  // Collect unique venues from FILMS
  // Embedded screenings[] format (Tribeca): expand all screenings, dedupe by title.
  // Flat format (FICCI/AFF): one row per screening, use f.venue directly.
  const venueMap = {};
  const _vSeen = new Set();
  (activeDay==='all'?FILMS:FILMS.filter(f=>f.day===activeDay))
    .forEach(f=>{
      if(f.screenings&&f.screenings.length){
        if(_vSeen.has(f.title)) return;
        _vSeen.add(f.title);
        const rel=activeDay==='all'?f.screenings:f.screenings.filter(s=>s.date===activeDay||s.day===activeDay);
        rel.forEach(s=>_acum(s.venue,f));
      } else {
        _acum(f.venue,f);
      }
    });
  // La clave agrupa por (CIUDAD, short), no por short a secas: el short no es único
  // entre ciudades —FICDEH tiene dos «Cinema Local» (Bogotá y Cali) y dos «Alianza
  // Francesa» (Barranquilla y Cartagena)— y fundirlas mezclaba las funciones de las
  // dos, descuadraba el conteo de la ciudad y hacía DESAPARECER la sede de la
  // segunda. Dentro de una misma ciudad el short sí agrupa a propósito: son las
  // salas de un edificio (Cinemateca Sala 2/3/Capital, las 5 de Plaza Bocagrande).
  function _acum(venue,film){
    const cfg=vcfg(venue);const short=cfg.short||venue;
    if(!short) return;
    const city=filterCity(venue);
    const k=city+SEDE_SEP+short;
    if(!venueMap[k]) venueMap[k]={key:k,label:short,city,films:[]};
    venueMap[k].films.push(film);
  }

  const venues = Object.values(venueMap)
    .map(v=>({...v, count:_filasQueVeras(v.films)}))
    .sort((a,b)=>b.count-a.count);
  // La ciudad cuenta sobre SU conjunto, no sumando el de sus sedes: sumarlas
  // duplica la obra que se proyecta en dos salas de la misma ciudad.
  const _cuentaCiudad=name=>_filasQueVeras(
    venues.filter(v=>v.city===name).reduce((a,v)=>a.concat(v.films),[]));

  // ── Nivel de CIUDAD (solo festivales multiciudad — FICDEH 11, Cinemancia 10) ──
  // Multiciudad = ≥2 ciudades DISTINTAS y NO VACÍAS entre las sedes visibles. El
  // borde que valida la regla es FINCA: 1 sede declara city y 5 no — una regla
  // ingenua ("¿hay city? agrupá") le inventaría dos grupos absurdos. Mono-ciudad
  // → este bloque no corre y el filtro queda EXACTO como siempre.
  // Anatomía aprobada (Juan, 5 ago 2026): nivel 1 = ciudades con conteo (caben
  // las 11 de FICDEH sin scroll); nivel 2 = "‹ Ciudades" + la ciudad misma
  // (filtra entera, centinela 'city:<Ciudad>' — ver venueMatches) + sus sedes.
  // Un solo target por fila; navegación interna no cierra el dropdown.
  // festivalCities es el dueño único (helpers.js) — el sheet de bienvenida
  // multiciudad lee la MISMA lista, así que nunca pueden divergir. Se filtra a
  // las ciudades visibles en este dropdown (que respeta el día activo).
  const _visibles=new Set(venues.map(v=>v.city).filter(Boolean));
  const cities = festivalCities(activeDay==='all'?FILMS:FILMS.filter(f=>f.day===activeDay))
    .filter(c=>_visibles.has(c.name));
  const multiCity = cities.length>=2;
  // Si ya hay selección (ciudad o sede), el dropdown abre DENTRO de su ciudad.
  let drillCity = (activeVenue&&activeVenue.startsWith('city:'))?activeVenue.slice(5):null;
  if(multiCity&&!drillCity&&activeVenue!=='all'){
    const cur=venues.find(v=>('sede:'+v.key)===activeVenue||v.label===activeVenue);
    if(cur&&cur.city) drillCity=cur.city;
  }

  function _row(dataV,label,count,opts={}){
    const isActive=(dataV==='all'&&activeVenue==='all')||(activeVenue===dataV);
    return '<div class="lugar-opt'+(isActive?' on':'')+(opts.cls?' '+opts.cls:'')+'" data-v="'+dataV.replace(/"/g,'&quot;')+'">'
      +(opts.icon||'')
      +'<span>'+label+'</span>'
      // "todos los lugares" sin conteo (total general sin referencia confunde);
      // ciudades y sedes sí muestran su número.
      // Marca de ciudad caída (2 sep 2026): el dato sale de festivalCities —el
      // MISMO dueño que alimenta la hoja de apertura—, así que las dos
      // superficies no pueden decir cosas distintas de la misma ciudad. Antes
      // acá se leía «Quibdó 14» sobre catorce obras con todas sus funciones
      // caídas por el sismo.
      +(opts.canc?'<span class="lugar-canc">'+t('notice_cancelada')+'</span>':'')
      +(count!=null?'<span class="lugar-cnt">'+count+'</span>':'')
      +(opts.chev?ICONS.chevronR:'')
      +'</div>';
  }

  function _paint(){
    if(!multiCity){
      // Camino de UNA ciudad: el short pelado, sin centinela. Es el que no puede
      // cambiar (FICMA es la regresión a vigilar) y por eso se deja intacto.
      drop.innerHTML=_row('all', t('filter_todos_lugares'), null)
        +venues.map(v=>_row(v.label, v.label, v.count, {icon:ICONS.pin})).join('');
      return;
    }
    if(!drillCity){
      drop.innerHTML=_row('all', t('filter_todos_lugares'), null)
        +cities.map(c=>_row('drill:'+c.name, c.name, _cuentaCiudad(c.name), {chev:true, canc:c.cancelled})).join('');
    } else {
      const cv=venues.filter(v=>v.city===drillCity);
      const ccount=_cuentaCiudad(drillCity);
      // La fila que filtra la CIUDAD entera es la única sin icono —el pin es de
      // las SEDES ([filtro-lugar-multiciudad]: la ciudad no lo lleva)— así que su
      // texto arrancaba 21px a la izquierda de todas las demás (63 contra 84).
      // En una lista, el ítem que cuelga fuera de la columna se lee como TÍTULO
      // de los de abajo, y esta es la única forma de pedir «todo Medellín». Un
      // hueco del ancho del pin la mete en la columna sin darle un pin que no le
      // toca. No es color —las tres filas miden el mismo rgb(136,136,136)—: es
      // la sangría.
      const _hueco='<span class="lugar-gutter" aria-hidden="true"></span>';
      drop.innerHTML='<div class="lugar-opt lugar-back" data-v="back">'+ICONS.chevronL+'<span>'+t('filter_ciudades')+'</span></div>'
        +_row('city:'+drillCity, drillCity, ccount, {icon:_hueco, canc:!!(cities.find(c=>c.name===drillCity)||{}).cancelled})
        +cv.map(v=>_row('sede:'+v.key, v.label, v.count, {icon:ICONS.pin})).join('');
    }
  }
  _paint();

  drop.addEventListener('click', e=>{
    const opt = e.target.closest('.lugar-opt');
    if(!opt) return;
    const v = opt.dataset.v;
    // Navegación INTERNA (no filtra, no cierra). stopPropagation es obligatorio:
    // _paint() reemplaza el innerHTML, así que para cuando el evento llega a
    // `document` la fila clickeada ya no está en el DOM → lugarOutside evalúa
    // drop.contains(e.target)===false y cerraría el dropdown recién repintado.
    if(v==='back'){ e.stopPropagation(); drillCity=null; _paint(); return; }
    if(v.startsWith('drill:')){ e.stopPropagation(); drillCity=v.slice(6); _paint(); return; }
    activeVenue = (v==='all'||v===activeVenue)?'all':v;
    // La CIUDAD se recuerda entre sesiones (es contexto: el usuario sigue estando
    // ahí la próxima vez que abra). Una SEDE no: es un filtro momentáneo. Elegir
    // "todos los lugares" o cambiar de ciudad reescribe/borra lo guardado, así que
    // siempre se puede cambiar desde el mismo dropdown.
    storage.setCityFilter(isCitySel(activeVenue)?activeVenue:'');
    lugarClose();
    _updateProgramaActiveFilter();
    if(activeMNav==='mnav-cartelera') _renderProgramaContent(true); else render(); // selección lugar → scroll al tope
  });

  _ponerVelo(btn);
  document.body.appendChild(drop);
  drop.style.right = _dropRight(r.right, drop.offsetWidth);   // ancho real (ver _dropRight)
  _velaElCorte(drop);
  btn.classList.add('on');

  // Close on outside click
  setTimeout(()=>{
    document.addEventListener('click', lugarOutside);
  }, 0);
  // Close on scroll — dropdown is fixed, button moves with sticky bar
  window.addEventListener('scroll', lugarClose, {passive:true, once:true});
}

export function lugarToggle(){
  if(document.getElementById('seccion-drop')) seccionClose();
  if(document.getElementById('lugar-drop')) lugarClose();
  else lugarOpen();
}

export function normalize(str){
  return str.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
}
