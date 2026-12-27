// ── src/controller/recap-anual-datos.js — de dónde sale «Tu 2026» ─────────────
// Junta lo que viste en cada festival del año SIN entrar a ninguno: lee lo guardado
// en el teléfono por prefijo y, con cuenta, las filas de la nube; baja solo los
// catálogos de los festivales con algo marcado. No escribe `state`: el festival
// activo y lo que haya abierto quedan como estaban.
import { FESTIVAL_CONFIG, mergeFestivalSections } from '../config.js';
import { storage } from '../storage/storage.js';
import { cargarConCopia } from './datos-fuente.js';
import { _ingerirDatosFestival } from './loader.js';
import { guardarRespaldo } from './poster-err.js';
import { _modeloAfiche } from './story.js';
import { validateFilm, normTitle, vistasDe, seCalifica, screeningEndDate } from '../domain/film.js';
import { horas24, simNow } from '../domain/time.js';
import { recuentoDe } from '../domain/festival.js';
import { renamesDe, migrarEstado } from '../domain/titulos.js';
import { syncScheduleWithCatalog } from '../domain/schedule.js';
import { festivalesDelAnio, recapAnual, combinarEstado } from '../domain/recap-anual.js';
import { conPosters } from '../view/helpers.js';
import { festivalShortName } from '../view/components.js';
import { report } from '../telemetry.js';

const _abiertos=new Map();   // id → {id, cfg, films, porTitulo, estado, rec}
const _porSubir=new Map(); // id → {vistas:Map(título→visto), notas:Map(título→nota)}: lo hecho acá, sin subir

export const nombreDe=id=>festivalShortName(FESTIVAL_CONFIG[id]);
export const idsDelAnio=()=>festivalesDelAnio(FESTIVAL_CONFIG);
export const conCuenta=()=>!!(_sb&&_sbUser&&!_sbUser.is_anonymous);

const _titulos=s=>new Set([...(Array.isArray(s)||s instanceof Set?s:[])].map(normTitle));
function _normal(e){
  const plan=e.savedAgenda&&Array.isArray(e.savedAgenda.schedule)?e.savedAgenda:null;
  return {watched:_titulos(e.watched), notWatched:_titulos(e.notWatched), watchedMeta:horas24(e.watchedMeta||{}), ratings:e.ratings||{}, savedAgenda:horas24(plan)};
}
const _deFila=r=>({..._normal({watched:r.watched, notWatched:r.notwatched, watchedMeta:r.watched_meta, ratings:r.ratings, savedAgenda:r.saved_agenda}), updated_at:r.updated_at});

// Las filas del año. Sin cuenta → vacío. Si no se sabe si hay cuenta, o la nube no
// contesta → lanza: contar a medias sería decir una cifra que no es.
async function _filas(ids){
  if(!_sb){ if(storage.haySesion()) throw new Error('cuenta sin cliente'); return {}; }
  if(!_sbUser){
    const r=await Promise.race([_sb.auth.getSession(),new Promise(s=>setTimeout(s,6000))]);
    if((!r||r.error)&&storage.haySesion()) throw new Error('la sesión no contestó');
    if(r&&r.data&&r.data.session) _sbUser=r.data.session.user;
  }
  if(!conCuenta()) return {};
  await subirCambios(); // lo marcado antes de entrar a la cuenta
  if(_porSubir.size) throw new Error('cambios sin subir');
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
  _ingerirDatosFestival(id, cfg, (await cargarConCopia(id)).data);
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
  _anotar(id).vistas.set(title,watched.has(title));
  return f.vistas.has(title);
}
export function calificar(id,title,nota){
  const f=_abiertos.get(id), ratings={...f.estado.ratings};
  if(nota) ratings[title]=nota; else delete ratings[title];
  _guardar(f,{...f.estado,ratings});
  _anotar(id).notas.set(title,nota);
}
function _guardar(f,e){
  f.estado=e; _contar(f);
  storage.setVistasDe(f.cfg.storageKey,e);
}

const _anotar=id=>{ if(!_porSubir.has(id)) _porSubir.set(id,{vistas:new Map(),notas:new Map()}); return _porSubir.get(id); };

// subirCambios() — a la cuenta va SOLO lo tocado acá, aplicado sobre la fila recién
// releída: lo que otro aparato haya cambiado (Plan, otras vistas) no se pisa. Sin
// fila todavía, se crea COMPLETA con lo del teléfono: una a medias parecería la
// buena y taparía el Plan. De a una pasada por vez; lo que falla queda pendiente.
let _cola=Promise.resolve();
export function subirCambios(){ return _cola=_cola.then(_subirTodo); }
async function _subirTodo(){
  if(!conCuenta()) return;
  await Promise.all([..._porSubir].map(async ([id,p])=>{
    _porSubir.delete(id);
    try{ await _subirUno(id,p); }
    catch(err){
      report(err,'recapAnual:subir');
      const q=_anotar(id); // lo tocado mientras tanto es más nuevo
      p.vistas.forEach((v,t)=>{ if(!q.vistas.has(t)) q.vistas.set(t,v); });
      p.notas.forEach((v,t)=>{ if(!q.notas.has(t)) q.notas.set(t,v); });
      globalThis.addEventListener('online',subirCambios,{once:true});
    }
  }));
}
async function _subirUno(id,p){
  const f=_abiertos.get(id), k=f.cfg.storageKey, e=f.estado, yo=_sbUser.id, ts=new Date().toISOString();
  const tabla=()=>_sb.from('user_festival_state');
  const {data:fila,error}=await tabla().select('watched,notwatched,watched_meta,ratings,updated_at').eq('user_id',yo).eq('festival_id',id).maybeSingle();
  if(error) throw error;
  if(!fila){
    const {error:e1}=await tabla().upsert({user_id:yo, festival_id:id, ...storage.getRestoDe(k), watched:[...e.watched], notwatched:[...e.notWatched],
      watched_meta:e.watchedMeta, ratings:e.ratings, updated_at:ts},{onConflict:'user_id,festival_id'});
    if(e1) throw e1;
    storage.setCloudSyncedAt(ts,k); storage.setCloudDirty(false,k);
    return;
  }
  const cambios={updated_at:ts};
  if(p.vistas.size){
    const vistas=_titulos(fila.watched), negadas=_titulos(fila.notwatched), meta={...fila.watched_meta};
    p.vistas.forEach((v,t)=>{
      if(v){ vistas.add(t); negadas.delete(t); if(e.watchedMeta[t]) meta[t]=e.watchedMeta[t]; }
      else { vistas.delete(t); if(e.notWatched.has(t)) negadas.add(t); }
    });
    Object.assign(cambios,{watched:[...vistas], notwatched:[...negadas], watched_meta:meta});
  }
  if(p.notas.size){
    cambios.ratings={...fila.ratings};
    p.notas.forEach((n,t)=>{ if(n) cambios.ratings[t]=n; else delete cambios.ratings[t]; });
  }
  const {error:e2}=await tabla().update(cambios).eq('user_id',yo).eq('festival_id',id);
  if(e2) throw e2;
  // Si el teléfono ya estaba al día con esa fila, lo sigue estando.
  const at=storage.getCloudSyncedAt(k);
  if(at&&!storage.getCloudDirty(k)&&Date.parse(at)>=Date.parse(fila.updated_at)) storage.setCloudSyncedAt(ts,k);
}
// Al cerrar se suelta todo, menos lo que tenga algo sin subir.
export function olvidar(){ [..._abiertos.keys()].forEach(id=>{ if(!_porSubir.has(id)) _abiertos.delete(id); }); }
