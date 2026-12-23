// ── src/controller/equipo.js ──────────────────────────────────────────────────
// El equipo del festival entra desde la Cuenta: quien coordina o escanea ve ahí sus
// modos; quien no tiene ninguno ve la Cuenta de siempre. El email da el acceso y lo
// decide el servidor de la votación: la app solo pregunta y muestra.
// Las páginas del equipo viven en /equipo/ y comparten con la app una sola llave
// (storage.getEquipo): { sesion, roles, correo, app }.

import { storage } from '../storage/storage.js';
import { pintarModos, alAbrirCuenta, closeAuthSheet, openAuthSheet } from '../view/sheets.js';

const API='https://isyvfjjnlgyewkpufcjs.supabase.co/functions/v1/voto';
const PAGINA={ coordinador:'coordinador.html', voluntario:'lector.html' };

async function pedir(ruta,datos){
  const corte=new AbortController(), reloj=setTimeout(()=>corte.abort(),10000);
  try{
    const r=await fetch(`${API}/${ruta}`,{method:'POST',body:JSON.stringify(datos),signal:corte.signal});
    if(!r.ok) throw new Error('servidor');
    return await r.json();
  }finally{ clearTimeout(reloj); }
}

const _miCorreo=()=>_sbUser&&!_sbUser.is_anonymous?String(_sbUser.email||'').toLowerCase():'';
// Lo guardado solo vale para la persona que tiene la sesión abierta en la app.
const _guardado=correo=>{ const c=storage.getEquipo(); return c&&c.correo===correo?c:null; };

// Devuelve los modos de esa persona. La sesión del equipo es propia: la de la app se
// muestra una vez para probar de quién es el email, y no se guarda allá.
async function _traerModos(correo){
  const c=_guardado(correo);
  if(c){
    const r=await pedir('equipo/roles',{sesion:c.sesion});
    if(Array.isArray(r.roles)) return {...c,roles:r.roles,app:true};
    if(r.error!=='sesión') throw new Error('servidor');
  }
  const {data}=await _sb.auth.getSession(), token=data?.session?.access_token;
  if(!token) return null;
  const r=await pedir('equipo/entrar',{token});
  if(r.error) throw new Error(r.error);
  return r.sesion?{sesion:r.sesion,roles:r.roles,correo,app:true}:null;
}

// Primero lo que ya se sabía, sin esperar a la red; después, lo de ahora. Sin
// conexión queda lo guardado: quien escanea puede volver a su página sin señal.
let _turno=0; // cambia al cerrar sesión: lo que llegue de antes ya no vale
async function mostrarModos(){
  const correo=_miCorreo(), turno=_turno;
  pintarModos(_guardado(correo)?.roles);
  if(!correo||!_sb) return;
  try{
    const c=await _traerModos(correo);
    if(turno!==_turno||_miCorreo()!==correo){ // cerró sesión mientras tanto
      if(c) pedir('equipo/salir',{sesion:c.sesion}).catch(()=>{});
      return;
    }
    storage.setEquipo(c);
    pintarModos(c?.roles);
    if(c?.roles.length) _guardarPaginas();
    _subirPendientes(c);
  }catch(e){ /* sin red o servidor caído: queda lo guardado */ }
}

// Deja las páginas del equipo guardadas: la primera vez también abren sin señal.
function _guardarPaginas(){
  if('serviceWorker' in navigator) navigator.serviceWorker.register('/equipo/sw.js',{scope:'/equipo/'}).catch(()=>{});
}

// Recién ingresó con su código: si está en un equipo, la Cuenta se abre con sus modos.
// A los demás no se les abre nada. Si tarda, no interrumpe: los verá en su Cuenta.
export async function equipoAlEntrar(){
  const desde=Date.now();
  while(!_miCorreo()&&Date.now()-desde<3000) await new Promise(r=>setTimeout(r,100));
  await mostrarModos();
  if(_guardado(_miCorreo())?.roles.length&&Date.now()-desde<5000) openAuthSheet();
}

export function abrirModo(rol,festival){
  if(!PAGINA[rol]) return closeAuthSheet();
  location.href=`/equipo/${PAGINA[rol]}?f=${encodeURIComponent(festival)}`;
}

// Al cerrar sesión o eliminar la cuenta, el celular olvida también el equipo.
// Antes de soltar la sesión sube lo que haya quedado escaneado.
// Con `borrar` (eliminó su cuenta), el servidor borra también su email y su nombre.
export function olvidarEquipo(borrar=false){
  const c=storage.getEquipo();
  _turno++;
  storage.setEquipo(null);
  if(c) _subirPendientes(c).finally(()=>pedir(borrar?'equipo/olvidar':'equipo/salir',{sesion:c.sesion}).catch(()=>{}));
}

async function _subirPendientes(c=storage.getEquipo()){
  if(!c?.sesion) return;
  for(const festival of storage.festivalesConCola(c.correo)){
    try{
      for(let lote; (lote=storage.getColaEquipo(festival,c.correo).slice(0,20)).length;){
        const r=await pedir('escaneos',{sesion:c.sesion,festival,lista:lote});
        if(!r.resultados) break;
        storage.quitarDeColaEquipo(festival,c.correo,lote);
      }
    }catch(e){ /* sin red: queda para la próxima */ }
  }
}

export function initEquipo(){
  alAbrirCuenta(mostrarModos);
  _subirPendientes();
  addEventListener('online',()=>_subirPendientes());
}
