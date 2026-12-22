// ── src/controller/recap-anual-imagen.js — la imagen «Mi 2026 en festivales» ──
// 1080×1920, con las piezas de las historias (story.js). El cuarto de abajo queda
// libre, como en ellas: ahí van los stickers.
import { _fuentes, _fondo, _tracked, _rr, _lineas, _afiche, _cargarConRespaldo, _pieMarca } from './story.js';
import { parseProgramTitle } from '../view/components.js';
import { starsText } from '../view/helpers.js';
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

export async function dibujarRecap({verbo, cifra, partes, obras, mejores}){
  await _fuentes();
  const c=document.createElement('canvas'); c.width=W; c.height=H;
  const x=c.getContext('2d');
  _fondo(x,W,H);
  x.textBaseline='alphabetic'; x.textAlign='left';
  _tracked(x,t('ra_mi').toUpperCase(),M,294,`700 26px ${F}`,GRIS,0.2*26);
  x.font=`800 128px ${F}`; x.fillStyle=HUESO; x.fillText(verbo,M,456);
  let tam=128; while(x.measureText(cifra).width>W-M*2&&tam>80){ tam-=4; x.font=`800 ${tam}px ${F}`; }
  x.fillStyle=AMBAR; x.fillText(cifra,M,592);
  let cx=M;
  partes.forEach((p,i)=>{
    x.font=`700 42px ${F}`; x.fillStyle=HUESO; x.fillText(String(p.n),cx,682); cx+=x.measureText(String(p.n)).width;
    const u=' '+p.unidad+(i<partes.length-1?' · ':'');
    x.font=`500 42px ${F}`; x.fillStyle=GRIS; x.fillText(u,cx,682); cx+=x.measureText(u).width;
  });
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
