// Núcleo del voto del público: identidad, firma y puerta a las reglas de esquema.sql.
// El reloj se inyecta para poder probar una noche entera en segundos. La base también: PGlite en el computador (db-local.mjs)
// o Postgres en la función (funcion/index.ts). Basta con que tenga query(sql, parámetros) → { rows }. Acá no se crea el esquema.
import crypto from 'node:crypto';
import { Buffer } from 'node:buffer';
import { isIP } from 'node:net';
import { inventado } from './correo.mjs';

const b64 = b => Buffer.from(b).toString('base64url');
const azar = (n = 16) => b64(crypto.randomBytes(n));
// Ya calificó esta obra en otra función a la que sí entró: ahí queda su voto (la misma regla que voto.votar).
const EN_OTRA = `coalesce(v.funcion<>f.id and exists(select 1 from voto.escaneo z where z.pase=v.pase and z.funcion=v.funcion and z.estado='ok'),false) en_otra`;
const ANIO = 366 * 864e5, POR_LOTE = 100;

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

// Qué le falta a la programación de un festival nuevo, en palabras; null si está bien. Las horas van con su zona: 2027-03-10T19:00:00-05:00.
// Por ahora solo hora de Colombia: las páginas muestran esa.
export function revisarFestival(d) {
  const corto = x => typeof x === 'string' && /^\w{1,30}$/.test(x), texto = (x, n) => typeof x === 'string' && x.trim() && x.length <= n && !x.includes('\0'), repetido = l => new Set(l.map(x => x.id)).size !== l.length;
  if (!d || typeof d.id !== 'string' || !/^[a-z0-9]{1,30}$/.test(d.id)) return 'id: solo minúsculas y números';
  if (!texto(d.nombre, 80)) return 'nombre';
  if (!Array.isArray(d.obras) || !d.obras.length || !Array.isArray(d.funciones) || !d.funciones.length) return 'obras y funciones';
  const o = d.obras.find(x => !corto(x?.id) || !texto(x.titulo, 200) || !texto(x.direccion, 200)); if (o !== undefined) return `obra ${o?.id}`;
  if (repetido(d.obras)) return 'obra repetida';
  const de = new Set(d.obras.map(x => x.id)), f = d.funciones.find(x => !corto(x?.id) || !de.has(x.obra) || !texto(x.sala, 100) || !Number.isInteger(x.duracion) || x.duracion < 1 || x.duracion > 1440
    || !/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d+)?)?(Z|-05:00)$/.test(x.inicio) || isNaN(new Date(x.inicio)) || isNaN(new Date(x.inicio.slice(0, 10))) || new Date(x.inicio.slice(0, 10)).toISOString().slice(0, 10) !== x.inicio.slice(0, 10)); if (f !== undefined) return `función ${f?.id}`;
  return repetido(d.funciones) ? 'función repetida' : null;
}

export async function crear({ db, llaves, ahora = () => new Date(), url = '', limites = LIMITES, recordatorios = false, enviar = null, recordar = null, pausa = 600 } = {}) {
  const q = async (s, p = []) => (await db.query(s, p)).rows;
  const uno = async (s, p) => (await q(s, p))[0];
  const { privada, publica, secreto } = llaves;
  const hash = t => crypto.createHmac('sha256', secreto).update(String(t)).digest('base64url');

  // El QR sirve para cualquier festival: solo lleva un código al azar firmado. Qué festival es lo dice quien escanea.
  async function qrDe(pase) {
    const { qr } = await uno('select qr from voto.pase where id=$1', [pase]), base = `OV2|k1|${qr}`;
    return `${base}|${b64(crypto.sign(null, Buffer.from(base), privada))}`;
  }
  async function leerQr(txt) {
    const p = String(txt ?? '').split('|');
    if (p.length !== 4 || p[0] !== 'OV2' || p[1] !== 'k1') return null;
    const ok = crypto.verify(null, Buffer.from(p.slice(0, 3).join('|')), publica, Buffer.from(p[3], 'base64url'));
    return ok ? (await uno('select id from voto.pase where qr=$1', [p[2]]))?.id ?? null : null;
  }
  const boleta = (pase, funcion) => `${pase}.${funcion}.${hash(`votar|${pase}|${funcion}`)}`;
  function leerBoleta(t) {
    const [pase, funcion, firma] = String(t ?? '').split('.');
    const buena = hash(`votar|${pase}|${funcion}`);
    return firma?.length === buena.length && crypto.timingSafeEqual(Buffer.from(firma), Buffer.from(buena)) ? { pase, funcion } : null;
  }
  const mandar = (correo, tipo, texto, x = {}) => q(
    `insert into voto.mensaje(correo,pase,funcion,tipo,texto,enlace,creado) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing`,
    [correo, x.pase ?? null, x.funcion ?? null, tipo, texto, x.enlace ?? null, ahora()]);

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
          v.puntaje,${EN_OTRA},e.estado entrada,t.nombre festival from voto.escaneo e join voto.funcion f on f.id=e.funcion join voto.obra o on o.id=f.obra join voto.festival t on t.id=o.festival
          left join voto.voto v on v.pase=e.pase and v.obra=f.obra
        -- La dudosa también se ve, y la que rechazó la coordinación: si no, la persona no sabría qué pasó.
        where e.pase=$1 and (e.estado in('ok','revisar') or (e.estado='no' and e.decidido)) and not f.cancelada order by f.inicio`, [pase]);
      // El nombre va arriba solo si todo es de un mismo festival; con varios, cada obra dice el suyo.
      const suyos = new Set(funciones.map(f => f.festival));
      return { correo: p.correo, qr: await qrDe(pase), festival: suyos.size === 1 ? [...suyos][0] : null,
        funciones: funciones.map(f => ({ ...f, estado: t < f.abre ? 'espera' : t < f.cierra ? 'abierta' : 'cerrada', boleta: boleta(pase, f.id) })) };
    },
    async verBoleta(t) {
      const b = leerBoleta(t); if (!b) return { error: 'enlace' };
      const x = await uno(`select p.correo,o.titulo,o.direccion,f.sala,f.inicio,f.cancelada,voto.abre(f.id) abre,voto.cierra_para(p.id,f.id) cierra,v.puntaje,${EN_OTRA},
          (select estado from voto.escaneo where pase=p.id and funcion=f.id) entrada
        from voto.pase p, voto.funcion f join voto.obra o on o.id=f.obra left join voto.voto v on v.obra=f.obra and v.pase=$1
        where p.id=$1 and f.id=$2`, [b.pase, b.funcion]);
      if (!x) return { error: 'enlace' };
      return { ...x, estado: x.cancelada ? 'cancelada' : ahora() < x.abre ? 'espera' : ahora() < x.cierra ? 'abierta' : 'cerrada' };
    },
    async votar(t, puntaje) {
      const b = leerBoleta(t); if (!b) return { error: 'enlace' };
      if (!Number.isInteger(puntaje)) return { error: 'puntaje' };
      return (await uno('select voto.votar($1,$2,$3,$4) r', [b.pase, b.funcion, puntaje, ahora()])).r;
    },

    async voluntario(token) { return uno('select id,nombre,activo from voto.voluntario where token_hash=$1', [hash(token ?? '')]); },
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
      return { festivales: await q(`select t.id,t.nombre,t.prueba,(select count(*)::int from voto.estado_funcion e where e.festival=t.id) funciones from voto.festival t order by t.nombre`) };
    },
    async crearFestival(d) {
      const mal = revisarFestival(d); if (mal) return { error: 'datos', detalle: mal };
      const clave = azar(24), r = (await uno('select voto.crear_festival($1::text::jsonb,$2,$3) r', [JSON.stringify(d), hash(`coord|${clave}`), ahora()])).r;
      return r.ok ? { clave } : r;
    },

    async invitar(fest, nombre, funciones) {
      const suyas = Array.isArray(funciones) ? [...new Set(funciones)] : [];
      if (!suyas.length || (await q('select id from voto.estado_funcion where festival=$1 and id=any($2::text[])', [fest, suyas])).length !== suyas.length) return { error: 'función' };
      const id = azar(6), token = azar(18);
      await q('insert into voto.voluntario(id,nombre,token_hash,festival) values($1,$2,$3,$4)', [id, nombre, hash(token), fest]);
      for (const f of suyas) await q('insert into voto.asignacion values($1,$2)', [id, f]);
      return { id, token };
    },
    async baja(fest, id) { return await uno('update voto.voluntario set activo=false where id=$1 and festival=$2 returning id', [id, fest]) ? { ok: true } : { error: 'voluntario' }; },
    async verLector(token) {
      const v = await api.voluntario(token); if (!v?.activo) return { error: 'invitación' };
      return { nombre: v.nombre, publica: publica.export({ format: 'der', type: 'spki' }).toString('base64'),
        hora: +ahora(), funciones: await q(`select f.id,o.titulo,f.sala,f.inicio from voto.asignacion a join voto.funcion f on f.id=a.funcion
          join voto.obra o on o.id=f.obra where a.voluntario=$1 and not f.cancelada order by f.inicio`, [v.id]) };
    },
    async subir(token, lista) {
      const v = await api.voluntario(token); if (!v) return { error: 'invitación' };
      if (lista.length > POR_LOTE) return { error: 'lista' };
      const t = ahora(), buenos = [], r = lista.map(() => ({ estado: 'no', motivo: 'código inválido' }));
      for (const [i, e] of lista.entries()) {
        const pase = await leerQr(e?.qr), h = new Date(e?.hora);
        if (pase && Math.abs(h - t) < ANIO && /^[\w-]{1,80}$/.test(e.funcion)) buenos.push({ i, pase, funcion: e.funcion, hora: h });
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
      const festival = await uno('select id,nombre,prueba from voto.festival where id=$1', [fest]);
      prueba &&= festival.prueba; controles &&= festival.prueba;
      return { ahora: +ahora(), prueba, controles, festival: { id: festival.id, nombre: festival.nombre }, cierre: (await uno('select voto.cierre_general($1) c', [fest])).c,
        funciones: await q(`select e.*,o.titulo,q.motivo,voto.abre(e.id) abre,voto.cierra(e.id) cierra from voto.estado_funcion e
          join voto.obra o on o.id=e.obra join voto.por_que_no_suma q on q.id=e.id where e.festival=$1 order by e.inicio`, [fest]),
        voluntarios: await q(`select v.id,v.nombre,v.activo,coalesce(json_agg(a.funcion) filter(where a.funcion is not null),'[]') funciones
          from voto.voluntario v left join voto.asignacion a on a.voluntario=v.id where v.festival=$1 group by v.id order by v.nombre`, [fest]),
        revisar: await q(`select e.pase,e.funcion,e.hora,e.motivo,v.nombre,o.titulo from voto.escaneo e join voto.voluntario v on v.id=e.voluntario
          join voto.funcion f on f.id=e.funcion join voto.obra o on o.id=f.obra where e.estado='revisar' and o.festival=$1 order by e.hora`, [fest]),
        // Función equivocada: qué escaneó cada quien. A dónde pasaría cada pase, solo de lo elegido: de todos a la vez, un festival grande tumbaba el panel.
        corregibles: await q(`select x.voluntario,x.de,x.total,f.id a,y.pases,y.horas,y.dudoso
          from (select voluntario,funcion de,count(*)::int total from voto.escaneo where estado in('ok','revisar') and voluntario in(select id from voto.voluntario where festival=$1) group by 1,2) x
          left join voto.estado_funcion f on x.voluntario=$2 and x.de=$3 and f.festival=$1 and f.id<>x.de and not f.cancelada left join lateral
            (select count(*)::int pases,json_agg(p.hora order by p.hora) horas,bool_or(p.aca) dudoso from voto.por_corregir(x.voluntario,x.de,f.id) p) y on f.id is not null
          where exists(select 1 from voto.estado_funcion g where g.festival=$1 and g.id<>x.de and not g.cancelada) order by f.inicio,x.de`, [fest, vol, de]),
        correccion: (await uno(`select c.id::int,c.pases,c.a,v.nombre from voto.correccion c join voto.voluntario v on v.id=c.voluntario
          where not c.deshecha and v.festival=$1 order by c.id desc limit 1`, [fest])) ?? null,
        // Los emails son de todos los festivales: solo se ven los inventados; todos, únicamente en el computador.
        mensajes: !prueba ? [] : await q(`select id::int,correo,tipo,texto,enlace,creado from voto.mensaje where correo not like '%@relleno.test'
          and ($1 or correo ~* '(@|\\.)(test|example|invalid|localhost)$' or correo ~* '[@.]example\\.(com|net|org)$') order by id desc limit 40`, [controles]) };
    },
    async conteo(fest, f, n) {
      if (!Number.isInteger(n) || n < 0 || n > 99999) return { error: 'número' };
      if (ahora() >= (await uno('select voto.cierre_general($1) c', [fest])).c) return { error: 'acta cerrada' };
      const r = await uno('update voto.funcion set conteo=$2 where id=$1 and voto.festival_de(id)=$3 returning id', [f, n, fest]);
      if (!r) return { error: 'función' };
      await q(`insert into voto.auditoria(hora,accion,detalle) values($1,'conteo',$2::text::jsonb)`, [ahora(), JSON.stringify({ funcion: f, conteo: n })]);
      return { ok: true };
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
