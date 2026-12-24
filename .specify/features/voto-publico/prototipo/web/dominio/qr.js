// Cómo es un QR del público. Una sola definición para quien lo arma, la tarjeta de Wallet y quien lo lee: con dos, un día dejan de coincidir.
// Un QR entregado vive meses en la billetera de alguien y no se puede corregir: si este formato cambia, el anterior tiene que seguir leyéndose.
import { deAca } from './muestra.js';
export const armar = codigo => `OV2|k1|${codigo}`;
// Largo fijo: en un teléfono que no puede revisar la firma, un QR enorme trababa lo que faltaba subir.
export function leer(t) {
  const m = /^(OV2\|k1\|([\w-]{1,64}))\|([\w-]{86})$/.exec(typeof t === 'string' ? t : '');
  return m && { base: m[1], codigo: m[2], firma: m[3] };
}
export function para(t, festival) { const q = leer(t); return q && deAca(q.codigo, festival) ? q : null; }
