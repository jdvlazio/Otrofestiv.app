// El único correo del voto: el código para entrar. Sale por Resend desde el mismo dominio que los códigos de la app.
// No lleva ningún link: el código se escribe en la página donde se pidió.
const URL_RESEND = 'https://api.resend.com/emails', DE = 'Otrofestiv <codigo@send.otrofestiv.app>';
// Terminaciones reservadas para pruebas: no existen, y cada envío gastaría cuota y rebotaría.
export const inventado = correo => /(@|\.)(test|example|invalid|localhost)$/i.test(correo) || /[@.]example\.(com|net|org)$/i.test(correo);

// Los colores y medidas son los de la hoja «Ingresá el código» de la app. Fondo propio y logo opaco: si el teléfono aclara el correo, el logo no se pierde.
const LOGO = 'https://voto.otrofestiv.app/logo-correo.png', LETRA = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
export function carta(codigo) {
  const titulo = 'Tu código para votar', uso = 'Ingresalo en la página donde lo pediste.\nVence en 10 minutos.', ajeno = 'Si no lo pediste, ignorá este correo.';
  const fila = (t, e, celda = '') => `<tr><td ${celda} style="${LETRA};${e}">${t}</td></tr>`;
  return { subject: `${codigo} es tu código para votar`, text: `Otrofestiv\n\n${titulo}\n\n${codigo}\n\n${uso}\n\n${ajeno}\n`,
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><meta name="format-detection" content="telephone=no"><title>${titulo}</title></head>`
      + '<body bgcolor="#0B0A08" style="margin:0;padding:0;background-color:#0B0A08"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#0B0A08" style="background-color:#0B0A08"><tr><td align="center" style="padding:24px 12px 48px">'
      + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:424px;text-align:left">'
      + fila(`<img src="${LOGO}" width="160" height="48" alt="Otrofestiv" style="display:block;border:0;color:#F59E0B;font-size:24px;line-height:32px;font-weight:800">`, 'padding:0 0 40px')
      + fila(`<h1 style="margin:0;font-size:24px;line-height:32px;font-weight:800;letter-spacing:-.5px;color:#F0EDE8">${titulo}</h1>`, 'padding:0 12px 24px')
      + '<tr><td style="padding:0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate">' + fila(codigo, 'padding:24px 0;background-color:#1B1917;border:1px solid #2B2825;border-radius:12px;text-align:center;font-size:40px;line-height:48px;font-weight:800;letter-spacing:6px;text-indent:6px;color:#F59E0B', 'align="center" bgcolor="#1B1917"') + '</table></td></tr>'
      + fila(uso.replace('\n', '<br>'), 'padding:24px 12px 0;font-size:16px;line-height:24px;color:#F0EDE8')
      + fila(ajeno, 'padding:16px 12px 0;font-size:14px;line-height:24px;color:#A8A29A')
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
