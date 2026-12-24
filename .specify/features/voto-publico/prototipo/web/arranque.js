// Si una pieza de la página no llega, no queda la pantalla vacía: se intenta una vez más y después se ofrece reintentar.
// Va aparte y sin módulos: tiene que andar justo cuando ellos fallan.
(() => {
  const vacia = () => { const a = document.getElementById('app'); return a && !a.childElementCount ? a : null; };
  const ofrecer = () => {
    const a = vacia(); if (!a) return;
    // La misma cabecera y el mismo aviso que arman vista/base.js: «vacio».
    const n = (tipo, clase, ...hijos) => { const x = document.createElement(tipo); x.className = clase; x.append(...hijos); return x; };
    const boton = n('button', 'empty-state-cta', 'Reintentar'); boton.onclick = () => location.reload();
    a.append(n('header', 'topbar', n('div', 'hdr', n('div', 'hdr-top', n('div', 'hdr-wordmark', 'Otro', n('span', '', 'festiv'))))),
      n('div', 'empty-state-hero', n('div', 'empty-state-title', navigator.onLine ? 'Algo salió mal' : 'Sin conexión'), boton));
  };
  const otraVez = () => { if (!vacia()) return; if (performance.getEntriesByType('navigation')[0]?.type === 'reload') ofrecer(); else location.reload(); };
  addEventListener('error', e => { if (e.target === window || e.target?.tagName === 'SCRIPT') otraVez(); }, true);
  setTimeout(ofrecer, 12e3);
})();
