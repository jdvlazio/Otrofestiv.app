// Aplica la propuesta SOBRE la app real ya abierta (solo en esa página). Usa tokens y piezas de la app.
export const aplicar = p => p.evaluate(() => {
  const st = document.createElement('style'); st.textContent = `
  /* misma píldora que el selector del festival: en la barra, píldora = se toca */
  .hdr-votar{position:relative;display:flex;align-items:center;gap:5px;flex-shrink:0;margin:0 var(--sp-2);padding:3px 10px 3px var(--sp-2);background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.10);border-radius:var(--r-pill);font:var(--w-bold) var(--t-caption)/15px var(--font);color:var(--white);cursor:pointer}
  .hdr-votar::after{content:'';position:absolute;inset:-14px -5px -9px}
  .hdr-votar svg{width:13px;height:13px}
  .hdr-fest-selector{padding-right:0}
  .ctx-header.compacta{padding:var(--sp-2) var(--sp-4);margin-bottom:var(--sp-2)}
  .compacta .ctx-aviso{margin-bottom:0;white-space:nowrap}
  .compacta .ctx-aviso>svg:first-child{display:none}
  .compacta .ctx-next-row{margin-top:var(--sp-2)}
  /* con ajuste de hora, la línea de estado tiene sus 44 px propios y no tapa el título */
  .compacta.con-ajuste{padding-top:0}
  .compacta.con-ajuste .ctx-aviso{height:44px}
  .compacta.con-ajuste .ctx-next-row{margin-top:0}
  .compacta .resta{color:var(--white)}
  .compacta .tarde{margin-left:auto;height:44px;min-width:44px;display:flex;align-items:center;justify-content:flex-end;gap:var(--sp-1);background:none;border:0;padding:0;font:var(--w-semi) var(--t-sm)/1 var(--font);color:var(--white-60)}
  .compacta .tarde.on{color:var(--amber)}
  .compacta.abierta .tarde span{display:none}
  .compacta.abierta .tarde svg{transform:rotate(180deg)}
  .compacta .delay-warn{margin-top:var(--sp-2)}
  .compacta.abierta .tarde span{display:none}
  .compacta.abierta .tarde svg{transform:rotate(180deg)}
  .compacta:not(.abierta) :is(.ctx-live,.delay-ask){display:none}`;
  document.head.append(st);
  const ic = d => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const qr = '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3M21 21v.01M12 7v3a2 2 0 0 1-2 2H7M3 12h.01M12 3h.01M12 16v.01M16 12h1M21 12v.01M12 21v-1"/>';
  document.querySelector('.hdr-votar') || document.querySelector('.hdr-search-icon').insertAdjacentHTML('beforebegin', `<button class="hdr-votar" aria-label="Votar: mostrar mi QR">${ic(qr)}Votar</button>`);
  // El nombre nunca se corta: si no cabe, cede primero el año y después la fecha.
  window.ajustarNombre = () => { const N = document.querySelector('.hdr-fest-name'), D = document.querySelector('.hdr-fest-dates');
    const corta = () => N.scrollWidth > N.clientWidth; D.hidden = false; D.style.display = '';
    if (corta()) D.textContent = D.textContent.replace(/ (· )?\d{4}$/, ''); if (corta()) D.style.display = 'none'; return corta(); };
  ajustarNombre();
  const h = document.querySelector('.ctx-header'); if (!h) return;
  h.classList.add('compacta');
  const fin = h.querySelector('.ctx-next-badge.ending'), ask = h.querySelector('.delay-ask'), av = h.querySelector('.ctx-aviso');
  if (fin) { av.insertAdjacentHTML('beforeend', `<span class="resta">${fin.textContent.trim()}</span>`); fin.remove(); }
  if (ask) { h.classList.add('con-ajuste');
    const on = ask.querySelector('.delay-ask-l').classList.contains('on'), min = ask.querySelector('.delay-step em').textContent.match(/\d+/)[0];
    const en = /late|on time/i.test(ask.textContent);
    // «Empezó N min tarde» ya existe en la app (retraso_fila)
    const q = on ? (en ? `Started ${min} min late` : `Empezó ${min} min tarde`) : ask.querySelector('.delay-ask-l').firstChild.textContent.trim();
    av.insertAdjacentHTML('beforeend', `<button class="tarde ${on ? 'on' : ''}" aria-expanded="false" aria-label="${q}"><span>${q}</span>${ic('<path d="m6 9 6 6 6-6"/>')}</button>`);
    const b = av.querySelector('.tarde'); b.onclick = () => b.setAttribute('aria-expanded', h.classList.toggle('abierta')); }
});
