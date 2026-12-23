// ── src/controller/equipo.js ──────────────────────────────────────────────────
// El equipo del festival entra desde la Cuenta: quien coordina o escanea ve ahí sus
// modos; quien no tiene ninguno ve la Cuenta de siempre. El email da el acceso y lo
// decide el servidor de la votación: la app solo pregunta y muestra.
// Las páginas del equipo viven en /equipo/ y comparten con la app una sola llave
// (storage.getEquipo): { sesion, roles, correo, app }.

import { storage } from '../storage/storage.js';
import { pintarModos, alAbrirCuenta, closeAuthSheet } from '../view/sheets.js';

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
async function mostrarModos(){
  const correo=_miCorreo();
  pintarModos(_guardado(correo)?.roles);
  if(!correo||!_sb) return;
  try{
    const c=await _traerModos(correo);
    if(_miCorreo()!==correo) return; // cerró sesión mientras tanto
    storage.setEquipo(c);
    pintarModos(c?.roles);
  }catch(e){ /* sin red o servidor caído: queda lo guardado */ }
}

export function abrirModo(rol,festival){
  if(!PAGINA[rol]) return closeAuthSheet();
  location.href=`/equipo/${PAGINA[rol]}?f=${encodeURIComponent(festival)}`;
}

// Al cerrar sesión o eliminar la cuenta, el celular olvida también el equipo.
export function olvidarEquipo(){
  const c=storage.getEquipo();
  storage.setEquipo(null);
  if(c) pedir('equipo/salir',{sesion:c.sesion}).catch(()=>{});
}

export function initEquipo(){ alAbrirCuenta(mostrarModos); }
