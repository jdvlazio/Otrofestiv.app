// ── src/domain/busqueda.js ────────────────────────────────────────────────────
// El motor del buscador (27 dic 2026). Puro: recibe textos, devuelve coincidencias;
// quién las pinta y con qué datos se arma el índice vive en controller/overlays.js.
//
// Cómo busca:
//   1. Cada palabra escrita tiene que aparecer en ALGÚN campo de la obra, en
//      cualquier orden: «documental sábado», «gaviria víctor».
//   2. Lugar, ciudad y día se guardan POR FUNCIÓN: «Medellín sábado» exige las dos
//      cosas en la misma función, no una en cada una.
//   3. Los errores de escritura se perdonan SOLO si no hubo ninguna coincidencia
//      normal, y se dice (`parecido`): así no meten ruido en lo bien escrito.

const LETRA={'ø':'o','ł':'l','đ':'d','ß':'ss','æ':'ae','œ':'oe','ı':'i','ð':'d','þ':'th'};
const APOSTROFO=/['’‘´`ʼ]/g;
const VACIAS=new Set('de del la el los las lo y e o en un una the of and a an in to con por para que al le les des du'.split(' '));

export const limpia=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[øłđßæœıðþ]/g,c=>LETRA[c]);
const _frase=s=>limpia(s).replace(APOSTROFO,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
// «Mu-Ki-Ra» se halla por «mu», «ki», «ra» y «mukira»; «Ba's» por «ba» y «bas».
function _palabras(s){
  const n=limpia(s).replace(/q\s*&\s*a/g,'qa');
  const set=new Set(n.replace(APOSTROFO,' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean));
  n.split(/[\s/,.:;()«»"“”+]+/).forEach(w=>{const j=w.replace(/[^\p{L}\p{N}]/gu,'');if(j) set.add(j);});
  return [...set];
}

// Gentilicios: «cine francés» es como se habla; el dato dice «Francia».
const GENTILICIO={Colombia:'colombiano',México:'mexicano',Argentina:'argentino',Brasil:'brasileño',Chile:'chileno',Perú:'peruano',Cuba:'cubano',Venezuela:'venezolano',Ecuador:'ecuatoriano',Uruguay:'uruguayo',Paraguay:'paraguayo',Bolivia:'boliviano',Panamá:'panameño','Costa Rica':'costarricense',Guatemala:'guatemalteco',Francia:'francés francesa',España:'español española',Italia:'italiano',Portugal:'portugués portuguesa',Alemania:'alemán alemana','Reino Unido':'británico inglés inglesa','Estados Unidos':'estadounidense',Canadá:'canadiense',Japón:'japonés japonesa','Corea del Sur':'coreano',China:'chino',India:'indio',Irán:'iraní',Croacia:'croata',Bélgica:'belga',Suiza:'suizo',Austria:'austriaco','Países Bajos':'holandés holandesa',Polonia:'polaco',Rusia:'ruso',Ucrania:'ucraniano',Suecia:'sueco',Noruega:'noruego',Dinamarca:'danés danesa',Palestina:'palestino'};
export const gentilicios=pais=>String(pais||'').split(/\s*,\s*/).flatMap(p=>(GENTILICIO[p]||'').split(' ')).filter(Boolean)
  .flatMap(g=>g.endsWith('o')?[g,g.slice(0,-1)+'a']:[g]).join(' ');

// Errores entre dos palabras: letra cambiada, de más, de menos o dos invertidas.
export function errores(a,b,max){
  if(Math.abs(a.length-b.length)>max) return max+1;
  let ante=[],prev=[...Array(b.length+1).keys()];
  for(let i=1;i<=a.length;i++){
    const fila=[i];
    for(let j=1;j<=b.length;j++){
      let v=Math.min(prev[j]+1,fila[j-1]+1,prev[j-1]+(a[i-1]!==b[j-1]?1:0));
      if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1]) v=Math.min(v,ante[j-2]+1);
      fila[j]=v;
    }
    if(Math.min(...fila)>max) return max+1;
    ante=prev; prev=fila;
  }
  return prev[b.length];
}
const _tolera=n=>n>=8?2:n>=4?1:0;

const PESO={titulo:10,persona:8,pais:5,genero:5,seccion:4,etiqueta:4,ciudad:4,dia:4,sede:4,programa:3};

// Cuánto casa UNA palabra escrita contra las palabras de un campo.
function _casa(entradas,q,parecido){
  let mejor=0;
  for(const [w,campo] of entradas){
    let c=w===q?1:w.startsWith(q)?.8:(campo==='titulo'&&q.length>=4&&w.includes(q))?.4:0;
    if(!c&&parecido&&_tolera(q.length)){
      const tope=_tolera(q.length), d=errores(q,w,tope);
      if(d<=tope) c=.35-.1*d;
      else if(q.length>=5&&w.length>q.length&&[0,1,-1].some(e=>errores(q,w.slice(0,q.length+e),1)<=1)) c=.15;
    }
    if(c*PESO[campo]>mejor) mejor=c*PESO[campo];
  }
  return mejor;
}

const _entradas=campos=>{
  const m=new Map();
  Object.entries(campos).forEach(([campo,textos])=>[].concat(textos||[]).forEach(s=>_palabras(s).forEach(w=>{
    if(!m.has(w)||PESO[m.get(w)]<PESO[campo]) m.set(w,campo);
  })));
  return [...m];
};

// obras: [{x, titulos, campos, funciones:[{x, campos}]}] · grupos: {nombre:[{x, texto, n}]}
export function crearIndice(obras,grupos){
  return {
    obras:obras.map(o=>({x:o.x,frases:o.titulos.filter(Boolean).map(_frase),
      entradas:_entradas({titulo:o.titulos.filter(Boolean),...o.campos}),
      funciones:o.funciones.map(f=>({x:f.x,entradas:_entradas(f.campos)}))})),
    grupos:Object.fromEntries(Object.entries(grupos).map(([k,l])=>[k,l.map(g=>({x:g.x,n:g.n||0,entradas:_palabras(g.texto).map(w=>[w,'persona'])}))])),
  };
}

function _obra(o,qs,qf,parecido){
  let s=0; const faltan=[];
  qs.forEach(q=>{const c=_casa(o.entradas,q,parecido); if(c) s+=c; else faltan.push(q);});
  let funciones=null, exactas=true;
  if(faltan.length){
    funciones=[]; let mejor=0;
    o.funciones.forEach(f=>{
      const cs=faltan.map(q=>_casa(f.entradas,q,parecido));
      if(cs.some(c=>!c)) return;
      funciones.push(f.x); mejor=Math.max(mejor,cs.reduce((a,b)=>a+b,0));
    });
    if(!funciones.length) return null;
    s+=mejor;
    // «colombia» no trae lo que se da en la Universidad Nacional de Colombia: una sede
    // la ofrece su propio renglón. Una ciudad o un día escritos enteros sí traen obras.
    exactas=faltan.every(q=>o.funciones.some(f=>f.entradas.some(([w,c])=>w===q&&c!=='sede')));
  }
  s/=qs.length;
  let frase=0;
  o.frases.forEach(T=>{frase=Math.max(frase,T===qf?20:T.startsWith(qf)?8:(' '+T).includes(' '+qf)?5:qf.length>3&&T.includes(qf)?2:0);});
  return {x:o.x,s:s+frase,funciones,titulo:frase>0||qs.some(q=>_casa(o.entradas.filter(e=>e[1]==='titulo'),q,parecido)),
    nombre:frase>=8,soloFuncion:faltan.length===qs.length,exactas};
}

export function buscar(ix,texto){
  const qf=_frase(texto);
  let qs=limpia(texto).replace(/q\s*&\s*a/g,'qa').replace(APOSTROFO,'').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const utiles=qs.filter(q=>!VACIAS.has(q)&&q.length>1);
  if(utiles.length) qs=utiles;
  const vacio={obras:[],parecido:false,...Object.fromEntries(Object.keys(ix.grupos).map(k=>[k,[]]))};
  if(!qs.length) return vacio;
  const pasada=parecido=>{
    let obras=ix.obras.map(o=>_obra(o,qs,qf,parecido)).filter(Boolean);
    if(obras.some(o=>!o.soloFuncion)) obras=obras.filter(o=>!o.soloFuncion||(o.exactas&&!parecido));
    obras.sort((a,b)=>b.s-a.s);
    // Entre parecidos, solo los que se parecen de verdad al mejor.
    if(parecido) obras=obras.filter(o=>o.s>=obras[0].s*.4);
    const r={obras,parecido};
    Object.entries(ix.grupos).forEach(([k,l])=>{
      r[k]=qf.length<2?[]:l.map(g=>{
        const cs=qs.map(q=>_casa(g.entradas,q,parecido));
        return cs.some(c=>!c)?null:{x:g.x,n:g.n,s:cs.reduce((a,b)=>a+b,0)};
      }).filter(Boolean).sort((a,b)=>b.s-a.s||b.n-a.n).slice(0,3).map(g=>g.x);
    });
    return r;
  };
  const hay=r=>r.obras.length||Object.keys(ix.grupos).some(k=>r[k].length);
  const bien=pasada(false);
  if(hay(bien)) return bien;
  const casi=pasada(true);
  return hay(casi)?casi:vacio;
}
