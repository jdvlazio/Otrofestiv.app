// El voto en internet: solo datos (JSON), nunca páginas. Corre como función de Supabase; sin publicar.
// Entra a la base con el rol voto_servidor. Nunca usa SUPABASE_DB_URL ni las llaves que Supabase pone por defecto.
// No tiene reloj de prueba, relleno ni borrar todo: eso solo existe en el computador.
import crypto from 'node:crypto';
import postgres from 'npm:postgres@4.3.0';
import { crear } from '../nucleo.mjs';
import { conexion } from '../db-postgres.mjs';
import { publicas, coordinacion, generales, atender, igual, TOPE } from '../api.mjs';
import { robots, dePrueba } from '../robots.mjs';
import { correo, recordatorio } from '../correo.mjs';

const falta = (n: string) => { throw new Error(`Falta ${n}`); };
// En Supabase todo va en un solo secreto, VOTO_CONFIG: estos mismos nombres en JSON y base64. Así se pega una sola vez.
const caja = JSON.parse(atob(Deno.env.get('VOTO_CONFIG') || 'e30='));
const leerla = (n: string): string | undefined => caja[n] ?? Deno.env.get(n), secreto = (n: string) => leerla(n) || falta(n);
const direccion = new URL(secreto('VOTO_DB_URL')), origen = new URL(secreto('VOTO_ORIGEN')).origin, ca = leerla('VOTO_DB_CA');
if (!/^voto_servidor(\.|$)/.test(direccion.username)) throw new Error('VOTO_DB_URL tiene que entrar como voto_servidor');
const local = ['127.0.0.1', 'localhost'].includes(direccion.hostname);
// El pooler en modo transacción no admite sentencias preparadas.
const sql = postgres(direccion.href, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 8, ssl: local ? false : ca ? { ca } : 'require' });
const db = conexion(sql);

const claveCorreo = leerla('VOTO_RESEND_CLAVE');
if (!claveCorreo) console.error('Sin VOTO_RESEND_CLAVE: no sale ningún correo, el código queda en el coordinador');
const privada = crypto.createPrivateKey(secreto('VOTO_LLAVE').replaceAll('\\n', '\n'));
const api = await crear({ db, url: origen, llaves: { privada, publica: crypto.createPublicKey(privada), secreto: secreto('VOTO_SECRETO') },
  // Opcional, en JSON: cambia los topes de códigos sin tocar el programa.
  limites: JSON.parse(leerla('VOTO_LIMITES') || '{}'),
  // Otra dirección de envío solo se admite en este computador, para probar sin Resend.
  enviar: correo({ clave: claveCorreo, url: (local && leerla('VOTO_RESEND_URL')) || undefined }),
  // Apagados: cada recordatorio es otro correo del mismo cupo diario. Encenderlos pide también una tarea que llame a «avisar» cada tanto.
  recordar: recordatorio({ clave: claveCorreo, url: (local && leerla('VOTO_RESEND_URL')) || undefined }),
  recordatorios: leerla('VOTO_RECORDATORIOS') === '1' });
const claveRobots = leerla('VOTO_ROBOTS_SECRETA');
if (!claveRobots) console.error('Sin VOTO_ROBOTS_SECRETA: los códigos salen sin control antirobots');
else if (dePrueba(claveRobots) && !local) throw new Error('VOTO_ROBOTS_SECRETA es una clave de prueba');
const humano = robots({ clave: claveRobots, sitio: new URL(origen).hostname });
let avisoRed = false;
const claveAvisos = secreto('VOTO_CLAVE_AVISOS');
// La clave de siempre sigue abriendo solo el festival de prueba.
await api.heredarClave('prueba', Deno.env.get('VOTO_CLAVE_COORD') || leerla('VOTO_CLAVE_COORD'));
const responder = atender({
  // La llama una tarea programada, con su propia clave.
  rutas: { ...publicas(api, humano), avisar: async (b: { clave?: string }) => igual(b.clave, claveAvisos) ? { avisos: await api.avisar() } : { error: 'clave' } },
  coord: coordinacion(api, { prueba: leerla('VOTO_PRUEBA') === '1', controles: false, url: origen }), general: generales(api, { url: origen }), festivalDe: api.festivalDe,
  // Clave general, opcional: suma festivales y renueva sus claves; sin ella eso queda cerrado. Cada festival coordina con la suya, que está en la base (solo un resumen).
  clave: leerla('VOTO_CLAVE_GENERAL'),
});

const fijas = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' };
Deno.serve({ port: +(Deno.env.get('PORT') || 8000) }, async req => {
  const pide = req.headers.get('origin'), dar = (codigo: number, r: unknown) => new Response(JSON.stringify(r), { status: codigo, headers: pide === origen ? { ...fijas, 'access-control-allow-origin': origen } : fijas });
  // No reemplaza a las claves: solo evita que otra página use esta función desde el navegador de alguien.
  if (pide && pide !== origen) return dar(403, { error: 'origen' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': origen, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' } });
  if (req.method !== 'POST') return dar(405, { error: 'ruta' });
  try {
    let txt = ''; const leer = new TextDecoder();
    for await (const t of req.body ?? []) { txt += leer.decode(t, { stream: true }); if (txt.length > TOPE) return dar(413, { error: 'tamaño' }); }
    let b; try { b = JSON.parse(txt || '{}'); } catch { return dar(400, { error: 'datos' }); }
    // En Supabase la dirección llega con el nombre de la función adelante: /voto/pase.
    const partes = new URL(req.url).pathname.split('/').filter(Boolean); if (partes[0] === 'voto') partes.shift();
    // Solo el encabezado de Cloudflare, que está delante de Supabase: x-forwarded-for lo puede inventar el visitante.
    // Si falta, quedan el tope por correo y el total. Al desplegar, probar que uno inventado no llegue hasta acá.
    const ip = req.headers.get('cf-connecting-ip');
    if (!ip && partes[0] === 'codigo' && !avisoRed) { avisoRed = true; console.error('Sin cf-connecting-ip: el tope por red no funciona'); }
    return dar(200, await responder(partes[0], partes[1], b, ip));
  } catch (e) { console.error((e as Error).message); return dar(500, { error: 'servidor' }); }
});
