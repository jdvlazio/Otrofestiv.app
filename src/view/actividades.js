// Qué color lleva cada actividad (Juan, 30 dic 2026). Un solo dueño: de acá salen la
// tapa, la boleta del calendario (clase ev-*) y la imagen de «Compartir». El ámbar
// queda para las obras —una reproyección de premiadas ('awards') lo es—; el verde es
// solo «en curso» y el rojo solo lo grave. Mismos hex que --charla/--taller/--encuentro.
export const FAMILIA={obra:'#F59E0B', charla:'#A45BC6', taller:'#53B8B0', encuentro:'#C1C4C9'};
export const PAPEL={obra:'#271500', prio:'#422701', charla:'#260B31', taller:'#012525', encuentro:'#18191C'};
const _CHARLA=new Set(['ponencia','charla','conversatorio','debate','foro','dialogo','convite','lanzamiento de libro']);
const _TALLER=new Set(['taller','seminario','masterclass']);
// Sin tipo, o con el genérico «evento», decide lo que el festival escribió: título y sección.
export function familiaActividad(k,titulo='',seccion=''){
  if(k==='awards') return 'obra';
  if(_CHARLA.has(k)) return 'charla';
  if(_TALLER.has(k)) return 'taller';
  if(k&&k!=='evento') return 'encuentro';
  if(/^(taller|laboratorio|master ?class|clase maestra)/i.test(titulo)||/talleres/i.test(seccion)) return 'taller';
  if(/charla|conversator|\bpanel\b|conferencia|entrevista|in conversation|making waves with/i.test(titulo)||/conversator|\btalks\b|podcasts|in conversation/i.test(seccion)) return 'charla';
  return !k&&/\bTV\b/.test(seccion)?'obra':'encuentro';
}
// Clase de la boleta en el calendario. Una obra no lleva: su papel es el de base.
export const CLASE_BOLETA={obra:'', charla:' ev-charla', taller:' ev-taller', encuentro:' ev-encuentro'};
