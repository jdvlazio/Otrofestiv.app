// El voto en internet: solo datos (JSON), nunca páginas. Corre como función de Supabase; sin publicar.
// Entra a la base con el rol voto_servidor. Nunca usa SUPABASE_DB_URL ni las llaves que Supabase pone por defecto.
// No tiene reloj de prueba, relleno ni borrar todo: eso solo existe en el computador.
import { Buffer } from 'node:buffer';
import crypto from 'node:crypto';
import postgres from 'npm:postgres@4.3.0';
import { crear } from '../nucleo.mjs';
import { conexion } from '../db-postgres.mjs';
import { publicas, coordinacion, generales, cuentas, atender, igual, TOPE } from '../api.mjs';
import { identidad } from '../identidad.mjs';
import { billetera, tarjetaApple, tarjetaGoogle, IMAGENES } from '../billetera.mjs';
import { robots, dePrueba } from '../robots.mjs';
import { correo, recordatorio, servicios } from '../correo.mjs';

const falta = (n: string) => { throw new Error(`Falta ${n}`); };
// En Supabase todo va en un solo secreto, VOTO_CONFIG: estos mismos nombres en JSON y base64. Así se pega una sola vez.
const caja = JSON.parse(atob(Deno.env.get('VOTO_CONFIG') || 'e30='));
const leerla = (n: string): string | undefined => caja[n] ?? Deno.env.get(n), secreto = (n: string) => leerla(n) || falta(n);
const direccion = new URL(secreto('VOTO_DB_URL')), origen = new URL(secreto('VOTO_ORIGEN')).origin, APP = leerla('VOTO_APP') ?? 'https://otrofestiv.app', ca = leerla('VOTO_DB_CA');
if (!/^voto_servidor(\.|$)/.test(direccion.username)) throw new Error('VOTO_DB_URL tiene que entrar como voto_servidor');
const local = ['127.0.0.1', 'localhost'].includes(direccion.hostname);
// El pooler en modo transacción no admite sentencias preparadas.
const sql = postgres(direccion.href, { prepare: false, max: 3, idle_timeout: 20, connect_timeout: 8, ssl: local ? false : ca ? { ca } : 'require' });
const db = conexion(sql);
// Quien coordina y quien escanea entran con su cuenta de Otrofestiv, que vive en otra base. La clave es la pública de la app: no lee nada.
const CUENTAS = { url: (local && leerla('VOTO_CUENTAS_URL')) || 'https://eytxrvbnwzxuedbmnnqr.supabase.co', clave: 'sb_publishable_-edEGNPRmpsRy7ThJMWtdw_bs6IVZSC' };
const origenes = new Set([origen, APP]);

const claveCorreo = leerla('VOTO_RESEND_CLAVE');
// Opcional, en JSON: varios servicios de correo en orden, cada uno con su tope del día. Sin esto, sale todo por Resend, como siempre.
// Si está mal escrito se dice solo eso: el error de JSON.parse muestra un pedazo del texto, y ahí va la clave.
const leerLista = (t: string) => { try { return JSON.parse(t); } catch { throw new Error('VOTO_CORREOS no es JSON'); } };
// La clave de cada uno puede ir aparte, en VOTO_BREVO_CLAVE, VOTO_RESEND_CLAVE…: así se pega sola, y esta lista queda sin ningún secreto.
const conClave = (s: { tipo: string; clave?: string }) => ({ ...s, clave: s.clave ?? leerla(`VOTO_${String(s.tipo).toUpperCase()}_CLAVE`) });
const lista = leerla('VOTO_CORREOS') ? servicios(leerLista(leerla('VOTO_CORREOS')!).map(conClave)) : undefined;
if (lista?.some((s: { url?: string }) => s.url && !local)) throw new Error('VOTO_CORREOS no admite otra dirección de envío');
if (!claveCorreo && !lista) console.error('Sin VOTO_RESEND_CLAVE: no sale ningún correo, el código queda en el coordinador');
// La clave de los QR va en su propio secreto, con copia (llave-qr.mjs). Si falta, no arranca: con otra, ningún QR entregado serviría.
const privada = crypto.createPrivateKey(atob(secreto('VOTO_LLAVE_QR').trim()));
const api = await crear({ db, url: origen, identidad: identidad(CUENTAS), llaves: { privada, publica: crypto.createPublicKey(privada), secreto: secreto('VOTO_SECRETO') },
  // Opcional, en JSON: cambia los topes de códigos sin tocar el programa.
  limites: JSON.parse(leerla('VOTO_LIMITES') || '{}'),
  // Otra dirección de envío solo se admite en este computador, para probar sin Resend.
  cupos: lista?.map((s: { via: string; dia: number }) => ({ via: s.via, dia: s.dia })) ?? null,
  enviar: correo({ lista, clave: claveCorreo, url: (local && leerla('VOTO_RESEND_URL')) || undefined }),
  // Apagados: cada recordatorio es otro correo del mismo cupo diario. Encenderlos pide también una tarea que llame a «avisar» cada tanto.
  recordar: recordatorio({ lista, clave: claveCorreo, url: (local && leerla('VOTO_RESEND_URL')) || undefined }),
  recordatorios: leerla('VOTO_RECORDATORIOS') === '1' });
const claveRobots = leerla('VOTO_ROBOTS_SECRETA');
if (!claveRobots) console.error('Sin VOTO_ROBOTS_SECRETA: los códigos salen sin control antirobots');
else if (dePrueba(claveRobots) && !local) throw new Error('VOTO_ROBOTS_SECRETA es una clave de prueba');
const humano = robots({ clave: claveRobots, sitio: new URL(origen).hostname });
let avisoRed = false;
const claveAvisos = secreto('VOTO_CLAVE_AVISOS');
// La clave de siempre sigue abriendo solo el festival de prueba.
// Si la base no contesta justo al arrancar, el resto atiende igual y se vuelve a intentar con el próximo pedido.
let heredada = false;
const heredar = async () => { if (heredada) return; heredada = true; try { await api.heredarClave('prueba', Deno.env.get('VOTO_CLAVE_COORD') || leerla('VOTO_CLAVE_COORD')); } catch (e) { heredada = false; console.error('Clave de prueba:', (e as Error).message); } };
await heredar();
// Las tarjetas de Apple y Google. Opcional: un secreto aparte, VOTO_WALLET, que arma empacar-wallet.mjs. Sin él, o si está mal, no salen los botones y lo demás sigue igual.
let llaveros: { apple?: Record<string, string>; google?: Record<string, string> } = {};
try { llaveros = JSON.parse(atob(Deno.env.get('VOTO_WALLET') || 'e30=')); } catch { console.error('VOTO_WALLET no se puede leer: sin tarjetas'); }
// Las imágenes están publicadas con las páginas; se piden una vez y quedan en memoria.
let fotos: Promise<Record<string, Uint8Array>> | null = null;
const traer = () => fotos ??= Promise.all(IMAGENES.map(async (n: string) => { const r = await fetch(`${origen}/wallet/${n}`, { signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(`Falta la imagen ${n}`); return [n, Buffer.from(await r.arrayBuffer())]; }))
  .then(x => Object.fromEntries(x)).catch(e => { fotos = null; throw e; });
const { apple, google } = llaveros, tarjetas = billetera({ api, secreto: secreto('VOTO_SECRETO'), base: leerla('VOTO_API') ?? `${Deno.env.get('SUPABASE_URL')}/functions/v1/voto`,
  apple: apple && (async (d: unknown) => tarjetaApple(apple, await traer())(d)), google: google && tarjetaGoogle(google, origen) });
const responder = atender({
  // La llama una tarea programada, con su propia clave.
  rutas: { ...publicas(api, humano), ...tarjetas.rutas, avisar: async (b: { clave?: string }) => igual(b.clave, claveAvisos) ? { avisos: await api.avisar() } : { error: 'clave' } },
  coord: coordinacion(api, { prueba: leerla('VOTO_PRUEBA') === '1', controles: false, url: origen }), general: generales(api, { url: origen }), festivalDe: api.festivalDe, coordina: api.coordina, cuentas: cuentas(api),
  // Clave general, opcional: suma festivales y renueva sus claves; sin ella eso queda cerrado. Cada festival coordina con la suya, que está en la base (solo un resumen).
  clave: leerla('VOTO_CLAVE_GENERAL'),
});

const fijas = { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', vary: 'Origin' };
Deno.serve({ port: +(Deno.env.get('PORT') || 8000) }, async req => {
  const pide = req.headers.get('origin'), dar = (codigo: number, r: unknown) => new Response(JSON.stringify(r), { status: codigo, headers: pide && origenes.has(pide) ? { ...fijas, 'access-control-allow-origin': pide } : fijas });
  // No reemplaza a las claves: solo evita que otra página use esta función desde el navegador de alguien.
  if (pide && !origenes.has(pide)) return dar(403, { error: 'origen' });
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-allow-origin': pide ?? origen, 'access-control-allow-methods': 'POST', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400', vary: 'Origin' } });
  // El iPhone abre la tarjeta como una dirección común, con un vale que vence en dos minutos.
  const lugar = new URL(req.url);
  if (req.method === 'GET' && lugar.pathname.endsWith('/pase.pkpass')) {
    try { const p = await tarjetas.archivo(lugar.searchParams.get('v'));
      return p ? new Response(p, { headers: { 'content-type': 'application/vnd.apple.pkpass', 'content-disposition': 'attachment; filename="otrofestiv.pkpass"', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } })
        : new Response('El enlace venció. Volvé a tu QR.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
    } catch (e) { console.error((e as Error).message); return new Response('No se pudo. Volvé a tu QR.', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } }); }
  }
  if (req.method !== 'POST') return dar(405, { error: 'ruta' });
  await heredar();
  try {
    let txt = ''; const leer = new TextDecoder();
    for await (const t of req.body ?? []) { txt += leer.decode(t, { stream: true }); if (txt.length > TOPE) return dar(413, { error: 'tamaño' }); }
    let b; try { b = JSON.parse(txt || '{}'); } catch { return dar(400, { error: 'datos' }); }
    // En Supabase la dirección llega con el nombre de la función adelante: /voto/pase.
    const partes = lugar.pathname.split('/').filter(Boolean); if (partes[0] === 'voto') partes.shift();
    // Solo el encabezado de Cloudflare, que está delante de Supabase: x-forwarded-for lo puede inventar el visitante.
    // Si falta, quedan el tope por correo y el total. Al desplegar, probar que uno inventado no llegue hasta acá.
    const ip = req.headers.get('cf-connecting-ip');
    if (!ip && partes[0] === 'codigo' && !avisoRed) { avisoRed = true; console.error('Sin cf-connecting-ip: el tope por red no funciona'); }
    return dar(200, await responder(partes[0], partes[1], b, ip));
  } catch (e) { console.error((e as Error).message); return dar(500, { error: 'servidor' }); }
});
