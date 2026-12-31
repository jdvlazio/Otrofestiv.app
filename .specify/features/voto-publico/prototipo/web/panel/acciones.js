// Lo que pasa al tocar. Valida, llama al servidor, avisa y pide dibujar de nuevo. No arma pantallas.
import { avisar, confirmar, quitarHoja, recordarFoco } from '../vista/capas.js';
import { el } from '../vista/base.js';
import { eleccion, sueltas } from '../dominio/jornada.js';
import { csv, filas } from '../dominio/acta.js';
import { PASOS } from '../dominio/correccion.js';
import { dicho, T } from '../textos/coordinador.js';
import { mayus, nombrePropio } from '../dominio/palabras.js';
import { E, limpio } from './estado.js';
import { llamar } from './traer.js';

// jornada(): la cuenta que está en pantalla. ver(): trae y dibuja. redibujar(): dibuja con lo que hay.
export function acciones({ jornada, ver, redibujar }) {
  const suelto = () => Date.now() >= E.quieto;
  // Antes de cambiarle el QR a alguien, o de retirarlo: lo que su teléfono todavía no subió.
  const sinSubirDe = v => v.sin_subir > 0 ? [`${T.sinSubir(v.sin_subir)}. ${T.sinSubirQue}`] : [];
  // No se pregunta mientras algo se está guardando: la respuesta se perdería.
  const preguntar = x => { if (!E.ocupado && suelto()) confirmar(x); };
  // Un toque por vez, y un respiro al terminar: lo que sube a ese lugar no recibe el segundo toque.
  async function hacer(ruta, datos, bien) {
    if (E.ocupado || !suelto()) return; E.ocupado = true;
    try {
      const r = await llamar(ruta, datos); if (r.error) return avisar(mayus(dicho(r.error)), true);
      const t = bien?.(r); if (t) avisar(t); E.acta = null; await ver(true);
    } finally { E.ocupado = false; E.quieto = Date.now() + 600; }
  }
  // Una hoja abierta desde otra vuelve a la de antes.
  const cerrar = () => { const antes = E.hoja?.de; E.hoja = antes ?? null; Object.assign(E.borrador, { vol: '', de: '', a: '', desde: '', hasta: '', sillas: '' }); if (antes) redibujar(); else quitarHoja(); };
  const abrir = hoja => { if (!suelto()) return; recordarFoco(); E.hoja = hoja; avisar(''); redibujar(); };
  const filtrar = campo => (valor, quedarse) => { E[campo] = valor; redibujar(); if (!quedarse) scrollTo(0, 0); };
  // Qué le falta a lo elegido, o nada. Sin programa se invita igual: las salas se eligen después.
  const falla = (j, e, v) => e.faltaSala && v && sueltas(v, j).length ? null : e.faltaSala ? T.faltaSala : e.faltaDia ? T.faltaDia : j.porVenir.length > 0 && !e.cruza && T.sinCruce;
  const porEmail = (nombre, correo, cubre) => hacer('invitar', { nombre, correo, ...cubre }, () => { E.hoja = { t: 'avisar', id: nombre, correo, de: E.hoja?.de };
    Object.assign(E.borrador, { quien: '', correo: '', salas: {}, sinDia: {} }); });
  // La invitación reemplaza a la hoja abierta: el QR se ve una sola vez.
  const mostrarQr = (nombre, enlace) => { E.hoja = { t: 'qr', id: nombre, enlace, de: E.hoja?.de }; };

  return {
    cerrar, abrir, redibujar, verSala: filtrar('sala'), verSeccion: filtrar('apartado'),
    irA(vista, x = {}) {
      E.donde = vista; if ('dia' in x) E.elDia = x.dia === jornada().deEntrada ? null : x.dia; if ('sala' in x) E.sala = x.sala;
      avisar(''); redibujar(); scrollTo(0, 0); ver(true);
    },
    anotar(campo, llave, valor) { if (llave == null) E.borrador[campo] = valor; else E.borrador[campo][llave] = valor; },

    verUnaPorUna(id) { E.unaPorUna[id] = true; redibujar(); },
    // Se aceptan las que se ven: lo que llegue mientras tanto queda por revisar.
    aceptarTodas: ({ id, titulo, cuantas, motivos, vistas }) => {
      const si = () => hacer('todas', { funcion: id, vistas }, r => T.aceptadas(r.entradas));
      preguntar({ titulo: T.aceptarN(cuantas), sujeto: titulo, textos: motivos, accion: T.aceptar, cancelar: T.cancelar, si });
    },
    ponerSillas(sala) {
      const x = E.borrador.sillas.trim(), n = x === '' ? null : Number(x); if (n !== null && !(Number.isInteger(n) && n > 0 && n <= 20000)) return avisar(T.faltaSillas, true);
      return hacer('sillas', { sala, sillas: n }, () => { E.borrador.sillas = ''; cerrar(); return n ? T.sillasPuestas(sala) : T.sillasQuitadas(sala); });
    },
    resolver: (r, acepta) => hacer('resolver', { pase: r.pase, funcion: r.funcion, acepta }, () => acepta ? T.aceptada : T.rechazada),
    // Rechazar no se deshace: se pregunta antes.
    rechazar(r, motivo) { preguntar({ titulo: T.rechazarUna, sujeto: r.titulo, textos: [motivo, T.rechazarQue], accion: T.rechazar, cancelar: T.cancelar, si: () => this.resolver(r, false) }); },

    abrirSillas(f) { E.borrador.sillas = String(f.sillas ?? ''); abrir({ t: 'sillas', id: f.sala, de: E.hoja }); },
    invitarASala(x) { E.borrador.salas = { [x]: true }; abrir({ t: 'invitar' }); },
    invitar() {
      // Desde una función se invita a esa; si no, se eligen salas y días.
      const j = jornada(), b = E.borrador, desde = E.hoja.funcion, nombre = nombrePropio(b.quien), correo = b.correo.trim(), e = eleccion(j, b);
      const mal = !nombre ? T.faltaNombre : j.activos.some(v => v.nombre.toLowerCase() === nombre.toLowerCase()) ? T.nombreRepetido : E.conCuenta && !/^\S+@\S+\.\S+$/.test(correo) ? T.faltaEmail : !desde && falla(j, e);
      if (mal) return avisar(mal, true);
      const cubre = desde ? { salas: [], dias: [], funcion: desde } : { salas: e.salas, dias: e.dias }; if (E.conCuenta) return porEmail(nombre, correo, cubre);
      return hacer('invitar', { nombre, ...cubre }, r => { mostrarQr(nombre, r.enlace); Object.assign(b, { quien: '', salas: {}, sinDia: {} }); });
    },
    invitarDeNuevo: v => porEmail(v.nombre, v.correo, v.cubre),
    elegirSalas(v) {
      const j = jornada(), { salas, dias } = v.cubre;
      E.borrador.salas = Object.fromEntries(salas.map(x => [x, true])); E.borrador.sinDia = dias.length ? Object.fromEntries(j.diasVivos.filter(x => !dias.includes(x)).map(x => [x, true])) : {};
      E.hoja = { t: 'salas', id: v.id, de: E.hoja }; redibujar();
    },
    asignar: (f, v, si) => hacer('asignar', { funcion: f.id, id: v.id, si }, () => si ? T.asignado(v.nombre) : T.quitado(v.nombre)),
    cubrir(v) {
      const j = jornada(), e = eleccion(j, E.borrador, v.cubre), mal = falla(j, e, v); if (mal) return avisar(mal, true);
      return hacer('cubrir', { id: v.id, salas: e.salas, dias: e.dias }, () => { Object.assign(E.borrador, { salas: {}, sinDia: {} }); cerrar(); return T.salasGuardadas(v.nombre); });
    },
    renovar: v => preguntar({ titulo: T.nuevoQr, sujeto: v.nombre, textos: [T.nuevoQrQue, ...sinSubirDe(v)], accion: T.crear, cancelar: T.cancelar, si: () => hacer('renovar', { id: v.id }, r => mostrarQr(v.nombre, r.enlace)) }),
    retirar: v => preguntar({ titulo: T.retirarVoluntario, sujeto: v.nombre, textos: [T.retirarQue, ...sinSubirDe(v)], accion: T.retirar, cancelar: T.cancelar,
      si: () => hacer('baja', { id: v.id }, () => { cerrar(); return T.yaRetirado(v.nombre); }) }),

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
