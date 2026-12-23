// ── src/domain/recap-anual.js — «Tu 2026 en festivales» ───────────────────────
// Suma el recuento de cada festival (recuentoDe, el mismo de «Tu festival») en un
// solo año. Puro: recibe todo por parámetro, sin DOM, sin state, sin red.
//
// Regla de oro heredada de festivalRecap: lo que no se sabe viene null y no se dice.

import { effectiveDuration } from './film.js';
import { durEstimada, toMin } from './time.js';

export const RECAP_ANIO=2026;
// La entrada del inicio vive del 22 de diciembre al 31 de enero, en la hora de Colombia.
const _DESDE='2026-12-22T00:00:00-05:00', _HASTA='2027-02-01T00:00:00-05:00';
export function recapVigente(ahora){
  return ahora>=new Date(_DESDE) && ahora<new Date(_HASTA);
}

// festivalesDelAnio(config) → ids del año, del más reciente al más antiguo.
export function festivalesDelAnio(config, anio=RECAP_ANIO){
  return Object.entries(config)
    .filter(([,c])=>c&&c.name&&c.storageKey&&c.group!=='test'&&!c.review&&!(c.status&&c.status.kind==='postponed')
      &&String(c.festivalStartStr||'').startsWith(String(anio)))
    .sort((a,b)=>String(b[1].festivalStartStr).localeCompare(String(a[1].festivalStartStr)))
    .map(([id])=>id);
}

const _plano=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const _apellidos=f=>new Set(_plano(f.director).split(' ').filter(p=>p.length>2));

// mismaObra(a,b) — ¿es la MISMA obra vista en dos festivales? Un identificador en
// común decide (sí o no); sin él, mismo título y un director compatible: comparten
// una palabra del nombre, o alguno de los dos no lo declara.
export function mismaObra(a,b){
  for(const k of ['work_id','tmdb_id']) if(a[k]&&b[k]) return String(a[k])===String(b[k]);
  const t=_plano(a.title); if(!t||t!==_plano(b.title)) return false;
  const da=_apellidos(a), db=_apellidos(b);
  return !da.size||!db.size||[...da].some(p=>db.has(p));
}

// _diaMasLargo — el día con más tiempo entre la primera función y el final de la
// última. Mínimo dos vistas con hora. Fuera: las actividades abiertas (info: se
// entra y se sale) y las de madrugada, que son del día anterior.
function _diaMasLargo(fests){
  let mejor=null;
  fests.forEach(f=>{
    const porDia=new Map();
    f.rec.funciones.forEach(x=>{
      if(!x.time||(x.film&&x.film.info)||toMin(x.time)<300) return;
      if(!porDia.has(x.day)) porDia.set(x.day,[]);
      porDia.get(x.day).push(x);
    });
    porDia.forEach((fs,day)=>{
      const fecha=(f.dates||{})[day];
      if(fs.length<2||!fecha) return;
      const ini=Math.min(...fs.map(x=>toMin(x.time)));
      const fin=Math.max(...fs.map(x=>toMin(x.time)+(durEstimada(x.film.duration)?0:effectiveDuration({...x.film,time:x.time}))));
      if(fin>ini&&(!mejor||fin-ini>mejor.minutos))
        mejor={fecha, minutos:fin-ini, id:f.id, nombre:f.nombre, titulos:new Set(fs.map(x=>x.title))};
    });
  });
  if(!mejor) return null;
  const f=fests.find(x=>x.id===mejor.id);
  const {titulos,...dia}=mejor;
  return {...dia, obras:f.rec.obras.filter(o=>titulos.has((o.film._prog||o.film).title))};
}

// _llegada — cuándo fuiste por primera vez a ese festival: tu primera función (fecha
// y hora) y, si no se sabe ninguna, el inicio del festival.
function _llegada(f){
  const ts=f.rec.funciones.map(x=>{ const d=(f.dates||{})[x.day]; return d&&`${d}T${x.time||'23:59'}`; }).filter(Boolean).sort();
  return ts[0]||String(f.inicio||'');
}

// recapAnual(fests) — fests: [{id, nombre, inicio, dates, rec}] con rec=recuentoDe(…).
export function recapAnual(lista){
  const fests=lista.filter(f=>f.rec.actividades)
    .map(f=>({...f,llegada:_llegada(f)})).sort((a,b)=>a.llegada.localeCompare(b.llegada));
  // Se unen solo obras de festivales DISTINTOS: dentro de uno cuenta «Tu festival».
  const obras=[];
  fests.forEach(f=>{
    const previas=obras.slice();
    f.rec.obras.forEach(o=>{
      const ya=previas.find(p=>!p.fests.has(f.id)&&mismaObra(p.film,o.film));
      if(!ya){ obras.push({...o, fest:f.id, festNombre:f.nombre, fecha:(f.dates||{})[o.day]||f.inicio||'', fests:new Set([f.id])}); return; }
      ya.fests.add(f.id);
      if(o.rating>ya.rating){ ya.rating=o.rating; ya.fest=f.id; ya.festNombre=f.nombre; }
    });
  });
  const suma=k=>fests.reduce((n,f)=>n+f.rec[k],0);
  const bases=suma('basesDur');
  const paises=new Set(fests.flatMap(f=>f.rec.listaPaises));
  // orden estable: la calificación manda; a igual nota, la que viste primero.
  const mejores=obras.filter(o=>o.rating>0).sort((a,b)=>(b.rating-a.rating)||a.fecha.localeCompare(b.fecha)||(toMin(a.time||'99:99')-toMin(b.time||'99:99')));
  return {
    n:obras.length,
    eventos:suma('eventos'),
    horas:(bases&&suma('conDur')/bases>=0.8)?Math.round(suma('minutos')/60):null,
    paises:paises.size||null,
    // en el orden en que fuiste (Juan, 22 dic 2026): el primero del año es el afiche grande
    festivales:fests.map(f=>({id:f.id, nombre:f.nombre, n:f.rec.peliculas, dias:f.rec.dias, sedes:f.rec.sedes})),
    dia:_diaMasLargo(fests),
    mejores:mejores.slice(0,3),
    obras,
  };
}

// pantallasDe(r) — qué pantallas van, en orden. Con pocas vistas el recorrido es
// corto; con tres o más va completo y se salta lo que no tiene datos.
export function pantallasDe(r){
  if(!r.n&&!r.eventos) return [];
  if(!r.n) return ['portada','actividades','compartir'];
  if(r.n<3) return ['portada','obras','compartir'];
  const p=['portada','obras', r.festivales.length>1?'festivales':'festival'];
  if(r.dia) p.push('dia');
  p.push(r.mejores.length?'mejores':'calificar','compartir');
  return p;
}

// combinarEstado(local, nube, {dirty, sincronizado}) — lo del teléfono y lo de la
// cuenta para UN festival, sin entrar a él. Mismo criterio que la app al entrar
// (_cloudGuardSkip + merge parcial), salvo un caso: si este teléfono nunca
// sincronizó ese festival, se SUMAN los dos (acá se cuenta, no se restaura).
// Estado = {watched:Set, notWatched:Set, watchedMeta, ratings, savedAgenda}.
export function combinarEstado(local, nube, {dirty=false, sincronizado=null}={}){
  if(!nube||dirty) return local;
  if(sincronizado&&nube.updated_at&&nube.updated_at<=sincronizado) return local;
  const plan=nube.savedAgenda&&nube.savedAgenda.schedule&&nube.savedAgenda.schedule.length?nube.savedAgenda:local.savedAgenda;
  const junto={savedAgenda:plan, watchedMeta:{...local.watchedMeta,...nube.watchedMeta}, ratings:{...local.ratings,...nube.ratings}};
  if(sincronizado) return {...junto,
    watched:nube.watched.size?nube.watched:local.watched, notWatched:nube.notWatched.size?nube.notWatched:local.notWatched};
  const vistas=new Set([...local.watched,...nube.watched]);
  return {...junto, watched:vistas, notWatched:new Set([...local.notWatched,...nube.notWatched].filter(x=>!vistas.has(x)))};
}
