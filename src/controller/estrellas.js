// estrellas.js — el toque sobre las estrellas, para las DOS hojas que califican.
// _tactoEstrellas — el dedo elige la estrella que está DEBAJO. El range ocupa todo
// el ancho de la hoja y las estrellas solo el centro: con el toque nativo, la 5.ª
// marcaba entre 3 y 4. El range queda para teclado y lector de pantalla.
// Primer tercio de cada estrella = media; el resto = entera, para que tocar el
// centro dé siempre la entera. A la izquierda de la primera = 0 (quitar la nota).
export function _tactoEstrellas(range,fila){
  const zona=range&&range.parentElement;
  if(!zona||!fila||zona._tacto) return;
  zona._tacto=true;
  range.style.pointerEvents='none';
  zona.style.touchAction='none';
  zona.style.cursor='pointer';
  let dedo=null;
  const elegir=x=>{
    let v=0;
    [...fila.children].forEach((el,i)=>{
      const b=el.getBoundingClientRect();
      if(x>=b.left) v=x<b.left+b.width/3?i+.5:i+1;
    });
    range.value=v*2;
    range.dispatchEvent(new Event('input',{bubbles:true}));
  };
  zona.addEventListener('pointerdown',e=>{
    if(dedo!==null||e.button) return;
    dedo=e.pointerId;
    try{zona.setPointerCapture(dedo);}catch(_){/* sin captura igual elige */}
    elegir(e.clientX);
  });
  zona.addEventListener('pointermove',e=>{if(e.pointerId===dedo) elegir(e.clientX);});
  const soltar=e=>{if(e.pointerId===dedo) dedo=null;};
  ['pointerup','pointercancel','lostpointercapture'].forEach(n=>zona.addEventListener(n,soltar));
}
