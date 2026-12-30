// ── src/view/mesa-perezosa.js — los afiches de la mesa de luz, a medida que se ven
//
// Un <img> tiene loading="lazy"; el <image> de un SVG no. Cada mesa pedía todos
// sus afiches al dibujarse, estuviera o no en pantalla: abrir BOGOSHORTS eran
// 384 pedidos y más de 40 MB, y los afiches de la ficha recién abierta quedaban
// al final de esa cola, ~30 s sin aparecer (medido en producción, 30 dic 2026).
//
// makeMesaDeLuzSVG (components.js) escribe la dirección en `data-href`; acá se
// pasa a `href` cuando la mesa está por entrar a la pantalla. Una mesa oculta
// (display:none) no interseca: no pide nada hasta que se muestra.
//
// El afiche que YA se pidió sale con `href` de entrada: redibujar la lista (al
// tocar un corazón) o abrir la ficha desde la grilla no debe parpadear.
const _pedidos = new Set();
// Unos tres renglones de aviso: al desplazarse, el afiche ya viene. `scrollMargin`
// es lo mismo para las listas que se desplazan por dentro (donde no existe, se ignora).
const AVISO = '300px';

// El atributo para el <image>; `src` ya viene escapado por quien dibuja.
export const hrefMesa = (src, escapado) => `${_pedidos.has(src) || src.startsWith('data:') ? 'href' : 'data-href'}="${escapado}"`;

function _pedir(svg) {
  svg.querySelectorAll('image[data-href]').forEach(im => {
    const src = im.dataset.href;
    _pedidos.add(src);
    im.setAttribute('href', src);
    delete im.dataset.href;
  });
}

export function instalarMesas() {
  const io = typeof IntersectionObserver === 'function' && new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.unobserve(e.target);
    _pedir(e.target);
  }), { rootMargin: AVISO, scrollMargin: AVISO });
  const mirar = nodo => new Set([...nodo.querySelectorAll('image[data-href]')].map(im => im.ownerSVGElement))
    .forEach(svg => { if (io) io.observe(svg); else _pedir(svg); });
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) mirar(n); })))
    .observe(document.documentElement, { childList: true, subtree: true });
  mirar(document);
}
