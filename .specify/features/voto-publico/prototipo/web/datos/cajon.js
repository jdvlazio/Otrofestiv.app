// Si el teléfono no deja guardar, queda en memoria mientras la página siga abierta; poner avisa con false.
const memoria = new Map();
export const cajon = {
  leer(k) { if (memoria.has(k)) return memoria.get(k); try { return localStorage.getItem(k); } catch { return null; } },
  poner(k, v) { try { localStorage.setItem(k, v); memoria.delete(k); return true; } catch { memoria.set(k, v); return false; } },
};
