// Puestos y archivo del acta. Puro. Las cuentas de los votos las hace la base; acá solo se ordenan para mostrarlas.
import { dosDecimales, sinEmoji } from './palabras.js';
// Al mirar una sección, los puestos son los de esa sección.
export function puestos(obras, seccion) {
  const suyas = obras.filter(o => !seccion || sinEmoji(o.seccion) === seccion), con = suyas.filter(o => o.puesto);
  return { lista: con.map(o => ({ ...o, puesto: 1 + con.filter(x => x.puesto < o.puesto).length })), pocas: suyas.length - con.length };
}
export const filas = (titulos, lista) => [titulos, ...lista.map(o => [o.puesto, o.obra, o.direccion, sinEmoji(o.seccion), o.votos, dosDecimales(o.promedio), dosDecimales(o.ajustado)])];
// Para abrir en Excel. Un título que empieza como fórmula se guarda como texto.
const celda = x => { const t = String(x ?? ''); return `"${(/^[=+\-@\t]/.test(t) ? `'${t}` : t).replaceAll('"', '""')}"`; };
export const csv = lineas => `\ufeff${lineas.map(l => l.map(celda).join(';')).join('\r\n')}`;
