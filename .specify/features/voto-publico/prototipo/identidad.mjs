// De quién es una sesión de Otrofestiv. Se le pregunta a la base de la app con su clave pública: acá no hay ninguna llave que permita leer cuentas.
// Solo vale una cuenta con email confirmado; una sesión anónima no es de nadie.
export const identidad = ({ url, clave, pedir = fetch }) => async token => {
  if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return { error: 'cuenta' };
  let r; try { r = await pedir(`${url}/auth/v1/user`, { headers: { apikey: clave, authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(8000) }); } catch { return { error: 'servidor' }; }
  if (!r.ok) return { error: r.status >= 500 || r.status === 429 ? 'servidor' : 'cuenta' };
  const u = await r.json().catch(() => null);
  return u && !u.is_anonymous && u.email && u.email_confirmed_at ? { correo: u.email } : { error: 'cuenta' };
};
