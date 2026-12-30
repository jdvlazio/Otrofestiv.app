// ── src/view/components.js — Fase 8 Step 6a (CABLEADO) ───────────────────────
//
// ESTADO: importado por src/main.js (Step 6a). Capa presentacional foundational
//   de Wave 6: posters, builders HTML puros, helpers de seccion/rating/festival.
//   Scope por analisis de dependencias completo: clausura cerrada, CERO lets
//   mutables. Builders que leen estado mutable (notices/chips/av-day) se DIFIEREN.
//
// DEPS: config(FESTIVAL_CONFIG,SECTION_COLORS), domain/time(toMin), i18n(t);
//   festival-state via STATE BRIDGE (FILMS,_activeFestId,_lang,availability,
//   savedAgenda,DAY_KEYS). DAY_ABBR/DAY_NUM: objetos mutados por loadFestival via
//   el binding importado (mutacion de objeto, OK en ESM).

import { FESTIVAL_CONFIG, SECTION_COLORS, SECTION_EN, ARCHETYPE_COLORS, SECTION_ARCHETYPES } from "../config.js";
import { toMin } from "../domain/time.js";
import { _djb2, _mulberry32 } from "../domain/film.js";
import { t } from "../i18n/i18n.js";
import { state } from "../state/state.js";
import { hrefMesa } from "./mesa-perezosa.js";

export function makeProgramPoster(state, title, duration, section, opts){
  const {FILMS, _lang} = state.snapshot();
  const filmSec=section||(FILMS.find(f=>f.title===title)?.section)||'';

  // ── Color de sección — MISMA fuente que el marco editorial ────────────────
  // El acento del generativo debe coincidir con _sectionColor() (lo que usa el
  // marco editorial); si no, un corto CON still (verde) y otro SIN still
  // (generativo) de la MISMA sección salían de dos colores distintos —el bug de
  // "Peephole ámbar entre verdes". Fallback a la paleta por hash solo cuando la
  // sección no tiene color propio definido (evita gris para secciones nuevas).
  // El fallback por hash vivía acá y curaba solo al generativo: ahora es del dueño.
  const accent=_sectionColor(filmSec);

  // Header: sección localizada vía _secLabel (lang-aware: EN→SECTION_EN,
  // ES→original sin emoji), uppercase. Así el poster editorial coincide con el
  // separador del grid en cada idioma — antes horneaba f.section crudo y se
  // quedaba en español aunque la UI estuviera en EN.
  // Rótulo = primera oración (regla de carga, 24 ago): el programa de cortos es
  // pila por naturaleza, así que la firma de curaduría CEDE — no se pasa. Sin
  // esto, los programas de secciones curadas seguían con el rótulo completo
  // muriendo en «…» mientras los films de al lado ya lo llevaban corto: dos
  // pósters de la MISMA sección con dos rótulos distintos.
  const cleanSection=_seccionPartes(_secLabel(filmSec)).rotulo.toUpperCase();
  const headerLabel=cleanSection||t('poster_programa');

  // Número — patrones: "Prog. 4", "Prog. 1 · 16mm", "Voces 2", número al final
  const numMatch=title.match(/(?:Prog\.\s*|Programa\s+)(\d+)|(?:—\s*|:\s*|Prog\.\s*)(\d+)\s*(?:·|$)|\s(\d+)\s*$/);
  const num=numMatch?(numMatch[1]||numMatch[2]||numMatch[3]):null;

  // Día — extrae nombre de día al final del título ("— Jueves" → "JUE")
  // Solo aplica cuando no hay número (los programas numerados ya tienen su diferenciador)
  // Día: input ES desde el título del festival → índice DOW → abreviatura lang-aware
  const _dayIdx={'lunes':1,'martes':2,'miércoles':3,'miercoles':3,
    'jueves':4,'viernes':5,'sábado':6,'sabado':6,'domingo':0};
  const _DOW_ABBR={es:['DOM','LUN','MAR','MIÉ','JUE','VIE','SÁB'],
    en:['SUN','MON','TUE','WED','THU','FRI','SAT']};
  const _dayMatch=!num&&title.match(/[—\-]\s*([a-záéíóúüñ]+)\s*$/i);
  const _di=_dayMatch?_dayIdx[_dayMatch[1].toLowerCase()]:undefined;
  const dayAbbr=_di!=null?(_DOW_ABBR[_lang]||_DOW_ABBR.es)[_di]:null;

  // Body: la parte distintiva del título. Antes se vaciaba cuando había número
  // —el número era protagonista de 32px—; con §6.0 bajó a dato al pie y esa regla
  // dejaba la tarjeta MUDA: sección y un «1» chiquito (vista previa CineAutopsia,
  // 19 ago). El número ya no vacía el cuerpo: viaja al pie como lo que es.
  let bodyTitle='';
  {
    // ── REGLA INAMOVIBLE: el body = identificador único del programa ──────
    // Para programas con código "PGM N" el código ES el identificador → body.
    // Se extrae del TÍTULO (no se matchea contra la sección): idioma-agnóstico
    // y sin string-matching frágil. El descriptor del festival que sigue al
    // código (ej. "Competitiva BR/INT", "Pequenos Olhares") desaparece del body.
    //   "PGM 01 Competitiva BR/INT" → "PGM 01"   "PGM 05 Mirada Paranaense" → "PGM 05"
    // Ver docs/PIPELINE.md (posters editoriales).
    const _code=title.match(/\bPGM\s*\d+/i);
    if(_code){
      bodyTitle=_code[0].replace(/\s+/g,' ').trim().toUpperCase();
    } else {
    const secBase=filmSec.replace(/\p{Emoji}/gu,'').replace(/[^\w\sáéíóúüñÁÉÍÓÚÜÑ¿!()·\-]/gu,'').trim();
    bodyTitle=title
      .replace(/—?\s*Prog\.\s*(?:de\s+)?Cortos\s*$/i,'')
      .replace(/—?\s*Prog\.\s*Cortometrajes\s*—?\s*/i,'')
      .replace(new RegExp('^'+secBase.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*—?\\s*','i'),'')
      .replace(/^Cortos:\s*/i,'')
      .replace(/^Programa\s+/i,'')
      .replace(/^Competencia\s+/i,'')
      .trim();
    // Programas con nombre propio (sin código): quitar el nombre de sección si
    // aparece literal (el body es el identificador, nunca el descriptor de
    // sección — ya está en el header).
    if(secBase){
      const _secRe=new RegExp('\\s*[—\\-:·]?\\s*'+secBase.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*','gi');
      const _stripped=bodyTitle.replace(_secRe,' ').replace(/\s+/g,' ').trim();
      if(_stripped.length>=3) bodyTitle=_stripped;
    }
    // Descartar el body solo si NO aporta diferenciación: vacío, subcadena del
    // header, o solo símbolos.
    if(!bodyTitle||headerLabel.includes(bodyTitle.toUpperCase())||/^[^a-zA-ZáéíóúüñÁÉÍÓÚÜÑ0-9]+$/.test(bodyTitle))
      bodyTitle='';
    }
  }

  // opts.untitled (regla anti-repetición del sheet): cuerpo vacío — el título ya
  // está en la cabecera del sheet. El num/día SE CONSERVA (identidad visual).
  // El número solo va al pie si el cuerpo NO lo dice ya: «Mediometrajes del Mundo
  // Entero 1» + «1 · 102 min» repetía el dato que el título acababa de dar.
  const _numRedundante=num&&new RegExp('\\b'+num+'\\s*$').test(bodyTitle||'');
  const _dato=[(num&&!_numRedundante)?`${num}`:null, String(duration||'').trim()||null]
    .filter(Boolean).join(' · ')||dayAbbr||null;
  return _buildPosterV16({accent, headerLabel, title:(opts&&opts.untitled)?'':bodyTitle, num:null, dato:_dato});
}

export function makeSorpresaPoster(){
  return _buildPosterV16({
    accent:'#F59E0B',
    headerLabel:t('poster_sorpresa'),
    title:'?',
    num:null
  });
}

// Sección → color por ARQUETIPO (paleta unificada, POSTERS.md). El arquetipo gana;
// fallback al mapa viejo, y a gris solo si no hay nada (lo caza el gate).
// El gris #2C2C2A murió como color de sección (Juan, 19 ago): una sección sin
// arquetipo caía a un gris apagado y, como el TEXTO se pinta con ese color,
// quedaba gris sobre gris. La cura existía pero solo en el generativo; el marco
// editorial usaba _sectionColor crudo. Ahora vive en el DUEÑO, para todos.
const ACCENT_PALETTE=['#F59E0B','#3AAA6E','#E5A020','#E05252','#378ADD','#3A8E8E'];
const _secHash=s=>[...String(s)].reduce((h,c)=>(Math.imul(31,h)+c.charCodeAt(0))|0,0);
export function _sectionColor(sec){
  if(!sec) return '#F59E0B';                       // sin sección: ámbar de marca
  const arch = SECTION_ARCHETYPES[sec];
  if(arch && ARCHETYPE_COLORS[arch]) return _sala(ARCHETYPE_COLORS[arch]);
  return _sala(SECTION_COLORS[sec] || ACCENT_PALETTE[Math.abs(_secHash(sec))%ACCENT_PALETTE.length]);
}

// ── Paleta «Sala» (Juan, 31 oct 2026 — spec mesa-de-luz) ────────────────────
// Los colores de sección conservan su TONO y bajan a la misma luz y la misma
// saturación: oklch(0.66 0.075 h). Se distinguen sin gritar, y el ámbar de
// marca queda como el único color vivo de la app — por eso se exime. Se aplica
// acá, en el dueño, y no en config: el dato del festival no cambia, cambia
// cómo lo pinta la app. Devuelve hex: posterAmbient y los SVG lo leen así.
const _SALA_EXENTOS=new Set(['#F59E0B','#EF9F27']);
const _salaCache=new Map();
export function _sala(hex){
  const h=String(hex||'').trim();
  if(!/^#[0-9a-f]{6}$/i.test(h)||_SALA_EXENTOS.has(h.toUpperCase())) return h;
  if(_salaCache.has(h)) return _salaCache.get(h);
  const lin=c=>{c/=255;return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4);};
  const [r,g,b]=[1,3,5].map(i=>lin(parseInt(h.slice(i,i+2),16)));
  const l=Math.cbrt(0.4122214708*r+0.5363325363*g+0.0514459929*b);
  const m=Math.cbrt(0.2119034982*r+0.6806995451*g+0.1073969566*b);
  const q=Math.cbrt(0.0883024619*r+0.2817188376*g+0.6299787005*b);
  const A=1.9779984951*l-2.4285922050*m+0.4505937099*q;
  const B=0.0259040371*l+0.7827717662*m-0.8086757660*q;
  const hue=Math.atan2(B,A), L=0.66, C=0.075;
  const a2=C*Math.cos(hue), b2=C*Math.sin(hue);
  const l3=Math.pow(L+0.3963377774*a2+0.2158037573*b2,3);
  const m3=Math.pow(L-0.1055613458*a2-0.0638541728*b2,3);
  const s3=Math.pow(L-0.0894841775*a2-1.2914855480*b2,3);
  const out=[4.0767416621*l3-3.3077115913*m3+0.2309699292*s3,
             -1.2684380046*l3+2.6097574011*m3-0.3413193965*s3,
             -0.0041960863*l3-0.7034186147*m3+1.7076147010*s3]
    .map(c=>{c=c<=0.0031308?12.92*c:1.055*Math.pow(c,1/2.4)-0.055;
      return Math.round(Math.min(1,Math.max(0,c))*255).toString(16).padStart(2,'0');});
  const res='#'+out.join('').toUpperCase();
  _salaCache.set(h,res);
  return res;
}
// ── REGLA INAMOVIBLE DE ARQUITECTURA ─────────────────────────────────────────
// Todo display de nombre de sección DEBE pasar por _secLabel() (o _secLabelFull()
// si se necesita preservar el emoji). NUNCA usar `f.section` directamente en
// templates o componentes visuales — quedaría en español aunque la UI esté en EN.
// `f.section` crudo es SOLO para lógica/clave: SECTION_ORDER_LIST.indexOf(),
// SECTION_COLORS[], data-s=, comparaciones de filtro. El check validate.py
// [section-display-raw] enforcea esta regla.
// ─────────────────────────────────────────────────────────────────────────────
// Etiqueta de sección SIN emoji, localizada. En EN devuelve SECTION_EN[sec] si
// existe (display-only; la clave de orden/color/filtro sigue siendo `sec`); si no,
// cae al string ES con el emoji líder removido. `_lang` vía STATE BRIDGE (como el
// resto de la capa view) → cero cambios en los call sites.
export function _secLabel(sec){
  if(!sec) return '';
  const {_lang} = state.snapshot();
  if(_lang==='en' && SECTION_EN[sec]) return SECTION_EN[sec];
  const first=sec.split(' ')[0];
  const isEmoji=/^\p{Emoji}/u.test(first)&&!/^[A-Za-z0-9.]/u.test(first);
  return isEmoji?sec.slice(first.length).trim():sec;
}

// Igual que _secLabel pero PRESERVANDO el emoji líder (para listas que hoy
// muestran `f.section` crudo, p.ej. plist-sec / dropdown de filtro). En ES
// reproduce el string original; en EN devuelve "<emoji> <label EN>".
// Filtros de función que viven en el desplegable de Sección (7 oct 2026, Juan,
// opción B): no son secciones del festival sino una propiedad de la función.
// Claves con doble guion bajo: ninguna sección real empieza así.
export const SEC_GRATIS='__gratis', SEC_QA='__qa';
export const SEC_FILTRO_EMOJI={[SEC_GRATIS]:'🎟️',[SEC_QA]:'🎤'};
export function _secLabelFull(sec){
  if(!sec) return '';
  if(sec===SEC_GRATIS) return '🎟️ '+t('filter_gratis');
  if(sec===SEC_QA) return '🎤 '+t('filter_con_qa');
  const first=sec.split(' ')[0];
  const isEmoji=/^\p{Emoji}/u.test(first)&&!/^[A-Za-z0-9.]/u.test(first);
  const label=_secLabel(sec);
  return isEmoji?`${first} ${label}`:label;
}

// tituloCortes — al partir un título en dos renglones, artículos y preposiciones bajan
// con lo suyo, y un número final no queda solo («Animación / 2»). Un guion tampoco cuelga:
// baja con lo que sigue, y si después va una sola palabra, con la de antes también.
const _DEBILES=new Set('a al ante con de del e el en la las lo los o para por que sin su un una y sobre entre desde hasta hacia the of and an in on to for with'.split(' '));
const _GUION=/^[—–-]$/;
export const tituloCortes=x=>String(x||'').split(' ').reduce((r,w,i,l)=>r+(i?(l[i-1]==='+'||_DEBILES.has(l[i-1].toLowerCase())||(i===l.length-1&&/^\d{1,4}$/.test(w))||_GUION.test(l[i-1])||(i===l.length-2&&_GUION.test(w))?'\u00a0':' '):'')+w,'');
// tituloHTML — el título en pantalla, con jerarquía (29 dic 2026). Un nombre largo entero en
// negrita es un ladrillo, se corte o no. Si trae su propia pausa («… (Primer Bloque)»,
// «A + B + C», «Venezuela: latidos…») lo que sigue baja como subtítulo, más suave; y si arranca
// con lo que ES («Charla: …», «Programa 1: …»), eso sube como antetítulo y lo fuerte es el tema.
// En listas cada nivel tiene su tope de renglones; en la ficha se lee completo.
const _PAUSA=/: | [—–|-] | (?=[+/] )| (?=\([^)]*\)$)| (?="[^"]*"$)|\. /g;
const _GENERICO=/^(clase maestra.*|m[aá]ster ?class|(micro)?taller|taller (central|nuestro talento)|charla( virtual)?|mesa redonda|conversatorio|di[aá]logo|panel|cine ?foro|conferencia|encuentro|lanzamiento|presentación( del libro)?|proyección|exposición|exhibición|laboratorio|caso de estudio|detrás de|premiación|clausura|performance|cortos|shorts|storytellers|tribeca now presents|opening night|closing night|programa \d+)$/i;
// La primera pausa que no deje el nombre a medias («…y proyección de», «Vol», «Prog»).
const _parte=(s,min)=>{
  if(s.length>min) for(const m of s.matchAll(_PAUSA)){
    const a=s.slice(0,m.index), b=s.slice(m.index+m[0].length), u=a.split(' ').pop();
    if(a.length>2&&b.length>2&&(m[0]===': '||!_DEBILES.has(u.toLowerCase()))&&(m[0]!=='. '||(/\p{L}{4}$/u.test(u)&&u!=='Prog'))) return [a,m[0],b];
  }
  return [s,'',''];
};
const _sinMarco=s=>/^(\([^)]*\)|"[^"]*")$/.test(s)?s.slice(1,-1):s;
export function tituloPartes(x){
  const s=String(x||'').replace(/\u00a0/g,' ').trim(), [a,sep,b]=_parte(s,0);
  if(b&&_GENERICO.test(a)&&!/^[+/(]/.test(b)){
    const [c,sep2,d]=_parte(_sinMarco(b),30); return {ante:a,sepA:sep,main:c,sep:sep2,sub:_sinMarco(d)};
  }
  const mas=s.length>30?s.indexOf(' + '):-1; // un compuesto se parte en su primera obra
  const [c,sep3,d]=mas>2?[s.slice(0,mas),' ',s.slice(mas+1)]:_parte(s,30);
  return d?{main:c,sep:sep3,sub:_sinMarco(d)}:{main:s};
}
// Cuántas obras más trae un compuesto: «+ B + C» son 2; «+ 6 Obras», 6.
export const obrasDeMas=sub=>{ const n=/^\+ (\d+) obras?$/i.exec(sub||''); return n?+n[1]:/^\+ /.test(sub||'')?sub.split(/(?:^| )\+ /).length-1:0; };
// tituloFrase — el título DENTRO de una frase (aviso, botón): entero si es corto; si no, su
// nombre principal, cortado entre palabras y sin perder el número que lo distingue.
export function tituloFrase(x,max=40){
  const dt=parseProgramTitle(x||'').displayTitle.replace(/\u00a0/g,' ');
  if(dt.length<=max) return dt;
  // lo que lo distingue de su hermano se queda: «… Programa 2», «… Martes»
  const p=tituloPartes(dt), c=p.main, h=p.sub&&p.sub.length<=12?' '+p.sub:'';
  if(c.length+(h&&p.sep.length+p.sub.length)<=max) return h?c+p.sep+p.sub:c;
  const n=h||/ \d{1,3}$/.exec(c)?.[0]||'', w=c.slice(0,max-n.length+1).split(' ').slice(0,-1);
  while(w.length>1&&_DEBILES.has(w[w.length-1].toLowerCase())) w.pop();
  return w.join(' ').replace(/[\s,;:–—-]+$/,'')+'…'+n;
}
export function tituloHTML(x,cola=''){
  const p=tituloPartes(x), cortes=s=>escXML(tituloCortes(s)), may=s=>cortes(s[0].toUpperCase()+s.slice(1)), corto=p.main.length<=36;
  const nivel=p.ante?(corto?'':' tt-extra'):(corto?' dos':'');
  return `${p.ante?`<span class="tt-ante">${cortes(p.ante)}</span><span class="tt-sep">${p.sepA}</span>`:''}<span class="tt">${p.ante?may(p.main):cortes(p.main)}${cola}</span>${p.sub?`<span class="tt-sep">${p.sep}</span><span class="tt-sub${nivel}">${may(p.sub)}</span>`:''}`;
}
// seccionFila — la sección bajo el título en las listas. Si repite el título (un programa
// que ES su sección: «Muestra de Cortometrajes BIFF Bang»), no se escribe dos veces.
const _plano=x=>String(x||'').replace(/\u00a0/g,' ').trim().toLowerCase();
export const seccionFila=f=>_plano(_secLabel((f&&f.section)||''))===_plano(f&&parseProgramTitle(f.title).displayTitle)?'':_secDosCol(_secLabelFull((f&&f.section)||''));
// El emoji va en su columna: el segundo renglón arranca bajo el texto, no bajo el emoji.
export const _secDosCol=s=>{ const m=s.match(/^(\S*\p{Extended_Pictographic}\S*|\p{RI}{2}) (.+)$/u); return m?`<span class="sec-fila"><span class="sec-emo">${m[1]}</span> <span>${tituloCortes(m[2])}</span></span>`:tituloCortes(s); };

// Escape XML único para todo texto que va dentro de un <text> de SVG data-URI
// (pósters generativos). Sin esto, un '&' (ej. "Apertura & Galas" / "Reunions &
// Retrospectives") o '<'/'>' rompe el XML y el SVG no decodifica (naturalWidth 0).
// Lo reusa _edHdrSVG (helpers.js). Cubierto por tests/unit/poster.test.js.
export function escXML(s){return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

// ── Banda de sección: FUENTE ÚNICA del texto (Fase B) ─────────────────────────
// Editorial (_edHdrSVG, vw=100) y generativo (_buildPosterV16, vw=120) comparten
// ESTE builder: wrap, auto-contraste, escape XML, peso y métricas viven acá una
// sola vez. Antes eran dos implementaciones casi-idénticas que divergían (padding
// 2 vs 8, wrap 14 vs 15, spacing 0.5 vs 0.7) — esa duplicación ERA la inconsistencia.
// Las métricas son ratio de `vw` calibrado para que a vw=120 dé EXACTO lo del
// generativo (FS 6.5, LH 9, padX 8, ls 0.7) → el generativo no cambia y el
// editorial adopta el mismo look. Devuelve {text,lines,lh,fs}: `text` = los <text>;
// el caller compone el <svg> (y, en generativo, el <rect> de banda).
//   mode 'center' → centrado vertical en una banda de alto `bandH` (generativo).
//   mode 'top'    → anclado arriba, para el <svg> propio del editorial.
// wrap a 15ch mantiene la línea más ancha ≤15; secciones que superan 2 líneas
// exigen `sectionShort` (gate [seccion-larga]).
// _BAND_FS/_LH/_PADX/_LS murieron con la banda-losa (§6.0): el tamaño ya no es
// un ratio fijo del ancho. _BAND_MAXCH sigue vivo como default de _bandWrap.
const _BAND_MAXCH=16;

// ── Regla de lecturabilidad del corte de línea (regla de Juan) ────────────────
// Cada línea debe tener sentido por sí sola y NINGUNA línea (salvo la última)
// termina en palabra débil: conjunción, preposición o artículo. Esas arrastran
// a la línea siguiente junto al sustantivo que introducen. Ej.:
//   "Competencia De Cortometrajes" → [Competencia / De Cortometrajes]  (no "…De /")
//   "Tributo Ben Rivers"           → [Tributo / Ben Rivers]            (nombre junto)
//   "¿Qué es la ficción?"          → [¿Qué es / la ficción?]          (no "…la /")
// Acentos normalizados (según→segun, qué→que) para el match; "que" NO es débil
// (interrogativo/relativo válido a fin de línea). Reemplaza el corte greedy que
// partía donde cayera. Elige el corte con menos líneas, sin débiles al final y
// más balanceado (búsqueda exhaustiva — las etiquetas tienen pocas palabras).
const _BAND_WEAK=new Set(['el','la','lo','los','las','un','una','unos','unas','y','e','o','u','ni',
  'de','del','al','a','ante','bajo','con','contra','desde','en','entre','hacia','hasta','para','por',
  'segun','sin','sobre','tras','the','an','of','and','or','nor','to','in','on','at','for','with','by','from','into','over','under']);
export function _bandWrap(s, maxCh=_BAND_MAXCH){
  const words=s.split(/\s+/), n=words.length;
  if(n<=1) return words;
  const norm=w=>w.toLowerCase().replace(/[^\p{L}]/gu,'').normalize('NFD').replace(/[̀-ͯ]/g,'');
  // débil = conjunción/preposición/artículo O un guión separador suelto (–—-):
  // ninguno puede colgar al final de línea; bindean hacia el sustantivo que sigue.
  const isWeak=w=>/^[·–—-]+$/.test(w)||_BAND_WEAK.has(norm(w));
  if(n>13){ // guard: partición exhaustiva sólo para etiquetas normales
    const L=[]; let cur=''; for(const w of words){ if(cur&&(cur+' '+w).length>maxCh){L.push(cur);cur=w;} else cur=cur?cur+' '+w:w; } if(cur)L.push(cur); return L;
  }
  let best=null;
  for(let mask=0; mask<(1<<(n-1)); mask++){
    const lines=[]; let cur=[words[0]];
    for(let i=1;i<n;i++){ if(mask&(1<<(i-1))){lines.push(cur);cur=[words[i]];} else cur.push(words[i]); }
    lines.push(cur);
    const lens=lines.map(l=>l.join(' ').length);
    let overflow=0, weak=0;
    for(const L of lens) if(L>maxCh) overflow+=L-maxCh;
    for(let i=0;i<lines.length-1;i++) if(isWeak(lines[i][lines[i].length-1])) weak++;
    const imbal=Math.max(...lens)-Math.min(...lens);
    // débil (regla dura) pesa más que una línea extra; overflow evita reventar el ancho.
    const score=lines.length*1000 + weak*1500 + overflow*400 + imbal;
    if(!best || score<best.score) best={score, texts:lines.map(l=>l.join(' '))};
  }
  return best.texts;
}

// ── Motor de ajuste tipográfico (POSTERS.md §6.0) ────────────────────────────
// La tipografía se ajusta AL ESPACIO, no a una constante: antes _BAND_FS daba
// 4,55px en la tarjeta real, igual para «FICCIÓN» que para un nombre de 43
// caracteres. Se calcula en el viewBox (determinista, sin tocar el DOM) con un
// estimador de ancho por carácter; como es aproximado, el test mide el tamaño
// REAL en la tarjeta de 84px — ahí se ve si el estimador miente.
const _CHW_UPPER={'I':.30,'J':.45,'L':.55,'M':.92,'W':.92,'1':.42,' ':.26,'·':.32,'-':.35,'–':.5,'.':.28,',':.28,':':.28,'&':.75,'Í':.30,'Ó':.7,'Á':.68,'É':.62,'Ú':.7,'Ñ':.72};
const _CHW_LOWER={'i':.28,'j':.28,'l':.28,'t':.35,'f':.34,'r':.4,'m':.86,'w':.72,' ':.26,'·':.32,'-':.35,'.':.26,',':.26,'I':.3,'M':.9,'W':.9};
function _emWidth(str, upper){
  // 0.66 medido con getBBox sobre el <text> YA RENDERIZADO (no con canvas: ahí
  // el bold sintetizado mide de menos y el primer intento subestimaba hasta un
  // 19% — «CHARLA» real da 0.739 em/char y se salía de la tarjeta).
  const T=upper?_CHW_UPPER:_CHW_LOWER, def=upper?.66:.55;
  let w=0;
  for(const ch of String(str)) w += T[ch] !== undefined ? T[ch] : (upper ? def : (ch===ch.toUpperCase()&&ch!==ch.toLowerCase() ? .68 : def));
  return w;
}
// Devuelve {lines, fs, lh} con el MAYOR tamaño que entra en la caja. El corte de
// línea lo sigue decidiendo _bandWrap (regla de Juan: ninguna línea, salvo la
// última, termina en palabra débil) — acá solo se le dice cuántos caracteres
// caben a ese tamaño, y después se verifica el ancho REAL de cada línea.
// _lineaSVG — una línea que NO puede cruzar la línea de margen. Cuando el corte
// no logra evitarlo —la regla de Juan prohíbe dejar «de» al final, así que «DE
// CORTOMETRAJES» viaja pegado— se fija el ancho con textLength y el navegador
// condensa unos puntos. Solo se activa ahí; el resto se dibuja sin tocar.
function _lineaSVG(txt, {x, y, fs, ls, fill, boxW, upper}){
  const est=(_emWidth(txt,upper)*fs+txt.length*ls)*1.12;
  const tope=boxW*0.98;
  const ajuste=est>tope?` textLength="${(+tope).toFixed(2)}" lengthAdjust="spacingAndGlyphs"`:'';
  return `<text x="${+x.toFixed(2)}" y="${+y.toFixed(2)}" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="${+fs.toFixed(2)}" font-weight="800" letter-spacing="${+ls.toFixed(2)}" fill="${fill}"${ajuste}>${escXML(txt)}</text>`;
}

export function _fitLines(str, {boxW, boxH, maxLines, fsMax, fsMin, lhRatio=1.16, lsEm=0, upper=false}){
  const s=String(str||'').trim();
  if(!s) return {lines:[], fs:0, lh:0};
  for(let fs=fsMax; fs>=fsMin; fs-=0.25){
    const perChar=fs*lsEm;
    const maxCh=Math.max(4, Math.floor(boxW/(fs*(upper?.66:.55)+perChar)));
    const L=_bandWrap(s, maxCh);
    if(L.length>maxLines) continue;
    const lh=fs*lhRatio;
    if(L.length*lh>boxH) continue;
    // 8% de resguardo (Juan, 19 ago: «los textos llegan demasiado al borde»). El
    // estimador es aproximado y el margen de 0,75u es una regla de retícula, no
    // una sugerencia: el test mide el bbox REAL de cada línea y exige que ninguna
    // cruce la línea de margen. Pasarse se VE; quedarse corto, no.
    // El estimador es aproximado y su error NO es simétrico: quedarse corto se ve
    // (texto tocando el borde), sobrar no. Por eso se mide con un factor de
    // seguridad —el peor caso observado, «CHARLA», mide 1,12× el promedio— y la
    // caja se respeta al 98%. El test mide el bbox REAL contra la línea de margen.
    if(L.some(l=>(_emWidth(l,upper)*fs+l.length*perChar)*1.12>boxW*0.98)) continue;
    return {lines:L, fs:+fs.toFixed(2), lh:+lh.toFixed(2)};
  }
  // Suelo: no cabe ni al mínimo → se recorta a maxLines con elipsis. El ancho no
  // se re-verifica acá A PROPÓSITO: quien garantiza el margen es _lineaSVG (una
  // sola vez, para todas las líneas). Un segundo cinturón acá era redundante —
  // ninguna mutación podía matarlo, que es la señal de que no defendía nada.
  const lh=fsMin*lhRatio;
  const L=_bandWrap(s, Math.max(4, Math.floor(boxW/(fsMin*(upper?.66:.55)))));
  const K=L.slice(0,maxLines);
  if(L.length>maxLines) K[maxLines-1]=K[maxLines-1].replace(/[\s.,;:–—-]+$/,'')+'…';
  return {lines:K, fs:fsMin, lh:+lh.toFixed(2)};
}

// _datoCompuesto — el pie de un programa dice cuántas obras trae.
// Juan, 24 ago 2026: un compuesto de tres obras decía «99 min», el mismo pie que
// una obra sola. La Forma C ya lo resolvió («2 obras · 77 min»); esto se lo da a
// la Forma A. El conteo sale del « + » CON espacios — el separador que usan los
// títulos compuestos reales (Cinemancia: 14 de 32)— para no confundir un «+»
// interno de un nombre. El sustantivo sale de misc_peliculas —mismo dueño de
// vocabulario— y no de un literal: en inglés las cards decían «2 obras · 93 min».
// La Forma C (slotPosterParts) llevaba el mismo literal y se localiza CON esta,
// como este comentario decía que había que hacer.
export function _datoCompuesto(title, duration){
  const _partes=String(title||'').split(/\s\+\s/);
  if(_partes.length<2) return duration||'';
  return `${_partes.length} ${t('misc_peliculas')}${duration?` · ${duration}`:''}`;
}

// _seccionPartes — separa el rótulo de la FIRMA en una sección curada.
// Cinemancia escribe la curaduría dentro del nombre de sección: «La primavera
// llega para los que esperan. El cine de José Luis Torres Leiva». En el póster,
// ese rótulo moría en 84px justo donde va el autor («…EL CINE DE JOSÉ…»).
//
// La firma se reconoce ESTRICTA, no por cualquier punto: solo si tras la primera
// oración viene «Curaduría…» / «El cine de…» (o su inglés) o un nombre propio
// corto (≤4 palabras, todas capitalizadas — «Sergio Navarro»). Sin eso, el punto
// es parte del nombre y NO se parte: «Programa 1. El espesor de las formas» es
// un solo rótulo, no un rótulo con firma — partirlo por el punto a secas habría
// convertido «El espesor de las formas» en curador.
export function _seccionPartes(label){
  const _l=String(label||'').trim();
  const _i=_l.indexOf('. ');
  if(_i<0) return {rotulo:_l, firma:null};
  const _rot=_l.slice(0,_i), _resto=_l.slice(_i+2).trim();
  const _esFirma=/^(curadur[ií]a|curated|el cine de|the cinema of|o cinema de)/i.test(_resto)
    || (_resto.split(/\s+/).length<=4 && _resto.split(/\s+/).every(w=>/^[A-ZÁÉÍÓÚÑÜ]/.test(w)));
  return _esFirma ? {rotulo:_rot, firma:_resto} : {rotulo:_l, firma:null};
}

// ── LA MINI — el generativo en superficies de 56px (mejora 1, Apple Music) ──
// Regla oficial que la motiva: «legible en TODO el rango de tamaños» (Curator
// Best Practices). Medido: en el chip de la lista el póster entero escalado
// dejaba la sección en 3,3px y el dato en 2,8px — ruido que además REPITE lo
// que la fila ya dice al lado (anti-repetición). La mini responde con UNA voz:
//  · SERIE (título con «Programa N»): el ordinal a 5u — legible de verdad.
//  · Obra o programa con nombre: la BOLETA vacía, la misma de la ficha. Las
//    formas geométricas al azar se eliminaron (Juan, 31 oct 2026: «un poco
//    random»; todo lo que no tiene afiche habla con las formas aprobadas).
// El GRID NO CAMBIA (decisión de Juan, 25 ago): la marca ahí era «demasiado
// ruidosa, minimalismo cero». La mini vive solo donde el título va al lado.
export function _buildPosterMini({accent, title, esPrograma}){
  const VW=120, VH=180, U=15, M=11.25;
  const _acc=accent||'#D85A30';
  const base=`<defs><radialGradient id="lz" cx="1" cy="1" r="1">`
    +`<stop offset="0" stop-color="${_acc}" stop-opacity=".28"/>`
    +`<stop offset="1" stop-color="${_acc}" stop-opacity="0"/>`
    +`</radialGradient></defs>`
    +`<rect width="${VW}" height="${VH}" fill="#0B0A08"/>`
    +`<rect width="${VW}" height="${VH}" fill="url(#lz)"/>`
    +`<rect width="${VW}" height="${0.25*U}" fill="${_acc}"/>`;
  let cuerpo='';
  const _m=esPrograma&&String(title||'').match(/(?:programa|program|programme|prog\.?|pgm)\s*0?(\d+)/i);
  if(_m){
    cuerpo=`<text x="${M}" y="${VH-M}" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="${5*U}" font-weight="800" fill="#F0EDE8">${escXML(_m[1])}</text>`;
  } else {
    // Sin ordinal: la boleta vacía, la misma de la ficha (Juan, 31 oct 2026:
    // las figuras geométricas al azar se eliminan por completo).
    return _posterForma({forma:'boleta', accent:_acc, title:'', dato:''});
  }
  return 'data:image/svg+xml,'+encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}">${base}${cuerpo}</svg>`);
}

export function _buildPosterV16({accent, headerLabel, title, num, dato, firma, kindLabel}){
  // ── Póster nuestro — anatomía aprobada (POSTERS.md §6.0, Juan 18 ago 2026) ──
  // Retícula: u = ancho/8 → 8u × 12u. Margen 0,75u. Filete de sección de 0,25u a
  // sangre. Sección arriba, título anclado abajo, dato al pie, luz abajo a la
  // derecha. La tipografía se ajusta al espacio (_fitLines), no a una constante.
  //
  // Lo que murió acá: la banda de color como losa (el color de sección pasó al
  // filete y a la propia tipografía), el chevron (a 84px era suciedad) y el
  // número gigante — que era un DATO y ahora vive como tal, en el pie.
  //
  // La LUZ hereda el acento de sección (Juan, 24 ago 2026 — auditoría con
  // Cinemancia): era ámbar fija en los 32 generativos del festival y una pared
  // de Forma A se veía monótona. Con la luz en el color de sección, Competencia
  // se distingue de Iluminaciones de un golpe de vista, sin tocar la retícula.
  // Es la doctrina de color ambiental, aplicada al generativo.
  const VW=120, VH=180, U=VW/8;              // 15
  const M=0.75*U, CW=VW-2*M;                 // margen 11.25 · caja de contenido 97.5
  const round=n=>+n.toFixed(2);
  const FONT='-apple-system,BlinkMacSystemFont,sans-serif';

  // Sección — la mayor que quepa en 6,5u × 3,4u, máx 3 líneas
  // Tope de 15px en la tarjeta de 84 (decisión de Juan, 18 ago) = 21,43 en el
  // viewBox: «la mayor que quepa» sin techo llevaba «CHARLA» a 17,9px, más grande
  // que el título de la obra. El techo mantiene la jerarquía: la sección orienta,
  // el título es el protagonista.
  // EL TÍTULO NO REPITE LA SECCIÓN (Juan: «una regla que he repetido mil veces
  // y nunca la aplican» — 24 ago 2026). Si el título arranca con el nombre del
  // rótulo («Competencia de cortometrajes Programa 1» bajo COMPETENCIA DE
  // CORTOMETRAJES), el prefijo se recorta y queda «Programa 1», grande y limpio:
  // la sección ya lo dijo arriba. Comparación sin acentos/case; solo prefijo
  // EXACTO — nada de adivinar coincidencias parciales. Si el recorte deja vacío,
  // se conserva el título original.
  const _norm=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  {
    const _nt=_norm(title), _nh=_norm(headerLabel);
    if(_nh&&_nt.startsWith(_nh)){
      const _tras=String(title).trim().slice(String(headerLabel).trim().length);
      // Con rótulo de TIPO la palabra puede ser la CABEZA de la frase y no un
      // prefijo: «Encuentro Internacional de…» quedaba «Internacional de…», a
      // media frase. Ahí solo se recorta si sigue un separador («Seminario ·
      // Apreciación…»). Las secciones conservan la regla exacta de siempre.
      const _hayCorte=!kindLabel||/^\s*[·:—–-]/.test(_tras);
      const _resto=_tras.replace(/^[\s·:—–-]+/,'');
      if(_resto&&_hayCorte) title=_resto;
    }
    // Eco en MEDIO con forma de ETIQUETA: «Nombre — Debate: pregunta» bajo DEBATE.
    // El recorte de arriba solo mira el PREFIJO, así que este sobrevivía y la
    // palabra salía dos veces en 4 cm² (Cinemancia). Se va el rótulo con sus dos
    // puntos; el guion queda, que sigue separando nombre de pregunta. SOLO esa
    // forma: «Tercera charla…» y «…: Taller de Herramientas» no la tienen. Match
    // sobre el título CRUDO — ningún rótulo de tipo lleva acentos.
    if(kindLabel&&String(headerLabel||'').trim()){
      const _lbl=String(headerLabel).trim().replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const _re=new RegExp('(\\s[—–-]\\s*)'+_lbl+'\\s*:\\s*','i');
      const _t2=String(title).replace(_re,'$1');
      if(_t2.trim()&&_t2!==String(title)) title=_t2;
    }
  }
  // MISMA REGLA, EL ECO AL FINAL (Juan, 24 ago 2026 — lo cazó en Cinemancia).
  // El recorte de arriba solo mira el PREFIJO, y en Cinemancia el eco venía por
  // el otro lado: sección «Programa 1. El espesor de las formas» con título
  // «Fuera de competencia programa 1» → «Programa 1» dos veces en el mismo
  // póster. Si la sección YA identifica el programa, el título no lo repite,
  // quede donde quede: acá se recorta el identificador final y queda «Fuera de
  // competencia». No se pierde nada — el número lo dice la sección, arriba y
  // grande.
  // Solo actúa cuando la sección nombra ESE MISMO número: «programa 2» bajo
  // «Programa 1» se conserva, porque ahí el número SÍ informa (son distintos).
  {
    const _m=String(title).trim().match(/[\s·:—-]*\b(?:programa|program|programme)\s*(\d+)\s*$/i);
    if(_m){
      const _nEnSeccion=_norm(headerLabel).match(/\b(?:programa|program|programme)\s*(\d+)\b/);
      if(_nEnSeccion&&_nEnSeccion[1]===_m[1]){
        const _resto=String(title).trim().slice(0,_m.index).replace(/[\s·:—-]+$/,'');
        if(_resto) title=_resto;
      }
    }
  }
  const SEC_FS_MAX=15*VW/84;
  // REGLA DE CARGA (Juan, 24 ago 2026): el póster habla con TRES voces —
  // sección ≤2 líneas, cuerpo, pie de UNA línea. La sección bajó de 4 líneas a
  // 2: con 4, los rótulos curados se comían medio póster y aun así morían en
  // «…»; la primera oración (via _seccionPartes, en los llamadores) cabe en 2.
  const sec=_fitLines(String(headerLabel||'').toUpperCase(),
    {boxW:CW, boxH:3.4*U, maxLines:2, fsMax:Math.min(SEC_FS_MAX, 3.4*U/1.16), fsMin:7, lhRatio:1.16, lsEm:0.02, upper:true});
  // fsMin bajó de 9 a 7 CON el techo de 2 líneas (24 ago): a fsMin 9, «LA
  // PRIMAVERA LLEGA PARA LOS QUE ESPERAN» necesitaba 3 líneas y el motor
  // recortaba con «…» — y recortar una sección está prohibido (§6.0). A 7
  // (≈4,9px en la card de 84) el rótulo entero cabe en dos líneas. Preferimos
  // pequeño y completo a grande y mutilado.
  const secY=1*U+sec.fs;                     // primera línea base a 1u
  const secText=sec.lines.map((l,i)=>_lineaSVG(l,
    {x:M, y:secY+i*sec.lh, fs:sec.fs, ls:sec.fs*0.02, fill:accent, boxW:CW, upper:true})).join('');

  // Dato al pie (5% del ancho, gris). El `num` de los programas —«PGM 05», «MAR
  // 18»— ES un dato: deja de ser un número de 32px en el centro.
  //
  // Y si no hay título, el dato PASA AL LUGAR DEL TÍTULO: sin eso, los programas
  // con `untitled` quedaban con la sección y nada más.
  const _tituloVacio=!String(title||'').trim();
  const _datoCrudo=String(dato||num||'').trim();
  const datoStr=_tituloVacio?'':_datoCrudo;
  const datoFS=VW*0.05;
  // La línea base va ARRIBA del margen por el descendente (~0,22em): apoyarla
  // justo en 11,25u metía las colas de la «g» y la «p» fuera de la retícula.
  const datoY=VH-M-datoFS*0.30;
  const datoText=datoStr
    ? _lineaSVG(datoStr, {x:M, y:datoY, fs:datoFS, ls:datoFS*0.02, fill:'#888', boxW:CW, upper:false})
    : '';
  // FIRMA de curaduría — línea propia en itálica sobre el dato, a 1,5·fs. Solo
  // llega cuando el llamador la permite (título simple: la regla de carga manda
  // que con pila de obras la firma CEDE y vive en la ficha, no en el póster).
  const _firmaStr=String(firma||'').trim();
  const firmaY=_firmaStr?(datoStr?datoY-datoFS*1.5:datoY):null;
  const firmaText=_firmaStr
    ? `<text x="${M}" y="${round(firmaY)}" font-family="${FONT}" font-size="${datoFS}" font-style="italic" font-weight="600" fill="#888">${escXML(_firmaStr)}</text>`
    : '';

  // Título — anclado abajo, sobre el dato (y sobre la firma si la hay)
  const tTop=_firmaStr?firmaY-datoFS*1.6:(datoStr?datoY-datoFS*1.6:datoY);
  const _titulo=_tituloVacio?_datoCrudo:String(title||'').trim();
  const _obras=_titulo.split(/\s\+\s/).map(x=>x.trim()).filter(Boolean);

  // ── LA PILA (Juan, 24 ago 2026) ───────────────────────────────────────────
  // «El + no es un título: es una pila de obras». Un compuesto llegaba como una
  // frase y el motor lo partía donde caía: «La tempestá + No contéis con los
  // dedos + Vampir Cuadecuc» rompía a mitad de un nombre y moría en elipsis.
  // El cartel de un programa doble nunca tipografía así: apila las obras.
  //
  // Retícula (medida con Juan sobre grid y rulers, no a ojo):
  //  · todas las obras al MISMO cuerpo — hermanas iguales: el menor de los
  //    ajustes individuales. Una obra corta no puede gritar más que su vecina.
  //  · 1u exacto entre bloques; el «+» vive EN ese gap, a 0,6u, al margen
  //    izquierdo como todo el sistema, en el color de la sección.
  //  · la pila crece hacia arriba desde la misma base que el título de §6.0 —
  //    no inventa anclas nuevas.
  //  · FRONTERA 2–3 obras, la misma de la forma C. Con 4+ el cuerpo caería a un
  //    tamaño ilegible: se conserva la forma de siempre y el pie ya dice
  //    «4 obras» (_datoCompuesto), que es la información que salva el caso.
  const _esPila=_obras.length>=2&&_obras.length<=3;
  let ttlText, ttl;
  if(_esPila){
    const GAP=U;
    const PILA_FS_MAX=16;                    // tope de cuerpo de la pila (Juan)
    // TECHO REAL, MEDIDO: la pila no vive en la caja de 2,4u del título — crece
    // hacia arriba por aire vacío (la Forma A no tiene campo de imagen). Su
    // único límite por arriba es el bloque de sección YA AJUSTADO, no una
    // constante inventada: fondo de la sección + 0,5u de aire para descendentes.
    const _techo=secY+(sec.lines.length-1)*sec.lh+0.5*U;
    const _presupuesto=tTop-_techo;
    // EL PRESUPUESTO SE REPARTE POR USO REAL, NO EN PARTES IGUALES (Juan, 24
    // ago). Darle a cada obra un tercio exacto del alto castigaba a las tres por
    // culpa de una: con dos nombres de una línea y uno de dos, sobraban ~3,7u de
    // aire muerto y la pila igual se dibujaba pequeña. Ahora el alto no acota el
    // ajuste individual (boxH abierto): las líneas de cada obra las decide su
    // ANCHO, que es lo único que de verdad la limita, y el presupuesto se cobra
    // una sola vez, sobre el alto que la pila realmente ocupa.
    const _ajusta=(f)=>_obras.map(o=>_fitLines(o,
      {boxW:CW, boxH:1e4, maxLines:2, fsMax:f, fsMin:f, lhRatio:1.2, lsEm:-0.02, upper:false}));
    const _altoDe=(re,f)=>re.reduce((a,x)=>a+x.lines.length*f*1.2,0)+GAP*(_obras.length-1);
    // Cuerpo común = el MENOR de los ajustes individuales: mandan las anchas.
    let _fs=Math.min(PILA_FS_MAX, ..._obras.map(o=>_fitLines(o,
      {boxW:CW, boxH:1e4, maxLines:2, fsMax:PILA_FS_MAX, fsMin:9, lhRatio:1.2, lsEm:-0.02, upper:false}).fs));
    let _re=_ajusta(_fs);
    // Y ahora sí, el techo: se baja el cuerpo de a poco hasta que la pila entera
    // quepa bajo la sección. Este lazo SÍ vive —el de la primera versión era
    // código muerto porque la caja de cada obra ya lo adelantaba— y se prueba con
    // el peor caso real: tres nombres medianos bajo un rótulo de dos líneas.
    // Suelo 9: por debajo no se lee, y el pie ya salva el caso con «N obras».
    while(_fs>9 && _altoDe(_re,_fs)>_presupuesto){
      _fs=Math.max(9, +(_fs-0.25).toFixed(2));
      _re=_ajusta(_fs);
    }
    const _lh=_fs*1.2;
    const _alto=_altoDe(_re,_fs);
    let _y=tTop-_alto;                                     // crece hacia arriba
    const _partes=[];
    _re.forEach((f,i)=>{
      f.lines.forEach(l=>{ _y+=_lh;
        _partes.push(_lineaSVG(l,{x:M, y:_y, fs:_fs, ls:_fs*-0.02, fill:'#F0EDE8', boxW:CW, upper:false})); });
      if(i<_re.length-1){
        // el «+» centrado en el gap: 0,6u, apoyado en su tercio para ópticamente
        // caer en el medio del aire, no en su borde superior. Subió de 0,5u a
        // 0,6u (Juan, 24 ago): a 0,5u quedaba casi un punto — leía como suciedad
        // antes que como el signo que une dos obras.
        const _fsMas=0.6*U;
        _partes.push(`<text x="${round(M)}" y="${round(_y+GAP*0.5+_fsMas*0.35)}" font-family="${FONT}" font-size="${round(_fsMas)}" font-weight="800" fill="${accent}">+</text>`);
        _y+=GAP;
      }
    });
    ttlText=_partes.join('');
    ttl={fs:_fs, lines:_re.flatMap(f=>f.lines)};
  } else {
    ttl=_fitLines(_titulo,
      {boxW:CW, boxH:2.4*U, maxLines:4, fsMax:2.4*U/1.2, fsMin:12, lhRatio:1.2, lsEm:-0.02, upper:false});
    // fsMin=12 (≈8,4px en tarjeta) es SUELO DE LEGIBILIDAD: por debajo se recorta
    // con elipsis en vez de encoger hasta lo ilegible. La sección usa un suelo más
    // bajo a propósito — recortar el nombre del festival está prohibido.
    const tStartY=tTop-(ttl.lines.length-1)*ttl.lh;
    ttlText=ttl.lines.map((l,i)=>_lineaSVG(l,
      {x:M, y:tStartY+i*ttl.lh, fs:ttl.fs, ls:ttl.fs*-0.02, fill:'#F0EDE8', boxW:CW, upper:false})).join('');
  }

  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}">
    <defs><radialGradient id="lz" cx="1" cy="1" r="1">
      <stop offset="0" stop-color="${accent}" stop-opacity=".28"/>
      <stop offset="1" stop-color="${accent}" stop-opacity="0"/>
    </radialGradient></defs>
    <rect width="${VW}" height="${VH}" fill="#0B0A08"/>
    <rect x="${round(VW*0.45)}" y="${round(VH*0.55)}" width="${round(VW*0.55)}" height="${round(VH*0.45)}" fill="url(#lz)"/>
    <rect width="${VW}" height="${round(0.25*U)}" fill="${accent}"/>
    ${secText}
    ${ttlText}
    ${firmaText}${datoText}
  </svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

// ── MESA DE LUZ — el póster de los programas (Juan, 31 oct 2026) ────────────
// Reemplaza a la Escalera (spec .specify/features/mesa-de-luz/spec.md). Las
// obras del programa, en orden de catálogo, quedan sueltas sobre la mesa, cada
// una a una altura distinta. Sin tope de obras y sin dejar a nadie afuera:
//   afiche  → el afiche con un filo oscuro
//   foto    → boleta negra con el fotograma arriba
//   nada    → boleta negra
// Negro y luz de sección, como las demás tarjetas (Juan, 31 oct: el gris y el
// hueso «se salen de la identidad»).
// La boleta va siempre ENCIMA de lo que pisa. Este builder SOLO dibuja: qué es
// cada obra lo decide slotPosterParts (helpers), dueño del modelo.
// MARKUP INLINE, no data-uri: lleva <image> remotos, y un SVG dentro de <img>
// no carga recursos. Por eso cada id lleva el UID del póster: en la grilla hay
// muchas mesas en el mismo documento y `url(#id)` resuelve al primero.
let _mesaN=0;
export function makeMesaDeLuzSVG({modules, accent, dato, semilla}){
  const VW=120, VH=180, MESA='#100E0C', FILO='#2A2622';
  const r=n=>+(+n).toFixed(2);
  const n=modules.length;
  // UID por DIBUJO, no por contenido: la misma mesa se pinta en la grilla y en
  // la lista, y si una de las dos copias está oculta (display:none) sus
  // <filter> no se resuelven — y el navegador NO dibuja lo que los usa. Con ids
  // iguales, la copia visible apuntaba a los filtros de la oculta y salía vacía
  // (medido en la grilla de Jardín y FICIDI, 31 oct).
  const UID='mdl'+Math.abs(_djb2(modules.map(m=>m.kind+(m.src||m.title||'')).join('|')+n)).toString(36)+'_'+(++_mesaN).toString(36);
  const rnd=_mulberry32(_djb2(String(semilla||modules.map(m=>m.title||'').join('|'))));
  // ±9° con 4 o menos; ±5° de 5 a 7; ±7° con 8 o más, que si no se lee como
  // cuadrícula y deja de ser una mesa (Juan, 31 oct).
  const giro=n<=4?18:n>=8?14:10;
  const top=8.6, bot=17, side=5.4;
  // Filas parejas, las más llenas al medio (7 → 2-3-2): ningún afiche solo abajo.
  const cols=Math.ceil(Math.sqrt(n)), rows=Math.ceil(n/cols);
  const cnt=Array(rows).fill(Math.floor(n/rows));
  let extra=n-cnt.reduce((a,b)=>a+b,0);
  const orden=[...Array(rows).keys()].sort((a,b)=>Math.abs(a-(rows-1)/2)-Math.abs(b-(rows-1)/2));
  for(let j=0;extra>0;j++,extra--) cnt[orden[j]]++;
  const huecos=[]; cnt.forEach((q,fila)=>{ for(let k=0;k<q;k++) huecos.push([k,fila,q]); });
  const cw=(VW-2*side)/cols, ch=(VH-top-bot)/rows;
  let tw=Math.min(cw*1.06, ch*1.04/1.5);
  const centros=[];
  if(n===2){                                               // dos grandes cruzados
    tw=VW*0.56;
    centros.push([VW*0.37, top+tw*0.75+2], [VW*0.63, VH-bot-tw*0.75-2]);
  } else {
    huecos.forEach(([k,fila,q])=>{
      const off=(cols-q)*cw/2;
      centros.push([side+off+k*cw+cw/2+(rnd()-.5)*cw*.06, top+fila*ch+ch/2+(rnd()-.5)*ch*.06]);
    });
  }
  const th=tw*1.5, rad=tw*0.13, filo=tw*0.025;
  // Tres alturas de sombra: hacia arriba a la derecha, lejos de la luz.
  const sombra=(id,e)=>{
    const q=tw/110*e;
    const capa=(dx,dy,sd,op)=>`<feDropShadow dx="${r(dx)}" dy="${r(dy)}" stdDeviation="${r(sd)}" flood-color="#000" flood-opacity="${op}"/>`;
    return `<filter id="${id}" x="-60%" y="-60%" width="220%" height="220%">`
      +capa(.8*tw/110,-.5*tw/110,.75*tw/110,.55)+capa(7*q,-4*q,7*q,.42)+capa(18*q,-10*q,18*q,.45)+capa(30*q,-16*q,30*q,(.2+.2*e).toFixed(2))+`</filter>`;
  };
  const niveles=[.55,.95,1.35];
  let defs=niveles.map((e,i)=>sombra(`${UID}-s${i}`,e)).join('');
  defs+=`<radialGradient id="${UID}-luz" cx=".62" cy="1" r=".75"><stop offset="0" stop-color="${accent}" stop-opacity=".34"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>`
    +`<filter id="${UID}-hl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="${r(tw*0.14)}"/></filter>`
    +`<radialGradient id="${UID}-bl" cx="1" cy="1" r="1"><stop offset="0" stop-color="${accent}" stop-opacity=".12"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient>`
    +`<filter id="${UID}-gr"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="1"/><feColorMatrix values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 .22 0"/></filter>`;
  const piezas=modules.map((m,i)=>{
    const [cx,cy]=centros[i], x=cx-tw/2, y=cy-th/2;
    const rot=(rnd()-.5)*giro, nivel=Math.min(2,Math.floor(i/Math.max(1,n)*3));
    const id=`${UID}_${i}`;
    defs+=`<clipPath id="${id}"><rect x="${r(x)}" y="${r(y)}" width="${r(tw)}" height="${r(th)}" rx="${r(rad)}"/></clipPath>`;
    let cuerpo;
    if(m.kind==='afiche'){
      cuerpo=`<rect x="${r(x)}" y="${r(y)}" width="${r(tw)}" height="${r(th)}" rx="${r(rad)}" fill="${FILO}"/>`
        +`<image ${hrefMesa(m.src,escXML(m.src))} x="${r(x+filo)}" y="${r(y+filo)}" width="${r(tw-2*filo)}" height="${r(th-2*filo)}" preserveAspectRatio="xMidYMid slice" clip-path="url(#${id})"/>`;
    } else {
      // La boleta, como afuera de la mesa (Juan, 31 oct: el hueso «se sale de
      // la identidad»): negro con la luz de sección, (fotograma), título si hay
      // lugar, troquel y talón delgado del color de la sección.
      const pad=tw*0.09, trY=y+th*0.88;
      let foto='', tTop=y+pad;
      if(m.kind==='foto'&&m.src){
        const fw=tw-2*pad, fh=fw*9/16;
        foto=`<image ${hrefMesa(m.src,escXML(m.src))} x="${r(x+pad)}" y="${r(y+pad)}" width="${r(fw)}" height="${r(fh)}" preserveAspectRatio="xMidYMid slice"/>`;
        tTop+=fh+pad*0.6;
      }
      let ttl='';
      // Desde 5 obras la boleta mide menos de 40 y el título ya no se lee —
      // pero va igual, diminuto, como TEXTURA: con muchas obras tampoco los
      // afiches se leen, solo se ve que son obras distintas (Juan, 1 nov 2026).
      // Una línea que no cabe se corta con «…» dentro de la boleta.
      if(m.title){
        const fs=tw/9, bw=tw-2*pad, W=_medidor(fs), L=_fitLines(String(m.title),{boxW:bw, boxH:1e4, maxLines:3, fsMax:fs, fsMin:fs, lhRatio:1.12});
        L.lines=L.lines.map(l=>{ if(W(l)<=bw) return l; let c=l; while(c.length>1&&W(c+'…')>bw) c=c.slice(0,-1); return c.trimEnd()+'…'; });
        ttl=L.lines.map((l,j)=>`<text x="${r(x+pad)}" y="${r(tTop+fs*0.9+j*L.lh)}" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="${r(fs)}" font-weight="800" fill="#F0EDE8">${escXML(l)}</text>`).join('');
      }
      const mu=tw*0.05;
      cuerpo=`<g clip-path="url(#${id})"><rect x="${r(x)}" y="${r(y)}" width="${r(tw)}" height="${r(th)}" fill="#100E0C"/>`
        +`<rect x="${r(x)}" y="${r(y)}" width="${r(tw)}" height="${r(th)}" fill="url(#${UID}-bl)"/>`+foto+ttl
        +`<line x1="${r(x+pad*0.8)}" y1="${r(trY)}" x2="${r(x+tw-pad*0.8)}" y2="${r(trY)}" stroke="#F0EDE8" stroke-opacity=".22" stroke-width="${r(tw*0.012)}" stroke-dasharray="${r(tw*0.03)} ${r(tw*0.03)}"/>`
        +`<circle cx="${r(x)}" cy="${r(trY)}" r="${r(mu)}" fill="${MESA}"/><circle cx="${r(x+tw)}" cy="${r(trY)}" r="${r(mu)}" fill="${MESA}"/>`
        +`<rect x="${r(x)}" y="${r(y+th*0.955)}" width="${r(tw)}" height="${r(th*0.045)}" fill="${accent}"/></g>`;
    }
    // Borde de luz: una línea clara del lado de la luz.
    // Sobre negro la sombra casi no se ve: la profundidad la da la LUZ, con un
    // halo de sección detrás de las obras más altas. Sin bordes de luz: sobre
    // el negro se leían como una línea de más (Juan, 31 oct).
    // La boleta tampoco lleva halo: su color ya está en el talón. Y su luz
    // interna es apenas un tinte: con la mesa entera a la vista, la luz de cada
    // obra competía con la luz general (Juan, 31 oct: «mucho más oscuro»).
    const esBoleta=m.kind!=='afiche';
    const halo=(nivel>0&&!esBoleta)?`<rect x="${r(x)}" y="${r(y)}" width="${r(tw)}" height="${r(th)}" rx="${r(rad)}" fill="${accent}" opacity="${nivel===2?.16:.09}" filter="url(#${UID}-hl)"/>`:'';
    return {z:m.kind==='afiche'?i:100+i,
      svg:`<g transform="rotate(${r(rot)} ${r(cx)} ${r(cy)})">${halo}<g filter="url(#${UID}-s${nivel})">${cuerpo}</g></g>`};
  }).sort((a,b)=>a.z-b.z).map(p=>p.svg).join('');
  const datoFS=VW*0.05;
  const datoTxt=dato?_lineaSVG(dato,{x:7.5, y:VH-6.5, fs:datoFS, ls:datoFS*0.02, fill:'#8A847B', boxW:VW-15, upper:false}):'';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}"><defs>${defs}</defs>`
    +`<rect width="${VW}" height="${VH}" fill="${MESA}"/>`
    +`<rect width="${VW}" height="${VH}" filter="url(#${UID}-gr)"/>`
    +`<rect x="0" y="${VH*0.4}" width="${VW}" height="${VH*0.6}" fill="url(#${UID}-luz)"/>`
    +piezas
    +`<rect width="${VW}" height="3.75" fill="${accent}"/>`
    +datoTxt+`</svg>`;
}

// ── Escarapela y boleta (Juan, 31 oct 2026 — spec mesa-de-luz) ──────────────
// Lo que no tiene afiche se dibuja sobre negro con la luz de sección, la
// identidad de siempre, y toma la forma de lo que ES:
//   escarapela — un evento: se entra con credencial. Banda sólida de color con
//                el rótulo en negro y el agujero del cordón; título ABAJO.
//   boleta     — una obra: se entra a una función. Troquel con muescas y talón
//                delgado de color; título ARRIBA (sin banda, arriba).
// TEXTO DE UN SOLO TAMAÑO en todos: rótulo 9, título 11, duración 8 (px sobre
// la tarjeta de 112 del prototipo aprobado; acá en el viewBox de 120). El
// título nunca crece ni se encoge: lo que no cabe se recorta con «…» en la
// línea 6. Solo baja —hasta el tamaño del rótulo— cuando UNA palabra no entra
// en el ancho, porque partirla con guion lo descartó Juan.
// Cada SVG va en su propio <img>, así que los id del grano no chocan.
const _PX=120/112, _ROT=9*_PX, _TIT=11*_PX, _DAT=8*_PX, _PAD=10*_PX;
function _quitaEco(title, label){
  const _n=x=>String(x||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
  const _t=String(title||'').trim(), _l=String(label||'').trim();
  if(!_t||!_l||!_n(_t).startsWith(_n(_l))) return _t;
  const _tras=_t.slice(_l.length);
  if(!/^\s*[·:—–-]|^\s+\S/.test(_tras)) return _t;     // «Charlatán» no es «Charla»
  const _resto=_tras.replace(/^[\s·:—–-]+/,'');
  return _resto?_resto[0].toUpperCase()+_resto.slice(1):_t;
}
// CORTE DE LÍNEA «emparejar» (Juan, 31 oct 2026 — eligió entre tres sobre
// títulos reales). La letra NUNCA se comprime: comprimir para que una línea
// quepa «es donde se empieza a ver feo». Por eso el ancho se MIDE con la
// fuente real en el navegador (canvas), y no con el estimador, que en peso
// 800 se queda corto. Sin DOM (tests en node) cae al estimador.
//   1. Una palabra débil («de», «y», «la», un guion) viaja pegada a la que
//      sigue: ninguna línea termina en ella (regla de Juan de siempre).
//   2. Se cuenta cuántas líneas hacen falta llenando cada una hasta el borde.
//   3. Con ESE número de líneas, se reparten las palabras para que queden de
//      largo parecido. Pasada la línea 6, «…».
let _ctxMedir=null;
function _medidor(fs){
  if(typeof document==='undefined') return s=>_emWidth(s,false)*fs*1.12;
  if(!_ctxMedir) _ctxMedir=document.createElement('canvas').getContext('2d');
  const font=`800 ${fs}px -apple-system,BlinkMacSystemFont,sans-serif`;
  return s=>{_ctxMedir.font=font;return _ctxMedir.measureText(s).width;};
}
const _esDebil=w=>/^[·–—-]+$/.test(w)||_BAND_WEAK.has(w.toLowerCase().replace(/[^\p{L}]/gu,'').normalize('NFD').replace(/[̀-ͯ]/g,''));
function _unidades(str){
  const U=[]; let pend=[];
  for(const w of String(str||'').trim().split(/\s+/).filter(Boolean)){
    pend.push(w);
    if(!_esDebil(w)){ U.push(pend.join(' ')); pend=[]; }
  }
  if(pend.length){ if(U.length) U[U.length-1]+=' '+pend.join(' '); else U.push(pend.join(' ')); }
  return U;
}
function _llenar(U, W, boxW){
  const L=[]; let cur='';
  for(const u of U){ const c=cur?cur+' '+u:u; if(cur&&W(c)>boxW){ L.push(cur); cur=u; } else cur=c; }
  if(cur) L.push(cur);
  return L;
}
function _emparejar(U, W, boxW, n){
  if(U.length>14||n<2) return null;
  let best=null;
  const rec=(i,acc)=>{
    if(acc.length>n) return;
    if(i===U.length){
      if(acc.length!==n) return;
      const ls=acc.map(a=>a.join(' ')), ww=ls.map(W);
      if(ww.some(x=>x>boxW)) return;
      const sc=ww.slice(0,-1).reduce((t,x)=>t+(boxW-x)**2,0)
        +Math.max(0,ww[ww.length-1]-Math.max(...ww.slice(0,-1)))**2;
      if(!best||sc<best.sc) best={sc,ls};
      return;
    }
    for(let j=i+1;j<=U.length;j++) rec(j,[...acc,U.slice(i,j)]);
  };
  rec(0,[]);
  return best&&best.ls;
}
// Si el título entero no entra, la boleta dice su nombre principal en vez de cortarlo con «…»
// (la lista y la ficha llevan el resto al lado): primero sin lo genérico, después sin subtítulo.
function _tituloFijo(str, boxW, maxLines){
  const p=tituloPartes(str), may=x=>x[0].toUpperCase()+x.slice(1);
  const op=[str]; if(p.ante) op.push(may(p.main)+(p.sub?p.sep+p.sub:'')); if(p.ante||p.sub) op.push(may(p.main));
  let r; for(const o of op){ r=_acomoda(o, boxW, maxLines); if(!r.corta) break; }
  return r;
}
function _acomoda(str, boxW, maxLines){
  const s=String(str||'').trim();
  if(!s) return {lines:[], fs:_TIT, lh:_TIT*1.18};
  let fs=_TIT, W=_medidor(fs);
  // Solo baja cuando una palabra —con su «de», «y» o «la» pegados— no entra
  // en el ancho («y representación.»): partirla con guion lo descartó Juan, y
  // dejar la «y» huérfana o al final de la línea anterior se ve peor. Baja lo
  // justo, nunca por debajo del rótulo.
  const U=_unidades(s);
  const ancha=Math.max(...U.map(u=>W(u)));
  if(ancha>boxW){ fs=Math.max(_ROT, fs*boxW/ancha*0.995); W=_medidor(fs); }
  const lleno=_llenar(U, W, boxW);
  let L=_emparejar(U, W, boxW, lleno.length)||lleno;
  if(L.length>maxLines){
    L=lleno.slice(0,maxLines);
    let u=L[maxLines-1].split(' ');
    while(u.length>1&&W(u.join(' ')+'…')>boxW) u.pop();
    L[maxLines-1]=u.join(' ').replace(/[\s.,;:–—-]+$/,'')+'…';
  }
  return {lines:L, corta:lleno.length>maxLines, fs:+fs.toFixed(2), lh:+(fs*1.18).toFixed(2)};
}
// Las líneas del título para el marco HTML de la boleta con fotograma: mismo
// corte «emparejar» que los SVG, y el tamaño como fracción del ancho (cqi),
// así el HTML y el SVG dicen el título igual.
export function _lineasTitulo(str){
  const PAD=_PAD, CW=120-2*PAD;
  const ttl=_tituloFijo(str, CW*0.97, 4);
  return {lines:ttl.lines, cqi:+(ttl.fs/120*100).toFixed(3)};
}
// El tipo puede venir ESCRITO en el título: «Panel: Memoria…» marcado como
// foro. La escarapela dice la palabra del festival (PANEL) y el título no la
// repite (Juan, 31 oct). Solo palabras de actividad y solo con dos puntos:
// «Pedro: una vida» no es un tipo.
const _TIPO_EN_TITULO=/^(panel|charla|taller|foro|conversatorio|masterclass|clase magistral|seminario|debate|di[aá]logo|mesa redonda|laboratorio|conferencia|conversaci[oó]n|encuentro|lanzamiento)\s*:\s*/i;
function _tipoDelTitulo(title, label){
  const m=String(title||'').match(_TIPO_EN_TITULO);
  if(!m) return {label, title:_quitaEco(title,label)};
  const resto=String(title).slice(m[0].length);
  return resto?{label:m[1].toUpperCase(), title:resto[0].toUpperCase()+resto.slice(1)}:{label, title};
}
export function _posterForma({forma, accent, label, title, dato}){
  const VW=120, VH=180, CW=VW-2*_PAD, FONDO='#100E0C', NEGRO='#0B0A08';
  const r=n=>+n.toFixed(2);
  const acc=accent||'#F59E0B';
  const _dato=String(dato||'').trim();
  const datoY=VH-_PAD-_DAT*0.3;
  let cuerpo='';
  const _txt=(l,x,y,fs,fill,{w=800,ls=0}={})=>{
    return `<text x="${r(x)}" y="${r(y)}" font-family="-apple-system,BlinkMacSystemFont,sans-serif" font-size="${r(fs)}" font-weight="${w}" letter-spacing="${r(ls)}" fill="${fill}">${escXML(l)}</text>`;};
  if(forma==='escarapela'){
    const rot=_fitLines(String(label||'').toUpperCase(),
      {boxW:CW, boxH:1e4, maxLines:2, fsMax:_ROT, fsMin:_ROT*0.8, lhRatio:1.25, lsEm:0.16, upper:true});
    const bandH=22*_PX+rot.lines.length*rot.lh+6*_PX;
    cuerpo+=`<rect width="${VW}" height="${r(bandH)}" fill="${acc}"/>`
      +`<rect x="${r(VW/2-15*_PX)}" y="${r(8*_PX)}" width="${r(30*_PX)}" height="${r(6*_PX)}" rx="${r(3*_PX)}" fill="${NEGRO}"/>`
      +rot.lines.map((l,i)=>_txt(l,_PAD,bandH-6*_PX-(rot.lines.length-1-i)*rot.lh-rot.fs*0.2,rot.fs,NEGRO,{ls:rot.fs*0.16})).join('');
    const ttl=_tituloFijo(title, CW*0.97, 6);
    const ultima=(_dato?datoY-_DAT-4*_PX:datoY)-ttl.fs*0.05;
    cuerpo+=ttl.lines.map((l,i)=>_txt(l,_PAD,ultima-(ttl.lines.length-1-i)*ttl.lh,ttl.fs,'#F0EDE8')).join('');
  } else {
    const talon=VH*0.09, trY=VH-talon;
    const ttl=_tituloFijo(title, CW*0.97, 6);
    const y0=13*_PX+ttl.fs*0.9;
    cuerpo+=ttl.lines.map((l,i)=>_txt(l,_PAD,y0+i*ttl.lh,ttl.fs,'#F0EDE8')).join('');
    const dY=trY-8*_PX;
    if(_dato) cuerpo+=_txt(_dato,_PAD,dY,_DAT,'#8A847B',{w:500});
    // La marca (Juan, 31 oct 2026, opción B): el anillo de Otrofestiv abajo a la
    // derecha, a la altura de la duración. En la ficha la boleta va sin título
    // y sin ella quedaba vacía. Hueso atenuado: el ámbar es del talón.
    const mk=13*_PX, mx=VW-8*_PX-mk, my=trY-6*_PX-mk, u=mk/24;
    cuerpo+=`<g transform="translate(${r(mx)} ${r(my)}) scale(${r(u)})" fill="#F0EDE8" fill-opacity=".55">`
      +`<circle cx="12" cy="12" r="9.5" fill="none" stroke="#F0EDE8" stroke-opacity=".55" stroke-width="3.4"/>`
      +[[8.6,7.6],[10.9,7.6],[13.2,7.6],[8.6,9.9],[10.9,9.9],[13.2,9.9],[8.6,12.2],[10.9,12.2],[8.6,14.5]]
        .map(([x,y])=>`<rect x="${x}" y="${y}" width="1.9" height="1.9" rx=".3"/>`).join('')+`</g>`;
    cuerpo+=`<line x1="${r(9*_PX)}" y1="${r(trY)}" x2="${r(VW-9*_PX)}" y2="${r(trY)}" stroke="#F0EDE8" stroke-opacity=".22" stroke-width="${r(_PX)}" stroke-dasharray="3 3"/>`
      +`<circle cx="0" cy="${r(trY)}" r="${r(6*_PX)}" fill="${NEGRO}"/><circle cx="${VW}" cy="${r(trY)}" r="${r(6*_PX)}" fill="${NEGRO}"/>`
      +`<rect y="${r(VH-3*_PX)}" width="${VW}" height="${r(3*_PX)}" fill="${acc}"/>`;
  }
  const datoEsc=(forma==='escarapela'&&_dato)?_txt(_dato,_PAD,datoY,_DAT,'#8A847B',{w:500}):'';
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${VW} ${VH}">`
    +`<defs><radialGradient id="lz" cx="1" cy="1" r="1"><stop offset="0" stop-color="${acc}" stop-opacity=".38"/><stop offset="1" stop-color="${acc}" stop-opacity="0"/></radialGradient>`
    +`<filter id="gr"><feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2"/><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 .07 0"/></filter></defs>`
    +`<rect width="${VW}" height="${VH}" fill="${FONDO}"/>`
    +`<rect x="${r(VW*0.15)}" y="${r(VH*0.45)}" width="${r(VW*0.85)}" height="${r(VH*0.55)}" fill="url(#lz)"/>`
    +`<rect width="${VW}" height="${VH}" filter="url(#gr)"/>`
    +`<rect width="${VW}" height="${r(_PX)}" fill="#FFFFFF" fill-opacity=".06"/>`
    +cuerpo+datoEsc+`</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

export function makeEventPoster(state,title,duration,eventKind,section,opts){
  const {_activeFestId, _lang} = state.snapshot();
  const festCfg=(FESTIVAL_CONFIG&&FESTIVAL_CONFIG[_activeFestId])||Object.values(FESTIVAL_CONFIG||{})[0]||{};
  // 'charla' — la palabra que usan los festivales. FICDEH («💬 Charlas que Unen»,
  // 18 actividades) y FICMA («💬 Charlas», 6) mostraban PONENCIA, que no aparece en
  // ninguna de sus fuentes: la Franja Académica de FICMA dice TALLERES y CHARLAS.
  // «Ponencia» la pusimos nosotros (Juan, 10 ago 2026 — con FICMA ya en curso).
  // 'ponencia' SE QUEDA: es vocabulario válido para un festival que sí la use, y
  // sacarla rompería el dato actual mientras se migra. Primero el mapa, después el
  // dato: event_kind solo alimenta makeEventPoster, y agenda.js (×2) y programa.js
  // lo llaman SIN sección, así que un 'charla' sin entrada caería al genérico
  // EVENTO en Mi Plan y en la agenda — peor que el PONENCIA de hoy.
  const _kindMapES={
    'ponencia':     {accent:'#F59E0B', headerLabel:'PONENCIA'},
    'charla':       {accent:'#F59E0B', headerLabel:'CHARLA'},
    // 'taller' ya estaba EN EL DATO (FICMA, 8 actividades) sin entrada en el mapa:
    // esas cards mostraban el genérico EVENTO. Es la otra mitad del vocabulario de
    // la Franja Académica —«TALLERES y CHARLAS»— y no necesita migración.
    // Accent ámbar como charla/ponencia: las tres son la franja académica. Si Juan
    // prefiere distinguirlas, es cambiar este color y nada más.
    'taller':       {accent:'#F59E0B', headerLabel:'TALLER'},
    // «seminario» llegó con VARTEX 14: es la misma franja académica que taller
    // y charla, y sin entrada aquí su card mostraba el genérico EVENTO.
    'seminario':    {accent:'#F59E0B', headerLabel:'SEMINARIO'},
    // «foro» y «debate» llegaron con Cinemancia 2026: su Foro de la Crítica son
    // cuatro sesiones y el debate «Todos los planos del mundo» una. Mismo ámbar
    // de la franja académica; sin entrada aquí su card mostraba EVENTO genérico.
    'foro':         {accent:'#F59E0B', headerLabel:'FORO'},
    // «conversatorio», «torneo», «visita guiada» y «evento» llegaron con Itagüí
    // 9: son las palabras que su lámina imprime. Sin entrada acá sus cards
    // decían el genérico EVENTO, que es justo lo que [event-kind-conocido]
    // existe para impedir. Conversatorio va con el ámbar de la franja
    // académica; el torneo y la visita guiada NO son academia, son actividades
    // de la ciudad, así que comparten el tono de «convite».
    'conversatorio':{accent:'#F59E0B', headerLabel:'CONVERSATORIO'},
    'torneo':       {accent:'#22C55E', headerLabel:'TORNEO'},
    'visita guiada':{accent:'#22C55E', headerLabel:'VISITA GUIADA'},
    'evento':       {accent:'#22C55E', headerLabel:'EVENTO'},
    'debate':       {accent:'#F59E0B', headerLabel:'DEBATE'},
    // «diálogo» llegó con QAFF Bogotá: sus «Diálogos Improbables» son once mesas
    // con moderador y panelistas —la mitad del programa de las universidades—.
    // Mismo ámbar de la franja de conversación; sin entrada aquí, once cards
    // mostraban EVENTO genérico. Se conserva la palabra del festival.
    'dialogo':      {accent:'#F59E0B', headerLabel:'DIÁLOGO'},
    // «vernissage» no es franja académica: es la apertura de una exposición, con
    // entrada libre. Azul de «encuentro». La palabra es la misma en español,
    // inglés y francés, y es la que usa la Alianza Francesa: no se traduce.
    'vernissage':   {accent:'#378ADD', headerLabel:'VERNISSAGE'},
    'masterclass':  {accent:'#7F77DD', headerLabel:'MASTERCLASS'},
    'encuentro':    {accent:'#378ADD', headerLabel:'ENCUENTRO'},
    'cineconcierto':{accent:'#D85A30', headerLabel:'CINECONCIERTO'},
    // «live cinema» llegó con VARTEX 14: actuación audiovisual en vivo, prima
    // del cineconcierto. Se conserva la palabra del festival, no se traduce a
    // «cineconcierto», que es de otros festivales.
    'live cinema':  {accent:'#D85A30', headerLabel:'LIVE CINEMA'},
        // SiembraFest 11 nombra tres bandas más, y sin entrada aquí sus cards
    // mostraban EVENTO genérico. «Convite» es la palabra del festival para la
    // conversación con la comunidad —no es un foro ni una charla, y no se
    // traduce: es cine al campo—. «Apertura» hereda el ámbar oscuro de la gala.
    // «Experiencia» es la maratón fotográfica: se recorre, no se asiste.
    'apertura':     {accent:'#BA7517', headerLabel:'APERTURA'},
    'convite':      {accent:'#F59E0B', headerLabel:'CONVITE'},
    'experiencia':  {accent:'#378ADD', headerLabel:'EXPERIENCIA'},
    'awards':       {accent:'#BA7517', headerLabel:'AWARDS SCREENINGS'},
    // «clausura», la gala de cierre, simétrica con «apertura» y con su ámbar.
    // NO es 'awards': ese rótulo llegó con los Award Screenings de TIFF, que son
    // REPROYECCIONES de premiadas, y su etiqueta está en inglés también en el
    // mapa ES — la «Premiación y clausura» de Villa del Cine se anunciaba
    // «AWARDS SCREENINGS» en la vista en español.
    'clausura':     {accent:'#BA7517', headerLabel:'CLAUSURA'},
    // Las palabras del 9° Festival Audiovisual de Girardota (27 sep 2026), tal
    // cual las rotula su lámina. El lanzamiento es academia (ámbar); la danza,
    // la rumba y la clase de salsa son del parque (el verde del convite); el
    // acto de premiación va con apertura/clausura.
    'lanzamiento de libro':{accent:'#F59E0B', headerLabel:'LANZAMIENTO DE LIBRO'},
    'show de danza':{accent:'#22C55E', headerLabel:'SHOW DE DANZA'},
    'acto':         {accent:'#BA7517', headerLabel:'ACTO'},
    'fiesta':       {accent:'#22C55E', headerLabel:'FIESTA'},
    'social al parque':{accent:'#22C55E', headerLabel:'SOCIAL AL PARQUE'},
    // Guatapé Film Fest 2026 (18 oct): las palabras de su lámina. Concierto y
    // títeres son del parque (verde); la premiación va con apertura/clausura;
    // la entrega de la maleta audiovisual a la biblioteca, también.
    'concierto':    {accent:'#22C55E', headerLabel:'CONCIERTO'},
    'obra de títeres':{accent:'#22C55E', headerLabel:'OBRA DE TÍTERES'},
    'premiación':   {accent:'#BA7517', headerLabel:'PREMIACIÓN'},
    'entrega':      {accent:'#BA7517', headerLabel:'ENTREGA'},
  };
  const _kindMapEN={
    'conversatorio':{accent:'#F59E0B', headerLabel:'TALK'},
    'torneo':       {accent:'#22C55E', headerLabel:'TOURNAMENT'},
    'visita guiada':{accent:'#22C55E', headerLabel:'GUIDED TOUR'},
    'evento':       {accent:'#22C55E', headerLabel:'EVENT'},
    'ponencia':     {accent:'#F59E0B', headerLabel:'TALK'},
    'charla':       {accent:'#F59E0B', headerLabel:'TALK'},
    'taller':       {accent:'#F59E0B', headerLabel:'WORKSHOP'},
    'seminario':    {accent:'#F59E0B', headerLabel:'SEMINAR'},
    'foro':         {accent:'#F59E0B', headerLabel:'FORUM'},
    'debate':       {accent:'#F59E0B', headerLabel:'DEBATE'},
    'dialogo':      {accent:'#F59E0B', headerLabel:'DIALOGUE'},
    'vernissage':   {accent:'#378ADD', headerLabel:'VERNISSAGE'},
    'masterclass':  {accent:'#7F77DD', headerLabel:'MASTERCLASS'},
    'encuentro':    {accent:'#378ADD', headerLabel:'MEETING'},
    'cineconcierto':{accent:'#D85A30', headerLabel:'FILM CONCERT'},
    'live cinema':  {accent:'#D85A30', headerLabel:'LIVE CINEMA'},
        'apertura':     {accent:'#BA7517', headerLabel:'OPENING'},
    'convite':      {accent:'#F59E0B', headerLabel:'CONVITE'},
    'experiencia':  {accent:'#378ADD', headerLabel:'EXPERIENCE'},
    'awards':       {accent:'#BA7517', headerLabel:'AWARDS SCREENINGS'},
    'clausura':     {accent:'#BA7517', headerLabel:'CLOSING'},
    'lanzamiento de libro':{accent:'#F59E0B', headerLabel:'BOOK LAUNCH'},
    'show de danza':{accent:'#22C55E', headerLabel:'DANCE SHOW'},
    'acto':         {accent:'#BA7517', headerLabel:'CEREMONY'},
    'fiesta':       {accent:'#22C55E', headerLabel:'PARTY'},
    'social al parque':{accent:'#22C55E', headerLabel:'SOCIAL IN THE PARK'},
    'concierto':    {accent:'#22C55E', headerLabel:'CONCERT'},
    'obra de títeres':{accent:'#22C55E', headerLabel:'PUPPET SHOW'},
    'premiación':   {accent:'#BA7517', headerLabel:'AWARDS CEREMONY'},
    'entrega':      {accent:'#BA7517', headerLabel:'HANDOVER'},
  };
  const _kindMap=_lang==='es'?_kindMapES:_kindMapEN; // PT reutiliza EN (términos internacionales)
  // opts.untitled (regla anti-repetición del sheet): cuerpo vacío — el título ya
  // está en la cabecera del sheet o al lado, en una lista. La banda de kind/sección se conserva.
  const _cuerpo=l=>{const x=_tipoDelTitulo(title,l);return opts&&opts.untitled?{label:x.label,title:'',dato:''}:{...x,dato:duration};};
  const kind=_kindMap[eventKind];
  if(kind) return _posterForma({forma:'escarapela', accent:_sala(kind.accent), ..._cuerpo(kind.headerLabel)});
  // Fallback — usa la sección del film si existe, sino eventPosterLabel del config
  const _secFallback=section?_secLabel(section):'';
  const lbl=_secFallback?[_secFallback]:((festCfg.eventPosterLabel)||[t('poster_evento'),'']);
  const headerLabel=lbl.filter(Boolean).join(' ');
  const _sectionAccent=section?_sectionColor(section):'#6B9BD1';
  return _posterForma({forma:'escarapela', accent:_sectionAccent||_sala('#6B9BD1'), ..._cuerpo(headerLabel)});
}

export const ICONS={
  // list y scan-line (Lucide): los modos Coordinador y Voluntario de la Cuenta.
  list: `<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/></svg>`,
  scanLine: `<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10"/></svg>`,
  ticket:   `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v14"/></svg>`,
  // clipboard-list — el enlace de inscripción. Icono PROPIO y no uno prestado:
  // los candidatos obvios ya significan otra cosa en la app (bookmark=Priorizar,
  // calendar=Mi Plan, plus=«+ Agregar», check=visto) y reusarlos diría dos cosas
  // con el mismo símbolo. Es literalmente a dónde lleva: un formulario.
  clipboardList: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect width="8" height="4" x="8" y="2" rx="1" ry="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M12 11h4"/><path d="M12 16h4"/><path d="M8 11h.01"/><path d="M8 16h.01"/></svg>`,
  // link — Lucide «link-2»: dos eslabones unidos por una barra RECTA. Marca el
  // corchete del taller multi-día («estas sesiones son una sola cosa»). Se eligió
  // link-2 sobre link porque su barra horizontal continúa la línea del corchete;
  // el link clásico es diagonal y pelea con la geometría. 12px: es una marca
  // sobre una línea de 1.5px, no un icono de acción.
  link: `<svg aria-hidden="true" focusable="false" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 17H7A5 5 0 0 1 7 7h2"/><path d="M15 7h2a5 5 0 1 1 0 10h-2"/><line x1="8" y1="12" x2="16" y2="12"/></svg>`,
  // Lucide `award` — la medalla. La app solo tenía star/starFill, y la estrella
  // YA significa calificación: usarla para «premio» hacía decir dos cosas con el
  // mismo signo. Es el único icono nuevo que pide el palmarés.
  award: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="6"/><path d="M15.477 12.89 17 22l-5-3-5 3 1.523-9.11"/></svg>`,
  star:     `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  starFill: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`,
  heart:    `<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"/></svg>`,
  heartFill:`<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M21 8.25c0-2.485-2.099-4.5-4.688-4.5-1.935 0-3.597 1.126-4.312 2.733-.715-1.607-2.377-2.733-4.313-2.733C5.1 3.75 3 5.765 3 8.25c0 7.22 9 12 9 12s9-4.78 9-12z"/></svg>`,
  x:        `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M6 18L18 6M6 6l12 12"/></svg>`,
  check:    `<svg aria-hidden="true" focusable="false" class="block-shrink" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M4.5 12.75l6 6 9-13.5"/></svg>`,
  undo:     `<svg aria-hidden="true" focusable="false" class="block-shrink" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3"/></svg>`,
  switch:   `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M7.5 21L3 16.5m0 0L7.5 12M3 16.5h13.5m0-13.5L21 7.5m0 0L16.5 12M21 7.5H7.5"/></svg>`,
  plus:     `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4.5v15m7.5-7.5h-15"/></svg>`,
  text:     `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12H3"/><path d="M17 18H3"/><path d="M21 6H3"/></svg>`,
  // book-open (Lucide) — el DIARIO. `history` (reloj con flecha de rebobinar) es
  // el símbolo de restaurar/deshacer, no el de un cuaderno: se leía como una
  // acción sobre el pasado, no como un lugar donde queda escrito lo que viste.
  bookOpen: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/></svg>`,
  eye: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"/><circle cx="12" cy="12" r="3"/></svg>`,
  eyeOff: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"/><path d="M14.084 14.158a3 3 0 0 1-4.242-4.242"/><path d="M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"/><path d="m2 2 20 20"/></svg>`,
  history:  `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M12 7v5l4 2"/></svg>`,
  film:     `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M7 3v18"/><path d="M17 3v18"/><path d="M3 7.5h4"/><path d="M3 12h18"/><path d="M3 16.5h4"/><path d="M17 7.5h4"/><path d="M17 16.5h4"/></svg>`,
  clock:    `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>`,
  // route (Lucide) — convención del conflicto por DESPLAZAMIENTO, par del clock
  // (que marca el solape de horario). Ver screensConflictReason en domain/schedule.
  route:    `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/></svg>`,
  play:     `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="5 3 19 12 5 21 5 3"/></svg>`,
  calendar: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5"/></svg>`,
  calendarPlus: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M8 2v4M16 2v4M21 13V6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h8M3 10h18M16 19h6M19 16v6"/></svg>`,
  cloudOff: `<svg aria-hidden="true" focusable="false" style="flex:none" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m2 2 20 20M5.782 5.782A7 7 0 0 0 9 19h8.5a4.5 4.5 0 0 0 1.307-.193M21.532 16.5A4.5 4.5 0 0 0 17.5 10h-1.79A7.008 7.008 0 0 0 10 5.07"/></svg>`,
  alert:    `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M12 9v3.75m-9.303 3.376c-.866 1.5.217 3.374 1.948 3.374h14.71c1.73 0 2.813-1.874 1.948-3.374L13.949 3.378c-.866-1.5-3.032-1.5-3.898 0L2.697 16.126zM12 15.75h.007v.008H12v-.008z"/></svg>`,
  chevronR: `<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M8.25 4.5l7.5 7.5-7.5 7.5"/></svg>`,
  arrowL:   `<svg aria-hidden="true" focusable="false" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>`,
  chevronD: `<svg aria-hidden="true" focusable="false" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5"/></svg>`,
  share:    `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M3 16.5v2.25A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V16.5m-13.5-9L12 3m0 0l4.5 4.5M12 3v13.5"/></svg>`,
  image:    `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909m-18 3.75h16.5a1.5 1.5 0 001.5-1.5V6a1.5 1.5 0 00-1.5-1.5H3.75A1.5 1.5 0 002.25 6v12a1.5 1.5 0 001.5 1.5zm10.5-11.25h.008v.008h-.008V8.25zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"/></svg>`,
  search:   `<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z"/></svg>`,
  sparkles: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M9.813 15.904L9 18.75l-.813-2.846a4.5 4.5 0 00-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 003.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 003.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 00-3.09 3.09zM18.259 8.715L18 9.75l-.259-1.035a3.375 3.375 0 00-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 002.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 002.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 00-2.456 2.456zM16.894 20.567L16.5 21.75l-.394-1.183a2.25 2.25 0 00-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 001.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 001.423 1.423l1.183.394-1.183.394a2.25 2.25 0 00-1.423 1.423z"/></svg>`,
  checkCircle:`<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>`,
  user:     `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M15.75 6a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.501 20.118a7.5 7.5 0 0114.998 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.499-1.632z"/></svg>`,
  pin:      `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z"/><path stroke-linecap="round" stroke-linejoin="round" d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"/></svg>`,
  // bookmark/bookmarkFill (Lucide) — PRIORIDAD (18 jul 2026). Decisión: la estrella
  // se reserva a CALIFICACIÓN (convención universal del cine); prioridad = marcador
  // ("marcado para no perdérmelo"). Ver leyenda de vocabulario en main.js.
  bookmark:    `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/></svg>`,
  bookmarkFill:`<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/></svg>`,
  // chevronL — par de chevronR (navegación de día); antes era SVG inline suelto.
  chevronL: `<svg aria-hidden="true" focusable="false" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M15.75 19.5L8.25 12l7.5-7.5"/></svg>`,
  // moon — "tu día terminó" (fase evening del día). Antes SVG inline en agenda.
  moon: `<svg aria-hidden="true" focusable="false" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path stroke-linecap="round" stroke-linejoin="round" d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z"/></svg>`,
};

export function isFullDayBlocked(day){return availability[day].blocks.some(b=>toMin(b.from)<=0&&toMin(b.to)>=toMin('23:59'));}

// hayBloqueos — DUEÑO ÚNICO de «¿el usuario puso alguna restricción de tiempo?».
// La pregunta ya se hacía en dos lugares por dos rutas distintas: buildResultHTML
// recorre DAY_KEYS mirando .blocks.length para decidir si le echa la culpa a la
// disponibilidad, y renderAvBlocksHTML la deduce de si le quedaron items. Ahora
// que la FILA DE ENTRADA también depende de la respuesta —vacía ofrece, con
// bloques encabeza—, tres copias eran una de más: la fila y el mensaje de «sin
// combinaciones» tienen que estar de acuerdo SIEMPRE, y con predicados separados
// se puede pintar «liberá disponibilidad» sobre una fila que dice que no hay nada
// puesto.
export function hayBloqueos(){
  return DAY_KEYS.some(d=>availability[d]&&availability[d].blocks&&availability[d].blocks.length>0);
}

// renderAvFilaHTML — la fila de entrada a Disponibilidad, con DOS ESTADOS
// (auditoría de descubribilidad, 10 sep 2026).
//
// Medido en la pantalla de TIFF con los 38 intereses de una usuaria real: sin
// bloques puestos, la función entera ocupaba 29px —rótulo gris de 11px y un
// «Editar» de 21px de alto, 1.185px² de toque contra los 16.468px² del primario—
// encima de un plan YA CALCULADO (showAgView calcula solo al entrar). Nada en esa
// franja se leía como una oferta: era el pie de una respuesta terminada. Esa
// usuaria llegó a guardar un plan de 31 obras sin tocarla nunca.
//
// VACÍA la fila OFRECE: sale afuera la pregunta que ya vive dentro de la hoja —el
// otro síntoma era ese, la frase que explica encerrada detrás de la puerta que
// abre— y el disparador pasa a ser el pill que la app YA usa para esta misma
// acción dentro de la hoja, con área de toque de verdad. NO va en ámbar: el
// primario de la pantalla es Calcular/Recalcular y dos ámbar juntos no dicen
// cuál es cuál.
//
// CON BLOQUES la fila ENCABEZA y no se toca: ahí el rótulo aprobado en #802
// rotula la lista que tiene debajo, y «Editar» hereda el objeto de la fila.
export function renderAvFilaHTML(){
  const _vacia=!hayBloqueos();
  return`<div class="av-fila${_vacia?' vacia':''}">
    <span class="av-fila-valor">${ICONS.clock} ${_vacia?t('av_no_disponible'):t('av_disponibilidad')}</span>
    ${_vacia
      ?`<button class="av-plus-btn" data-action="openAvSheet">${ICONS.plus} ${t('av_marcar')}</button>`
      :`<button class="av-editar" data-action="openAvSheet">${t('av_editar')} ${ICONS.chevronR}</button>`}
  </div>`;
}

// dayLabel llega de helpers (capa de arriba): da el día en el idioma de la app.
export function renderAvBlocksHTML(state, dayLabel){
  const {availability} = state.snapshot();
  const items=[];
  DAY_KEYS.forEach(day=>{
    const lbl=dayLabel(day);
    const fullBlocked=isFullDayBlocked(day);
    const visible=availability[day]?.blocks.filter(b=>!(toMin(b.from)<=0&&toMin(b.to)>=toMin('23:59')))||[];
    if(fullBlocked){
      items.push(`<div class="av-block-item is-full">
        <span class="av-block-day">${lbl}</span>
        <span class="av-block-time">${t('av_todo_el_dia')}</span>
        <button class="av-block-rm" data-action="toggleFullDay" data-day="${day}" title="${t('misc_quitar')}">${ICONS.x}</button>
      </div>`);
    } else {
      visible.forEach(b=>{
        items.push(`<div class="av-block-item">
          <span class="av-block-day">${lbl}</span>
          <span class="av-block-time">${b.from} – ${b.to==='23:59'?t('av_fin_dia'):b.to}</span>
          <button class="av-block-rm" data-action="removeBlock" data-day="${day}" data-from="${b.from}" data-to="${b.to}" title="${t('misc_quitar')}">${ICONS.x}</button>
        </div>`);
      });
    }
  });
  return items.length?`<div class="av-block-list">${items.join('')}</div>`:'';
}

// p8 (fix urgente): buildResultHTML reubicado a view/agenda.js — usaba helpers +
// mkAgendaRow + domain (capas superiores) → pertenece a agenda; evita ciclos.

export function renderFlowProgress(state,activeTab){
  // activeTab: qué tab está activo ahora ('cartelera'|'seleccion'|'planner'|'miplan')
  // Paso activo = tab actual. ✓ solo cuando hay plan guardado.
  // Escalable: misma lógica para cualquier festival.
  const {savedAgenda} = state.snapshot();
  const hasPlan=savedAgenda&&savedAgenda.schedule&&savedAgenda.schedule.length>0;
  const tabStep={'cartelera':0,'seleccion':1,'planner':2,'miplan':3};
  const currentStep=tabStep[activeTab]||1;

  const mkStep=(n,label)=>{
    const isDone=hasPlan&&n<3;  // ✓ solo cuando plan guardado
    const isActive=n===currentStep;
    const cls=`flow-step${isDone?' done':isActive?' active':''}`;
    const dotContent=isDone?'✓':n.toString();
    return`<div class="${cls}"><div class="flow-step-dot">${dotContent}</div><span>${label}</span></div>`;
  };

  return`<div class="flow-progress">
    ${mkStep(1,t('nav_intereses'))}
    <div class="flow-step-sep"></div>
    ${mkStep(2,t('nav_planear'))}
    <div class="flow-step-sep"></div>
    ${mkStep(3,t('nav_miplan'))}
  </div>`;
}

export const DAY_ABBR={};

export const DAY_NUM ={};

export function starSVG(fill){
  // fill: 'none' | 'half' | 'full'
  const id='rs'+Math.random().toString(36).slice(2,6);
  const grad=fill==='half'
    ?`<defs><linearGradient id="${id}"><stop offset="50%" stop-color="var(--amber)"/><stop offset="50%" stop-color="transparent"/></linearGradient></defs>`
    :'';
  const fillVal=fill==='none'?'none':fill==='full'?'var(--amber)':`url(#${id})`;
  const stroke=fill==='none'?'var(--gray)':'var(--amber)';
  return`<svg aria-hidden="true" focusable="false" class="block-shrink" width="28" height="28" viewBox="0 0 24 24">${grad}<polygon points="12,2 15.09,8.26 22,9.27 17,14.14 18.18,21.02 12,17.77 5.82,21.02 7,14.14 2,9.27 8.91,8.26" fill="${fillVal}" stroke="${stroke}" stroke-width="1.75" stroke-linejoin="round"/></svg>`;
}

export function renderRatingStarsHTML(state, current){
  let html='';
  for(let i=1;i<=5;i++){
    const fill=current>=i?'full':current>=i-0.5?'half':'none';
    html+=`<div class="touch-44">${starSVG(fill)}</div>`;
  }
  return html;
}


// _langDates — DUEÑO ÚNICO de «las fechas del festival como texto». Vivía en
// helpers.js con un solo consumidor mientras el header interno, la card del riel
// y la imagen de «Compartir mi festival» repetían el ternario por su cuenta — y
// cuando FICMA se aplazó, tres superficies siguieron prometiendo «10–17 AGO»
// (la del share, HORNEADA en un PNG que la gente manda por WhatsApp y no se
// corrige con un deploy; hallazgo de Onboarding, 10 ago 2026). Un festival
// aplazado no tiene fechas: tiene un estado. Se muda ACÁ porque helpers importa
// components (ciclo); helpers lo re-exporta para sus consumidores.
// `lang` opcional: default al estado global, pero quien ya tiene el idioma en la
// mano (la card del riel lo recibe de su render) lo pasa explícito — el unit test
// del riel cazó que ignorarlo rompía el contrato de _renderSplashRailHTML(state).
// Los dos estados de festival que pintan banda. Se declaran juntos para que se
// vea que son DOS y en qué se diferencian: 'postponed' saca al festival de «en
// curso» (sin punto verde, sin preselección, fechas por anunciar), 'moved' NO
// toca nada de eso —el festival se hace, en sus fechas— y solo explica el
// cambio. QAFF 2026 trasladó a Bogotá la totalidad de sus proyecciones por el
// terremoto del 10 ago; el `NOTICES` con `cities` de FICDEH no servía, porque
// ese se engancha a funciones de la ciudad cancelada y aquí Quibdó no tiene
// ninguna. Ver pipeline/PROTOCOLO.md §2·bis.
const BANDA = {postponed: 'fest_postponed_label', moved: 'fest_moved_label'};

// postponedBannerHTML — markup ÚNICO del aviso de festival aplazado. Dos hosts lo
// pintan: el header del Programa (renderPostponedBanner) y Mi Plan (renderAgenda).
// Las palabras son del FESTIVAL (note verbatim; note_en traducción aprobada por
// Juan). Sin botón de cerrar: es contexto, no notificación.
export function postponedBannerHTML(cfg,{id=''}={}){
  const _lbl=cfg&&cfg.status&&BANDA[cfg.status.kind];
  if(!_lbl) return '';
  const {_lang}=state.snapshot();
  const _esc=s=>String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;');
  const note=(_lang!=='es'&&cfg.status.note_en)||cfg.status.note;
  return`<div class="fest-postponed-banner"${id?` id="${id}"`:''}>
    <div class="notice-banner-dot"></div>
    <div class="notice-banner-body">
      <div class="notice-banner-label">${t(_lbl)}</div>
      <div class="notice-banner-text">${_esc(note)}${cfg.status.url?`<br><a class="fest-postponed-link" href="${_esc(cfg.status.url)}" target="_blank" rel="noopener">${t('fest_postponed_link')}</a>`:''}</div>
    </div>
  </div>`;
}

// endedBannerHTML — la MISMA banda, para el festival que ya terminó. Vive al lado
// de postponedBannerHTML porque es su hermana: un estado del festival anunciado
// arriba del Programa. Nace de la auditoría del 4 sep 2026: con el reloj seis días
// después del cierre, PROGRAMA no decía en ningún lado que el festival había
// terminado —medido: `/termin/i` sobre el texto de la página daba false— y es
// donde aterriza quien entra. El aviso solo vivía en Mi Plan.
// Sin botón de cerrar, igual que la de aplazado: es un estado, no una novedad.
// datosFila — «sede · sala · 83 min» sin puntos colgados al partirse (CSS .datos).
// Un dato más largo que `max` no cabe en una línea: corre como texto y lo que sigue
// se le pega si cabe; si no, baja entero y sin punto.
export const datosFila=(xs,max=40)=>{
  const d=xs.filter(Boolean);
  const largo=d.some(x=>String(x).replace(/<[^>]+>/g,'').length>max)?' datos-txt':'';
  return `<div class="datos${largo}">${d.map((x,i)=>`<span>${i?'<i class="datos-p"> · </i>':''}${x}</span>`).join('')}</div>`;
};
export const sedeFila=xs=>`<div class="sede-fila">${ICONS.pin}<div>${datosFila(xs)}</div></div>`;

export function endedBannerHTML(cfg,{id=''}={}){
  if(!cfg) return '';
  return`<div class="fest-postponed-banner"${id?` id="${id}"`:''}>
    <div class="notice-banner-dot"></div>
    <div class="notice-banner-body">
      <div class="notice-banner-text">${cfg.name||t('misc_festival_default')} ${t('plan_fest_terminado')}</div>
    </div>
  </div>`;
}

export function _langDates(cfg,lang){
  if(cfg&&cfg.status&&cfg.status.kind==='postponed') return t('fest_postponed_dates');
  const _l=lang||state.snapshot()._lang;
  return (_l==='en'&&cfg&&cfg.dates_en)?cfg.dates_en:(cfg&&cfg.dates)||'';
}

export function _classifyFestival(cfg){
  // APLAZADO — estado DECLARADO (cfg.status), no derivado: le gana a la aritmética
  // de fechas. Nace del terremoto de Manizales (FICMA 17, 10 ago 2026): sus fechas
  // decían «en curso» mientras el festival anunciaba que no habría festival. Un
  // aplazado jamás cuenta como ongoing (preselección, punto verde, rehidratación
  // del plan) ni como past (sigue siendo noticia viva). Reversión: fechas nuevas
  // + borrar `status` — sin re-onboarding. Guardián: [festival-aplazado].
  if(cfg.status&&cfg.status.kind==='postponed') return 'postponed';
  const now=new Date();
  const start=cfg.festivalStartStr?new Date(cfg.festivalStartStr):null;
  const end=cfg.festivalEndStr?new Date(cfg.festivalEndStr):null;
  if(!end) return 'upcoming';          // sin fecha de cierre → tratar como próximo
  if(now>end) return 'past';           // ya terminó
  if(start&&now<start) return 'upcoming'; // aún no empieza
  return 'ongoing';                    // entre start y end → en curso
}

// ¿Un aplazado ya dejó de ser noticia? (Juan, 23 ago 2026)
//
// `_classifyFestival` nunca devuelve 'past' para un aplazado, y eso fue
// deliberado: FICMA se aplazó por el terremoto el 10 de agosto, y mandarlo al
// fondo del riel habría escondido justo lo que la gente necesitaba leer.
//
// Pero esa razón CADUCA. Pasadas sus fechas anunciadas, el aplazado deja de ser
// noticia y pasa a ser ruido en la zona de los vigentes — que es como Juan lo
// encontró seis días después del 17. La bisagra es la fecha de cierre que el
// festival había anunciado: antes es noticia viva, después es historia.
//
// Vive SOLO en el orden y la partición del riel. La clasificación no se toca:
// un aplazado sigue sin contar como en curso, sin preselección, y con su banner
// explicando por qué está donde está. Guardián: [aplazado-caduca].
export function _postponedElapsed(cfg){
  if(!cfg||!cfg.status||cfg.status.kind!=='postponed') return false;
  if(!cfg.festivalEndStr) return false;   // sin fecha declarada no hay bisagra
  return new Date()>new Date(cfg.festivalEndStr);
}

export function _sortFestivals(entries, activeFestId){
  const _tier=([id,cfg])=>{
    if(id===activeFestId) return 0;
    const cls=_classifyFestival(cfg);
    if(cls==='ongoing')  return 1;
    if(cls==='upcoming') return 2;
    if(cls==='postponed') return _postponedElapsed(cfg)?4:3; // vigente sin invitación… hasta que sus fechas pasan
    return 4; // past
  };
  // PRIORIDAD EDITORIAL — desempata DENTRO del tier, antes que la fecha.
  // Nace de FINCA vs FICDEH (8 ago 2026): mismas fechas exactas, y quién salía
  // primero lo decidía un accidente de datos —30 minutos de diferencia en
  // festivalEndStr—. Con una alianza oficial y otra parcial, esa decisión es
  // editorial y tiene que estar declarada, no emerger del ruido.
  // Sin `priority` en el config, todo se comporta como antes.
  const _prio=([,cfg])=>(cfg.priority??99);
  return entries.sort((a,b)=>{
    const ta=_tier(a),tb=_tier(b);
    if(ta!==tb) return ta-tb;
    const pa=_prio(a),pb=_prio(b);
    if(pa!==pb) return pa-pb;
    // ongoing: termina antes primero
    if(ta===1) return new Date(a[1].festivalEndStr||0)-new Date(b[1].festivalEndStr||0);
    // upcoming (y aplazados entre sí): empieza antes primero
    if(ta===2||ta===3) return new Date(a[1].festivalStartStr||'2099-01-01')-new Date(b[1].festivalStartStr||'2099-01-01');
    // past: más reciente primero
    return new Date(b[1].festivalEndStr||0)-new Date(a[1].festivalEndStr||0);
  });
}

// Etiqueta unificada de festival para selector + header. Primera palabra del
// `name` (case correcto: siglas en MAYÚS, marcas en Title Case) + año. UNA fuente
// de verdad → activos, anteriores, header y botón cerrado muestran lo MISMO.
// Reemplaza el uso de `shortName` (que estaba en MAYÚSCULA, inconsistente con la
// primera-palabra Title Case de otros). El año va en el título (es fundamental);
// el subtítulo queda solo ciudad · fechas.
// festivalShortName — la etiqueta compacta de la marca (splash, topbar, selector).
// Heurístico: primer token del name (FICCI 65→FICCI, Tribeca Festival→Tribeca,
// FantasoFest→FantasoFest). Para marcas multi-palabra que el primer token parte
// mal (Tercer Tiempo Fest), el config pone un `displayName` explícito. NO confundir
// con `shortName` (slug MAYÚSCULA para nombres de archivo en share.js).
export function festivalShortName(cfg){ return cfg.displayName || (cfg.name||'').split(' ')[0]; }
function festivalLabel(cfg){ const n=festivalShortName(cfg); return cfg.year?`${n} · ${cfg.year}`:n; }

// festivalSeasonYear — el año "vigente" que ancla el header del selector UNA sola
// vez (minimalismo: no repetir 2026 en cada fila). Es el año más reciente entre
// los festivales vigentes (en curso + próximos); si todo es pasado, el más reciente
// del conjunto. Las filas cuyo año difiera de este SÍ muestran el suyo (desambiguar).
export function festivalSeasonYear(){
  const entries=Object.entries(FESTIVAL_CONFIG).filter(([,c])=>c.name&&c.group!=='test');
  const vigentes=entries.filter(([,c])=>_classifyFestival(c)!=='past');
  const pool=vigentes.length?vigentes:entries;
  return pool.reduce((mx,[,c])=>(c.year>mx?c.year:mx),0)||null;
}

// festivalTagline — el descriptor del festival para la 2ª línea del selector-splash,
// DERIVADO de `fullName` (fuente única; sin campo aparte que mantener). Reglas,
// verificadas contra los 9 festivales reales (unit test splashTagline):
//   1. `tagline` explícito en config → gana (escape hatch para casos raros). Puede
//      ser string, o un objeto {es,en} para taglines localizados (Tribeca: descriptor
//      ES + nombre original EN). El lang cae a 'es' si no se pasa o no hay variante.
//   2. fullName vacío, o fullName === name → '' (el nombre ya lo dice: Tribeca).
//   3. fullName con separador em/en-dash → el descriptor es la parte tras el dash
//      (FantasoFest — Muestra… → "Muestra…"; Olhar de Cinema – Festival… → "Festival…").
//   4. Sin dash → quitar el shortName del inicio o fin (Leviza al final, Cinemancia
//      al inicio). Si el shortName no aparece → fullName tal cual (FICCI, AFF).
export function festivalTagline(cfg, lang='es'){
  if(cfg.tagline!==undefined){
    const tg=cfg.tagline;
    return (tg && typeof tg==='object') ? (tg[lang] ?? tg.es ?? '') : tg;
  }
  const full=(cfg.fullName||'').trim(), name=(cfg.name||'').trim();
  if(!full || full===name) return '';
  const parts=full.split(/\s*[—–]\s*/);
  if(parts.length===2) return parts[1].trim();
  const sh=festivalShortName(cfg).replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
  return full.replace(new RegExp('^'+sh+'\\b[\\s,:–—-]*','i'),'')
             .replace(new RegExp('[\\s,:–—-]*\\b'+sh+'$','i'),'').trim() || full;
}

// _renderSplashRailHTML — carrusel de afiches del selector-splash (reemplaza el
// dropdown vertical). VIGENTES (en curso + próximos, brillo pleno) → divisor
// "ANTERIORES" → PASADOS (atenuados). Cada card lleva data-name/data-meta para
// preservar la firma de selectSplashFest(name,meta,festId).
// Sin afiche (keyArt) → fallback tipográfico con el shortName.
// ORDEN ESTABLE: _sortFestivals recibe null — el tier 0 "seleccionado primero"
// era semántica del dropdown; en un carrusel posicional, reordenar en un
// re-render (p.ej. setLang) teletransporta las cards y desalinea el centro del
// scroll con la selección (bug cazado en QA: la card centrada dejaba de ser la
// .on → el próximo gesto de scroll pisaba la selección). activeFestId aquí solo
// marca .on/aria-selected.
// _festivalCardHTML — FUENTE ÚNICA de la card-afiche de festival. La usan las DOS
// superficies donde se elige festival: el riel del splash y el sheet "cambiar
// festival". Rediseño 20 jul 2026 (feedback real de usuario: "¿cómo vuelvo al menú
// donde estaban los festivales?"): el sheet era una lista de texto con miniaturas de
// 27px y no se reconocía como el mismo lugar que el muro de afiches de la entrada.
// Mismo vocabulario visual en ambas → reconocimiento inmediato.
// `action` es lo ÚNICO que difiere por superficie: en el splash SELECCIONA (el
// usuario confirma con "Entrar"); en el sheet CARGA directo (no hay confirmación).
// keyArtPos → custom property --kap (no inline style raw: ARQUITECTURA §10.3);
// data-err="quitar" (sin-inline.js, CSP) degrada al template negro si el afiche 404ea (§10.2).
function _festivalCardHTML([id,cfg], {isPast, isActive, action, lang, review}){
  const meta=`${cfg.city} · ${_langDates(cfg,lang)}`;
  const label=festivalLabel(cfg);
  const art=cfg.keyArt
    ? `<img class="splash-card-art" src="${cfg.keyArt}" alt="" loading="lazy" data-err="quitar"${cfg.keyArtPos?` style="--kap:${cfg.keyArtPos}"`:''}>`
    : `<span class="splash-card-fb">${festivalShortName(cfg)}</span>`;
  // Distintivo APLAZADO sobre el afiche — fuente única: sale en el riel del splash
  // Y en el sheet «cambiar festival» sin tocar cada superficie.
  const _postponed=_classifyFestival(cfg)==='postponed';
  // Sin badge para revisión (Juan, 23 ago 2026): las cards en revisión viven
  // DESPUÉS del divisor «EN REVISIÓN» del riel, así que el badge decía lo que la
  // pantalla ya dice al lado. El de APLAZADO se queda: su grupo no tiene divisor
  // propio y el badge es la única señal en la card.
  const badge=_postponed?`<span class="splash-card-badge">${t('fest_postponed_label')}</span>`:'';
  return`<button class="splash-card${isPast?' past':''}${isActive?' on':''}${_postponed?' postponed':''}${review?' review':''}" data-fest="${id}" role="option" aria-selected="${isActive}" data-action="${action}" data-name="${label}" data-meta="${meta}"><span class="splash-card-tpl">${art}</span>${badge}</button>`;
}

// `action` parametriza la superficie (20 jul 2026): el splash SELECCIONA (confirma
// con "Entrar"); el sheet "cambiar festival" CARGA directo. Todo lo demás —orden,
// partición vigentes/pasados, divisor "ANTERIORES"— es idéntico (`solo`: los ids que
// entran en el riel corto del splash, ver idsDelRiel en splash.js), así que el riel es
// UNO SOLO y no dos implementaciones que se desincronizan.
// _enRevision — ¿este festival está en revisión del propio festival, y todavía?
// Vive en el riel pero SOLO dentro de la app: en un navegador el store gate ya
// mandó al usuario a las tiendas, así que web y app se ven distinto a propósito.
// `until` la apaga sola: un permiso temporal que hay que acordarse de revocar
// es, en la práctica, un permiso permanente.
function _enRevision(cfg){
  const r=cfg&&cfg.review;
  if(!r||!r.key) return false;
  if(r.until&&new Date()>new Date(r.until+'T23:59:59')) return false;
  return globalThis.__otfIsApp===true||globalThis.__otfIsDev===true;
}

export function _renderSplashRailHTML(state, activeFestId, action='selectSplashFest', conRevision=true, solo=null){
  const {_lang} = state.snapshot();
  const _todos=Object.entries(FESTIVAL_CONFIG).filter(([,cfg])=>cfg.name);
  const entries=_sortFestivals(_todos.filter(([id,cfg])=>cfg.group!=='test'&&(!solo||solo.has(id))), null);
  // Los de revisión salen aparte: group:'test' los mantiene fuera de todo lo
  // demás —validadores, sheet de festivales, preselección— y esto los devuelve
  // solo acá, al final del riel.
  // SOLO en el splash. El sheet «cambiar festival» reutiliza este mismo riel
  // pero con action='loadFestival', que entra DIRECTO — sin pasar por
  // dismissSplash, que es donde vive la clave. Con la card ahí, el festival en
  // revisión quedaba abierto a un toque, sin clave: la puerta con llave al lado
  // de una ventana abierta.
  const revision=conRevision?_todos.filter(([,cfg])=>cfg.group==='test'&&_enRevision(cfg)):[];
  // «pasado» para el RIEL incluye al aplazado cuyas fechas ya pasaron — ver
  // _postponedElapsed. La clasificación sigue diciendo 'postponed'; lo que
  // cambia es dónde se dibuja.
  const _esPasado=cfg=>_classifyFestival(cfg)==='past'||_postponedElapsed(cfg);
  const current = entries.filter(([,cfg])=>!_esPasado(cfg));
  const past    = entries.filter(([,cfg])=>_esPasado(cfg));
  // isPast se pasa desde la partición (una sola clasificación por festival) — no
  // re-clasificar dentro de mkCard: evita que la card caiga en un grupo y se pinte
  // con la clase del otro en un boundary de fecha.
  const mkCard=(e,isPast)=>_festivalCardHTML(e,{isPast,isActive:e[0]===activeFestId,action,lang:_lang});
  // El año de temporada NO se muestra cuando todos los festivales comparten año (hoy,
  // todos 2026 → repetirlo no suma; minimalismo). El único lugar donde aparece es la
  // FECHA del info, y solo si el año de ESE festival DIFIERE de la temporada
  // (festivalSeasonYear) — ver _fillSplashInfo. A FUTURO, cuando el riel mezcle años,
  // acá cabría un divisor de año (mismo patrón que "ANTERIORES", agrupando por año).
  // UN SOLO SENTIDO DEL TIEMPO (Juan, 24 dic 2026): lo que ya pasó a la izquierda, lo
  // que viene a la derecha, igual que en la vista por meses. El riel arranca en lo
  // que está pasando (_cardDeArranque, controller/festival.js), no en el borde.
  const div=lbl=>`<span class="splash-rail-div" aria-hidden="true"><span class="srd-bar"></span><span class="srd-lbl">${lbl}</span><span class="srd-bar"></span></span>`;
  const ongoing =current.filter(([,cfg])=>_classifyFestival(cfg)==='ongoing');
  const upcoming=current.filter(([,cfg])=>_classifyFestival(cfg)!=='ongoing');
  // Aplazados: dentro de los vigentes (siguen siendo noticia, no historia) pero
  // FUERA del grupo «Próximos» — un aplazado no es un próximo: no tiene fecha. Van
  // al final del grupo vigente, con su distintivo como única etiqueta.
  const _upc=upcoming.filter(([,cfg])=>_classifyFestival(cfg)!=='postponed');
  const _post=upcoming.filter(([,cfg])=>_classifyFestival(cfg)==='postponed');
  // UNA raya por frontera, y su palabra nombra lo que SIGUE: «En curso» o «Próximos».
  // «Anteriores» queda para cuando no sigue nada: todo terminó (Juan, 24 dic 2026; con
  // «Anteriores» pegado al afiche vigente, parecía que ese ya había pasado).
  let html=past.reverse().map(e=>mkCard(e,true)).join('');
  if(past.length && ongoing.length) html+=div(t('splash_en_curso'));
  else if(past.length && !_upc.length) html+=div(t('splash_anteriores'));
  html+=ongoing.map(e=>mkCard(e,false)).join('');
  if((past.length||ongoing.length||solo) && _upc.length) html+=div(t('fs_proximos'));
  html+=_upc.map(e=>mkCard(e,false)).join('');
  html+=_post.map(e=>mkCard(e,false)).join('');
  // Al FINAL de todo y con divisor propio: no compite con los vigentes ni se
  // confunde con un pasado. Un divisor separa dos grupos, así que solo se emite
  // si hay algo antes.
  if(revision.length){
    if(entries.length) html+=div(t('splash_en_revision'));
    html+=revision.map(e=>_festivalCardHTML(e,{isPast:false,isActive:e[0]===activeFestId,action,lang:_lang,review:true})).join('');
  }
  return html;
}

// _renderFestivalSelectorHTML — el chooser del sheet ES el riel del splash.
// Rediseño 20 jul 2026 (2ª iteración, feedback de Juan: "¿por qué no replicaste la
// estructura del splash?"). La 1ª iteración inventó una estructura propia —tres
// encabezados de grupo (EN CURSO/PRÓXIMOS/ANTERIORES) y un rótulo por card— cuando
// el riel del splash YA resolvía lo mismo mejor: una sola tira con divisor vertical
// "ANTERIORES", y el bloque .splash-info de 4 líneas (nombre / descriptor / CIUDAD
// con punto verde si está en curso / FECHAS) que se actualiza al desplazar.
// Ahora NO hay dos implementaciones: esta delega en el riel único y solo cambia la
// acción (cargar directo en vez de seleccionar+"Entrar"). El info lo puebla
// _renderFestivalSelector (controller/festival.js) reusando _fillFestInfo.
export function _renderFestivalSelectorHTML(state, activeFestId){
  return _renderSplashRailHTML(state, activeFestId, 'loadFestival', false);
}

// p8 Step 6b (D-6B-2): util de título compartida (usada por feedback/programa/agenda).
export function parseProgramTitle(t){
  let displayTitle=t, progSuffix='';
  const f=FILMS.find(fi=>fi.title===t);
  if(f?.is_awards_screening){
    displayTitle=t.replace(/^Award Screening:\s*/i,'');
  } else if(f?.is_cortos){
    // "Cortos: Familia 12+" → displayTitle="Familia 12+"
    if(t.match(/^Cortos:\s*/i)){
      displayTitle=t.replace(/^Cortos:\s*/i,'');
    } else if(t.match(/^Shorts:\s*/i)){
      displayTitle=t.replace(/^Shorts:\s*/i,'');
    } else if(t.startsWith('Prog.')){
      const m=t.match(/^(Prog\.[^—–]+)\s*[—–]\s*(.+)$/);
      if(m){displayTitle=m[2].trim();progSuffix=m[1].trim();}
    } else {
      const m=t.match(/^(.+?)\s*[—–]\s*(Prog\..*)$/);
      if(m){displayTitle=m[1];progSuffix=m[2];}
    }
    if(progSuffix&&!/\d/.test(progSuffix)) progSuffix='';
  }
  return{displayTitle,progSuffix};
}
