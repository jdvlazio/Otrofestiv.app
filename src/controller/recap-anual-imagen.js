// ── src/controller/recap-anual-imagen.js — la imagen «Mi 2026 en festivales» ──
// 1080×1920, con las piezas de las historias (story.js). El cuarto de abajo queda
// libre, como en ellas: ahí van los stickers.
import { _fuentes, _fondo, _tracked, _rr, _lineas, _afiche, _cargarConRespaldo, _pieMarca } from './story.js';
import { parseProgramTitle } from '../view/components.js';
import { starsText } from '../view/helpers.js';
import { cajasDe } from '../view/recap-anual.js';
import { t } from '../i18n/i18n.js';

const W=1080, H=1920, M=92, Y_MOS=760, ALTO=345;
const HUESO='#F0EDE8', AMBAR='#F59E0B', GRIS='#8A8A8A';
const F="'Plus Jakarta Sans', system-ui, sans-serif";

// franjaDe(n) — columnas de la franja a sangre: la menor cantidad que entra en el
// alto; una con filas completas gana si no achica los afiches más de la mitad.
export function franjaDe(n){
  const alto=c=>Math.ceil(n/c)*(W/c)*1.5;
  let min=5; while(alto(min)>ALTO) min++;
  let cols=min;
  for(let c=min;c<=min*1.5;c++) if(n%c===0){ cols=c; break; }
  return {cols, filas:Math.ceil(n/cols), cw:W/cols, ch:W/cols*1.5};
}

function _lienzo(){
  const c=document.createElement('canvas'); c.width=W; c.height=H;
  const x=c.getContext('2d');
  _fondo(x,W,H);
  x.textBaseline='alphabetic'; x.textAlign='left';
  return {c,x};
}
// «24 obras · 46 h en sala · 23 países»: la cifra en claro, la unidad en gris.
function _partes(x,partes,y,tam){
  let cx=M;
  partes.forEach((p,i)=>{
    x.font=`700 ${tam}px ${F}`; x.fillStyle=HUESO; x.fillText(String(p.n),cx,y); cx+=x.measureText(String(p.n)).width;
    const u=' '+p.unidad+(i<partes.length-1?' · ':'');
    x.font=`500 ${tam}px ${F}`; x.fillStyle=GRIS; x.fillText(u,cx,y); cx+=x.measureText(u).width;
  });
}

export async function dibujarRecap({verbo, cifra, partes, obras, mejores}){
  await _fuentes();
  const {c,x}=_lienzo();
  _tracked(x,t('ra_mi').toUpperCase(),M,294,`700 26px ${F}`,GRIS,0.2*26);
  x.font=`800 128px ${F}`; x.fillStyle=HUESO; x.fillText(verbo,M,456);
  let tam=128; while(x.measureText(cifra).width>W-M*2&&tam>80){ tam-=4; x.font=`800 ${tam}px ${F}`; }
  x.fillStyle=AMBAR; x.fillText(cifra,M,592);
  _partes(x,partes,682,42);
  let y=Y_MOS;
  if(obras.length){
    const ims=await _cargarConRespaldo(obras), g=franjaDe(obras.length);
    // Menos de cinco no llenan el ancho: van sueltos, en el margen.
    const suelto=obras.length<5, cw=suelto?200:g.cw, ch=suelto?300:g.ch;
    obras.forEach((a,i)=>{
      const col=suelto?i:i%g.cols, fila=suelto?0:Math.floor(i/g.cols);
      const px=suelto?M+col*(cw+16):col*cw, py=y+fila*ch;
      x.save();
      if(suelto){ _rr(x,px,py,cw,ch,16); x.clip(); }
      _afiche(x,a,ims[i],px,py,cw,ch);
      x.restore();
    });
    y+=(suelto?1:g.filas)*ch;
  }
  if(mejores.length){
    _tracked(x,t('story_mis_mejores').toUpperCase(),M,y+103,`700 24px ${F}`,GRIS,0.2*24);
    const ims=await _cargarConRespaldo(mejores.map(m=>m.afiche)), ancho=(W-M*2)/3, top=y+138;
    mejores.forEach((m,i)=>{
      const px=M+i*ancho;
      x.save(); _rr(x,px,top,76,114,10); x.clip(); _afiche(x,m.afiche,ims[i],px,top,76,114); x.restore();
      x.font=`700 26px ${F}`; x.fillStyle=HUESO;
      const ls=_lineas(x,parseProgramTitle(m.title).displayTitle,ancho-76-16-24).slice(0,2);
      ls.forEach((l,k)=>x.fillText(l,px+92,top+26+k*31));
      x.font=`600 26px ${F}`; x.fillStyle=AMBAR; x.fillText(starsText(m.rating),px+92,top+26+ls.length*31+4);
    });
    y=top+114;
  }
  _pieMarca(x,y+116);
  return c;
}

// dibujarFestivales — los afiches de los festivales, separados y redondeados. Con uno
// solo va su nombre. El bloque se centra: menos afiches, más aire arriba y abajo.
export async function dibujarFestivales({uno, cifra, partes, arts}){
  await _fuentes();
  const {c,x}=_lienzo();
  let tam=uno?112:128, renglones=[cifra];
  const fuente=()=>{ x.font=`800 ${tam}px ${F}`; };
  if(uno){
    renglones=[uno+'.']; fuente();
    while(x.measureText(renglones[0]).width>W-M*2&&tam>80){ tam-=4; fuente(); }
    // un nombre que ni así entra va en dos renglones, sin cortar tras una preposición
    if(x.measureText(renglones[0]).width>W-M*2){
      const ps=uno.replace(/ (de|del|la|el|en|para|y) /g,' $1\u00a0').split(' ');
      let k=ps.length-1; while(k>1&&x.measureText(ps.slice(0,k).join(' ')).width>W-M*2) k--;
      renglones=[ps.slice(0,k).join(' '),ps.slice(k).join(' ')+'.'];
      while(renglones.some(l=>x.measureText(l).width>W-M*2)&&tam>48){ tam-=4; fuente(); }
    }
  }
  const ims=await _cargarConRespaldo(arts), extra=(renglones.length-1)*tam*1.06;
  const g=cajasDe(arts.length,W-M*2,650,24,true), d=Math.max(0,540-g.alto-extra)/2, top=650+d+extra;
  _tracked(x,t('ra_mi').toUpperCase(),M,277+d,`700 28px ${F}`,GRIS,0.16*28);
  x.font=`800 ${uno?112:128}px ${F}`; x.fillStyle=HUESO; x.fillText(t(uno?'ra_mi_festival_fue':'story_fui_a'),M,429+d);
  fuente(); x.fillStyle=AMBAR; renglones.forEach((l,i)=>x.fillText(l,M,(uno?550:565)+d+i*tam*1.06));
  g.cajas.forEach((b,i)=>{
    const px=M+b.x, py=top+b.y, h=b.w*1.5, rad=Math.min(.13*b.w,39);
    x.save(); _rr(x,px,py,b.w,h,rad); x.clip(); _afiche(x,arts[i],ims[i],px,py,b.w,h);
    // línea interior: un afiche negro no se pierde en el fondo
    _rr(x,px,py,b.w,h,rad); x.strokeStyle='rgba(255,255,255,.12)'; x.lineWidth=6; x.stroke(); x.restore();
  });
  const y=top+g.alto;
  _partes(x,partes,y+67,36);
  _pieMarca(x,y+198);
  return c;
}
