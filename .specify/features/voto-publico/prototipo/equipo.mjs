// El equipo de cada festival: quién coordina y quién escanea, según su email. Va adentro del núcleo (nucleo.mjs).
// La cuenta es la de Otrofestiv: la página manda esa sesión una vez, acá se pregunta de quién es (identidad.mjs) y se da una propia, que solo sirve para esto.
// Los permisos se leen en cada pedido: quitar a alguien lo deja afuera al instante.
const SESION = 60 * 864e5;
// La cuenta de revisores tiene un código fijo: nunca puede tener un permiso de verdad (muestra.mjs).
import { DEMO, PERMITIDO } from './muestra.mjs'; export { DEMO };

// Más estricto que el del voto: ahí conviene juntar a una persona que escribe su email de dos formas; acá, dos cuentas distintas nunca pueden abrir lo mismo.
export function cuenta(correo) {
  const c = String(correo ?? '').trim().toLowerCase(); if (c.length > 200 || !/^[a-z0-9._%+'-]+@([a-z0-9-]+\.)+[a-z0-9-]+$/.test(c)) return null;
  const [u, d] = c.split('@'); if (!['gmail.com', 'googlemail.com'].includes(d)) return c;
  const g = u.split('+')[0].replaceAll('.', ''); return g ? `${g}@gmail.com` : null;
}
const lista = (x, n) => Array.isArray(x) && x.length <= n && x.every(y => typeof y === 'string' && y.length <= 100) ? [...new Set(x)] : null;
// Salas y días que cubre alguien, o null si vino mal. Sin días, todos. Con «funcion», la que se le da al invitarlo desde ahí.
export const cobertura = que => { const salas = lista(que?.salas ?? [], 200), dias = lista(que?.dias ?? [], 60); return salas && dias ? { salas, dias, ...typeof que?.funcion === 'string' && { funcion: que.funcion } } : null; };

export const equipo = ({ q, uno, ahora, hash, azar, identidad }) => {
  const clave = s => hash(`equipo|${s}`), texto = x => typeof x === 'string' ? x : '';
  const roles = async correo => (await q(`with e as (update voto.equipo e set entro=coalesce(entro,$2) where correo_norm=$1 and ${PERMITIDO} and voto.vigente(e,$2) returning festival,rol)
    select e.festival,t.nombre,e.rol from e join voto.festival t on t.id=e.festival order by t.nombre,e.rol`, [correo, ahora()]));
  const deSesion = async s => s && typeof s === 'string' ? (await uno('select correo_norm from voto.equipo_sesion where hash=$1 and vence>$2', [clave(s), ahora()]))?.correo_norm ?? null : null;
  const suma = async (accion, fest, id) => q(`insert into voto.auditoria(hora,accion,detalle) values($1,$2,$3::text::jsonb)`, [ahora(), accion, JSON.stringify({ festival: fest, equipo: +id })]);
  return {
    // Sin permisos no se guarda nada: la respuesta es la misma para cualquiera que no esté en un equipo.
    async entrarEquipo(token) {
      if (typeof token !== 'string' || token.length > 4000 || !identidad) return { error: 'cuenta' };
      const quien = await identidad(token); if (quien.error) return quien;
      const c = cuenta(quien.correo); if (!c) return { roles: [] };
      const r = await roles(c); if (!r.length) return { roles: r };
      const sesion = azar(32), t = ahora();
      await q('delete from voto.equipo_sesion where vence<=$1', [t]);
      await q('insert into voto.equipo_sesion(hash,correo_norm,creada,vence) values($1,$2,$3,$4)', [clave(sesion), c, t, new Date(+t + SESION)]);
      return { sesion, roles: r };
    },
    async rolesDe(sesion) { const c = await deSesion(sesion); return c ? { roles: await roles(c) } : { error: 'sesión' }; },
    async salirEquipo(sesion) { await q('delete from voto.equipo_sesion where hash=$1', [clave(texto(sesion))]); return { ok: true }; },
    // Eliminó su cuenta de Otrofestiv: se borran su email, sus sesiones y su nombre. Lo que escaneó queda, sin decir quién fue.
    async olvidarPersona(sesion) {
      const c = await deSesion(sesion); if (!c) return { error: 'sesión' };
      // Los revisores también prueban «Eliminar cuenta»: solo se cierra su sesión. El lugar en el festival de muestra queda para los demás.
      if (c === DEMO) { await q('delete from voto.equipo_sesion where hash=$1', [clave(sesion)]); return { ok: true }; }
      await q(`with s as (delete from voto.equipo_sesion where correo_norm=$1), e as (delete from voto.equipo where correo_norm=$1 returning voluntario)
        update voto.voluntario set activo=false,nombre='Colaborador' where id in(select voluntario from e where voluntario is not null)`, [c]);
      return { ok: true };
    },
    // El festival que coordina esa sesión, o null. Nunca se confía en el que mande la página.
    async coordina(sesion, fest) {
      const c = await deSesion(sesion); return c ? (await uno(`select e.festival from voto.equipo e where e.festival=$1 and e.correo_norm=$2 and e.rol='coordinador' and ${PERMITIDO} and voto.vigente(e,$3)`, [texto(fest), c, ahora()]))?.festival ?? null : null;
    },
    // Su número en el equipo, para anotar quién decidió. Con la clave del festival no se sabe: nulo.
    async quienEs(sesion, fest) { const c = await deSesion(sesion); return c ? (await uno(`select id::int from voto.equipo where festival=$1 and correo_norm=$2 and rol='coordinador'`, [texto(fest), c]))?.id ?? null : null; },
    // Quién escanea con esa sesión. También quien ya no está: lo que registró antes de saberlo llega igual, y va a revisión.
    async escanea(sesion, fest) {
      const c = await deSesion(sesion); return c ? uno(`select v.id,v.nombre,v.activo and voto.vigente(e,$3) activo,v.festival from voto.equipo e join voto.voluntario v on v.id=e.voluntario
        where e.festival=$1 and e.correo_norm=$2 and e.rol='voluntario' and ${PERMITIDO}`, [texto(fest), c, ahora()]) : undefined;
    },
    async invitarCorreo(fest, nombre, correo, que) {
      const c = cuenta(correo), cubre = cobertura(que); if (!c || c === DEMO) return { error: 'correo' }; if (!cubre) return { error: 'función' };
      return (await uno('select voto.invitar_correo($1,$2,$3,$4,$5,$6::text::jsonb,$7) r', [fest, azar(6), nombre, String(correo).trim(), c, JSON.stringify(cubre), ahora()])).r;
    },
    async asignar(fest, id, funcion, si) { return (await uno('select voto.asignar($1,$2,$3,$4,$5) r', [fest, texto(id), texto(funcion), si === true, ahora()])).r; },
    async cubrir(fest, id, que) {
      const cubre = cobertura(que); if (!cubre) return { error: 'función' };
      return (await uno('select voto.cubrir($1,$2,$3::text::jsonb,$4) r', [fest, texto(id), JSON.stringify(cubre), ahora()])).r;
    },
    // Lo de Otrofestiv: quién coordina cada festival.
    async sumarCoordinador(fest, correo) {
      const c = cuenta(correo); if (!c || c === DEMO) return { error: 'correo' };
      const r = await uno(`insert into voto.equipo as e(festival,correo,correo_norm,rol,desde) select id,$2,$3,'coordinador',$4 from voto.festival where id=$1
        on conflict(festival,correo_norm,rol) do update set activo=true,correo=excluded.correo,desde=case when voto.vigente(e,$4) then e.desde else $4 end,entro=case when e.activo then e.entro end returning id`, [texto(fest), String(correo).trim(), c, ahora()]);
      if (!r) return { error: 'festival' }; await suma('sumar coordinador', fest, r.id); return { ok: true };
    },
    async quitarCoordinador(fest, correo) {
      const r = await uno(`update voto.equipo set activo=false where festival=$1 and correo_norm=$2 and rol='coordinador' and activo returning id`, [texto(fest), cuenta(correo)]);
      if (!r) return { error: 'correo' };
      // Si se la vuelve a sumar, entra de nuevo: un celular perdido no recupera el acceso solo.
      await q('delete from voto.equipo_sesion where correo_norm=$1', [cuenta(correo)]); await suma('quitar coordinador', fest, r.id); return { ok: true };
    },
  };
};
