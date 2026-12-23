// ── src/view/recap-anual.js — las pantallas de «Tu 2026 en festivales» ────────
// HTML puro: recibe datos ya resueltos y devuelve texto. Sin state, sin efectos.
import { t } from '../i18n/i18n.js';
import { ICONS, escXML, parseProgramTitle, renderRatingStarsHTML } from './components.js';
import { starsText } from './helpers.js';

const u=(n,uno,varios)=>({n,unidad:t(n===1?uno:varios)});
export const uObras=n=>u(n,'recap_u_obra','recap_u_obras');
export const uActividades=n=>u(n,'recap_u_actividad','recap_u_actividades');
export const uFestivales=n=>u(n,'ra_u_festival','ra_u_festivales');
const _cifra=p=>`${p.n} ${p.unidad}.`;
const _h1=(a,b,largo)=>`<h1 class="ra-h1${largo?' largo':''}">${a} <span>${b}</span></h1>`;
// Los nombres largos bajan un cuerpo y nunca cortan después de una preposición.
const _largo=n=>n.length>16;
const _nombre=n=>escXML(n).replace(/ (de|del|la|el|en|para|y) /g,' $1\u00a0');
const _sub=s=>s?`<p class="ra-sub">${s}</p>`:'';
const _partes=ps=>ps.map(p=>`<b>${p.n}</b> ${p.unidad}`).join(' · ');
const _titulo=s=>escXML(parseProgramTitle(s).displayTitle);

// datosDe(r) → «46 h en sala · 23 países»; lo que no se sabe no sale.
export function datosDe(r){
  const p=[];
  if(r.horas) p.push({n:`${r.horas} h`,unidad:t('ra_u_horas')});
  if(r.paises) p.push(u(r.paises,'recap_u_pais','recap_u_paises'));
  return p;
}
export function afiche(a,i=0,cls=''){
  return `<span class="ra-af${a.kind==='editorial'?' ed':''}${cls}" style="--i:${i}"><img src="${escXML(a.src)}" alt="" data-err="recap" draggable="false"></span>`;
}

// columnasDe(n, ancho, alto) — el mosaico a sangre que entra en el alto que queda.
export function columnasDe(n,ancho,alto){
  const h=c=>Math.ceil(n/c)*(ancho/c)*1.5;
  let min=4; while(h(min)>alto&&min<20) min++;
  for(let c=min;c<=min*1.5;c++) if(n%c===0) return c;
  return min;
}
const _sueltos=as=>`<div class="ra-sueltos">${as.map((a,i)=>afiche(a,i)).join('')}</div>`;

export const portada=()=>`<div class="ra-portada">${_h1(t('ra_titulo_1'),t('ra_titulo_2'))}</div>`;

export function obras(r,afs){
  const mos=afs.length<7?_sueltos(afs):`<div class="ra-mosaico">${afs.map((a,i)=>afiche(a,i)).join('')}</div>`;
  return _h1(t('ra_viste'),`<span id="ra-cuenta">${_cifra(uObras(r.n))}</span>`)+_sub(_partes(datosDe(r)))+mos;
}
export const actividades=r=>_h1(t('recap_fuiste_a'),_cifra(uActividades(r.eventos)));

// cajasDe(n, ancho, alto, gap, imagen) → {cajas:[{x,y,w}], alto}: dónde va el afiche
// 2:3 de cada festival. El primero es al que fuiste antes. Si no entra en el alto, la
// composición entera se achica; la separación no.
export function cajasDe(n,ancho,alto,gap,imagen){
  const reja=(c,A)=>{ const w=(A-gap*(c-1))/c; return Array.from({length:n},(_,i)=>({x:(w+gap)*(i%c),y:(w*1.5+gap)*Math.floor(i/c),w})); };
  const filas=(cs,A)=>{ let y=0; return cs.flatMap(c=>{ const w=(A-gap*(c-1))/c, f=Array.from({length:c},(_,i)=>({x:(w+gap)*i,y,w})); y+=w*1.5+gap; return f; }); };
  // uno grande y, a su derecha, k filas de c que suman la misma altura
  const grande=(k,c,A)=>{ const s=(A-gap*c-gap*(k-1)/1.5)/(k+c), W=k*s+gap*(k-1)/1.5;
    return [{x:0,y:0,w:W},...Array.from({length:k*c},(_,i)=>({x:W+gap+(s+gap)*(i%c),y:(s*1.5+gap)*Math.floor(i/c),w:s}))]; };
  const arma=A=>{
    if(n===5) return grande(2,2,A);
    if(imagen){
      if(n<3) return Array.from({length:n},(_,i)=>({x:(A*.4+gap)*i,y:0,w:A*.4}));
      return reja(n<5?n:n===6?3:n<9?4:n<11?5:n<19?6:8,A);
    }
    if(n===1) return [{x:0,y:0,w:A*.714}];
    if(n===3) return grande(2,1,A);
    if(n===4) return grande(3,1,A);
    if(n===7) return filas([3,4],A);
    return reja(n===2?2:n===6||n===9?3:n<13?4:n<21?5:6,A);
  };
  const altoDe=cs=>Math.max(...cs.map(b=>b.y+b.w*1.5));
  let A=ancho, cajas=arma(A);
  while(altoDe(cajas)>alto&&A>ancho*.3){ A-=ancho/200; cajas=arma(A); }
  return {cajas, alto:altoDe(cajas)};
}
const _festivales=(titulo,partes,arts)=>titulo+`<div class="ra-fests">${arts.map((a,i)=>
  `<span class="ra-af" style="--i:${i}"><img src="${escXML(a.src)}" alt="${escXML(a.nombre)}" data-err="recap" draggable="false"${a.pos?` style="--kap:${escXML(a.pos)}"`:''}></span>`).join('')}</div>`
  +_sub(_partes(partes))+`<div class="ra-pie"><button class="ra-cta" data-ra="compartir" disabled>${t('plan_compartir')}</button></div>`;
export const totalDe=r=>[uObras(r.n),...datosDe(r)];
export const festivales=(r,arts)=>_festivales(_h1(t('recap_fuiste_a'),_cifra(uFestivales(r.festivales.length))),totalDe(r),arts);
export function festival(r,arts){
  const f=r.festivales[0], p=[uObras(f.n)];
  if(f.dias) p.push(u(f.dias,'recap_u_dia','recap_u_dias'));
  if(f.sedes) p.push(u(f.sedes,'recap_u_sede','recap_u_sedes'));
  return _festivales(_h1(t('ra_tu_festival_fue'),_nombre(f.nombre)+'.',_largo(f.nombre)),p,arts);
}
export const dia=(r,fecha,afs)=>_h1(t('ra_dia_1'),t('ra_dia_2'))+_sub(`<b>${fecha}</b><br>${_nombre(r.dia.nombre)}`)+_sueltos(afs);

export function mejores(r,afs){
  return `<div class="ra-una">${_h1(t('ra_mejores_1'),t('ra_mejores_2'))}</div><ol class="ra-top">${r.mejores.map((o,i)=>
    `<li><i>${i+1}</i>${afiche(afs[i],i)}<span><b>${_titulo(o.title)}</b><em role="img" aria-label="${o.rating}/5">${starsText(o.rating)}</em><small>${escXML(o.festNombre)}</small></span></li>`).join('')}</ol>`;
}
export function calificar(obs,afs,notas,st){
  return _h1(t('ra_cuales_1'),t('ra_cuales_2'))+`<ul class="ra-notas">${obs.map((o,i)=>
    `<li>${afiche(afs[i],i)}<span><b>${_titulo(o.title)}</b><span class="ra-estrellas"><span class="ra-estrellas-fila">${renderRatingStarsHTML(st,notas[i])}</span><input type="range" min="0" max="10" step="1" value="${notas[i]*2}" data-i="${i}" aria-label="${_titulo(o.title)}"></span></span></li>`).join('')}</ul>
    <div class="ra-pie"><button class="ra-cta" data-ra="calificar"${notas.some(Boolean)?'':' disabled'}>${t('cta_calificar')}</button><button class="ra-link" data-ra="sigue">${t('misc_omitir')}</button></div>`;
}
export const compartir=()=>`<h1 class="ra-h2">${t('ra_listo')}</h1><div class="ra-previa" id="ra-previa"></div>
  <div class="ra-pie"><button class="ra-cta" data-ra="compartir" disabled>${t('ra_compartir')}</button><button class="ra-link" data-ra="corregir">${t('ra_falta')}</button></div>`;

export function elegir(fests,cuenta){
  return _h1(t('ra_a_1'),t('ra_a_2'))+_sub(t('ra_a_sub'))
    +`<input class="ra-buscar" type="search" placeholder="${t('search_placeholder')}" aria-label="${t('search_placeholder')}" autocomplete="off">
    <div class="ra-lista">${fests.map(f=>`<button class="ra-fila" data-ra="marcar" data-id="${f.id}" data-busca="${escXML(f.busca)}"><span><b>${escXML(f.nombre)}</b><small>${escXML(f.ciudad)}</small></span><time>${escXML(f.fechas)}</time></button>`).join('')}</div>`
    +(cuenta?'':`<div class="ra-pie ra-pie-fijo"><button class="ra-link" data-ra="cuenta">${t('ra_cuenta')} <b>${t('ra_entrar')}</b></button></div>`);
}
export function marcar(nombre,items,afs){
  return _h1(t('ra_que_viste'),t(/^Festival /.test(nombre)?'ra_en_el':/^Semana /.test(nombre)?'ra_en_la':'ra_en',{festival:_nombre(nombre)}),_largo(nombre))+`<div class="ra-grilla">${items.map((o,i)=>
    `<button class="ra-marca${o.vista?' on':''}" data-ra="alternar" data-i="${i}" aria-pressed="${o.vista}" aria-label="${_titulo(o.title)}">${afiche(afs[i])}<i>${ICONS.check}</i></button>`).join('')}</div>
    <div class="ra-pie ra-pie-fijo"><button class="ra-cta" data-ra="ver">${t('ra_ver')}</button></div>`;
}
