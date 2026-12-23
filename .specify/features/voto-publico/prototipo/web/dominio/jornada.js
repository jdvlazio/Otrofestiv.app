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

export const cubre = (v, f) => v.cubre
  ? v.cubre.salas.includes(f.sala) && (!v.cubre.dias.length || v.cubre.dias.includes(fecha(f.inicio)))
  : !!v.funciones?.includes(f.id);

export function jornada(d, elegido) {
  const { ahora } = d, hoy = fecha(ahora), cerrada = ahora >= +new Date(d.cierre), dias = unicos(d.funciones.map(f => fecha(f.inicio))).sort();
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
