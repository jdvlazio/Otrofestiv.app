// controller/copia-local.js — la última programación que este teléfono bajó bien.
// Sin señal, el festival abre con ella y dice de qué hora es (Juan, 26 dic 2026).
// Vive en Cache Storage y no en localStorage: un festival pesa hasta ~1 MB. sw.js
// conserva este caché entre publicaciones de la app (CACHE_DATOS).
import { t } from '../i18n/i18n.js';
import { showToast } from '../view/feedback.js';
import { ICONS } from '../view/components.js';

const CACHE='otrofestiv-datos-v1', TOPE=8;
const _url=id=>'/copia-local/'+encodeURIComponent(id);

export async function guardarCopia(id, data, at=Date.now()){
  try{
    const c=await caches.open(CACHE);
    await c.delete(_url(id));   // al final de la lista: las más viejas salen primero
    await c.put(_url(id), new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json','x-otf-hora':String(at)}}));
    const k=await c.keys();
    await Promise.all(k.slice(0,Math.max(0,k.length-TOPE)).map(r=>c.delete(r)));
  }catch(e){ /* sin Cache Storage (iOS, WKWebView) o sin espacio: no hay copia, y ya */ }
}

export async function leerCopia(id){
  try{
    const r=await (await caches.open(CACHE)).match(_url(id));
    if(!r) return null;
    const data=await r.json();
    return data&&Array.isArray(data.films)&&data.films.length?{data, at:Number(r.headers.get('x-otf-hora'))||0}:null;
  }catch(e){ return null; }
}

// textoCopia — de cuándo es lo que se ve, en la hora del teléfono.
export function textoCopia(at, ahora=new Date()){
  if(!at) return t('copia_sin_hora');
  const d=new Date(at), hora=String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');
  if(d.toDateString()===ahora.toDateString()) return t('copia_hoy',{hora});
  return t('copia_dia',{dia:d.toLocaleDateString(_lang==='en'?'en-US':'es-CO',{day:'numeric',month:'short'}).replace(/ de |\./g,m=>m==='.'?'':' '),hora});
}
export function avisarCopia(at){ showToast(`${ICONS.cloudOff}<span>${textoCopia(at)}</span>`,'info',6000); }
