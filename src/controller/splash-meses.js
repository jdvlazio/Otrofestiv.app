// ── src/controller/splash-meses.js ───────────────────────────────────────────
// «¿A cuál festival vas?» / «Ver todos»: todos los festivales, una página por mes.
// Vive DENTRO de #otrofestiv-splash: al entrar a un festival se disuelve con él.
import { ICONS } from '../view/components.js';
import { mesesConFestivales, nombreMes, paginaMesHTML } from '../view/splash.js';
import { t } from '../i18n/i18n.js';
import { state } from '../state/state.js';

const $=id=>document.getElementById(id);
const quieto=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;
const centro=e=>e.offsetLeft+e.offsetWidth/2;
const pagina=()=>$('sm-pags').scrollLeft/$('sm-pags').clientWidth;
const irA=(i,suave)=>$('sm-pags').scrollTo({left:i*$('sm-pags').clientWidth,behavior:suave&&!quieto()?'smooth':'instant'});

// Los nombres de los meses acompañan al dedo, y el año de arriba al mes.
function acompanar(){
  const T=[...$('sm-meses').children], x=pagina(), i=Math.max(0,Math.min(T.length-1,Math.floor(x))), j=Math.min(T.length-1,i+1);
  $('sm-meses').scrollLeft=centro(T[i])+(centro(T[j])-centro(T[i]))*(x-i)-$('sm-meses').clientWidth/2;
  const k=Math.min(T.length-1,Math.max(0,Math.round(x)));
  T.forEach((e,n)=>e.setAttribute('aria-selected',String(n===k)));
  for(const b of $('sm-anio').children) b.toggleAttribute('aria-current',b.textContent===T[k].dataset.anio);
}
// Tocar un año lleva al mismo mes de ese año, o al más cercano con festivales.
function irAlAnio(y){
  const T=[...$('sm-meses').children], a=T[Math.round(pagina())];
  if(!a||a.dataset.anio===y) return;
  const lejos=b=>Math.abs(b.dataset.mes-a.dataset.mes);
  irA(T.indexOf(T.filter(b=>b.dataset.anio===y).reduce((m,b)=>lejos(b)<lejos(m)?b:m)));
  acompanar();
  if(!quieto()) for(const id of ['sm-meses','sm-pags']) $(id).animate([{opacity:0},{opacity:1}],{duration:240,easing:'cubic-bezier(.2,0,0,1)'});
}

// Con `desde` (la flecha «Ver todos») abre en el mes de ese festival: sigue el recorrido.
export function abrirMeses(desde){
  const sp=$('otrofestiv-splash');
  if(!sp||$('splash-meses')) return;
  const lang=state.snapshot()._lang, M=mesesConFestivales(), anios=[...new Set(M.map(([k])=>k.slice(0,4)))];
  const h=new Date(), hoy=`${h.getFullYear()}-${String(h.getMonth()+1).padStart(2,'0')}`;
  const el=document.createElement('div');
  el.id='splash-meses'; el.setAttribute('role','dialog'); el.setAttribute('aria-modal','true'); el.setAttribute('aria-label',t('splash_todos'));
  el.innerHTML=`<div class="sm-cab"><div id="sm-anio" role="group" aria-label="${t('splash_anio')}">${anios.map(y=>anios.length>1?`<button>${y}</button>`:`<span>${y}</span>`).join('')}</div>`
    +`<button class="sm-cerrar" data-action="cerrarMeses" aria-label="${t('misc_cerrar')}">${ICONS.x}</button></div>`
    +`<div id="sm-meses" role="tablist">${M.map(([k],i)=>`<button role="tab" data-anio="${k.slice(0,4)}" data-mes="${+k.slice(5)}"${i&&M[i-1][0].slice(0,4)!==k.slice(0,4)?' class="otro"':''}>${nombreMes(k,lang)}</button>`).join('')}</div>`
    +`<div id="sm-pags">${M.map(m=>paginaMesHTML(m,lang)).join('')}</div>`;
  sp.append(el);
  for(const q of ['.splash-action','.splash-tagline']) sp.querySelector(q)?.setAttribute('inert','');
  $('sm-anio').addEventListener('click',e=>{ if(e.target.matches('button')) irAlAnio(e.target.textContent); });
  $('sm-pags').addEventListener('scroll',acompanar,{passive:true});
  // La tira de meses también se arrastra: al soltarla, abre el mes que quedó al centro.
  let tira=false, tmo; const mt=$('sm-meses');
  for(const x of ['pointerdown','touchstart','wheel']) mt.addEventListener(x,()=>{ tira=true; },{passive:true});
  for(const x of ['pointerdown','touchstart']) $('sm-pags').addEventListener(x,()=>{ tira=false; },{passive:true});
  mt.addEventListener('scroll',()=>{
    if(!tira) return;
    clearTimeout(tmo);
    tmo=setTimeout(()=>{
      if(!tira||!mt.isConnected) return;
      tira=false;
      const c=mt.scrollLeft+mt.clientWidth/2, T=[...mt.children], i=T.indexOf(T.reduce((a,b)=>Math.abs(centro(b)-c)<Math.abs(centro(a)-c)?b:a));
      if(i===Math.round(pagina())) acompanar(); else irA(i,true);
    },160);
  },{passive:true});
  mt.addEventListener('click',e=>{ tira=false; const i=[...mt.children].indexOf(e.target.closest('button')); if(i>=0) irA(i,true); });
  addEventListener('resize',alGirar);
  // Abre en el mes actual o en el siguiente que tenga festivales; si no, en el último.
  const i=M.findIndex(([k,L])=>desde?L.some(([id])=>id===desde):k>=hoy);
  irA(i<0?M.length-1:i); acompanar();
  el.querySelector('.sm-cerrar').focus({preventScroll:true});
}
// Al girar o cambiar el ancho, la página sigue siendo la del mes marcado.
function alGirar(){
  if(!$('splash-meses')) return removeEventListener('resize',alGirar);
  irA([...$('sm-meses').children].findIndex(e=>e.getAttribute('aria-selected')==='true')); acompanar();
}
export function cerrarMeses(){
  const el=$('splash-meses');
  if(!el||el.classList.contains('sale')) return false;
  for(const q of document.querySelectorAll('#otrofestiv-splash [inert]')) q.removeAttribute('inert');
  el.classList.add('sale');
  setTimeout(()=>el.remove(),quieto()?0:160);
  $('splash-todos')?.focus({preventScroll:true});
  return true;
}
