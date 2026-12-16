// Comprobación contra robots antes de enviar un código (Cloudflare Turnstile, plan gratis). La página consigue una prueba y
// acá se le pregunta a Cloudflare si vale: lo que diga la página sola no cuenta. Solo la inscripción depende de esto.
const URL_VERIFICAR = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
// Claves públicas de prueba de Cloudflare: aprueban o rechazan siempre. Nunca en internet.
export const dePrueba = clave => /^[123]x0{10}/.test(clave);

// Sin clave devuelve null: no hay comprobación. Con clave, ante cualquier duda (también si Cloudflare no responde) la respuesta es no.
export function robots({ clave, sitio, pedir = fetch }) {
  if (!clave) return null;
  return async prueba => {
    if (typeof prueba !== 'string' || !prueba || prueba.length > 2048) return false;
    try {
      // 5 s: la página se cansa de esperar a los 8.
      const r = await (await pedir(URL_VERIFICAR, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ secret: clave, response: prueba }), signal: AbortSignal.timeout(5000) })).json();
      const otros = (r['error-codes'] ?? []).filter(c => !['invalid-input-response', 'timeout-or-duplicate'].includes(c));
      if (otros.length) console.error(`Control antirobots: ${otros.join(', ')}`);
      // La prueba tiene que ser de esta página y para pedir un código. Las claves de prueba no informan ninguna de las dos.
      return r.success === true && (dePrueba(clave) || (r.hostname === sitio && r.action === 'codigo'));
    } catch (e) { console.error(`Control antirobots sin respuesta: ${e.name}`); return false; }
  };
}
