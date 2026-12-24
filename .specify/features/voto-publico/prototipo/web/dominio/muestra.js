// El festival de muestra, el de los revisores de las tiendas: solo lee sus propios QR, y esos QR no sirven en ningún otro.
export const MUESTRA = 'muestra';
export const deAca = (pase, festival) => pase.startsWith(`${MUESTRA}-`) === (festival === MUESTRA);
// Sus funciones se repiten con otra hora: lo leído en la vuelta anterior se olvida, para poder probar de nuevo en el mismo teléfono.
export function olvidarVuelta(vistos, antes, funciones, festival) {
  if (festival === MUESTRA) for (const f of funciones) if (antes?.find(x => x.id === f.id)?.inicio !== f.inicio) delete vistos[f.id];
}
