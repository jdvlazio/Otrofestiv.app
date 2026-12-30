// vacios.js — DUEÑO de las pantallas completas vacías (Intereses, Planear, Mi Plan).
// El bloque icono/título/texto/botón va SIEMPRE a la misma altura, en las tres
// pestañas y antes, durante y después del festival (30 dic 2026). Antes se centraba
// en un alto fijo que no descontaba lo de encima (aviso, palmarés, pasos): bajaba
// 150px al terminar el festival y brincaba 40px entre pestañas.
const BAJO_BARRA=286; // px de la barra del festival al icono; medido a 390×844 → 373
const AIRE=32;        // mínimo con lo que haya encima, si llegara a ser más alto

// REGLA: CTA primario → .empty-state-cta (ámbar sólido, texto negro). Secundario → ctaSecondary=true.
// ctaTab: id de pestaña, o 'festivales' para abrir el selector de festival.
export const emptyStateHero = (icon, title, sub='', ctaLabel='', ctaTab='', ctaSecondary=false) =>
  `<div class="empty-state-hero">
    <div class="empty-state-icon">${icon}</div>
    <div class="empty-state-title">${title}</div>
    ${sub ? `<div class="empty-state-sub">${sub}</div>` : ''}
    ${ctaLabel ? `<button class="${ctaSecondary?'empty-state-cta-sec':'empty-state-cta'}" ${ctaTab==='festivales'?'data-action="openFestivalSheet"':`data-action="navTo" data-tab="${ctaTab}"`}>${ctaLabel}</button>` : ''}
  </div>`;

export function asentarVacio(){
  const h=document.querySelector('#ag-view .empty-state-hero'), b=document.getElementById('hdr-fest-bar');
  if(!h||!b||!h.offsetParent) return;
  // La barra es fija y la página no: se descuenta el desplazamiento.
  const y=b.getBoundingClientRect().bottom+BAJO_BARRA-h.getBoundingClientRect().top-window.scrollY;
  h.style.setProperty('padding-top',Math.max(AIRE,Math.round(y))+'px');
}

// Se mide al pintar (antes de que se vea) y, desde _fixStickyOffset, al cambiar el encabezado.
if(typeof MutationObserver!=='undefined'&&typeof document!=='undefined'){
  const v=document.getElementById('ag-view');
  if(v) new MutationObserver(asentarVacio).observe(v,{childList:true,subtree:true});
}
