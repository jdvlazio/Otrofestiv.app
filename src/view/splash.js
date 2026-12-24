// ── src/view/splash.js ───────────────────────────────────────────────────────
// Lo que el splash DICE de cada festival (nombre, frase, lugar y fecha), cuáles
// entran en el riel y las páginas por mes. Puro: solo lee FESTIVAL_CONFIG.
import { FESTIVAL_CONFIG, countryName, festivalLocationLabel } from '../config.js';
import { ICONS, _classifyFestival, _langDates, _postponedElapsed, _sortFestivals, escXML, festivalShortName, festivalTagline } from './components.js';
import { t } from '../i18n/i18n.js';

const llano=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const palabras=s=>' '+llano(s).replace(/[^a-z0-9]+/g,' ')+' ';
const visibles=()=>Object.entries(FESTIVAL_CONFIG).filter(([,c])=>c.name&&c.group!=='test');

// ── Cortes ───────────────────────────────────────────────────────────────────
// Una frase larga va en dos renglones y NUNCA corta tras una palabra débil ni
// dentro del nombre de un lugar (Juan, 24 dic 2026). Guardián: SP3.
export const DEBIL=/^(de|del|la|las|los|el|en|y|e|o|u|a|al|por|para|con|sin|&|the|of|and|in|on|at|for|with|to|[–—-])$/i;
export function partirFrase(s, lugar='', max=40){
  if(s.length<=max) return [s];
  const p=s.split(' '), L=lugar?s.indexOf(lugar):-1;
  let corte=null, mejor=Infinity, x=0;
  for(let i=1;i<p.length;i++){
    x+=p[i-1].length+1;
    if(DEBIL.test(p[i-1])||(L>=0&&x>L&&x<L+lugar.length)) continue;
    const tras=/^cine$|,$/i.test(p[i-1]), ante=DEBIL.test(p[i]);
    const v=Math.abs(2*x-s.length)-(tras?14:0)-(ante?4:0)+(tras||ante?0:20);
    if(v<mejor){ mejor=v; corte=x; }
  }
  return corte?[s.slice(0,corte-1),s.slice(corte)]:[s];
}
const enRenglones=l=>l.map(escXML).join(' <br>');

// ── Lugar ────────────────────────────────────────────────────────────────────
// La segunda parte del lugar solo sale si hace falta: el país, cuando no es
// Colombia; el departamento (`region` en el config), solo cuando el municipio se
// llama igual en otro departamento. Lista oficial: [municipio-repetido].
const zona=(cfg,lang)=>{
  if(!cfg.country||cfg.country==='CO') return cfg.region||'';
  return festivalLocationLabel(cfg,lang)===cfg.city?'':countryName(cfg.country,lang);
};
export const nombreCorto=cfg=>festivalShortName(cfg).split(/ [–-] /)[0];
// ¿El nombre o la frase ya nombran la ciudad? Palabra entera; pegada solo si es
// larga («Festigirardota»), para que «Toro» o «Cali» no casen por accidente.
function ciudadDicha(cfg,lang){
  const s=nombreCorto(cfg)+' | '+festivalTagline(cfg,lang), c=llano(cfg.city);
  return (c.length>=8&&llano(s).includes(c))||palabras(s).includes(palabras(cfg.city));
}
// Fecha en minúscula; el año solo si no es el actual.
function cuando(cfg,lang,hoy=new Date()){
  let d=_langDates(cfg,lang).toLowerCase();
  if(_classifyFestival(cfg)==='postponed') return d[0].toUpperCase()+d.slice(1);
  if(lang==='en') d=d.replace(/(^|[^a-z])([a-z])/g,(_,a,b)=>a+b.toUpperCase());
  else d=d.replace(/^([a-z]{3}) (\d+(?:–\d+)?)$/,'$2 $1'); // «JUL 1–5» → «1–5 jul»
  const y=(cfg.festivalStartStr||'').slice(0,4);
  return y&&+y!==hoy.getFullYear()?`${d}${lang==='en'?', ':' '}${y}`:d;
}
// Todo lo que el splash dice de un festival. `voz` es la ciudad cuando no se
// pinta (ya está arriba): el lector de pantalla la sigue oyendo en su sitio.
export function textosSplash(cfg,lang='es'){
  const z=zona(cfg,lang), dicha=ciudadDicha(cfg,lang), frase=festivalTagline(cfg,lang);
  const zDicha=z&&palabras(nombreCorto(cfg)+' '+frase).includes(palabras(z));
  const lugar=dicha?(zDicha?'':z):cfg.city+(z?', '+z:'');
  return { nombre:nombreCorto(cfg), frase:enRenglones(partirFrase(frase,cfg.city)),
    linea:[lugar,cuando(cfg,lang)].filter(Boolean).join(' · '), voz:dicha?cfg.city:'' };
}

// ── Riel ─────────────────────────────────────────────────────────────────────
// Lo que está pasando, lo que empieza en 14 días y lo recién terminado: cinco
// afiches, más los que hagan falta si hay más en curso. El resto está en «Ver
// todos». Siempre hay al menos dos terminados: hacia la izquierda tiene que haber algo,
// y «Ver todos» va a continuación. El festival elegido entra siempre, aunque no le toque.
const CORTO=5, ATRAS=2, CERCA=14*864e5;
export function idsDelRiel(elegido, ahora=Date.now()){
  const L=_sortFestivals(visibles(),null), clase=([,c])=>_postponedElapsed(c)?'past':_classifyFestival(c);
  const de=k=>L.filter(e=>clase(e)===k), vivos=[...de('ongoing'),...de('postponed')], prox=de('upcoming');
  const cerca=prox.filter(([,c])=>new Date(c.festivalStartStr)-ahora<=CERCA);
  const van=[...vivos,...(vivos.length+cerca.length<CORTO?prox.slice(0,CORTO-vivos.length):cerca)];
  const ids=new Set([...van,...de('past').slice(0,Math.max(ATRAS,CORTO-van.length))].map(([id])=>id));
  if(elegido) ids.add(elegido);
  return ids;
}
// Al final de los anteriores, donde el recorrido hacia atrás se acaba. Sin pasados
// no sale: quedaría en el arranque, que va limpio (Juan, 24 dic 2026).
export const verTodosHTML=()=>`<button class="splash-mas" data-action="abrirMeses" aria-label="${t('splash_todos')}">${ICONS.arrowL}<span aria-hidden="true">${t('splash_ver_todos')}</span></button>`;

// ── Meses ────────────────────────────────────────────────────────────────────
const MES=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const clave=(y,m)=>`${y}-${String(m+1).padStart(2,'0')}`;
// Meses en que transcurre: salen de `dates_en`, la fecha que se lee en pantalla,
// no de los relojes de carga (FICMontañas abre el 30 de junio y dice «JUL 1–5»).
export function mesesDe(cfg){
  const ms=((cfg.dates_en||'').toUpperCase().match(/[A-Z]{3}/g)||[]).map(x=>MES.indexOf(x)).filter(i=>i>=0);
  const y=+(cfg.festivalStartStr||'').slice(0,4)||cfg.year;
  if(!ms.length) ms.push(+(cfg.festivalStartStr||'').slice(5,7)-1);
  const r=[], fin=ms.at(-1)<ms[0]?ms.at(-1)+12:ms.at(-1);
  for(let m=ms[0];m<=fin;m++) r.push(clave(y+Math.floor(m/12),m%12));
  return r;
}
export function mesesConFestivales(){
  const M={};
  for(const e of visibles()) for(const m of mesesDe(e[1])) (M[m]??=[]).push(e);
  return Object.keys(M).sort().map(k=>[k,M[k]]);
}
export function nombreMes(k,lang='es'){
  const s=new Intl.DateTimeFormat(lang==='en'?'en-US':lang==='pt'?'pt-BR':'es',{month:'long',timeZone:'UTC'}).format(new Date(k+'-15T12:00:00Z'));
  return s[0].toUpperCase()+s.slice(1);
}
const afiche=cfg=>cfg.keyArt
  ?`<img class="splash-card-art" src="${cfg.keyArt}" alt="" loading="lazy" data-err="quitar"${cfg.keyArtPos?` style="--kap:${cfg.keyArtPos}"`:''}>`
  :`<span class="splash-card-fb">${escXML(nombreCorto(cfg))}</span>`;
// Dos por fila. Si uno de los dos necesita dos renglones, su pareja los reserva:
// así lugares y fechas quedan a la misma altura.
export function paginaMesHTML([k,L],lang='es',hoy=new Date()){
  const turno=c=>({ongoing:0,upcoming:1}[_classifyFestival(c)]??2), actual=k===clave(hoy.getFullYear(),hoy.getMonth());
  const ini=c=>c.festivalStartStr||'', fin=c=>c.festivalEndStr||'';
  const orden=[...L].sort(([,a],[,b])=>(actual?turno(a)-turno(b):0)||ini(a).localeCompare(ini(b))||fin(a).localeCompare(fin(b)));
  const datos=orden.map(([id,cfg])=>{
    const z=zona(cfg,lang), sitio=cfg.city+(z?', '+z:'');
    return { id, cfg, nombre:partirFrase(nombreCorto(cfg),cfg.city,20), lugar:z&&sitio.length>24?[cfg.city+',',z]:[sitio] };
  });
  return `<div class="sm-pag" role="tabpanel" aria-label="${nombreMes(k,lang)}">${datos.map((d,i)=>{
    const par=datos[i^1], dos=q=>d[q].length>1||par?.[q].length>1?' dos':'';
    const punto=_classifyFestival(d.cfg)==='ongoing'?'<i class="live-dot"></i>':'';
    return `<button class="sm-card" data-action="entrarDesdeMeses" data-fest="${d.id}"><span class="sm-art">${afiche(d.cfg)}</span><b class="sm-nombre${dos('nombre')}">${enRenglones(d.nombre)}</b><span class="sm-dato${dos('lugar')}">${enRenglones(d.lugar)}</span><span class="sm-dato">${punto}${escXML(cuando({...d.cfg,festivalStartStr:''},lang))}</span></button>`;
  }).join('')}</div>`;
}
