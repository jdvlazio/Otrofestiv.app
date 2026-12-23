// Lo único que habla con el servidor.
// Sin certificado de confianza el navegador no lo permite: la página funciona igual, pero sin internet no vuelve a abrir.
navigator.serviceWorker?.register('/sw.js').catch(() => {});
// Al publicar las páginas aparte, compilar.mjs pone acá la dirección de la función.
const API = '/api';
export async function pedir(ruta, datos = {}, plazo = 8000) {
  // Una red que no responde cuenta como sin red: a los 8 segundos se suelta. Un error del servidor también falla acá:
  // no es una respuesta, y nadie debe leerlo como «tu QR no sirve».
  const corte = new AbortController(), reloj = setTimeout(() => corte.abort(), plazo);
  try {
    const r = await fetch(`${API}/${ruta}`, { method: 'POST', body: JSON.stringify(datos), signal: corte.signal });
    if (!r.ok) throw Object.assign(new Error('servidor'), { servidor: true });
    return await r.json();
  } finally { clearTimeout(reloj); }
}
// Pregunta al volver a la página, al recuperar la red y cada tanto. Escondida, nunca: un teléfono en el bolsillo no gasta consultas.
export function alDia(f, cada = 60e3) {
  const si = () => { if (!document.hidden) f(); };
  setInterval(si, cada); addEventListener('online', si); document.addEventListener('visibilitychange', si);
}
