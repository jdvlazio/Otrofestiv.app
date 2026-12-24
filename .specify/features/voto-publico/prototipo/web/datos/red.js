// Lo único que habla con el servidor.
import { alDiaConLaVersion } from './version.js';
// Sin certificado de confianza el navegador no lo permite: la página funciona igual, pero sin internet no vuelve a abrir.
alDiaConLaVersion('/sw.js', () => conPlazo(8000, signal => fetch('/version.json', { cache: 'no-store', signal }).then(r => r.ok ? r.json() : {}).then(x => x.version)));
// Al publicar las páginas aparte, compilar.mjs pone acá la dirección de la función.
const API = '/api';
// Dónde se inicia sesión con la cuenta de Otrofestiv. compilar.mjs pone la dirección y la clave pública que usa la app.
const CUENTAS = { url: '', clave: 'prueba' };
// Una red que no responde cuenta como sin red: al pasar el plazo se suelta.
async function conPlazo(plazo, hacer) {
  const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), plazo);
  try { return await hacer(corte.signal); } finally { clearTimeout(reloj); }
}
// Un error del servidor también falla acá: no es una respuesta, y nadie debe leerlo como «tu QR no sirve».
export const pedir = (ruta, datos = {}, plazo = 8000) => conPlazo(plazo, async signal => {
  const r = await fetch(`${API}/${ruta}`, { method: 'POST', body: JSON.stringify(datos), signal });
  if (!r.ok) throw Object.assign(new Error('servidor'), { servidor: true });
  return r.json();
});
// La cuenta contesta con el estado: un código mal escrito es una respuesta, no una falla.
export const pedirCuenta = (ruta, datos, token, plazo = 15e3) => conPlazo(plazo, async signal => {
  const headers = { apikey: CUENTAS.clave, 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) };
  const r = await fetch(`${CUENTAS.url}/auth/v1/${ruta}`, { method: 'POST', headers, body: JSON.stringify(datos), signal });
  return { ...await r.json().catch(() => ({})), estado: r.status, bien: r.ok };
});
// Pregunta al volver a la página, al recuperar la red y cada tanto. Escondida, nunca: un teléfono en el bolsillo no gasta consultas.
export function alDia(f, cada = 60e3) {
  const si = () => { if (!document.hidden) f(); };
  setInterval(si, cada); addEventListener('online', si); document.addEventListener('visibilitychange', si);
}
