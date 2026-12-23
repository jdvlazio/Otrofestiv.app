// El festival visto por quien coordina: qué se abre, qué falta y quién cubre. Puro: recibe los datos y lo elegido, devuelve la cuenta.
import { fecha } from './tiempo.js';
import { porNombre } from './palabras.js';
import { abrePuerta, cierraPuerta } from './puerta.js';

const unicos = lista => [...new Set(lista)];

// El programa no se repite en cada respuesta: si solo cambiaron las cuentas, se ponen sobre lo que ya estaba.
export function juntar(antes, r) {
  if (r.error) return r;
  if (r.igual) return { ...antes, ahora: r.ahora };
  if (!r.cuentas) return r;
  const funciones = antes.funciones.map(f => {
    const [escaneos, por_revisar, conteo, motivo] = r.cuentas[f.id] ?? [0, 0, null, f.cancelada ? 'cancelada' : 'sin escaneos'];
    return { ...f, escaneos, por_revisar, conteo, motivo };
  });
  return { ...r, funciones };
}

// En qué va una función. Se cuenta donde se escaneó algún QR, y al cerrar la entrada: sin escaneos no hay votos, y pedir el número sería trabajo de más.
export const viva = f => !f.cancelada;
export const empezo = (f, ahora) => ahora >= +new Date(f.inicio);
export const paso = (f, ahora) => ahora > cierraPuerta(f);
export const viene = (f, ahora) => viva(f) && ahora < abrePuerta(f);
export const entrando = (f, ahora) => viva(f) && !paso(f, ahora) && ahora >= abrePuerta(f);
export const faltaContar = (f, ahora, cerrada) => viva(f) && paso(f, ahora) && f.escaneos > 0 && f.conteo == null && !cerrada;

// La invitación por email que nadie usó en 14 días: el servidor ya no la deja entrar.
export const vencida = v => v.ingreso === 'venció';
const enSusSalas = (v, f) => v.cubre.salas.includes(f.sala) && (!v.cubre.dias.length || v.cubre.dias.includes(fecha(f.inicio)));
// Lo decidido para una función manda sobre las salas, igual que en el servidor (voto.va).
export const cubre = (v, f) => v.cubre
  ? v.cambios?.[f.id] ?? enSusSalas(v, f)
  : !!v.funciones?.includes(f.id);

// Lo que se aparta de sus salas, sin las canceladas. Sumada es la que no le tocaría por sala.
const cambiadas = (v, j, si) => Object.keys(v.cambios ?? {}).filter(id => v.cambios[id] === si).map(j.deId).filter(f => f && viva(f));
export const sueltas = (v, j) => cambiadas(v, j, true);
export const sumadas = (v, j) => sueltas(v, j).filter(f => !enSusSalas(v, f));
export const quitadas = (v, j) => cambiadas(v, j, false).filter(f => enSusSalas(v, f));

// Quién está en una función, quién podría, y si a esa hora ya está en otra: una persona no puede cuidar dos puertas.
// Se cruzan las puertas, no las obras: al cerrar una entrada, esa persona ya puede ir a otra.
export const otraAEsaHora = (v, f, funciones) => funciones.find(x => x.id !== f.id && viva(x) && cubre(v, x) && abrePuerta(x) < cierraPuerta(f) && abrePuerta(f) < cierraPuerta(x));
export const equipoDe = (f, activos) => ({ estan: activos.filter(v => cubre(v, f)), pueden: activos.filter(v => !cubre(v, f)) });

// Lo que se elige al invitar o al cambiar salas. Sin programa no hay nada que elegir; con una sola sala, es esa.
// Lo que ya cubría y no está en la lista, porque ya pasó, se conserva. Todos los días se guarda como «todos»: si suman uno, también le toca.
export function eleccion(j, b, antes) {
  const { salasVivas, diasVivos } = j, de = (lista, vivos) => (lista ?? []).filter(x => !vivos.includes(x));
  const salas = salasVivas.length === 1 && !antes ? salasVivas : salasVivas.filter(x => b.salas[x]), dias = diasVivos.filter(x => !b.sinDia[x]), todos = dias.length === diasVivos.length;
  const cruza = j.porVenir.some(f => salas.includes(f.sala) && dias.includes(fecha(f.inicio)));
  return { cruza, faltaSala: salasVivas.length > 0 && !salas.length, faltaDia: diasVivos.length > 0 && !dias.length,
    salas: [...de(antes?.salas, salasVivas), ...salas], dias: todos ? [] : [...de(antes?.dias, diasVivos), ...dias] };
}

export function jornada(d, elegido) {
  const { ahora } = d, hoy = fecha(ahora), cerrada = !!d.cierre && ahora >= +new Date(d.cierre), dias = unicos(d.funciones.map(f => fecha(f.inicio))).sort();
  const salas = unicos(d.funciones.map(f => f.sala)).sort(porNombre), sala = salas.includes(elegido.sala) ? elegido.sala : '', modo = cerrada ? 'programa' : elegido.modo;
  const deEntrada = dias.find(x => x >= hoy) ?? dias.at(-1), esteDia = dias.includes(elegido.elDia) ? elegido.elDia : deEntrada;
  const falta = f => faltaContar(f, ahora, cerrada), pendientes = d.funciones.filter(falta);
  const lasDe = modo === 'contar' ? pendientes : d.funciones.filter(f => fecha(f.inicio) === esteDia), delDia = lasDe.filter(f => !sala || f.sala === sala);
  const porVenir = d.funciones.filter(f => viva(f) && !paso(f, ahora)), activos = d.voluntarios.filter(v => v.activo !== false);
  const solas = porVenir.filter(f => !activos.some(v => cubre(v, f)));
  return {
    ahora, hoy, cerrada, dias, salas, sala, modo, deEntrada, esteDia, falta, pendientes, lasDe, delDia, porVenir, activos, solas,
    salasVivas: salas.filter(x => porVenir.some(f => f.sala === x)), diasVivos: dias.filter(x => porVenir.some(f => fecha(f.inicio) === x)),
    salasSolas: salas.filter(x => solas.some(f => f.sala === x)), deId: id => d.funciones.find(x => x.id === id),
  };
}

// El día en orden de lo que hay que hacer: la gente que está entrando, contar, lo que viene y lo que ya pasó.
export function grupos({ ahora, delDia, falta }) {
  const terminada = f => viva(f) && !entrando(f, ahora) && !falta(f) && !viene(f, ahora);
  return { entrando: delDia.filter(f => entrando(f, ahora)), contar: delDia.filter(falta), proximas: delDia.filter(f => viene(f, ahora)),
    terminadas: delDia.filter(terminada), canceladas: delDia.filter(f => !viva(f)) };
}

// Lo que cambió de una función movida: solo la hora o la sala que era distinta.
export const cambioHora = f => f.antes && +new Date(f.antes.inicio) !== +new Date(f.inicio);
export const cambioDia = f => cambioHora(f) && fecha(f.antes.inicio) !== fecha(f.inicio);
export const cambioSala = f => f.antes && f.antes.sala !== f.sala;
