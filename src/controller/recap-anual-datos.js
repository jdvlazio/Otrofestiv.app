// ── src/controller/recap-anual-datos.js — de dónde sale «Tu 2026» ─────────────
// Junta lo que viste en cada festival del año SIN entrar a ninguno: lee lo guardado
// en el teléfono por prefijo y, con cuenta, las filas de la nube; baja solo los
// catálogos de los festivales con algo marcado. No escribe `state`: el festival
// activo y lo que haya abierto quedan como estaban.
import { FESTIVAL_CONFIG, mergeFestivalSections } from '../config.js';
import { storage } from '../storage/storage.js';
import { cargarDatosFestival } from './datos-fuente.js';
import { _ingerirDatosFestival } from './loader.js';
import { guardarRespaldo } from './poster-err.js';
import { _modeloAfiche } from './story.js';
import { validateFilm, normTitle, vistasDe, seCalifica, screeningEndDate } from '../domain/film.js';
import { simNow } from '../domain/time.js';
import { recuentoDe } from '../domain/festival.js';
import { renamesDe, migrarEstado } from '../domain/titulos.js';
import { syncScheduleWithCatalog } from '../domain/schedule.js';
import { festivalesDelAnio, recapAnual, combinarEstado } from '../domain/recap-anual.js';
import { conPosters } from '../view/helpers.js';
import { festivalShortName } from '../view/components.js';
import { report } from '../telemetry.js';

const _abiertos=new Map();   // id → {id, cfg, films, porTitulo, estado, rec}
const _tocados=new Set();    // festivales con cambios hechos acá, por subir

export const nombreDe=id=>festivalShortName(FESTIVAL_CONFIG[id]);
export const idsDelAnio=()=>festivalesDelAnio(FESTIVAL_CONFIG);
export const conCuenta=()=>!!(_sb&&_sbUser&&!_sbUser.is_anonymous);

const _titulos=s=>new Set([...(Array.isArray(s)||s instanceof Set?s:[])].map(normTitle));
function _normal(e){
  const plan=e.savedAgenda&&Array.isArray(e.savedAgenda.schedule)?e.savedAgenda:null;
  return {watched:_titulos(e.watched), notWatched:_titulos(e.notWatched), watchedMeta:e.watchedMeta||{}, ratings:e.ratings||{}, savedAgenda:plan};
}
const _deFila=r=>({..._normal({watched:r.watched, notWatched:r.notwatched, watchedMeta:r.watched_meta, ratings:r.ratings, savedAgenda:r.saved_agenda}), updated_at:r.updated_at});

// Las filas del año. Sin cuenta → vacío; si la nube no contesta → lanza (contar a
// medias sería decir una cifra que no es).
async function _filas(ids){
  if(!_sb) return {};
  // La sesión guardada puede no haber llegado todavía al abrir la app.
  if(!_sbUser) await Promise.race([_sb.auth.getSession().then(({data})=>{ if(data&&data.session) _sbUser=data.session.user; }),new Promise(r=>setTimeout(r,3000))]);
  if(!conCuenta()) return {};
  const {data,error}=await _sb.from('user_festival_state').select('festival_id,watched,notwatched,watched_meta,ratings,saved_agenda,updated_at')
    .eq('user_id',_sbUser.id).in('festival_id',ids);
  if(error) throw error;
  return Object.fromEntries((data||[]).map(r=>[r.festival_id,_deFila(r)]));
}

// abrirFestival(id, estado) — su catálogo, con la MISMA ingesta que al entrar.
export async function abrirFestival(id, estado){
  const ya=_abiertos.get(id);
  if(ya){ if(estado){ ya.estado=_alDia(ya,estado); _contar(ya); } return ya; }
  const cfg={...FESTIVAL_CONFIG[id], films:null};
  _ingerirDatosFestival(id, cfg, await cargarDatosFestival(id));
  mergeFestivalSections(cfg.sections);
  const prensa=storage.getShowPress(cfg.storageKey);
  const todas=cfg.films.map(f=>({...f,title:normTitle(f.title)})).filter(f=>!validateFilm(f,cfg.dayKeys,cfg.venues).drop);
  const f={id, cfg, todas, films:prensa?todas:todas.filter(x=>x.audience!=='press')};
  f.porTitulo=new Map(); f.films.forEach(x=>{ if(!f.porTitulo.has(x.title)) f.porTitulo.set(x.title,x); });
  f.estado=_alDia(f, estado||_normal(storage.getVistasDe(cfg.storageKey)));
  _contar(f);
  _abiertos.set(id,f);
  return f;
}
// Títulos que el festival cambió y funciones que movió: como al entrar.
function _alDia(f,e){
  const m=migrarEstado({...e, filmRatings:e.ratings}, renamesDe(f.todas,normTitle));
  const plan=m.savedAgenda||e.savedAgenda;
  return {watched:m.watched||e.watched, notWatched:m.notWatched||e.notWatched, watchedMeta:e.watchedMeta, ratings:m.filmRatings||e.ratings,
    savedAgenda:plan?{...plan,schedule:syncScheduleWithCatalog(plan.schedule,f.todas)}:null};
}
const _tz=f=>f.cfg.timezoneOffset||'-05:00';
function _contar(f){
  const e=f.estado;
  f.vistas=vistasDe(e, f.cfg.festivalDates||{}, _tz(f));
  f.rec=recuentoDe({films:f.films, vistas:f.vistas, schedule:e.savedAgenda&&e.savedAgenda.schedule, meta:e.watchedMeta, ratings:e.ratings, venues:f.cfg.venues});
}

// cargarAnio() — todo lo del año, listo para mostrar.
export async function cargarAnio(){
  const ids=idsDelAnio(), filas=await _filas(ids);
  const conAlgo=[];
  ids.forEach(id=>{
    const k=FESTIVAL_CONFIG[id].storageKey;
    const e=combinarEstado(_normal(storage.getVistasDe(k)), filas[id], {dirty:storage.getCloudDirty(k), sincronizado:storage.getCloudSyncedAt(k)});
    if(e.watched.size||(e.savedAgenda&&e.savedAgenda.schedule.length)) conAlgo.push([id,e]);
  });
  await Promise.all(conAlgo.map(([id,e])=>abrirFestival(id,e)));
  return resumen();
}
export function resumen(){
  return recapAnual([..._abiertos.values()].map(f=>({id:f.id, nombre:nombreDe(f.id), inicio:f.cfg.festivalStartStr, dates:f.cfg.festivalDates||{}, rec:f.rec})));
}

// aficheDe(fest, o) — el afiche de una obra con los datos de SU festival.
export function aficheDe(id,o){
  const f=_abiertos.get(id);
  const a=conPosters(f.cfg.posters,f.cfg.customPosters,()=>_modeloAfiche(o));
  guardarRespaldo(a.src,a.respaldo);
  return a;
}

// marcablesDe(id) — lo que se puede marcar: las obras del festival, y las
// actividades solo si ya estaban marcadas. Primero lo marcado.
export function marcablesDe(id){
  const f=_abiertos.get(id);
  return [...f.porTitulo.values()].filter(x=>seCalifica(x)||f.vistas.has(x.title))
    .sort((a,b)=>(f.vistas.has(b.title)-f.vistas.has(a.title))||a.title.localeCompare(b.title))
    .map(x=>({title:x.title, vista:f.vistas.has(x.title), film:x}));
}

// alternarVista — la misma regla que toggleWatched (handlers.js): lo que estaba
// visto por el Plan se niega con memoria propia; la función solo se anota si es una.
export function alternarVista(id,title){
  const f=_abiertos.get(id), e=f.estado, watched=new Set(e.watched), notWatched=new Set(e.notWatched), watchedMeta={...e.watchedMeta};
  if(f.vistas.has(title)){
    watched.delete(title);
    const ahora=simNow();
    const asumida=((e.savedAgenda&&e.savedAgenda.schedule)||[]).some(s=>{ const fin=screeningEndDate(s,f.cfg.festivalDates||{},_tz(f)); return s._title===title&&fin&&fin<ahora; });
    if(asumida) notWatched.add(title);
  } else {
    watched.add(title); notWatched.delete(title);
    const fs=f.films.filter(x=>x.title===title&&x.day&&x.time);
    if(!watchedMeta[title]&&fs.length===1) watchedMeta[title]={day:fs[0].day,time:fs[0].time,venue:fs[0].venue||''};
  }
  _guardar(f,{...e,watched,notWatched,watchedMeta});
  return f.vistas.has(title);
}
export function calificar(id,title,nota){
  const f=_abiertos.get(id), ratings={...f.estado.ratings};
  if(nota) ratings[title]=nota; else delete ratings[title];
  _guardar(f,{...f.estado,ratings});
}
function _guardar(f,e){
  f.estado=e; _contar(f);
  storage.setVistasDe(f.cfg.storageKey,e);
  _tocados.add(f.id);
}

// subirCambios() — a la cuenta va SOLO lo tocado acá (vistas y notas): el Plan, los
// intereses y las boletas de esa fila no se mencionan, así que no pueden pisarse.
// `cloud_at` no se mueve: al entrar al festival la fila se baja y queda igual.
export async function subirCambios(){
  const ids=[..._tocados]; _tocados.clear();
  if(!conCuenta()) return;
  await Promise.all(ids.map(async id=>{
    const f=_abiertos.get(id), k=f.cfg.storageKey, e=f.estado;
    try{
      const {error}=await _sb.from('user_festival_state').upsert({user_id:_sbUser.id, festival_id:id, watched:[...e.watched], notwatched:[...e.notWatched],
        watched_meta:e.watchedMeta, ratings:e.ratings, updated_at:new Date().toISOString()},{onConflict:'user_id,festival_id'});
      if(error) throw error;
    }catch(err){
      report(err,'recapAnual:subir');
      _tocados.add(id);
      if(storage.getCloudSyncedAt(k)) storage.setCloudDirty(true,k); // la app lo sube al entrar
    }
  }));
}
export function olvidar(){ _abiertos.clear(); }
