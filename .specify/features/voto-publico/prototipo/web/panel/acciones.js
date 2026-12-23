// Lo que pasa al tocar. Valida, llama al servidor, avisa y pide dibujar de nuevo. No arma pantallas.
import { avisar, confirmar, quitarHoja, recordarFoco } from '../vista/capas.js';
import { el } from '../vista/base.js';
import { fecha } from '../dominio/tiempo.js';
import { csv, filas } from '../dominio/acta.js';
import { PASOS } from '../dominio/correccion.js';
import { dicho, T } from '../textos/coordinador.js';
import { mayus } from '../dominio/palabras.js';
import { E, limpio } from './estado.js';
import { llamar } from './traer.js';

// jornada(): la cuenta que está en pantalla. ver(): trae y dibuja. redibujar(): dibuja con lo que hay.
export function acciones({ jornada, ver, redibujar }) {
  const suelto = () => Date.now() >= E.quieto;
  // Un toque por vez, y un respiro al terminar: lo que sube a ese lugar no recibe el segundo toque.
  async function hacer(ruta, datos, bien) {
    if (E.ocupado || !suelto()) return; E.ocupado = true;
    try {
      const r = await llamar(ruta, datos); if (r.error) return avisar(mayus(dicho(r.error)), true);
      const t = bien?.(r); if (t) avisar(t); E.acta = null; await ver(true);
    } finally { E.ocupado = false; E.quieto = Date.now() + 600; }
  }
  const cerrar = () => { E.hoja = null; Object.assign(E.borrador, { vol: '', de: '', a: '', desde: '', hasta: '' }); quitarHoja(); };
  const abrir = hoja => { if (!suelto()) return; recordarFoco(); E.hoja = hoja; avisar(''); redibujar(); };
  const filtrar = campo => (valor, quedarse) => { E[campo] = valor; redibujar(); if (!quedarse) scrollTo(0, 0); };
  // La invitación reemplaza a la hoja abierta: el QR se ve una sola vez.
  const mostrarQr = (nombre, enlace) => { E.hoja = { t: 'qr', id: nombre, enlace }; };

  return {
    cerrar, abrir, redibujar, verSala: filtrar('sala'), verSeccion: filtrar('apartado'),
    irA(vista, x = {}) {
      E.donde = vista; if ('modo' in x) E.modo = x.modo; if ('dia' in x) E.elDia = x.dia === jornada().deEntrada ? null : x.dia; if ('sala' in x) E.sala = x.sala;
      avisar(''); redibujar(); scrollTo(0, 0); ver(true);
    },
    anotar(campo, llave, valor) { if (llave == null) E.borrador[campo] = valor; else E.borrador[campo][llave] = valor; },

    contar(f, escrito) {
      const n = Number(escrito); if (escrito === '' || !Number.isInteger(n) || n < 0 || n > 99999) return avisar(T.faltaNumero, true);
      return hacer('conteo', { funcion: f.id, conteo: n }, () => { delete E.borrador.conteo[f.id]; cerrar(); return T.guardado(n, f.titulo); });
    },
    resolver: (r, acepta) => hacer('resolver', { pase: r.pase, funcion: r.funcion, acepta }, () => acepta ? T.aceptada : T.rechazada),

    invitarASala(x) { E.borrador.salas = { [x]: true }; abrir({ t: 'invitar' }); },
    invitar() {
      const j = jornada(), b = E.borrador, nombre = b.quien.trim(), salas = j.salasVivas.length === 1 ? j.salasVivas : j.salasVivas.filter(x => b.salas[x]), dias = j.diasVivos.filter(x => !b.sinDia[x]);
      const mal = !nombre ? T.faltaNombre : j.activos.some(v => v.nombre.toLowerCase() === nombre.toLowerCase()) ? T.nombreRepetido : !salas.length ? T.faltaSala : !dias.length ? T.faltaDia
        : !j.porVenir.some(f => salas.includes(f.sala) && dias.includes(fecha(f.inicio))) && T.sinCruce;
      if (mal) return avisar(mal, true);
      return hacer('invitar', { nombre, salas, dias: dias.length === j.diasVivos.length ? [] : dias }, r => { mostrarQr(nombre, r.enlace); Object.assign(b, { quien: '', salas: {}, sinDia: {} }); });
    },
    renovar: v => confirmar({ titulo: T.nuevoQr, sujeto: v.nombre, textos: [T.nuevoQrQue], accion: T.crear, cancelar: T.cancelar, si: () => hacer('renovar', { id: v.id }, r => mostrarQr(v.nombre, r.enlace)) }),
    retirar: v => confirmar({ titulo: T.retirarVoluntario, sujeto: v.nombre, textos: [T.retirarQue], accion: T.retirar, cancelar: T.cancelar, si: () => hacer('baja', { id: v.id }, () => { cerrar(); return T.yaRetirado(v.nombre); }) }),

    responder(campo, valor) { if (!suelto()) return; E.quieto = Date.now() + 350; E.borrador[campo] = valor; ver(true); },
    volverA(campo) { for (const x of PASOS.slice(PASOS.indexOf(campo) - 1)) E.borrador[x] = ''; ver(true); },
    corregir: (datos, a) => hacer('reasignar', datos, r => { cerrar(); return T.corregido(r.escaneos, a.titulo); }),
    deshacer: id => hacer('deshacer', { id }, () => T.deshecha),

    async guardarActa(lista) {
      const a = new File([csv(filas(T.columnas, lista))], `${T.archivoActa(E.ult.festival.nombre, E.apartado)}.csv`, { type: 'text/csv' });
      if (/iPhone|iPad|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [a] })) return navigator.share({ files: [a] }).catch(() => {});
      const u = URL.createObjectURL(a); el('a', { href: u, download: a.name }).click(); setTimeout(() => URL.revokeObjectURL(u), 10e3);
    },

    // Solo para la prueba
    mover: hora => hacer('reloj', { hora }), rellenar: funcion => hacer('relleno', { funcion }, () => T.listo),
    borrarTodo() {
      const t = Date.now() - E.armado; if (t < 600) return; if (t > 4000) { E.armado = Date.now(); return redibujar(); }
      E.armado = 0; E.borrador = limpio(); redibujar(); return hacer('reiniciar', {}, () => T.borrado);
    },
  };
}
