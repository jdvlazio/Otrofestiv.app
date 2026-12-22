// Las rutas del voto, iguales en el servidor del computador y en la función de internet.
import crypto from 'node:crypto';
import { normalizar } from './nucleo.mjs';

export const TOPE = 200000;
export const igual = (a, b) => { const h = x => crypto.createHash('sha256').update(String(x)).digest(); return crypto.timingSafeEqual(h(a), h(b)); };

// humano: la comprobación de robots.mjs, o null. Un email mal escrito no la gasta: cada prueba sirve una sola vez.
export const publicas = (api, humano) => ({
  codigo: async (b, ip) => humano && normalizar(b.correo) && !await humano(b.robots) ? { error: 'robot' } : api.pedirCodigo(b.correo, ip), entrar: b => api.entrar(b.correo, b.codigo),
  pase: async b => { const p = await api.deSesion(b.sesion); return p ? { ...await api.verPase(p), wallet: false, google: false } : { error: 'sesion' }; },
  salir: b => api.salir(b.sesion),
  boleta: b => api.verBoleta(b.boleta), votar: b => api.votar(b.boleta, b.puntaje),
  lector: b => api.verLector(b.token), escaneos: b => Array.isArray(b.lista) ? api.subir(b.token, b.lista) : { error: 'lista' },
});
// Cada ruta recibe el festival que abrió la clave (f), nunca uno que mande la página.
export const coordinacion = (api, { prueba, controles, url }) => ({
  ver: (b, f) => api.coordinador(f, { prueba, controles, vol: String(b.vol ?? ''), de: String(b.de ?? '') }), acta: (b, f) => api.acta(f),
  invitar: async (b, f) => { const v = await api.invitar(f, String(b.nombre || 'Voluntario').slice(0, 60), b.funciones); return v.error ? v : { enlace: `${url}/lector.html#${v.token}` }; },
  baja: (b, f) => api.baja(f, b.id),
  conteo: (b, f) => api.conteo(f, b.funcion, b.conteo), reasignar: (b, f) => api.reasignar(f, b.voluntario, b.de, b.a, b.desde, b.hasta), deshacer: (b, f) => api.deshacer(f, b.id),
  resolver: (b, f) => api.resolver(f, b.pase, b.funcion, b.acepta === true),
});
// Lo de Otrofestiv: sumar festivales y renovar sus claves. Quien la tiene puede entrar a cualquiera renovando su clave (deja afuera a la anterior y queda en el registro): solo la guarda Otrofestiv.
export const generales = (api, { url }) => {
  const enlace = r => r.clave ? { enlace: `${url}/coordinador.html#${r.clave}` } : r;
  return { ver: () => api.festivales(), crear: async b => enlace(await api.crearFestival(b.festival)), clave: async b => enlace(await api.nuevaClave(b.id)) };
};
// uno/dos: las dos partes de la dirección después de la base (p. ej. «coord/ver»). Sin clave configurada, lo general no abre.
export const atender = ({ rutas, coord, general, clave, festivalDe }) => async (uno, dos, b, ip) => {
  if (!b || typeof b !== 'object') return { error: 'ruta' };
  if (uno === 'coord') { const f = Object.hasOwn(coord, dos) && await festivalDe(b.clave); return f ? coord[dos](b, f) : { error: 'clave' }; }
  if (uno === 'general') return clave && igual(b.clave, clave) && Object.hasOwn(general, dos) ? general[dos](b) : { error: 'clave' };
  return Object.hasOwn(rutas, uno) ? rutas[uno](b, ip) : { error: 'ruta' };
};
