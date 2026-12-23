// Cómo se nombra una función o lo que cubre un voluntario, igual en todas las vistas.
import { alMedio, dia, diaCorto, hora, numero } from '../../dominio/tiempo.js';
import { mayus } from '../../dominio/palabras.js';
import { quitadas, sumadas } from '../../dominio/jornada.js';
import { funciones, T } from '../../textos/coordinador.js';
export const nombrar = f => `${f.titulo}, ${f.sala}, ${hora(f.inicio)}`;
export const cuandoDonde = f => `${mayus(dia(f.inicio))} · ${hora(f.inicio)} · ${f.sala}`;
export const diaEntero = x => mayus(dia(alMedio(x)));
export const diaChico = x => `${mayus(diaCorto(x))} ${numero(x)}`;
export function loQueCubre(v, j) {
  if (!v.cubre) return (v.funciones ?? []).map(id => j.deId(id)).filter(Boolean).map(nombrar).join(' · ');
  const mas = sumadas(v), menos = quitadas(v).length;
  if (!v.cubre.salas.length) return mas.length === 1 && j.deId(mas[0]) ? cuandoDonde(j.deId(mas[0])) : mas.length ? funciones(mas.length) : T.sinAsignar;
  const dias = v.cubre.dias.length ? v.cubre.dias.map(diaChico).join(', ') : j.dias.length > 1 && T.todosLosDias;
  return [v.cubre.salas.join(', '), dias, mas.length > 0 && T.funcionesMas(mas.length), menos > 0 && T.funcionesMenos(menos)].filter(Boolean).join(' · ');
}
