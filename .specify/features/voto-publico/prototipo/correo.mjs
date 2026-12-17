// El único correo del voto: el código para entrar. Sale por Resend desde el mismo dominio que los códigos de la app.
// No lleva ningún link: el código se escribe en la página donde se pidió.
const URL_RESEND = 'https://api.resend.com/emails', DE = 'Otrofestiv <codigo@send.otrofestiv.app>';
// Terminaciones reservadas para pruebas: no existen, y cada envío gastaría cuota y rebotaría.
export const inventado = correo => /(@|\.)(test|example|invalid|localhost)$/i.test(correo) || /[@.]example\.(com|net|org)$/i.test(correo);

// Gmail en iPhone, con el teléfono en oscuro, da vuelta los colores y no toca las imágenes: un correo oscuro sale claro y el logo queda recortado
// (foto de Juan, 16 dic). Por eso la base es clara: Gmail la oscurece solo. Donde se admite, el modo oscuro lleva los colores de la app.
// La franja del logo es toda de imágenes, de lado a lado: se ve igual en cualquier modo.
const WEB = 'https://voto.otrofestiv.app/', LETRA = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const OSCURO = '@media (prefers-color-scheme:dark){.f{background-color:#0B0A08!important}.t{color:#F0EDE8!important}.c{background-color:#1B1917!important;border-color:#2B2825!important;color:#F59E0B!important}.s{color:#A8A29A!important}}';
export function carta(codigo) {
  const titulo = 'Tu código para votar', uso = 'Ingresalo en la página donde lo pediste.\nVence en 10 minutos.', ajeno = 'Si no lo pediste, ignorá este correo.';
  const fila = (t, clase, e, celda = '') => `<tr><td class="${clase}" ${celda} style="${LETRA};${e}">${t}</td></tr>`;
  return { subject: `${codigo} es tu código para votar`, text: `Otrofestiv\n\n${titulo}\n\n${codigo}\n\n${uso}\n\n${ajeno}\n`,
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><meta name="supported-color-schemes" content="light dark"><meta name="format-detection" content="telephone=no"><title>${titulo}</title><style>${OSCURO}</style></head>`
      + '<body class="f" bgcolor="#FFFFFF" style="margin:0;padding:0;background-color:#FFFFFF"><table role="presentation" class="f" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#FFFFFF" style="background-color:#FFFFFF"><tr><td align="center" style="padding:0 0 48px">'
      + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:424px;text-align:left">'
      + `<tr><td style="padding:0"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed"><tr><td width="176" style="width:176px;padding:0;line-height:0"><img src="${WEB}correo-logo.png" width="176" height="64" alt="Otrofestiv" style="display:block;border:0;${LETRA};color:#B45309;font-size:24px;line-height:64px;font-weight:800;text-indent:24px"></td>`
      + `<td style="padding:0;line-height:0"><img src="${WEB}correo-franja.png" width="100%" height="64" alt="" style="display:block;border:0;width:100%;height:64px"></td></tr></table></td></tr>`
      + fila(`<h1 class="t" style="margin:0;font-size:24px;line-height:32px;font-weight:800;letter-spacing:-.5px;color:#1B1917">${titulo}</h1>`, 't', 'padding:32px 24px 24px')
      + '<tr><td style="padding:0 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate">' + fila(codigo, 'c', 'padding:24px 0;background-color:#F5F3F0;border:1px solid #DDD8D1;border-radius:12px;text-align:center;font-size:40px;line-height:48px;font-weight:800;letter-spacing:6px;text-indent:6px;color:#B45309', 'align="center" bgcolor="#F5F3F0"') + '</table></td></tr>'
      + fila(uso.replace('\n', '<br>'), 't', 'padding:24px 24px 0;font-size:16px;line-height:24px;color:#1B1917')
      + fila(ajeno, 's', 'padding:16px 24px 0;font-size:14px;line-height:24px;color:#6B655D')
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
