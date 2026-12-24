// Cuando sale una versión nueva, la página se pone al día sola: nadie tiene que cerrar y abrir.
// Con las páginas guardadas en el celular, las cambia sw.js; sin eso (la app de iPhone no lo permite), alcanza con volver a cargar.
const VERSION = ''; // la pone paginas.mjs
const guardado = navigator.serviceWorker, MINUTO = 60e3;
// Nunca mientras se escanea, se escribe o hay algo abierto encima.
const ocupada = () => !!document.querySelector('input,textarea,video,[role=dialog],[role=alertdialog],[role=listbox]');
let lista = false, toco = 0, recargando = false;

function ponerse(alVolver) {
  if (!lista || recargando || document.hidden || ocupada()) return;
  if (alVolver || !toco || Date.now() - toco > 5 * MINUTO) { recargando = true; location.reload(); }
}
// pregunta: cómo se averigua la versión publicada. La trae red.js, que es quien habla con el servidor.
export function alDiaConLaVersion(ruta, pregunta) {
  // La primera vez que se guarda no hay nada que cambiar.
  let habia = !!guardado?.controller; const registro = guardado?.register(ruta).catch(() => null);
  guardado?.addEventListener('controllerchange', () => { if (habia) { lista = true; ponerse(); } habia = true; });
  for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { toco = Date.now(); }, true);
  const mirar = async alVolver => {
    if (document.hidden) return; ponerse(alVolver); const v = await pregunta().catch(() => null);
    if (!VERSION || !v || v === VERSION) return;
    if (guardado?.controller) return (await registro)?.update().catch(() => {});
    lista = true; ponerse(alVolver);
  };
  mirar(); setInterval(mirar, 5 * MINUTO); document.addEventListener('visibilitychange', () => mirar(true));
}
