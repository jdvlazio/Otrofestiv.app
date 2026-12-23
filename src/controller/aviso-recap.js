// ── src/controller/aviso-recap.js — el aviso del 5 de enero ───────────────────
// UN aviso local, el 5 de enero de 2027 a las 10:00 del teléfono, que abre «Tu 2026
// en festivales». Copy aprobado por Juan (22 dic 2026). Se programa al abrir la app
// y se recalcula con cada cambio del Plan. Dos condiciones:
//   · hay algo del año guardado en este teléfono (si no, abriría un recap vacío);
//   · los avisos ya están activados: este nunca pide el permiso.
import { FESTIVAL_CONFIG } from '../config.js';
import { simNow } from '../domain/time.js';
import { festivalesDelAnio } from '../domain/recap-anual.js';
import { storage } from '../storage/storage.js';
import { t } from '../i18n/i18n.js';

const _ID=900001;              // fuera de los bloques de 100 por festival (_notifBase)
const _GRUPO='recap-anual';    // en iPhone, su propia lista: no pisa la de un festival
// El iPhone no deja preguntar si hay permiso sin pedirlo. Quien tuvo un Plan en un
// festival que terminó después de esta fecha ya contestó: los avisos salieron antes.
const _IOS_DESDE='2026-10-15';
// «miplan» es el único destino que el iPhone publicado le pasa a la web; el filtro
// dice a dónde va de verdad (esAvisoRecap).
const _DESTINO={abrir:'miplan', filtro:'recap-anual'};

export const esAvisoRecap=a=>!!a&&a.filtro===_DESTINO.filtro;

export function avisoRecapAnual(){
  const at=new Date(2027,0,5,10,0);
  if(at<=simNow()) return null;
  let hay=false, avisos=false;
  festivalesDelAnio(FESTIVAL_CONFIG).forEach(id=>{
    const c=FESTIVAL_CONFIG[id], e=storage.getVistasDe(c.storageKey);
    const plan=((e.savedAgenda&&e.savedAgenda.schedule)||[]).map(s=>s._title).filter(Boolean);
    if([...e.watched,...plan].some(x=>!e.notWatched.has(x))) hay=true;
    if(plan.length&&String(c.festivalEndStr||'')>=_IOS_DESDE) avisos=true;
  });
  if(!hay) return null;
  return {title:`${t('ra_titulo_1')} ${t('ra_titulo_2')}`.replace(/\.$/,''), body:t('ra_aviso'), at, avisos};
}

export async function programarAvisoRecap(){
  try{
    const wk=window.webkit?.messageHandlers?.notifications, nativo=window.Capacitor?.isNativePlatform?.();
    if(!wk&&!nativo) return;
    const a=avisoRecapAnual();
    if(wk){
      wk.postMessage({festival:_GRUPO, avisos:a&&a.avisos?[{id:'1', title:a.title, body:a.body, at:a.at.getTime(), ..._DESTINO}]:[]});
      return;
    }
    const {LocalNotifications}=window.Capacitor.Plugins;
    if((await LocalNotifications.checkPermissions()).display!=='granted') return;
    if(a) await LocalNotifications.schedule({notifications:[{id:_ID, title:a.title, body:a.body, schedule:{at:a.at,allowWhileIdle:true}, sound:null, extra:_DESTINO}]});
    else await LocalNotifications.cancel({notifications:[{id:_ID}]});
  }catch(e){ console.warn('avisoRecap:',e); }
}

// tocarAvisoRecap(abrir) → true si lo pudo atender. Con sesión guardada espera a que
// la cuenta esté lista: antes, el recap no podría contar lo de la nube.
export function tocarAvisoRecap(abrir){
  if(document.documentElement.dataset.appReady!=='1'||(!_sb&&storage.haySesion())) return false;
  abrir();
  return true;
}
