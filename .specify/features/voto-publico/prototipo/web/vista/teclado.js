// Escribir en el celular. El teclado tapa media pantalla y no achica la página: la hoja se acomoda a lo que queda a la vista,
// y la página de atrás no se mueve. Si algo se corre con el teclado abierto, el iPhone deja la barrita de escritura fuera de la caja.
const visto = globalThis.visualViewport; let abiertas = [], donde = 0;

function acomodar() {
  if (!visto) return;
  // Con la pantalla ampliada a dos dedos no se toca nada: la persona está mirando de cerca.
  const tapado = visto.scale < 1.05 && innerHeight - visto.height > 80;
  for (const n of abiertas) {
    Object.assign(n.style, tapado ? { top: `${visto.offsetTop}px`, bottom: 'auto', height: `${visto.height}px` } : { top: '', bottom: '', height: '' });
    n.classList.toggle('con-teclado', tapado);
  }
  const c = document.activeElement; if (c?.tagName === 'INPUT' && abiertas.some(n => n.contains(c))) { c.scrollIntoView({ block: 'nearest' }); renovar(c); }
}
// Volver a decir dónde va la barrita obliga al teléfono a dibujarla de nuevo en su lugar.
function renovar(c) { try { const { selectionStart: a, selectionEnd: b } = c; if (a != null) c.setSelectionRange(a, b); } catch { /* los campos de número no tienen barrita que mover */ } }
visto?.addEventListener('resize', acomodar); visto?.addEventListener('scroll', acomodar);

// La página de atrás queda quieta y vuelve a donde estaba.
export function abrirCapa(n) {
  if (abiertas.includes(n)) return; if (!abiertas.length) { donde = scrollY; Object.assign(document.body.style, { position: 'fixed', top: `${-donde}px`, left: '0', right: '0', overflow: 'hidden' }); }
  abiertas.push(n); acomodar();
}
export function cerrarCapa(n) {
  if (!abiertas.includes(n)) return; abiertas = abiertas.filter(x => x !== n); Object.assign(n.style, { top: '', bottom: '', height: '' }); n.classList.remove('con-teclado');
  if (!abiertas.length) { Object.assign(document.body.style, { position: '', top: '', left: '', right: '', overflow: '' }); scrollTo(0, donde); }
}
