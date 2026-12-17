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
export const coordinacion = (api, { prueba, controles, url }) => ({
  ver: () => api.coordinador({ prueba, controles }), acta: () => api.acta(),
  invitar: async b => { const v = await api.invitar(String(b.nombre || 'Voluntario').slice(0, 60), b.funciones); return { enlace: `${url}/lector.html#${v.token}` }; },
  baja: async b => { await api.q('update voto.voluntario set activo=false where id=$1', [b.id]); return { ok: true }; },
  conteo: b => api.conteo(b.funcion, b.conteo), reasignar: b => api.reasignar(b.voluntario, b.de, b.a, b.desde, b.hasta), deshacer: b => api.deshacer(b.id),
  resolver: b => api.resolver(b.pase, b.funcion, b.acepta === true),
});
// uno/dos: las dos partes de la dirección después de la base (p. ej. «coord/ver»). Sin clave configurada, la coordinación no abre.
export const atender = ({ rutas, coord, clave }) => async (uno, dos, b, ip) => {
  if (!b || typeof b !== 'object') return { error: 'ruta' };
  if (uno === 'coord') return clave && igual(b.clave, clave) && Object.hasOwn(coord, dos) ? coord[dos](b) : { error: 'clave' };
  return Object.hasOwn(rutas, uno) ? rutas[uno](b, ip) : { error: 'ruta' };
};
