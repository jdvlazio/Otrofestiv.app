// Si el teléfono no deja guardar, queda en memoria mientras la página siga abierta; poner avisa con false.
const memoria = new Map();
export const cajon = {
  leer(k) { if (memoria.has(k)) return memoria.get(k); try { return localStorage.getItem(k); } catch { return null; } },
  poner(k, v) { try { localStorage.setItem(k, v); memoria.delete(k); return true; } catch { memoria.set(k, v); return false; } },
  // Suelta todo lo que empiece así.
  olvidar(inicio) {
    const suyo = k => k.startsWith(inicio);
    for (const k of [...memoria.keys()].filter(suyo)) memoria.delete(k);
    try { Object.keys(localStorage).filter(suyo).forEach(k => localStorage.removeItem(k)); } catch { /* no deja guardar: no hay nada que soltar */ }
  },
};
