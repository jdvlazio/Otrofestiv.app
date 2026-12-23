// ── src/controller/recap-anual.js — «Tu 2026 en festivales» ───────────────────
// Se abre encima del inicio, a pantalla completa, y al cerrarlo el inicio queda
// como estaba. main.js lo importa recién al tocar la entrada: si algo de acá
// fallara, la app no se entera. Datos: recap-anual-datos.js · HTML: view/.
import { FESTIVAL_CONFIG } from '../config.js';
import { state } from '../state/state.js';
import { t } from '../i18n/i18n.js';
import { ICONS, renderRatingStarsHTML, _langDates } from '../view/components.js';
import { showToast } from '../view/feedback.js';
import { openAuthSheet, closeAuthSheet } from '../view/sheets.js';
import { pantallasDe } from '../domain/recap-anual.js';
import { seCalifica } from '../domain/film.js';
import * as V from '../view/recap-anual.js';
import * as D from './recap-anual-datos.js';
import { dibujarRecap, dibujarFestivales } from './recap-anual-imagen.js';
import { _entregar } from './story.js';
import { _tactoEstrellas } from './estrellas.js';
import { report } from '../telemetry.js';

// Lo que dura cada pantalla (ms). Las que piden algo no avanzan solas.
const DURA={portada:2800, obras:5000, actividades:3600, festivales:6000, festival:6000, dia:4800, mejores:6000};
// Mientras se cuenta el año se muestra el recorrido completo; al saber cuál es, se ajusta.
const COMPLETO=['portada','obras','festivales','dia','mejores','compartir'];
// Las obras caen una por una, y con muchas la pantalla dura más: queda tiempo para mirarlas todas.
const _pasoObras=n=>Math.min(110,4500/n);
const _dura=p=>p==='obras'?Math.round(_pasoObras(r.n)*r.n+DURA.obras):DURA[p];
let raiz=null, r=null, pantallas=[], ix=0, imagen=null, imagenFests=null, notas=null, obrasNota=[], items=[], festB=null, suscripcion=null, turno=0, portadaVista=false;

const _quieto=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const _afs=obs=>obs.map(o=>D.aficheDe(o.fest||(r.dia&&r.dia.id),o));
const _arts=()=>r.festivales.map(f=>{ const c=FESTIVAL_CONFIG[f.id]; return {src:c.keyArt, pos:c.keyArtPos, nombre:f.nombre}; });
const _q=s=>raiz.querySelector(s);

export async function abrirRecapAnual(){
  if(raiz) return;
  raiz=document.createElement('div');
  raiz.id='recap-anual'; raiz.className='ra'; raiz.tabIndex=-1;
  raiz.setAttribute('role','dialog'); raiz.setAttribute('aria-modal','true'); raiz.setAttribute('aria-label',`${t('ra_titulo_1')} ${t('ra_titulo_2')}`);
  raiz.innerHTML=`<div class="ra-barras" aria-hidden="true"></div><button class="ra-x" data-ra="cerrar" aria-label="${t('misc_cerrar')}">${ICONS.x}</button><div class="ra-p"></div><button class="sr-only ra-sig" data-ra="sigue" hidden>${t('ra_sig')}</button>`;
  document.body.appendChild(raiz); document.body.classList.add('ra-abierto');
  _escuchar();
  raiz.focus();
  await _empezar();
}

async function _empezar(){
  const mio=++turno, desde=Date.now();
  pantallas=COMPLETO; ix=0; r=null; portadaVista=false;
  _pintar();
  let anio;
  try{ anio=await D.cargarAnio(); }
  catch(e){ if(mio===turno&&raiz){ report(e,'recapAnual:cargar'); _cerrar(); showToast(t('toast_conexion'),'err'); } return; }
  if(mio!==turno||!raiz) return;
  r=anio; _rearmar();
  if(pantallas.length&&!_quieto()){
    // la línea de la portada ya va corriendo: sigue donde iba, y al llenarse pasa sola
    const barras=_q('.ra-barras'); barras.classList.remove('espera');
    while(barras.children.length>pantallas.length) barras.lastChild.remove();
    _q('.ra-sig').hidden=false;
    if(portadaVista) _ir(1);
    return;
  }
  // la portada se alcanza a leer aunque los datos lleguen enseguida
  await new Promise(s=>setTimeout(s,Math.max(0,1800-(Date.now()-desde))));
  if(mio!==turno||!raiz||ix) return;
  if(pantallas.length) _ir(1); else _elegir();
}
function _rearmar(){ pantallas=pantallasDe(r); imagen=pantallas.length?_prepararImagen():null;
  imagenFests=pantallas.some(_esFests)?_aBlob(dibujarFestivales({uno:r.festivales.length===1?r.festivales[0].nombre:'', cifra:_cifraFests(), partes:V.totalDe(r), arts:_arts()})):null; }
const _esFests=p=>p==='festivales'||p==='festival';
const _cifraFests=()=>{ const p=V.uFestivales(r.festivales.length); return `${p.n} ${p.unidad}.`; };

function _cerrar(){
  if(!raiz) return;
  turno++;
  if(suscripcion){ suscripcion.unsubscribe(); suscripcion=null; }
  D.subirCambios().finally(()=>{ if(!raiz) D.olvidar(); });
  raiz.remove(); raiz=null; imagen=imagenFests=null; festB=null;
  document.body.classList.remove('ra-abierto');
  document.getElementById('splash-recap')?.focus();
}

// ── Las pantallas ──
function _ir(n){
  if(n<0) n=0;
  if(n>=pantallas.length) return;
  ix=n; festB=null;
  if(pantallas[ix]==='calificar'){
    obrasNota=r.obras.filter(o=>seCalifica(o.film)).sort((a,b)=>b.fecha.localeCompare(a.fecha)).slice(0,3);
    notas=obrasNota.map(()=>0);
  }
  _pintar();
}
function _pintar(){
  const p=pantallas[ix];
  const html={portada:V.portada, obras:()=>V.obras(r,_afs(r.obras)), actividades:()=>V.actividades(r), festivales:()=>V.festivales(r,_arts()),
    festival:()=>V.festival(r,_arts()), dia:()=>V.dia(r,_fecha(r.dia.fecha),_afs(r.dia.obras.map(o=>({...o,fest:r.dia.id}))).slice(0,12)),
    mejores:()=>V.mejores(r,_afs(r.mejores)), calificar:()=>V.calificar(obrasNota,_afs(obrasNota),notas,state), compartir:V.compartir}[p]();
  _poner(p,html);
  const solo=!!DURA[p]&&!_quieto()&&ix<pantallas.length-1;
  _q('.ra-barras').innerHTML=pantallas.map((_,i)=>`<i class="${i<ix?'hecha':i===ix?(solo?'corre':'hecha'):''}"${i===ix?` style="--dura:${solo?_dura(p):0}ms"`:''}></i>`).join('');
  if(p==='obras') _mosaico();
  if(_esFests(p)){ _acomodar(); _alistar(imagenFests); }
  if(p==='calificar') raiz.querySelectorAll('.ra-estrellas').forEach(z=>_tactoEstrellas(z.querySelector('input'),z.querySelector('.ra-estrellas-fila')));
  if(p==='compartir') _mostrarImagen();
}
function _poner(nombre,html){
  raiz.dataset.p=nombre;
  const c=_q('.ra-p'); c.innerHTML=html; c.scrollTop=0;
  raiz.setAttribute('aria-modal','true');
  // El foco va al titular: un lector de pantalla lee cada pantalla al llegar.
  const h=c.querySelector('h1'); h.tabIndex=-1; h.focus({preventScroll:true});
  _q('.ra-sig').hidden=!DURA[nombre]||!r;
  if(nombre==='elegir'||nombre==='marcar') _q('.ra-barras').innerHTML='';
}
// Cada afiche que cae suma uno a la cifra. Quieto, la cifra ya está completa.
function _mosaico(){
  const m=_q('.ra-mosaico'), n=r.n, paso=_pasoObras(n);
  if(m){
    const alto=raiz.clientHeight-m.offsetTop;
    m.style.setProperty('--cols',V.columnasDe(n,raiz.clientWidth,alto));
  }
  if(_quieto()) return;
  raiz.style.setProperty('--paso',paso+'ms');
  const el=_q('#ra-cuenta'), ini=performance.now(), mio=turno;
  const cuenta=()=>{
    if(!raiz||mio!==turno||!el.isConnected) return;
    const k=Math.min(n,1+Math.floor((performance.now()-ini)/paso)), p=V.uObras(k);
    el.textContent=`${p.n} ${p.unidad}.`;
    if(k<n) requestAnimationFrame(cuenta);
  };
  cuenta();
}
// Los afiches de los festivales ocupan el alto que dejan el título, la línea y el botón.
function _acomodar(){
  const c=_q('.ra-fests'), sub=_q('.ra-sub'), pie=_q('.ra-pie');
  const {cajas,alto}=V.cajasDe(c.children.length,c.clientWidth,pie.offsetTop-sub.offsetTop-sub.offsetHeight,8);
  c.style.height=alto+'px';
  cajas.forEach((b,i)=>Object.assign(c.children[i].style,{left:b.x+'px',top:b.y+'px',width:b.w+'px'}));
}
function _fecha(iso){
  const d=new Date(iso+'T12:00:00Z'), f=o=>new Intl.DateTimeFormat(_lang==='en'?'en-US':_lang,{timeZone:'UTC',...o}).format(d);
  const s=_lang==='en'?f({weekday:'long',month:'long',day:'numeric'}):`${f({weekday:'long'})} ${f({day:'numeric',month:'long'})}`;
  return s.charAt(0).toUpperCase()+s.slice(1);
}

// ── Compartir ── la imagen se arma apenas se sabe el año: el toque la encuentra lista.
function _prepararImagen(){
  const {n}=r, p=n?V.uObras(n):V.uActividades(r.eventos);
  const datos={verbo:t(n?'story_vi':'story_fui_a'), cifra:`${p.n} ${p.unidad}.`, partes:[V.uFestivales(r.festivales.length),...V.datosDe(r)],
    obras:_afs(r.obras), mejores:r.mejores.map(o=>({title:o.title,rating:o.rating,afiche:D.aficheDe(o.fest,o)}))};
  return _aBlob(dibujarRecap(datos));
}
function _aBlob(dibujo){
  return dibujo.then(async c=>({c, blob:await new Promise(s=>c.toBlob(s,'image/png'))}))
    .catch(e=>{ report(e,'recapAnual:imagen'); return null; });
}
// _alistar — el botón «Compartir» de esta pantalla espera su imagen.
async function _alistar(esta){
  const b=_q('[data-ra="compartir"]'), im=await esta;
  if(!raiz||!b.isConnected) return null;
  if(!im){ showToast(t('toast_compartir_err'),'err'); return null; }
  b.disabled=false; b._im=im;
  return im;
}
async function _mostrarImagen(){
  const im=await _alistar(imagen); if(!im) return;
  const caja=_q('#ra-previa');
  im.c.setAttribute('aria-hidden','true');
  caja.replaceChildren(im.c); caja.classList.add('lista');
}

// ── Corregir (A y B) ──
function _elegir(){
  pantallas=[];
  _poner('elegir',V.elegir(D.idsDelAnio().map(id=>{
    const c=FESTIVAL_CONFIG[id];
    return {id, nombre:D.nombreDe(id), ciudad:c.city||'', fechas:_langDates(c), busca:_llano(`${D.nombreDe(id)} ${c.name} ${c.fullName||''} ${c.city||''}`)};
  }),D.conCuenta()));
}
const _llano=s=>String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
async function _marcar(id){
  const mio=++turno;
  try{ await D.abrirFestival(id); }
  catch(e){ report(e,'recapAnual:festival'); showToast(t('toast_conexion'),'err'); return; }
  if(mio!==turno||!raiz) return;
  festB=id; items=D.marcablesDe(id);
  _poner('marcar',V.marcar(D.nombreDe(id),items,items.map(o=>D.aficheDe(id,o))));
}
function _verMi2026(){
  D.subirCambios();
  turno++; r=D.resumen(); festB=null;
  _rearmar();
  if(pantallas.length) _ir(1); else _elegir();
}
function _atras(){
  const hoja=document.getElementById('auth-sheet');
  if(hoja&&hoja.classList.contains('open')){ closeAuthSheet(); return; }
  if(festB){ _verMi2026(); return; }
  if(raiz.dataset.p==='elegir'&&r&&(r.n||r.eventos)){ _verMi2026(); return; }
  _cerrar();
}
function _cuenta(){
  // Al entrar a la cuenta se vuelve a contar, ya con lo de la nube.
  if(!suscripcion&&_sb) suscripcion=_sb.auth.onAuthStateChange((ev,s)=>{
    if(ev==='SIGNED_IN'&&s&&s.user&&!s.user.is_anonymous&&raiz&&raiz.dataset.p==='elegir'){ _sbUser=s.user; setTimeout(_empezar,0); }
  }).data.subscription;
  raiz.setAttribute('aria-modal','false'); // la hoja de cuenta vive afuera de este diálogo
  openAuthSheet();
  document.querySelector('#auth-sheet input')?.focus();
}
// ── Toques ──
const ACCION={
  cerrar:_cerrar, sigue:()=>_ir(ix+1), cuenta:_cuenta, ver:_verMi2026,
  marcar:el=>_marcar(el.dataset.id),
  corregir:()=>r.festivales.length===1?_marcar(r.festivales[0].id):_elegir(),
  alternar:el=>{ const si=D.alternarVista(festB,items[el.dataset.i].title); el.classList.toggle('on',si); el.setAttribute('aria-pressed',si); },
  calificar:()=>{ obrasNota.forEach((o,i)=>{ if(notas[i]) D.calificar(o.fest,o.title,notas[i]); }); D.subirCambios(); const aca=ix; r=D.resumen(); _rearmar(); _ir(aca); },
  compartir:async el=>{
    el.disabled=true; // un segundo toque con el menú abierto lo tomaría por fallo y bajaría la imagen
    raiz.classList.add('pausa'); // y el recorrido espera a que vuelva
    try{ if(await _entregar(el._im.c,_esFests(pantallas[ix])?'otrofestiv-mis-festivales.png':'otrofestiv-mi-2026.png',t('ra_mi'),el._im.blob)) showToast(t('toast_compartido'),'info'); }
    finally{ el.disabled=false; if(raiz) raiz.classList.remove('pausa'); }
  },
};
function _escuchar(){
  let abajo=0, x0=0, y0=0;
  const recorrido=()=>!!pantallas.length&&!festB&&!!r;
  raiz.addEventListener('click',e=>{
    const b=e.target.closest('[data-ra]');
    if(b&&!b.disabled) ACCION[b.dataset.ra](b);
  });
  raiz.addEventListener('pointerdown',e=>{ abajo=e.target.closest('button,input,.ra-estrellas')?0:Date.now(); x0=e.clientX; y0=e.clientY; raiz.classList.add('pausa'); });
  raiz.addEventListener('pointerup',e=>{
    raiz.classList.remove('pausa');
    // mantener apretado es pausa; arrastrar es leer la lista; solo el toque corto pasa
    if(!abajo||!recorrido()||Date.now()-abajo>350||Math.hypot(e.clientX-x0,e.clientY-y0)>12) return;
    if(e.clientX<raiz.clientWidth/3) _ir(ix-1); else if(DURA[pantallas[ix]]) _ir(ix+1);
  });
  raiz.addEventListener('pointercancel',()=>raiz.classList.remove('pausa'));
  raiz.addEventListener('animationend',e=>{ if(e.animationName!=='raBarra') return; if(recorrido()) _ir(ix+1); else if(!r){ portadaVista=true; _q('.ra-barras').classList.add('espera'); } });
  raiz.addEventListener('keydown',e=>{
    if(e.key==='Tab'){ _foco(e); return; }
    if(!recorrido()||e.target.tagName==='INPUT') return;
    if(e.key==='ArrowRight'&&DURA[pantallas[ix]]) _ir(ix+1);
    if(e.key==='ArrowLeft') _ir(ix-1);
  });
  raiz.addEventListener('input',e=>{
    if(e.target.type==='range'){
      const i=+e.target.dataset.i; notas[i]=e.target.value/2;
      e.target.parentElement.querySelector('.ra-estrellas-fila').innerHTML=renderRatingStarsHTML(state,notas[i]);
      _q('[data-ra="calificar"]').disabled=!notas.some(Boolean);
    } else {
      const q=_llano(e.target.value.trim());
      raiz.querySelectorAll('.ra-fila').forEach(f=>{ f.hidden=!f.dataset.busca.includes(q); });
    }
  });
  raiz.addEventListener('ra-atras',_atras);
}
// El foco no se va a lo que hay debajo.
function _foco(e){
  const f=[...raiz.querySelectorAll('button:not([disabled]):not([hidden]),input')]; if(!f.length) return;
  const a=document.activeElement, pri=f[0], ult=f[f.length-1];
  if(e.shiftKey&&(a===pri||a===raiz||a.tagName==='H1')){ e.preventDefault(); ult.focus(); } else if(!e.shiftKey&&a===ult){ e.preventDefault(); pri.focus(); }
}
