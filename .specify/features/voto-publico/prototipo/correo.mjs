// El único correo del voto: el código para entrar. Sale por Resend desde el mismo dominio que los códigos de la app.
// No lleva ningún link: el código se escribe en la página donde se pidió.
const URL_RESEND = 'https://api.resend.com/emails', DE = 'Otrofestiv <codigo@send.otrofestiv.app>';
// Terminaciones reservadas para pruebas: no existen, y cada envío gastaría cuota y rebotaría.
export const inventado = correo => /(@|\.)(test|example|invalid|localhost)$/i.test(correo) || /[@.]example\.(com|net|org)$/i.test(correo);

// Todo negro en cualquier teléfono (lo pidió Juan, 16 dic). Gmail en iPhone, en modo oscuro, da vuelta los colores de un correo oscuro: lo aclara.
// No toca los degradados ni las imágenes: por eso los fondos van también como degradado de un solo color. Las letras se dan vuelta dos veces:
// «d» las devuelve a blanco, «m» las tiñe del color de «a», y «a» las apoya sobre el fondo. Sin modo oscuro da el mismo resultado.
// «u + .body» solo existe dentro de Gmail; los demás leen los colores de siempre. Si Gmail no lee la hoja de estilos, queda como antes: claro y legible.
// Técnica: hteumeuleu.com/2021/fixing-gmail-dark-mode-css-blend-modes (blanco). El teñido es nuestro.
const LOGO = 'https://voto.otrofestiv.app/logo-correo.png', LETRA = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const FONDO = '#0B0A08', CAJA = '#1B1917', TINTAS = { t: '#F0EDE8', c: '#F59E0B', s: '#A8A29A' };
const liso = c => `background-image:linear-gradient(${c},${c})`, G = 'u + .body ';
const GMAIL = `${G}.f{${liso(FONDO)}}${G}.k{${liso(CAJA)};border:0!important}${G}.a{mix-blend-mode:screen}${G}.m{background:#000;mix-blend-mode:multiply}${G}.d{background:#000;mix-blend-mode:difference;color:#fff!important}`
  + Object.entries(TINTAS).map(([n, c]) => `${G}.${n}{${liso(c)}}`).join('');
export function carta(codigo) {
  const titulo = 'Tu código para votar', uso = 'Ingresalo en la página donde lo pediste.\nVence en 10 minutos.', ajeno = 'Si no lo pediste, ignorá este correo.';
  const letra = (t, n, e, tag = 'div') => `<div class="a ${n}"><div class="m"><${tag} class="d" style="margin:0;${LETRA};${e};color:${TINTAS[n]}">${t}</${tag}></div></div>`;
  const fila = (t, e, celda = '') => `<tr><td ${celda} style="${e}">${t}</td></tr>`;
  return { subject: `${codigo} es tu código para votar`, text: `Otrofestiv\n\n${titulo}\n\n${codigo}\n\n${uso}\n\n${ajeno}\n`,
    html: `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><meta name="format-detection" content="telephone=no"><title>${titulo}</title><style>${GMAIL}</style></head>`
      + `<body class="body" bgcolor="${FONDO}" style="margin:0;padding:0;background-color:${FONDO}"><table role="presentation" class="f" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${FONDO}" style="background-color:${FONDO}"><tr><td align="center" style="padding:24px 12px 48px">`
      + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:424px;text-align:left">'
      + fila(`<img src="${LOGO}" width="160" height="48" alt="Otrofestiv" style="display:block;border:0;${LETRA};color:#F59E0B;font-size:24px;line-height:32px;font-weight:800">`, 'padding:0 0 40px')
      + fila(letra(titulo, 't', 'font-size:24px;line-height:32px;font-weight:800;letter-spacing:-.5px', 'h1'), 'padding:0 12px 24px')
      + '<tr><td style="padding:0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate">' + fila(letra(codigo, 'c', 'text-align:center;font-size:40px;line-height:48px;font-weight:800;letter-spacing:6px;text-indent:6px'), `padding:24px 0;background-color:${CAJA};border:1px solid #2B2825;border-radius:12px`, `class="k" align="center" bgcolor="${CAJA}"`) + '</table></td></tr>'
      + fila(letra(uso.replace('\n', '<br>'), 't', 'font-size:16px;line-height:24px'), 'padding:24px 12px 0')
      + fila(letra(ajeno, 's', 'font-size:14px;line-height:24px'), 'padding:16px 12px 0')
      + '</table></td></tr></table></body></html>' };
}

// Sin clave devuelve null: no sale ningún correo. Con clave, true solo si Resend lo aceptó (no prueba que haya llegado a la bandeja).
// El registro nunca lleva el email, el código ni la clave.
export function correo({ clave, url = URL_RESEND, pedir = fetch, plazo = 4000, pausa = 700 }) {
  if (!clave) return null;
  return async (para, codigo) => {
    // Un solo plazo para los dos intentos, y la misma marca: si el primero sí entró, Resend no lo manda dos veces.
    const signal = AbortSignal.timeout(plazo), marca = crypto.randomUUID(), body = JSON.stringify({ from: DE, to: [para], ...carta(codigo) });
    try {
      for (let i = 0; ; i++) {
        const r = await pedir(url, { method: 'POST', signal, body, headers: { authorization: `Bearer ${clave}`, 'content-type': 'application/json', 'user-agent': 'otrofestiv-voto/1.0', 'idempotency-key': marca } });
        if (r.ok) return true;
        const { name } = await r.json().catch(() => ({}));
        // Solo se reintenta lo que pasa solo: muchos por segundo, o una falla de Resend. Una cuota llena, no.
        if (i || !(r.status >= 500 || name === 'rate_limit_exceeded')) { console.error(`Correo sin enviar: ${r.status} ${/^[a-z_]{1,60}$/.test(name) ? name : ''}`); return false; }
        await new Promise(x => setTimeout(x, pausa));
      }
    } catch (e) { console.error(`Correo sin respuesta: ${e.name}`); return false; }
  };
}
