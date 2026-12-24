// Núcleo del voto del público: identidad, firma y puerta a las reglas de esquema.sql.
// El reloj se inyecta para poder probar una noche entera en segundos. La base también: PGlite en el computador (db-local.mjs)
// o Postgres en la función (funcion/index.ts). Basta con que tenga query(sql, parámetros) → { rows }. Acá no se crea el esquema.
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { isIP } from 'node:net';
import { inventado } from './correo.mjs';
import { equipo, cobertura } from './equipo.mjs'; import { muestra, MUESTRA } from './muestra.mjs'; import { deAca } from './web/dominio/muestra.js'; import { armar, leer, para } from './web/dominio/qr.js';
import { almacen as elAlmacen } from './programa/almacen.mjs';
import { convertir } from './programa/convertir.mjs';
import { revisarFestival } from './programa/revisar.mjs';

const b64 = b => Buffer.from(b).toString('base64url');
const azar = (n = 16) => b64(crypto.randomBytes(n));
// Ya calificó esta obra en otra función a la que sí entró: ahí queda su voto (la misma regla que voto.votar).
const EN_OTRA = `coalesce(v.funcion<>f.id and exists(select 1 from voto.escaneo z where z.pase=v.pase and z.funcion=v.funcion and z.estado='ok'),false) en_otra`;
// El dibujo de cada obra: su afiche, un fotograma, o las obras de un programa de cortos.
const CARA = `o.afiche,o.foto,o.piezas,o.seccion`, CARAS = `json_build_object('afiche',o.afiche,'foto',o.foto,'piezas',o.piezas,'seccion',o.seccion,'datos',o.datos,'propio',o.titulo)`;
// Una función con dos obras se nombra con las dos.
// Lo que dura todo, para quien está en la puerta: las dos obras de una función doble sumadas; si de una no se sabe, no se dice.
const DURA = `(o.datos->>'duracion')::int+(select case when count(*)=0 then 0 when count(y.datos->>'duracion')=count(*) then sum((y.datos->>'duracion')::int) end
  from voto.funcion x join voto.obra y on y.id=x.obra where x.con=f.id and x.programa is null and not x.cancelada)::int dura`;
const JUNTAS = `o.titulo||coalesce((select string_agg(' + '||y.titulo,'' order by x.duracion) from voto.funcion x join voto.obra y on y.id=x.obra where x.con=f.id and x.programa is null and not x.cancelada),'')`;
// De un programa: cuántas obras tiene, cuántas votó esta persona y cuántas de esas en otra función. Null si no es un programa.
const PARTES = `(select case when count(*)>0 then json_build_object('obras',count(*),'votadas',count(w.puntaje),'en_otra',count(*) filter(where w.funcion<>x.id and exists(select 1 from voto.escaneo z where z.pase=w.pase and z.funcion=w.funcion and z.estado='ok'))) end
  from voto.funcion x left join voto.voto w on w.pase=e.pase and w.obra=x.obra where x.programa=f.id and not x.cancelada) programa`;
const REVISION = 120, ANIO = 366 * 864e5, POR_LOTE = 100;

export function normalizar(correo) {
  // Lista cerrada y sin acentos: una coma o un «<» harían que el código de una persona saliera hacia el email de otra.
  const c = String(correo ?? '').trim(); if (c.length > 200 || !/^[a-z0-9._%+'-]+@([a-z0-9-]+\.)+[a-z0-9-]+$/i.test(c)) return null;
  let [u, d] = c.toLowerCase().split('@');
  u = u.split('+')[0];
  if (d === 'googlemail.com') d = 'gmail.com';
  if (d === 'gmail.com') u = u.replaceAll('.', '');
  return u ? `${u}@${d}` : null;
}

// Códigos por hora, y `dia` por día: Resend gratis envía 100 correos diarios y los códigos de la app salen de la misma cuenta.
// El de la red es amplio a propósito: en un festival mucha gente sale a internet por la misma dirección.
// `recordatorios` también es por día y sale de esos mismos `dia`: por más que falte gente por votar, queda lugar para los códigos.
export const LIMITES = { correo: 20, correoRed: 5, red: 300, dia: 80, recordatorios: 40 };
// IPv4 entera; en IPv6, la red de la casa o del operador (/64), porque cada aparato puede cambiar el resto cuando quiera.
export function red(ip) {
  const x = String(ip ?? '').trim().split('%')[0].replace(/^::ffff:(?=\d+\.)/i, '');
  if (isIP(x) !== 6) return isIP(x) ? x : null;
  const [a, b] = new URL(`http://[${x}]`).hostname.slice(1, -1).split('::').map(y => y ? y.split(':') : []);
  return (b ? [...a, ...Array(8 - a.length - b.length).fill('0'), ...b] : a).slice(0, 4).join(':');
}

// Hasta cuándo se vota, en hora de Colombia: «hoy al mediodía», «mañana a las 9:15 p. m.».
export function plazo(hasta, ahora) {
  const de = (d, o) => new Intl.DateTimeFormat('es-CO', { timeZone: 'America/Bogota', ...o }).format(d), dia = d => de(d, { dateStyle: 'short' }), h = new Date(hasta), hora = de(h, { hour: 'numeric', minute: '2-digit', hour12: true });
  const cuando = dia(h) === dia(ahora) ? 'hoy' : dia(h) === dia(new Date(+ahora + 864e5)) ? 'mañana' : `el ${de(h, { weekday: 'long' })}`;
  return `${cuando} ${/^12:00\sp/.test(hora) ? 'al mediodía' : `a la${/^1:/.test(hora) ? '' : 's'} ${hora}`}`;
}

export async function crear({ db, llaves, ahora = () => new Date(), url = '', limites = LIMITES, recordatorios = false, enviar = null, recordar = null, pausa = 600, almacen = elAlmacen(), identidad = null } = {}) {
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const uno = async (s, p) => (await q(s, p))[0];
  const { privada, publica, secreto } = llaves;
  const hash = t => crypto.createHmac('sha256', secreto).update(String(t)).digest('base64url');

  // La clave con la que se firmaron los QR ya entregados queda anotada en la base. Con otra, todos dejarían de servir en la puerta:
  // antes que eso, no se entrega ni se rechaza ninguno, y lo escaneado espera en el teléfono.
  const huellaLlave = crypto.createHash('sha256').update(publica.export({ format: 'der', type: 'spki' })).digest('hex'); let llaveBien = false;
  async function mismaLlave() {
    if (llaveBien) return;
    await q(`insert into voto.llave(id,huella) values('k1',$1) on conflict do nothing`, [huellaLlave]);
    if ((await uno(`select huella from voto.llave where id='k1'`)).huella !== huellaLlave) throw new Error('La clave de los QR no es la de los ya entregados');
    llaveBien = true;
  }
  // El QR sirve para cualquier festival: solo lleva un código al azar firmado. Qué festival es lo dice quien escanea.
  // Es uno solo por persona y puede quedar en su billetera para siempre: antes de entregarlo se lee como lo va a leer la puerta.
  async function qrDe(pase) {
    await mismaLlave();
    const { qr } = await uno('select qr from voto.pase where id=$1', [pase]), base = armar(qr), t = `${base}|${b64(crypto.sign(null, Buffer.from(base), privada))}`;
    if (!para(t, pase.startsWith(`${MUESTRA}-`) ? MUESTRA : '') || await leerQr(t) !== pase) throw new Error('Un QR no pasó su propia lectura: no se entrega');
    return t;
  }
  async function leerQr(txt) {
    await mismaLlave();
    const x = leer(txt); if (!x || !crypto.verify(null, Buffer.from(x.base), publica, Buffer.from(x.firma, 'base64url'))) return null;
    return (await uno('select id from voto.pase where qr=$1', [x.codigo]))?.id ?? null;
  }
  const boleta = (pase, funcion) => `${pase}.${funcion}.${hash(`votar|${pase}|${funcion}`)}`;
  function leerBoleta(t) {
    const [pase, funcion, firma] = String(t ?? '').split('.');
    const buena = hash(`votar|${pase}|${funcion}`);
    return firma?.length === buena.length && crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(buena)) ? { pase, funcion } : null;
  }
  const tope = { ...LIMITES, ...limites };
  const api = {
    db, q, uno, qrDe, leerQr, boleta, leerBoleta, ahora,

    // ip: la dirección que vio el servidor, nunca un dato que mande la página. Se guarda solo un resumen con secreto.
    async pedirCodigo(correo, ip) {
      const n = normalizar(correo), r = red(ip);
      if (!n) return { error: 'correo' };
      const codigo = String(crypto.randomInt(0, 1e6)).padStart(6, '0'), para = String(correo).trim(), h = hash(`${n}|${codigo}`);
      // Si sale por correo, el código no queda escrito en la base. Los emails inventados nunca salen: se leen en el coordinador.
      const sale = enviar && !inventado(para);
      const r1 = (await uno('select voto.pedir_codigo($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) r', [n, para, h, sale ? 'Código por correo' : `Tu código es ${codigo}`,
        r && hash(`red|${r}`), ahora(), tope.correo, tope.correoRed, tope.red, tope.dia])).r;
      if (!r1.ok || !sale || await enviar(para, codigo)) return r1;
      // No salió: se borra ese código, para que volver a intentar no responda «Ya te enviamos». El pedido sí cuenta para los topes.
      await q('delete from voto.codigo where correo_norm=$1 and hash=$2', [n, h]);
      return { error: 'envio' };
    },
    async entrar(correo, codigo) {
      const n = normalizar(correo), t = ahora();
      // El intento se gasta ANTES de comparar: dos pedidos a la vez no regalan intentos.
      const c = n && await uno('update voto.codigo set intentos=intentos+1 where correo_norm=$1 and vence>$2 and intentos<5 returning hash', [n, t]);
      if (!c || c.hash !== hash(`${n}|${String(codigo).trim()}`)) return { error: 'codigo' };
      const usado = await uno('delete from voto.codigo where correo_norm=$1 and hash=$2 returning 1 as x', [n, c.hash]);
      if (!usado) return { error: 'codigo' };
      await q('insert into voto.pase values($1,$2,$3,$4) on conflict(correo_norm) do nothing', [azar(9), String(correo).trim(), n, t]);
      const { id } = await uno('select id from voto.pase where correo_norm=$1', [n]);
      const sesion = azar(24);
      await q('insert into voto.sesion values($1,$2)', [hash(sesion), id]);
      return { sesion };
    },
    async deSesion(s) { return (await uno('select pase from voto.sesion where hash=$1', [hash(s ?? '')]))?.pase ?? null; },
    // Solo olvida este teléfono: el pase y los votos quedan, y con el mismo email se vuelve a entrar.
    async salir(s) { await q('delete from voto.sesion where hash=$1', [hash(s ?? '')]); return { ok: true }; },

    async verPase(pase) {
      const p = await uno('select id,correo from voto.pase where id=$1', [pase]);
      const t = ahora();
      const funciones = await q(`select f.id,o.titulo,o.direccion,f.sala,f.inicio,voto.abre(f.id) abre,voto.cierra_para(e.pase,f.id) cierra,
          v.puntaje,${EN_OTRA},e.estado entrada,t.nombre festival,${CARA},${PARTES} from voto.escaneo e join voto.funcion f on f.id=e.funcion join voto.obra o on o.id=f.obra join voto.festival t on t.id=o.festival
          left join voto.voto v on v.pase=e.pase and v.obra=f.obra
        -- La dudosa también se ve, y la que rechazó la coordinación: si no, la persona no sabría qué pasó.
        where e.pase=$1 and (e.estado in('ok','revisar') or (e.estado='no' and e.decidido)) and not f.cancelada and f.programa is null order by f.inicio,f.duracion`, [pase]);
      // El nombre va arriba solo si todo es de un mismo festival; con varios, cada obra dice el suyo.
      const suyos = new Set(funciones.map(f => f.festival));
      return { correo: p.correo, qr: await qrDe(pase), festival: suyos.size === 1 ? [...suyos][0] : null,
        funciones: funciones.map(f => ({ ...f, en_otra: f.programa ? f.programa.en_otra === f.programa.obras : f.en_otra, estado: t < f.abre ? 'espera' : t < f.cierra ? 'abierta' : 'cerrada', boleta: boleta(pase, f.id) })) };
    },
    async verBoleta(t) {
      const b = leerBoleta(t); if (!b) return { error: 'enlace' };
      const x = await uno(`select p.correo,o.titulo,o.direccion,f.sala,f.inicio,f.cancelada,voto.abre(f.id) abre,voto.cierra_para(p.id,f.id) cierra,v.puntaje,${EN_OTRA},${CARA},
          (select estado from voto.escaneo where pase=p.id and funcion=f.id) entrada
        from voto.pase p, voto.funcion f join voto.obra o on o.id=f.obra left join voto.voto v on v.obra=f.obra and v.pase=$1
        where p.id=$1 and f.id=$2`, [b.pase, b.funcion]);
      if (!x) return { error: 'enlace' };
      // Un programa se abre con sus obras: se vota cada una con su propia boleta.
      const partes = await q(`select f.id,o.titulo,o.direccion,${CARA},v.puntaje,${EN_OTRA} from voto.funcion f join voto.obra o on o.id=f.obra left join voto.voto v on v.obra=f.obra and v.pase=$1
        where f.programa=$2 and not f.cancelada order by f.orden,f.id`, [b.pase, b.funcion]), obras = partes.length ? partes.map(o => ({ ...o, boleta: boleta(b.pase, o.id) })) : null;
      return { ...x, obras, estado: x.cancelada ? 'cancelada' : ahora() < x.abre ? 'espera' : ahora() < x.cierra ? 'abierta' : 'cerrada' };
    },
    async votar(t, puntaje) {
      const b = leerBoleta(t); if (!b) return { error: 'enlace' };
      if (!Number.isInteger(puntaje)) return { error: 'puntaje' };
      return (await uno('select voto.votar($1,$2,$3,$4) r', [b.pase, b.funcion, puntaje, ahora()])).r;
    },

    ...equipo({ q, uno, ahora, hash, azar, identidad }), ...muestra({ q, uno, ahora, qrDe }),
    // Con el enlace de siempre, o con la cuenta: { sesion, festival }.
    async voluntario(token) { return token && typeof token === 'object' ? api.escanea(token.sesion, token.festival) : uno('select id,nombre,activo,festival from voto.voluntario where token_hash=$1', [hash(token ?? '')]); },
    // Quién coordina qué: cada festival tiene su clave, y con ella solo se llega a lo suyo.
    async festivalDe(clave) { return clave ? (await uno('select id from voto.festival where clave_hash=$1', [hash(`coord|${clave}`)]))?.id ?? null : null; },
    async nuevaClave(id) {
      const clave = azar(24);
      return await uno(`with f as (update voto.festival set clave_hash=$2 where id=$1 returning id)
        insert into voto.auditoria(hora,accion,detalle) select $3,'renovar clave',jsonb_build_object('festival',id) from f returning id`, [id, hash(`coord|${clave}`), ahora()]) ? { clave } : { error: 'festival' };
    },
    // La clave que ya usaba un festival sigue abriendo solo ese, mientras no se renueve.
    async heredarClave(id, clave) { if (clave) await q('update voto.festival set clave_hash=$2 where id=$1 and clave_hash is null', [id, hash(`coord|${clave}`)]); },
    async festivales() {
      return { festivales: await q(`select t.id,t.nombre,t.prueba,(select count(*)::int from voto.funcion f join voto.obra o on o.id=f.obra where o.festival=t.id and f.programa is null) funciones,
        (select coalesce(jsonb_agg(jsonb_build_object('correo',e.correo,'estado',case when not voto.vigente(e,$1) then 'venció' when e.entro is null then 'todavía no entró' else 'entró' end) order by e.correo),'[]') from voto.equipo e where e.festival=t.id and e.rol='coordinador' and e.activo) coordinadores,
        (select a.detalle-'festival' from voto.auditoria a where a.accion='programa' and a.detalle->>'festival'=t.id order by a.hora desc,a.id desc limit 1) programa from voto.festival t order by t.nombre`, [ahora()]) };
    },
    // Se puede crear sin programa: el equipo entra antes, y las funciones llegan solas cuando «almacen» aparezca publicado.
    crearVacio(d) { return typeof d?.almacen === 'string' && /^[\w-]{1,60}$/.test(d.almacen) ? api.crearFestival({ id: d.id, nombre: d.nombre, obras: [], funciones: [], fuente: { festival: d.almacen, archivo: null, dias: 0 } }, true) : { error: 'datos', detalle: 'almacen' }; },
    async crearFestival(d, vacio = false) {
      const mal = revisarFestival(d, vacio); if (mal) return { error: 'datos', detalle: mal };
      if (d.id === MUESTRA) return { error: 'datos', detalle: 'ese id es del festival de muestra' };
      const clave = azar(24), r = (await uno('select voto.crear_festival($1::text::jsonb,$2,$3) r', [JSON.stringify(d), hash(`coord|${clave}`), ahora()])).r;
      return r.ok ? { clave } : r;
    },

    // El programa sale del almacén. «dias» corre las fechas: así un festival que ya pasó sirve de ensayo, y queda marcado como prueba.
    async crearDelAlmacen(festival, dias = 0) {
      if (typeof festival !== 'string' || !Number.isInteger(dias)) return { error: 'datos' };
      const entrada = (await almacen.indice(true))?.[festival]; if (!entrada) return { error: 'festival' };
      const datos = await almacen.version(entrada), id = `${dias ? 'ensayo' : ''}${festival}`.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 30), nombre = `${dias ? 'Ensayo · ' : ''}${entrada.ficha?.name || datos.name || festival}`.slice(0, 80);
      const { festival: f, avisos, error } = convertir(datos, { id, nombre, dias }); if (error) return { error: 'datos', detalle: error };
      const r = await api.crearFestival({ ...f, prueba: !!dias, fuente: { festival, archivo: entrada.archivo, dias } });
      if (!r.error) await api.anotarPrograma(id, { archivo: entrada.archivo, avisos });
      return r.error ? r : { ...r, id, nombre, obras: f.obras.length, funciones: f.funciones.filter(x => !x.programa).length, avisos };
    },
    // Se mira solo, cada dos minutos como mucho, cuando alguien del festival tiene su página abierta. Si el almacén no responde, todo sigue como estaba.
    async ponerAlDia(fest, { ya = false, forzar = false } = {}) {
      if (fest === MUESTRA) { await api.renovarMuestra(); return { igual: true }; }
      const t = ahora(), x = await uno(`update voto.festival set revisado=$2 where id=$1 and fuente is not null and ($3 or revisado is null or abs(extract(epoch from $2::timestamptz-revisado))>=${REVISION}) returning nombre,fuente,pendiente`, [fest, t, ya || forzar]);
      if (!x) return { igual: true };
      try {
        const entrada = (await almacen.indice(ya || forzar))?.[x.fuente.festival];
        if (!entrada || entrada.archivo === x.fuente.archivo || (!forzar && x.pendiente?.archivo === entrada.archivo)) return { igual: true };
        const { festival: f, avisos, error } = convertir(await almacen.version(entrada), { id: fest, nombre: x.nombre, dias: x.fuente.dias }), mal = error ?? revisarFestival(f);
        if (mal) return await api.anotarPrograma(fest, { archivo: entrada.archivo, falla: mal }), { error: 'datos', detalle: mal };
        const r = (await uno('select voto.sincronizar($1,$2::text::jsonb,$3::text::jsonb,$4,$5) r', [fest, JSON.stringify(f), JSON.stringify({ ...x.fuente, archivo: entrada.archivo }), forzar, t])).r;
        await api.anotarPrograma(fest, { archivo: entrada.archivo, avisos, ...(r.error && { falla: r.error }) }); return r;
      } catch (e) { await api.anotarPrograma(fest, { falla: `almacén: ${e.message}`.slice(0, 300) }); return { error: 'almacén' }; }
    },
    // Cómo le fue a la última lectura del programa: lo ve Otrofestiv. Solo se anota si cambió, para no llenar el registro cada dos minutos.
    async anotarPrograma(fest, detalle) {
      await q(`insert into voto.auditoria(hora,accion,detalle) select $1,'programa',$2::text::jsonb
        where (select detalle from voto.auditoria where accion='programa' and detalle->>'festival'=$3 order by hora desc,id desc limit 1) is distinct from $2::text::jsonb`, [ahora(), JSON.stringify({ festival: fest, ...detalle }), fest]);
    },
    async afiches(fest) { return { obras: Object.fromEntries((await q(`select o.id,${CARAS} cara from voto.obra o where o.festival=$1`, [fest])).map(o => [o.id, o.cara])) }; },

    // que: una lista de funciones, o { salas, dias }: todo lo que pase ahí, también lo que se sume o se mueva después.
    async invitar(fest, nombre, que) {
      const id = azar(6), token = azar(18);
      if (que && !Array.isArray(que)) {
        const cubre = cobertura(que); if (!cubre?.salas.length && !cubre?.funcion) return { error: 'función' };
        return (await uno('select voto.invitar($1,$2,$3,$4,$5::text::jsonb,$6) r', [fest, id, nombre, hash(token), JSON.stringify(cubre), ahora()])).r ? { id, token } : { error: 'función' };
      }
      const suyas = Array.isArray(que) ? [...new Set(que)] : [];
      if (!suyas.length || (await q('select id from voto.estado_funcion where festival=$1 and con is null and id=any($2::text[])', [fest, suyas])).length !== suyas.length) return { error: 'función' };
      await q('insert into voto.voluntario(id,nombre,token_hash,festival) values($1,$2,$3,$4)', [id, nombre, hash(token), fest]);
      await q('insert into voto.asignacion select $1,x from unnest($2::text[]) x', [id, suyas]);
      return { id, token };
    },
    // Otro teléfono, o un QR perdido: el enlace anterior deja de abrir.
    async renovar(fest, id) {
      const token = azar(18);
      return await uno('update voto.voluntario set token_hash=$3 where id=$1 and festival=$2 and activo and token_hash is not null returning id', [id, fest, hash(token)]) ? { token } : { error: 'voluntario' };
    },
    async baja(fest, id) { return await uno('with v as (update voto.voluntario set activo=false where id=$1 and festival=$2 returning id), e as (update voto.equipo set activo=false where voluntario in(select id from v)) select id from v', [id, fest]) ? { ok: true } : { error: 'voluntario' }; },
    async verLector(token) {
      const v = await api.voluntario(token); if (!v?.activo) return { error: 'invitación' };
      await api.ponerAlDia(v.festival); await mismaLlave();
      return { nombre: v.nombre, publica: publica.export({ format: 'der', type: 'spki' }).toString('base64'),
        hora: +ahora(), funciones: await q(`select f.id,${JUNTAS} titulo,f.sala,f.inicio,f.antes,${CARA},o.direccion,o.datos,o.titulo propio,${DURA} from voto.asignacion a join voto.funcion f on f.id=a.funcion
          join voto.obra o on o.id=f.obra where a.voluntario=$1 and not f.cancelada order by f.inicio`, [v.id])
          // El teléfono guarda esta lista para cuando no hay señal: un afiche pegado adentro del dato le ocuparía el lugar de los escaneos.
          .then(l => l.map(f => f.afiche?.startsWith('data:') ? { ...f, afiche: null } : f)) };
    },
    async subir(token, lista) {
      const v = await api.voluntario(token); if (!v) return { error: 'invitación' };
      if (lista.length > POR_LOTE) return { error: 'lista' };
      const t = ahora(), buenos = [], r = lista.map(() => ({ estado: 'no', motivo: 'código inválido' }));
      for (const [i, e] of lista.entries()) {
        const pase = await leerQr(e?.qr), h = new Date(e?.hora);
        if (pase && deAca(pase, v.festival) && Math.abs(h - t) < ANIO && /^[\w-]{1,80}$/.test(e.funcion)) buenos.push({ i, pase, funcion: e.funcion, hora: h });
      }
      // Todo el lote en una consulta. Siempre en orden de pase: dos lotes con los mismos pases no se traban entre sí.
      if (buenos.length) for (const x of await q(`select x.i,voto.escanear($1,x.funcion,x.pase,x.hora,$2) r from
        (select * from jsonb_to_recordset($3::text::jsonb) as y(i int,funcion text,pase text,hora timestamptz) order by y.pase,y.i) x`,
      [v.id, t, JSON.stringify(buenos)])) r[x.i] = x.r;
      return { resultados: r };
    },

    // Sin recordatorios (lo normal), el único correo es el del código: se vota desde la web. Con ellos, uno por persona y por día de cierre.
    async avisar() {
      const t = ahora();
      await q('delete from voto.pedido where hora<=$1 and hora<date_trunc(\'day\',$2::timestamptz,\'UTC\')', [new Date(+t - 36e5), t]);
      if (!recordatorios) return 0;
      const lista = await q('select * from voto.recordar($1,$2,$3)', [t, tope.dia, tope.recordatorios]), fallas = [];
      const soltar = async l => { await q('delete from voto.mensaje where tipo=$1 and creado=$2 and pase=any($3::text[])', ['recordatorio', t, l.map(x => x.pase)]); await q('delete from voto.pedido where id=any($1::bigint[])', [l.map(x => x.pedido)]); };
      let salieron = 0;
      for (const [i, x] of lista.entries()) {
        const obras = x.obras.map(o => ({ titulo: o.titulo, enlace: `${url}/votar.html#${boleta(x.pase, o.funcion)}` }));
        // Los emails inventados nunca salen: se leen en el coordinador, con su enlace.
        if (!recordar || inventado(x.correo)) {
          for (const [j, o] of obras.entries()) await q('update voto.mensaje set texto=$1,enlace=$2 where tipo=$3 and pase=$4 and funcion=$5', [`¿Cuánto te gustó ${o.titulo}?`, o.enlace, 'recordatorio', x.pase, x.obras[j].funcion]);
          salieron++; continue;
        }
        // La marca es la misma si hay que repetir: Resend no manda dos veces el mismo.
        if (await recordar(x.correo, obras, plazo(x.hasta, t), hash(`recordar|${x.pase}|${x.obras.map(o => o.funcion)}`))) { salieron++; fallas.length = 0; }
        // Una dirección que falla no se repite. Tres seguidas es que el envío está caído: esas y las que faltan quedan para la próxima.
        else if (fallas.push(x) === 3) { await soltar([...fallas, ...lista.slice(i + 1)]); break; }
        // Resend acepta pocos por segundo, y los códigos usan el mismo cupo.
        if (i < lista.length - 1) await new Promise(r => setTimeout(r, pausa));
      }
      return salieron;
    },
    // Durante el festival el coordinador ve asistencia, nunca promedios. Los emails (con sus códigos) solo se ven en modo prueba;
    // los controles (reloj, relleno, borrar) solo existen en el computador.
    async coordinador(fest, { prueba = false, controles = false, vol = null, de = null } = {}) {
      const festival = await uno('select id,nombre,prueba,pendiente from voto.festival where id=$1', [fest]);
      prueba &&= festival.prueba; controles &&= festival.prueba;
      return { ahora: +ahora(), prueba, controles, festival: { id: festival.id, nombre: festival.nombre }, pendiente: !!festival.pendiente, cierre: (await uno('select voto.cierre_general($1) c', [fest])).c,
        funciones: await q(`select f.id,f.obra,f.sala,f.inicio,f.duracion,f.cancelada,f.escaneos,f.por_revisar,f.antes,${JUNTAS} titulo,o.direccion,${DURA},q.motivo,voto.abre(f.id) abre,voto.cierra(f.id) cierra from voto.estado_funcion f
          join voto.obra o on o.id=f.obra join voto.por_que_no_suma q on q.id=f.id where f.festival=$1 and f.con is null order by f.inicio,f.sala,f.id`, [fest]),
        voluntarios: await q(`select v.id,v.nombre,v.activo,v.cubre,v.cambios,count(a.funcion)::int total,case when v.cubre is null then coalesce(json_agg(a.funcion) filter(where a.funcion is not null),'[]') end funciones,
          e.correo,case when e.id is not null and v.activo then case when e.entro is not null then 'entró' when voto.vigente(e,$2) then 'espera' else 'venció' end end ingreso
          from voto.voluntario v left join voto.asignacion a on a.voluntario=v.id left join voto.equipo e on e.voluntario=v.id where v.festival=$1 group by v.id,e.id order by v.nombre`, [fest, ahora()]),
        revisar: await q(`select e.pase,e.funcion,e.hora,e.motivo,v.nombre,o.titulo from voto.escaneo e join voto.voluntario v on v.id=e.voluntario
          join voto.funcion f on f.id=e.funcion join voto.obra o on o.id=f.obra where e.estado='revisar' and f.con is null and o.festival=$1 order by e.hora`, [fest]),
        // Función equivocada: qué escaneó cada quien. A dónde pasaría cada pase, solo de lo elegido: de todos a la vez, un festival grande tumbaba el panel.
        corregibles: await q(`select x.voluntario,x.de,x.total,f.id a,y.pases,y.horas,y.dudoso
          from (select voluntario,funcion de,count(*)::int total from voto.escaneo where estado in('ok','revisar') and voluntario in(select id from voto.voluntario where festival=$1)
            and not exists(select 1 from voto.funcion c where c.id=funcion and c.con is not null) group by 1,2) x
          left join voto.estado_funcion f on x.voluntario=$2 and x.de=$3 and f.festival=$1 and f.con is null and f.id<>x.de and not f.cancelada left join lateral
            (select count(*)::int pases,json_agg(p.hora order by p.hora) horas,bool_or(p.aca) dudoso from voto.por_corregir(x.voluntario,x.de,f.id) p) y on f.id is not null
          where exists(select 1 from voto.estado_funcion g where g.festival=$1 and g.con is null and g.id<>x.de and not g.cancelada) order by f.inicio,x.de`, [fest, vol, de]),
        correccion: (await uno(`select c.id::int,c.pases,c.a,v.nombre from voto.correccion c join voto.voluntario v on v.id=c.voluntario
          where not c.deshecha and v.festival=$1 order by c.id desc limit 1`, [fest])) ?? null,
        // Los emails son de todos los festivales: solo se ven los inventados; todos, únicamente en el computador.
        mensajes: !prueba ? [] : await q(`select id::int,correo,tipo,texto,enlace,creado from voto.mensaje where correo not like '%@relleno.test'
          and ($1 or correo ~* '(@|\\.)(test|example|invalid|localhost)$' or correo ~* '[@.]example\\.(com|net|org)$') order by id desc limit 40`, [controles]) };
    },
    async reasignar(fest, v, de, a, desde, hasta) {
      const t = x => Number.isFinite(x) ? new Date(x) : null;
      return (await uno('select voto.reasignar($1,$2,$3,$4,$5,$6,$7) r', [fest, v, de, a, ahora(), t(desde), t(hasta)])).r;
    },
    async deshacer(fest, id) { return Number.isInteger(id) ? (await uno('select voto.deshacer($1,$2,$3) r', [fest, id, ahora()])).r : { error: 'ya cambió' }; },
    async resolver(fest, p, f, si) { return (await uno('select voto.resolver($1,$2,$3,$4,$5) r', [fest, p, f, si, ahora()])).r; },
    async acta(fest) { return (await uno('select voto.acta($1,$2) r', [fest, ahora()])).r; },
  };
  return api;
}

export function llavesNuevas() {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  return { privada: privateKey, publica: publicKey, secreto: azar(32) };
}

// Datos ficticios: la primera función empieza ahora, en la sala de la casa. Devuelve la clave de su coordinación.
export async function sembrar(api, base) {
  const { q } = api, min = n => new Date(+base + n * 60000);
  await q(`insert into voto.festival(id,nombre,tz,m,minimo,prueba) values('prueba','Festival de prueba','America/Bogota',10,5,true)`);
  await q(`insert into voto.obra values('o1','Obra de prueba A','Dirección A','prueba'),('o2','Obra de prueba B','Dirección B','prueba')`);
  for (const [id, o, s, i] of [['f1', 'o1', 'Sala 1', 5], ['f2', 'o2', 'Sala 2', 10], ['f3', 'o1', 'Sala 2', 180]])
    await q('insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,$2,$3,$4,90)', [id, o, s, min(i)]);
  return (await api.nuevaClave('prueba')).clave;
}
