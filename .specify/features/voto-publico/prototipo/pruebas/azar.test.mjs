// Noches al azar: un modelo en JavaScript, escrito desde las reglas, predice cada respuesta y el acta; la base tiene que coincidir.
//   NOCHES=5000 corre más · SEMILLA=n repite una · DESDE=n empieza en otra.
// Si falla, achica la noche: quita acciones mientras siga fallando, y muestra solo las que quedan.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { llavesNuevas } from '../nucleo.mjs'; import { base } from './motor.mjs';

const MIN = 6e4, HORA = 60 * MIN, T0 = +new Date('2027-03-10T00:00:00-05:00'), { SEMILLA } = process.env, NOCHES = +(process.env.NOCHES ?? 200), DESDE = +(process.env.DESDE ?? 1);
const dado = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const hora = t => new Date(t - 5 * HORA).toISOString().slice(5, 23).replace('T', ' ');

// ---- El modelo. Personas, funciones y voluntarios son números; las horas, milisegundos.
const local = (t, tz) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(t).map(x => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second); };
function mediodiaSiguiente(t, tz) { const d = new Date(local(t, tz)), meta = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1, 12); let x = meta; for (let i = 0; i < 3; i++) x += meta - local(x, tz); return x; }
class Modelo {
  constructor(n) {
    Object.assign(this, structuredClone(n)); this.esc = new Map(); this.voto = new Map(); this.guardado = new Map(); this.corr = []; this.guardada = [false, false];
    for (const f of this.funciones) { f.cancelada = false; f.fest = this.obras[f.obra].fest; f.cierra = mediodiaSiguiente(f.inicio, this.fests[f.fest].tz); }
    for (const v of this.vols) v.activo = true;
  }
  entradas(f, estado) { return [...this.esc.values()].filter(e => e.f === f && e.estado === estado); }
  // 10 minutos antes del fin programado, y nunca antes de que cierre la entrada.
  abre(f) { const x = this.funciones[f]; return x.inicio + Math.max(x.dur - 10, 20) * MIN; }
  cierraPara(p, f) { return Math.max(this.funciones[f].cierra, this.esc.get(`${p}|${f}`)?.reabre ?? 0); }
  acta_desde(k) {
    const suyas = this.funciones.filter(f => f.fest === k), tope = Math.max(...suyas.filter(f => !f.cancelada).map(f => f.cierra)) + 360 * HORA, h = suyas.map(f => Math.min(f.cierra, tope) + 7 * HORA); if (suyas.every(f => f.cancelada)) return null; // aplazado entero: no hay cierre
    for (const e of this.esc.values()) if (this.funciones[e.f].fest === k && e.reabre) h.push(e.reabre);
    return h.length ? Math.max(...h) : null;
  }
  cerrada(k, t) { const c = this.acta_desde(k); return c !== null && t >= c; }
  enHora(h, f) { const i = this.funciones[f].inicio; return h >= i - 30 * MIN && h <= i + 20 * MIN; }
  escanear(t, v, p, f, h, demora) {
    const x = this.funciones[f], quien = this.vols[v], k = `${p}|${f}`, ya = this.esc.get(k), tope = x.inicio + (demora ? 60 : 20) * MIN;
    if (quien.fest !== x.fest) return { estado: 'no', motivo: 'desconocido' };
    if (t > x.cierra + 6 * HORA) return { estado: 'no', motivo: 'tarde' };
    const [estado, motivo] = this.pases[p].creado > tope ? ['no', 'pase creado después de la entrada'] : x.cancelada ? ['no', 'función cancelada']
      : !quien.activo ? [quien.funciones.includes(f) ? 'revisar' : 'fuera', 'voluntario dado de baja'] : !quien.funciones.includes(f) ? ['revisar', 'puerta no asignada'] : h < x.inicio - 30 * MIN || h > tope || h > t + 2 * MIN ? ['revisar', 'fuera de horario'] : ['ok', h > x.inicio + 20 * MIN ? 'empezó tarde' : null];
    // Retirado y en una función que nunca fue suya: se rechaza sin guardar nada.
    if (estado === 'fuera') return { estado: 'no', motivo };
    const nuevo = { p, f, v, hora: h, recibido: t, estado, motivo, reabre: Math.max(ya?.reabre ?? 0, estado !== 'no' && t > x.cierra - 6 * HORA ? x.cierra + 6 * HORA : 0) || null, dec: false };
    // Lo decidido y lo ya bueno no cambian; un escaneo bueno arregla uno dudoso, nunca al revés.
    if (ya && (ya.dec || ya.estado === 'ok' || estado !== 'ok')) {
      // «Tapado»: el escaneo bueno llega cuando una corrección ya había puesto ahí a la persona. Al deshacerla, esa entrada queda.
      if (estado === 'ok' && ya.estado === 'ok' && !ya.dec) ya.tapado ??= { ...nuevo, reabre: null };
      return { estado: 'repetido' };
    }
    // Una entrada bien escaneada es propia: deshacer correcciones no la borra.
    if (estado === 'ok') nuevo.tapado = { ...nuevo, reabre: null };
    this.esc.set(k, nuevo); return { estado, motivo };
  }
  votar(t, p, f, n) {
    const x = this.funciones[f], e = this.esc.get(`${p}|${f}`), k = `${p}|${x.obra}`, ya = this.voto.get(k), error = z => ({ error: z });
    if (n < 1 || n > 5) return error('puntaje');
    if (x.cancelada) return error('cancelada');
    if (t < this.abre(f)) return error('cerrado_aun');
    if (t >= this.cierraPara(p, f)) return error('cerrado');
    if (e?.estado === 'no') return error('sin_entrada');
    const entro = e?.estado === 'ok', duda = e?.estado === 'revisar';
    // Una corrección movió su entrada: con la pantalla de antes no vota la obra equivocada.
    if (!entro && !duda && this.corr.some(c => (c.de === f || c.a === f) && c.pases.some(q => q.p === p))) return error('corregida');
    if (ya && ya.f !== f) { if (this.esc.get(`${p}|${ya.f}`)?.estado === 'ok') return error('ya_voto_obra'); if (!entro && !duda) return error('sin_entrada'); }
    this.voto.set(k, { p, f, n, t }); return { ok: true, pendiente: !entro };
  }
  // Pases que se corrigen: se queda el que por la hora solo puede ser de la primera, salvo que ninguno sea de la hora de la segunda.
  mueve(v, de, a) {
    // Si alguien entró a esa función cuando ya había empezado tarde, su hora buena dura hasta una hora.
    const i = this.funciones[a].inicio, larga = [...this.esc.values()].some(e => e.f === a && e.estado === 'ok' && e.motivo === 'empezó tarde'), alla = h => this.enHora(h, a) || larga && h >= i && h <= i + 60 * MIN;
    const l = [...this.esc.values()].filter(e => e.v === v && e.f === de && e.estado !== 'no'), alguno = l.some(e => alla(e.hora)), aca = e => this.enHora(e.hora, de) || e.motivo === 'empezó tarde';
    return l.filter(e => !alguno || !(aca(e) && !alla(e.hora)));
  }
  reasignar(t, k, v, de, a, desde, hasta) {
    const F = this.funciones, x = F[de], y = F[a];
    if (de === a || x.fest !== k || y.fest !== k) return { error: 'función' };
    if (y.cancelada) return { error: 'cancelada' };
    if (this.cerrada(k, t)) return { error: 'acta cerrada' };
    const l = this.mueve(v, de, a).filter(e => (desde === null || e.hora >= desde) && (hasta === null || e.hora <= hasta)), misma = x.obra === y.obra, q = this.vols[v], c = { k, de, a, misma, t, pases: [], viva: true };
    if (!l.length) return { error: 'sin pases' };
    let anulados = 0, recuperados = 0;
    for (const e of l) {
      const { p } = e, ko = `${p}|${x.obra}`, kd = `${p}|${y.obra}`, voto = this.voto.get(ko)?.f === de ? this.voto.get(ko) : null, alla = this.esc.get(`${p}|${a}`);
      c.pases.push({ p, antes: { ...e }, alla: alla && { ...alla }, voto: voto && { ...voto } });
      if (voto && misma) voto.f = a;
      if (voto && !misma) { this.voto.delete(ko); this.guardado.set(ko, { p, n: voto.n, t: voto.t }); anulados++; }
      // La duda se va solo si era la hora o la puerta, y en la función correcta las dos están bien.
      const limpio = e.estado === 'revisar' && ['fuera de horario', 'puerta no asignada'].includes(e.motivo) && q.activo && q.funciones.includes(a) && this.enHora(e.hora, a) && e.hora <= e.recibido + 2 * MIN && this.pases[p].creado <= y.inicio + 20 * MIN;
      const bueno = limpio || e.estado === 'ok', reabre = Math.max(e.reabre ?? 0, misma ? 0 : t + 24 * HORA) || null;
      this.esc.delete(`${p}|${de}`);
      if (!alla) this.esc.set(`${p}|${a}`, { ...e, f: a, estado: bueno ? 'ok' : 'revisar', motivo: bueno ? 'reasignado' : e.motivo, reabre, tapado: undefined });
      else if (alla.estado !== 'no') { if (bueno) { alla.estado = 'ok'; alla.motivo = 'reasignado'; } alla.reabre = Math.max(alla.reabre ?? 0, reabre ?? 0) || null; }
      const g = this.guardado.get(kd);
      if (g && alla?.estado !== 'no') { this.guardado.delete(kd); if (!this.voto.has(kd)) { this.voto.set(kd, { p, f: a, n: g.n, t: g.t }); recuperados++; } }
    }
    this.corr.push(c); return { ok: true, escaneos: l.length, votos_anulados: anulados, votos_recuperados: recuperados };
  }
  ultima(k) { return this.corr.findLast(c => c.viva && c.k === k); }
  deshacer(t, k, c) {
    if (this.cerrada(k, t)) return { error: 'acta cerrada' };
    if (!c || c !== this.ultima(k)) return { error: 'ya cambió' };
    const cierra = this.funciones[c.de].cierra, od = this.funciones[c.de].obra, oa = this.funciones[c.a].obra;
    for (const { p, antes, alla, voto } of c.pases) {
      const ka = `${p}|${c.a}`, kd = `${p}|${c.de}`, ahi = this.esc.get(ka), suyo = alla ?? ahi?.tapado, v = this.voto.get(`${p}|${oa}`);
      if (v?.f === c.a && (c.misma ? !suyo || voto : !suyo)) { if (c.misma) v.f = c.de; else { this.voto.delete(`${p}|${oa}`); this.guardado.set(`${p}|${oa}`, { p, n: v.n, t: v.t }); } }
      if (voto && !c.misma) { if (!this.voto.has(`${p}|${od}`)) this.voto.set(`${p}|${od}`, { ...voto }); this.guardado.delete(`${p}|${od}`); }
      // Quien ya estaba en el destino se queda ahí como estaba, salvo lo que la coordinación decidió después.
      if (!alla) { if (ahi?.tapado) this.esc.set(ka, { ...ahi.tapado, tapado: ahi.tapado }); else this.esc.delete(ka); }
      else if (ahi && (alla.dec || !ahi.dec)) { if (ahi.tapado && alla.estado !== 'ok') this.esc.set(ka, { ...ahi.tapado, tapado: ahi.tapado, reabre: alla.reabre }); else Object.assign(ahi, { estado: alla.estado, motivo: alla.motivo, reabre: alla.reabre }); }
      const hasta = Math.max(cierra, antes.reabre ?? 0), reabre = !c.misma && c.t < hasta ? hasta + t - c.t : antes.reabre, otra = this.esc.get(kd);
      if (!otra) this.esc.set(kd, { ...antes, reabre });
      else if (otra.estado === 'revisar' && !otra.dec) Object.assign(otra, { estado: antes.estado, motivo: antes.motivo, reabre, dec: antes.dec });
    }
    c.viva = false; return { ok: true, escaneos: c.pases.length };
  }
  resolver(t, k, p, f, si) {
    const e = this.esc.get(`${p}|${f}`);
    if (this.funciones[f].fest !== k) return { error: 'no hay nada por revisar' };
    if (this.cerrada(k, t)) return { error: 'acta cerrada' };
    if (e?.estado !== 'revisar') return { error: 'no hay nada por revisar' };
    e.estado = si ? 'ok' : 'no'; e.dec = true;
    // El voto de esa obra que quedó en otra función sin entrada buena viene a esta.
    const v = this.voto.get(`${p}|${this.funciones[f].obra}`); if (si && v && v.f !== f && !this.funciones[f].cancelada && this.esc.get(`${p}|${v.f}`)?.estado !== 'ok') v.f = f;
    return { ok: true };
  }
  motivo(f) {
    const x = this.funciones[f], ok = this.entradas(f, 'ok').length, dudas = this.entradas(f, 'revisar').length;
    return x.cancelada ? 'cancelada' : ok ? null : dudas ? 'escaneos por revisar' : 'sin escaneos';
  }
  // Las cuentas van en fracciones exactas: ajustado = (suma + m·media)/(votos + m).
  acta(t, k) {
    if (!this.cerrada(k, t)) return { listo: false };
    const { m, minimo } = this.fests[k], c = this.obras.map((o, i) => ({ i, fest: o.fest, n: 0, s: 0 })).filter(o => o.fest === k);
    for (const v of this.voto.values()) { const o = c.find(o => o.i === this.funciones[v.f].obra); if (o && this.esc.get(`${v.p}|${v.f}`)?.estado === 'ok' && this.motivo(v.f) === null) { o.n++; o.s += v.n; } }
    const N = c.reduce((a, o) => a + o.n, 0), S = c.reduce((a, o) => a + o.s, 0), dos = (a, b) => Number((BigInt(a) * 200n + BigInt(b)) / (2n * BigInt(b))) / 100;
    for (const o of c) { o.vale = o.n >= minimo; o.a = o.s * N + m * S; o.b = N * (o.n + m); }
    const gana = (x, y) => x.a * y.b > y.a * x.b || x.a * y.b === y.a * x.b && x.n > y.n, vale = c.filter(o => o.vale);
    // Lo que hoy la base calcula con promedios ya redondeados: justo en medio centésimo puede bajar en vez de subir, y un empate exacto puede salir al revés.
    const obras = c.map(o => o.vale ? [o.i, o.n, dos(o.s, o.n), dos(o.a, o.b), 1 + vale.filter(z => gana(z, o)).length] : [o.i, null, null, null, null]);
    return { listo: true, m, minimo, obras: obras.sort((x, y) => (x[4] ?? 99) - (y[4] ?? 99) || x[0] - y[0]),
      funciones: this.funciones.flatMap((f, i) => f.fest === k ? [[i, this.entradas(i, 'ok').length, this.motivo(i)]] : []) };
  }
  foto() {
    const F = this.funciones, orden = l => l.map(x => JSON.stringify(x)).sort();
    return { entradas: orden([...this.esc.values()].map(e => [e.p, e.f, e.v, e.hora, e.recibido, e.estado, e.motivo, e.reabre, e.dec])), votos: orden([...this.voto.values()].map(v => [v.p, F[v.f].obra, v.f, v.n, v.t])),
      guardados: orden([...this.guardado].map(([k, g]) => [g.p, +k.split('|')[1], g.n, g.t])), abre: F.map((_, i) => this.abre(i)), acta: this.fests.map((_, k) => this.acta_desde(k)) };
  }
}

// ---- Una noche: el programa y las acciones, en orden de hora. Las acciones no dependen de lo que pasó antes, para poder quitarlas.
function noche(semilla) {
  const r = dado(semilla), ent = (a, b) => a + Math.floor(r() * (b - a + 1)), si = x => r() < x, de = l => l[ent(0, l.length - 1)];
  const fests = [0, 1].map(k => ({ tz: k ? de(['America/Bogota', 'Asia/Tokyo', 'America/New_York']) : 'America/Bogota', ...si(.3) ? { m: 10, minimo: 5 } : { m: de([1, 2, 3, 7, 10]), minimo: ent(1, 3) } }));
  const obras = [], funciones = [], vols = [], acc = [];
  for (const k of [0, 1]) {
    const o0 = obras.length, f0 = funciones.length, no = ent(k ? 1 : 2, 3), nf = k ? ent(1, 3) : ent(3, 5);
    for (let i = 0; i < no; i++) obras.push({ fest: k });
    for (let i = 0; i < nf; i++) funciones.push({ obra: ent(o0, obras.length - 1), inicio: T0 + de([15, 19, 19, 19, 19.25, 19.75, 21.5, 23.5, 24.25, 39, 43]) * HORA, dur: ent(1, 12) * 10 });
    for (let i = 0; i < (k ? 1 : ent(2, 3)); i++) { const s = funciones.map((_, j) => j).slice(f0).filter(() => si(.7)); vols.push({ fest: k, funciones: s.length ? s : [f0] }); }
  }
  const nF = funciones.length, borde = () => de([0, 0, 0, -1, 1]), modelo = new Modelo({ fests, obras, funciones, vols, pases: [] }).funciones;
  const pases = Array.from({ length: ent(4, 10) }, () => ({ creado: si(.8) ? T0 + 8 * HORA : de(funciones).inicio + (si(.4) ? 20 * MIN + borde() : ent(-60, 60) * MIN) })), P = () => ent(0, pases.length - 1);
  const pon = (t, k, x) => { if (x.p === undefined || pases[x.p].creado <= t) acc.push({ t: Math.round(t), k, ...x }); };
  const lotes = vols.map(() => []);
  const escaneo = (p, f) => {
    const x = modelo[f], suyos = vols.flatMap((v, i) => v.funciones.includes(f) ? [i] : []), v = suyos.length && si(.88) ? de(suyos) : si(.9) ? de(vols.flatMap((v, i) => v.fest === x.fest ? [i] : [])) : ent(0, vols.length - 1);
    const h = x.inicio + (si(.8) ? ent(-30, 20) * MIN : si(.5) ? de([-30, 20]) * MIN + borde() : ent(-90, 120) * MIN), e = { p, f, h: si(.04) ? h + 3 * HORA : h, ...h > x.inicio + 20 * MIN && si(.6) && { demora: true } };
    if (si(.25)) return void lotes[v].push(e);
    pon(si(.7) ? h + ent(0, 3) * MIN : si(.6) ? h - de([2 * MIN, 2 * MIN + 1]) : si(.5) ? x.cierra + 6 * HORA + borde() : h + ent(1, 20) * HORA, 'subir', { v, lista: [e] });
  };
  for (let p = 0; p < pases.length; p++) for (let f = 0; f < nF; f++) {
    const x = modelo[f], va = si(.6); if (va) escaneo(p, f); if (va && si(.15)) escaneo(p, f);
    for (let i = va ? de([0, 1, 1, 1, 2]) : +si(.1); i > 0; i--) pon(si(.75) ? x.inicio + (x.dur + 50 + ent(0, 300)) * MIN : si(.35) ? x.inicio + (x.dur + 30 + ent(0, 20)) * MIN + borde() : si(.5) ? x.cierra + borde() : x.cierra + ent(-60, 1600) * MIN, 'votar', { p, f, n: si(.03) ? de([0, 6]) : ent(1, 5) });
  }
  // Teléfonos sin conexión: todo junto y desordenado, al final o antes de cerrar.
  lotes.forEach((l, v) => { for (; l.length;) { const parte = l.splice(0, ent(1, 6)).sort(() => r() - .5), u = Math.max(...parte.map(e => modelo[e.f].inicio)); pon(u + de([.5, 3, 12, 18]) * HORA, 'subir', { v, lista: parte }); } });
  for (let i = ent(0, 4); i > 0; i--) {
    const v = ent(0, vols.length - 1), suyas = funciones.map((_, j) => j).filter(j => modelo[j].fest === vols[v].fest), a = si(.05) ? ent(0, nF - 1) : de(suyas), d = de(suyas), t = modelo[d].inicio + de([.4, 1, 3, 5, 15, 20, 26]) * HORA, tramo = si(.2);
    pon(t, 'reasignar', { v, de: d, a, desde: tramo ? modelo[d].inicio - ent(0, 20) * MIN : null, hasta: tramo ? modelo[d].inicio + ent(0, 20) * MIN : null });
    if (si(.3)) pon(t + ent(1, 90) * MIN, 'reasignar', { v, de: a, a: d, desde: null, hasta: null });
    if (si(.6)) pon(t + ent(1, 1500) * MIN, 'deshacer', { fest: modelo[d].fest, mal: si(.08) });
    // Gente que entra a la función de destino después de la corrección.
    if (si(.5)) for (let j = 0; j < 3; j++) { const p = P(); pon(t + ent(1, 60) * MIN, 'subir', { v: si(.5) ? v : ent(0, vols.length - 1), lista: [{ p, f: a, h: modelo[a].inicio + ent(-20, 20) * MIN }] }); if (si(.6)) pon(modelo[a].inicio + ent(180, 700) * MIN, 'votar', { p, f: a, n: ent(1, 5) }); }
  }
  if (si(.2)) { const f = ent(0, nF - 1); pon(funciones[f].inicio + ent(-120, 600) * MIN, 'cancelar', { f }); }
  if (si(.25)) { const v = ent(0, vols.length - 1); pon(T0 + ent(18 * 60, 30 * 60) * MIN, 'baja', { v }); }
  for (let i = ent(0, 5); i > 0; i--) pon(T0 + ent(19 * 60, 40 * 60) * MIN, 'resolver', { n: ent(0, 5), fest: ent(0, 1), si: si(.6), ajeno: si(.1) });
  for (let i = 0; i < 4; i++) pon(T0 + ent(17 * 60, 50 * 60) * MIN, 'mirar', {});
  // Antes de cada cierre, casi siempre, la coordinación decide lo que queda.
  for (const k of [0, 1]) if (si(.85)) { const c = Math.max(...modelo.filter(f => f.fest === k).map(f => f.cierra)) + 6.5 * HORA; for (let i = 0; i < 10; i++) pon(c + i, 'resolver', { n: 0, fest: k, si: si(.7), ajeno: false }); }
  // Después del acta, todo lo que alguien intente no la cambia.
  const tarde = Array.from({ length: 6 }, () => de([{ k: 'votar', p: P(), f: ent(0, nF - 1), n: 5 }, { k: 'deshacer', fest: ent(0, 1), mal: false }, { k: 'resolver', n: 0, fest: ent(0, 1), si: true, ajeno: false }, { k: 'reasignar', v: 0, de: 0, a: 1, desde: null, hasta: null }, { k: 'subir', v: ent(0, vols.length - 1), lista: [{ p: P(), f: ent(0, nF - 1), h: T0 + 19 * HORA }] }]));
  return { fests, obras, funciones, vols, pases, acciones: acc.map((a, i) => [a, i]).sort(([a, i], [b, j]) => a.t - b.t || i - j).map(([a]) => a), tarde };
}

// ---- Correr una noche contra la base. Cada una usa sus propios nombres, así comparten la base. Devuelve null o en qué difieren.
let api, reloj = T0, vueltas = 0; const cuenta = {};
async function correr(n) {
  if (vueltas++ % 40 === 0) { await api?.db.close?.(); api = await base({ llaves: llavesNuevas(), ahora: () => new Date(reloj) }); }
  const pre = `n${vueltas}`, P = i => `${pre}-p${i}`, F = i => `${pre}-f${i}`, O = i => `${pre}-o${i}`, K = i => `${pre}-${i}`, num = x => +x.slice(x.lastIndexOf('-') + 2), M = new Modelo(n), puertas = [], qrs = [];
  for (const [k, f] of n.fests.entries()) await api.q(`insert into voto.festival(id,nombre,tz,m,minimo) values($1,$1,$2,$3,$4)`, [K(k), f.tz, f.m, f.minimo]);
  for (const [i, o] of n.obras.entries()) await api.q('insert into voto.obra values($1,$2,$3,$4)', [O(i), `Obra ${i}`, 'D', K(o.fest)]);
  for (const [i, f] of n.funciones.entries()) await api.q('insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,$2,$3,$4,$5)', [F(i), O(f.obra), 'S', new Date(f.inicio), f.dur]);
  for (const [i, p] of n.pases.entries()) { await api.q('insert into voto.pase values($1,$2,$2,$3)', [P(i), `${P(i)}@x.co`, new Date(p.creado)]); qrs.push(await api.qrDe(P(i))); }
  for (const v of n.vols) puertas.push(await api.invitar(K(v.fest), 'V', v.funciones.map(F)));
  const V = id => puertas.findIndex(x => x.id === id), ids = n.pases.map((_, i) => P(i)), ms = c => `(extract(epoch from ${c})*1000)::float8`;
  const foto = async () => {
    const x = await api.uno(`select (select json_agg(json_build_array(pase,funcion,voluntario,${ms('hora')},${ms('recibido')},estado,motivo,${ms('reabre_hasta')},decidido)) from voto.escaneo where pase=any($1)) e,
      (select json_agg(json_build_array(pase,obra,funcion,puntaje,${ms('cambiado')})) from voto.voto where pase=any($1)) v, (select json_agg(json_build_array(pase,obra,puntaje,${ms('cambiado')})) from voto.voto_anulado where pase=any($1)) g,
      (select json_agg(${ms('voto.abre(f)')} order by i) from unnest($2::text[]) with ordinality u(f,i)) a, (select json_agg(${ms('voto.cierre_general(k)')} order by i) from unnest($3::text[]) with ordinality u(k,i)) c`, [ids, n.funciones.map((_, i) => F(i)), [K(0), K(1)]]);
    const orden = (l, f) => (l ?? []).map(y => JSON.stringify(f(y))).sort();
    return { entradas: orden(x.e, ([p, f, v, ...z]) => [num(p), num(f), V(v), ...z]), votos: orden(x.v, ([p, o, f, ...z]) => [num(p), num(o), num(f), ...z]), guardados: orden(x.g, ([p, o, ...z]) => [num(p), num(o), ...z]), abre: x.a, acta: x.c };
  };
  const acta = async k => { const a = await api.acta(K(k)); return !a.listo ? { listo: false } : { listo: true, m: a.m, minimo: a.minimo, obras: a.obras.map(o => [+o.obra.slice(5), o.votos, o.promedio, o.ajustado, o.puesto]), funciones: a.funciones.map(f => [num(f.funcion), f.escaneos, f.no_suma]).sort((x, y) => x[0] - y[0]) }; };
  const hacer = {
    subir: async a => [(await api.subir(puertas[a.v].token, a.lista.map(e => ({ qr: qrs[e.p], funcion: F(e.f), hora: e.h, demora: e.demora })))).resultados, a.lista.map(e => M.escanear(a.t, a.v, e.p, e.f, e.h, e.demora))],
    votar: async a => [await api.votar(api.boleta(P(a.p), F(a.f)), a.n), M.votar(a.t, a.p, a.f, a.n)],
    reasignar: async a => {
      const k = n.vols[a.v].fest, r = [await api.reasignar(K(k), puertas[a.v].id, F(a.de), F(a.a), a.desde, a.hasta), M.reasignar(a.t, k, a.v, a.de, a.a, a.desde, a.hasta)];
      if (r[1].ok) M.corr.at(-1).id = (await api.uno('select max(id)::int id from voto.correccion')).id; return r;
    },
    deshacer: async a => { const c = a.mal ? M.corr[0] : M.ultima(a.fest); return [await api.deshacer(K(a.fest), c?.id ?? 0), M.deshacer(a.t, a.fest, c)]; },
    resolver: async a => { const l = [...M.esc.values()].filter(e => e.estado === 'revisar' && (M.funciones[e.f].fest === a.fest) !== a.ajeno).sort((x, y) => x.p - y.p || x.f - y.f), e = l[a.n % (l.length || 1)] ?? { p: 0, f: 0 }; return [await api.resolver(K(a.fest), P(e.p), F(e.f), a.si), M.resolver(a.t, a.fest, e.p, e.f, a.si)]; },
    cancelar: async a => { await api.q('update voto.funcion set cancelada=true where id=$1', [F(a.f)]); M.funciones[a.f].cancelada = true; return [0, 0]; },
    baja: async a => { M.vols[a.v].activo = false; return [await api.baja(K(n.vols[a.v].fest), puertas[a.v].id), { ok: true }]; },
    // Lo que ven la coordinación y cada persona.
    mirar: async a => {
      const b = [], m = [];
      for (const k of [0, 1]) {
        if (M.cerrada(k, a.t) && M.funciones.every(f => f.fest !== k || a.t >= f.cierra + 7 * HORA) && [...M.voto.values()].some(v => M.funciones[v.f].fest === k)) M.guardada[k] = true;
        const c = await api.coordinador(K(k)), elegibles = new Map(c.corregibles.map(x => [`${x.voluntario}|${x.de}`, x])), movibles = [], suyas = M.funciones.map((_, i) => i).filter(i => M.funciones[i].fest === k), pares = [];
        for (let v = 0; v < n.vols.length; v++) for (const de of suyas) for (const z of suyas) if (de !== z && !M.funciones[z].cancelada && n.vols[v].fest === k) { const total = [...M.esc.values()].filter(e => e.v === v && e.f === de && e.estado !== 'no').length; if (total) pares.push([v, de, z, total, M.mueve(v, de, z).length]); }
        // Los destinos llegan solo para lo elegido.
        for (const x of elegibles.values()) movibles.push(...(await api.coordinador(K(k), { vol: x.voluntario, de: x.de })).corregibles.filter(y => y.a && y.voluntario === x.voluntario && y.de === x.de));
        b.push(c.funciones.map(f => [num(f.id), f.escaneos, f.por_revisar, f.motivo, +f.cierra]).sort((x, y) => x[0] - y[0]), c.revisar.length, movibles.map(x => [V(x.voluntario), num(x.de), num(x.a), x.total, x.pases]).sort((x, y) => x[0] - y[0] || x[1] - y[1] || x[2] - y[2]));
        m.push(suyas.map(i => [i, M.entradas(i, 'ok').length, M.entradas(i, 'revisar').length, M.motivo(i), M.funciones[i].cierra]), suyas.reduce((s, i) => s + (M.funciones[i].cancelada ? 0 : M.entradas(i, 'revisar').length), 0), pares);
      }
      for (let p = 0; p < n.pases.length; p++) {
        b.push((await api.verPase(P(p))).funciones.map(f => [num(f.id), f.estado, f.puntaje, f.en_otra, f.entrada]).sort((x, y) => x[0] - y[0]));
        m.push([...M.esc.values()].filter(e => e.p === p && (e.estado !== 'no' || (M.funciones[e.f].cancelada ? e.motivo === 'función cancelada' : e.dec))).sort((x, y) => x.f - y.f).map(({ f, estado: entrada }) => { const v = M.voto.get(`${p}|${M.funciones[f].obra}`); const buena = !!v && v.f !== f && M.esc.get(`${p}|${v.f}`)?.estado === 'ok'; return [f, M.funciones[f].cancelada ? 'cancelada' : a.t < M.abre(f) ? 'espera' : a.t < M.cierraPara(p, f) ? 'abierta' : 'cerrada', v && (v.f === f || buena) ? v.n : null, buena, entrada]; }));
      }
      return [b, m];
    },
  };
  const difiere = (donde, b, m) => { try { assert.deepEqual(b, m); return null; } catch (e) { return `${donde}\n(+ base, - modelo) ${e.message}`; } };
  const paso = async a => {
    reloj = a.t; const [b, m] = await hacer[a.k](a), l = [m].flat(); if (a.k !== 'mirar') for (const x of l) { const c = `${a.k}: ${x.error ?? x.motivo ?? x.estado ?? (x.pendiente ? 'pendiente' : 'ok')}`; cuenta[c] = (cuenta[c] ?? 0) + 1; }
    return difiere(`Respuesta a: ${contar(a)}`, b, m) ?? difiere(`Lo guardado después de: ${contar(a)}`, await foto(), M.foto());
  };
  const cierres = async () => {
    for (const k of [0, 1]) {
      const c = M.acta_desde(k); if (c === null) { reloj = T0 + 9e9; const d = difiere('Acta sin funciones', await acta(k), { listo: false }); if (d) return d; continue; }
      // Si alguien ya miró el panel después del cierre, el acta quedó guardada: atrasar el reloj no la abre de nuevo.
      for (reloj of [c - 1, c]) { const m = M.acta(M.guardada[k] ? c : reloj, k), d = difiere(`Acta del festival ${k}, ${hora(reloj)}`, await acta(k), m); if (d) return d;
        if (m.listo) for (const [x, y] of [['actas', 1], ['obras con puesto', m.obras.filter(o => o[4]).length], ['empates', m.obras.filter((o, i, l) => o[4] && l.some((z, j) => j !== i && z[4] === o[4])).length], ['funciones que no suman', m.funciones.filter(f => f[3]).length]]) cuenta[x] = (cuenta[x] ?? 0) + y; }
    }
    return null;
  };
  try {
    for (const a of n.acciones) { const d = await paso(a); if (d) return d; }
    let d = await cierres(); if (d) return d;
    const fin = Math.max(...[0, 1].map(k => M.acta_desde(k) ?? 0), ...M.funciones.map(f => f.cierra + 7 * HORA)), antes = []; reloj = fin; for (const k of [0, 1]) antes.push(await acta(k));
    for (const [i, a] of n.tarde.entries()) { d = await paso({ ...a, t: fin + i }); if (d) return `Después del acta. ${d}`; }
    reloj = fin + n.tarde.length; return difiere('El acta cambió después de cerrada', [await acta(0), await acta(1)], antes);
  } catch (e) { return `Error de la base: ${e.stack}`; }
}
const contar = ({ t, k, ...x }) => `${hora(t)} ${k} ${JSON.stringify(x, (c, v) => ['h', 'desde', 'hasta'].includes(c) && v ? hora(v) : v)}`;

// Quita de a mitades, cuartos… y al final de a una, mientras siga fallando. También dentro de los lotes.
async function achicar(n, falla) {
  const probar = async x => { const d = await correr(x); if (d) { n = x; falla = d; } return !!d; };
  await probar({ ...n, tarde: [] });
  for (let seguir = true; seguir;) {
    seguir = false;
    for (let c = Math.max(1, n.acciones.length >> 1); ; c >>= 1) { for (let i = n.acciones.length - c; i > -c; i -= c) if (await probar({ ...n, acciones: n.acciones.filter((_, j) => j < i || j >= i + c) })) seguir = true; if (c === 1) break; }
    for (let i = 0; i < n.acciones.length; i++) for (let j = (n.acciones[i].lista?.length ?? 0) - 1; j >= 0 && n.acciones[i].lista.length > 1; j--) if (await probar({ ...n, acciones: n.acciones.map((a, z) => z === i ? { ...a, lista: a.lista.filter((_, y) => y !== j) } : a) })) seguir = true;
  }
  return [n, falla];
}

test('noches al azar: el modelo y la base coinciden en cada paso y en el acta', { timeout: 36e5 }, async () => {
  for (const s of SEMILLA ? [+SEMILLA] : Array.from({ length: NOCHES }, (_, i) => DESDE + i)) {
    const n = noche(s), d = await correr(n); if (!d) continue;
    const [x, f] = await achicar(n, d);
    assert.fail([`SEMILLA=${s} (${n.acciones.length} acciones, quedan ${x.acciones.length})`, ...x.fests.map((f, i) => `festival ${i}: ${JSON.stringify(f)}`), ...x.funciones.map((f, i) => `función ${i}: obra ${f.obra} (festival ${x.obras[f.obra].fest}), ${hora(f.inicio)}, ${f.dur} min`),
      ...x.vols.map((v, i) => `voluntario ${i}: funciones ${v.funciones}`), `pases creados: ${x.pases.map((p, i) => `${i}: ${hora(p.creado)}`).join(', ')}`, 'Secuencia más corta:', ...x.acciones.map(a => `  ${contar(a)}`), ...x.tarde.map(a => `  (después del acta) ${contar({ t: 0, ...a })}`), f].join('\n'));
  }
  if (process.env.VER) console.log(cuenta);
});
// Empate exacto en el ajustado (5 votos que suman 5, 8 que suman 9, y otra obra con 3 que suman 10: las dos dan 4/3). Va primero la de más votos.
test('empate exacto: va primero la de más votos', async () => {
  api = null; vueltas = 0; // la base de la prueba anterior ya se cerró
  const notas = [[1, 1, 1, 1, 1], [2, 1, 1, 1, 1, 1, 1, 1], [4, 3, 3]], t = T0 + 19 * HORA, acciones = [];
  notas.forEach((l, f) => l.forEach((n, p) => acciones.push({ t, k: 'subir', v: 0, lista: [{ p, f, h: t }] }, { t: t + 3 * HORA, k: 'votar', p, f, n })));
  assert.equal(await correr({ fests: [{ tz: 'America/Bogota', m: 10, minimo: 5 }, { tz: 'America/Bogota', m: 10, minimo: 5 }], obras: notas.map(() => ({ fest: 0 })), funciones: notas.map((_, obra) => ({ obra, inicio: t, dur: 90 })),
    vols: [{ fest: 0, funciones: [0, 1, 2] }], pases: notas[1].map(() => ({ creado: T0 })), acciones: acciones.sort((a, b) => a.t - b.t), tarde: [] }), null);
});
