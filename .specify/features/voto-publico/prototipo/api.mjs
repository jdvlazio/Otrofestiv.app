// Las rutas del voto, iguales en el servidor del computador y en la función de internet.
import crypto from 'node:crypto';
import { normalizar } from './nucleo.mjs';
import { nombrePropio } from './web/dominio/palabras.js';

export const TOPE = 200000;
const huella = x => crypto.createHash('sha256').update(JSON.stringify(x)).digest('base64url').slice(0, 16);
export const igual = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

const puerta = b => b.sesion ? { sesion: b.sesion, festival: b.festival } : b.token;

// humano: la comprobación de robots.mjs, o null. Un email mal escrito no la gasta: cada prueba sirve una sola vez.
export const publicas = (api, humano) => ({
  codigo: async (b, ip) => humano && normalizar(b.correo) && !await humano(b.robots) ? { error: 'robot' } : api.pedirCodigo(b.correo, ip), entrar: b => api.entrar(b.correo, b.codigo, b.sesion, b.nueva),
  nuevo: (b, ip) => api.nuevo(ip),
  // «pase», «wallet» y «google» están en billetera.mjs.
  salir: b => api.salir(b.sesion), olvidar: b => api.olvidar(b.sesion),
  boleta: b => api.verBoleta(b.boleta, b.sesion), votar: b => api.votar(b.boleta, b.puntaje, b.sesion),
  // Quien escanea llega con su enlace o con su cuenta.
  lector: b => api.verLector(puerta(b), b.quedan), escaneos: b => Array.isArray(b.lista) ? api.subir(puerta(b), b.lista, b.quedan) : { error: 'lista' },
});
// El equipo: se cambia la sesión de Otrofestiv por una propia, y cada quien ve solo sus permisos.
export const cuentas = api => ({ entrar: b => api.entrarEquipo(b.token), roles: b => api.rolesDe(b.sesion), salir: b => api.salirEquipo(b.sesion), olvidar: b => api.olvidarPersona(b.sesion) });
// Cada ruta recibe el festival que abrió la clave o la cuenta (f), nunca uno que mande la página.
export const coordinacion = (api, { prueba, controles, url }) => ({
  // Se pregunta cada 10 segundos: si nada cambió, la respuesta es «igual»; si solo cambiaron las cuentas, el programa no se repite.
  ver: async (b, f) => {
    await api.ponerAlDia(f);
    const { ahora, ...d } = await api.coordinador(f, { prueba, controles, vol: String(b.vol ?? ''), de: String(b.de ?? '') }); d.publico = `${url}/`; const h = huella(d); if (b.huella === h) return { igual: true, ahora };
    const programa = huella(d.funciones.map(({ escaneos, por_revisar, motivo, confirmados, ...x }) => x)); if (b.programa !== programa) return { ahora, ...d, huella: h, programa };
    const { funciones, ...resto } = d;
    return { ahora, ...resto, huella: h, programa, cuentas: Object.fromEntries(funciones.filter(x => x.escaneos || x.por_revisar).map(x => [x.id, [x.escaneos, x.por_revisar, x.motivo, x.confirmados]])) };
  },
  afiches: (b, f) => api.afiches(f),
  renovar: async (b, f) => { const v = await api.renovar(f, b.id); return v.error ? v : { enlace: `${url}/lector.html#${v.token}` }; },
  acta: (b, f) => api.acta(f),
  // Con email, entra con su cuenta; sin email, con el enlace del QR.
  invitar: async (b, f) => { if (b.correo !== undefined) return api.invitarCorreo(f, nombrePropio(b.nombre || 'Colaborador').slice(0, 60), b.correo, b); const v = await api.invitar(f, nombrePropio(b.nombre || 'Colaborador').slice(0, 60), b.salas || b.funcion ? { salas: b.salas, dias: b.dias, funcion: b.funcion } : b.funciones); return v.error ? v : { enlace: `${url}/lector.html#${v.token}` }; },
  cubrir: (b, f) => api.cubrir(f, b.id, b),
  asignar: (b, f) => api.asignar(f, b.id, b.funcion, b.si),
  baja: (b, f) => api.baja(f, b.id),
  reasignar: (b, f) => api.reasignar(f, b.voluntario, b.de, b.a, b.desde, b.hasta), deshacer: (b, f) => api.deshacer(f, b.id),
  // Quién decidió: solo si entró con su cuenta.
  resolver: async (b, f) => api.resolver(f, b.pase, b.funcion, b.acepta === true, await api.quienEs(b.sesion, f)),
  todas: async (b, f) => api.aceptarTodas(f, String(b.funcion ?? ''), b.vistas, await api.quienEs(b.sesion, f)),
  sillas: (b, f) => api.ponerSillas(f, b.sala, b.sillas),
});
// Lo de Otrofestiv: sumar festivales y renovar sus claves. Quien la tiene puede entrar a cualquiera renovando su clave (deja afuera a la anterior y queda en el registro): solo la guarda Otrofestiv.
export const generales = (api, { url }) => {
  const enlace = ({ clave, ...r }) => clave ? { enlace: `${url}/coordinador.html#${clave}`, ...r } : r;
  return { ver: () => api.festivales(), crear: async b => enlace(await (b.vacio ? api.crearVacio(b.vacio) : b.almacen ? api.crearDelAlmacen(b.almacen, b.dias) : api.crearFestival(b.festival))),
    // Aceptar a mano un cambio de programa muy grande, que solo no entra.
    programa: b => api.ponerAlDia(String(b.id), { ya: true, forzar: b.forzar === true }), clave: async b => enlace(await api.nuevaClave(b.id)),
    sumar: b => api.sumarCoordinador(b.id, b.correo), muestra: () => api.crearMuestra(),
    // Quien coordinaba pudo tener también el enlace con clave: al quitarlo, ese enlace deja de abrir.
    quitar: async b => { const r = await api.quitarCoordinador(b.id, b.correo); if (r.ok) await api.nuevaClave(b.id); return r; } };
};
// uno/dos: las dos partes de la dirección después de la base (p. ej. «coord/ver»). Sin clave configurada, lo general no abre.
export const atender = ({ rutas, coord, general, clave, festivalDe, coordina = () => null, cuentas = {} }) => async (uno, dos, b, ip) => {
  if (!b || typeof b !== 'object') return { error: 'ruta' };
  if (uno === 'coord') { const f = Object.hasOwn(coord, dos) && await (b.sesion ? coordina(b.sesion, b.festival) : festivalDe(b.clave)); return f ? coord[dos](b, f) : { error: 'clave' }; }
  if (uno === 'equipo') return Object.hasOwn(cuentas, dos) ? cuentas[dos](b) : { error: 'ruta' };
  if (uno === 'general') return clave && igual(b.clave, clave) && Object.hasOwn(general, dos) ? general[dos](b) : { error: 'clave' };
  return Object.hasOwn(rutas, uno) ? rutas[uno](b, ip) : { error: 'ruta' };
};
