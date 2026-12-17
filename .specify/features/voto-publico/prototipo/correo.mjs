// El único correo del voto: el código para entrar. Sale por Resend desde el mismo dominio que los códigos de la app.
// No lleva ningún link: el código se escribe en la página donde se pidió.
const URL_RESEND = 'https://api.resend.com/emails', DE = 'Otrofestiv <codigo@send.otrofestiv.app>';
// Terminaciones reservadas para pruebas: no existen, y cada envío gastaría cuota y rebotaría.
export const inventado = correo => /(@|\.)(test|example|invalid|localhost)$/i.test(correo) || /[@.]example\.(com|net|org)$/i.test(correo);

export function carta(codigo) {
  const titulo = 'Tu código para votar', uso = 'Ingresalo en la página donde lo pediste.\nVence en 10 minutos.', ajeno = 'Si no lo pediste, ignorá este correo.';
  const p = (t, e) => `<p style="margin:0 0 16px;${e}">${t}</p>`;
  return { subject: `${codigo} es tu código para votar`, text: `Otrofestiv\n\n${titulo}\n\n${codigo}\n\n${uso}\n\n${ajeno}\n`,
    html: `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="format-detection" content="telephone=no"><title>${titulo}</title></head>`
      + `<body style="margin:0;background:#fff;color:#0B0A08;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif"><div style="max-width:400px;margin:0 auto;padding:32px 24px">`
      + p('Otrofestiv', 'font-size:16px;font-weight:800') + `<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25">${titulo}</h1>`
      + p(codigo, 'font-size:40px;line-height:1.2;font-weight:800;letter-spacing:6px') + p(uso.replace('\n', '<br>'), 'font-size:16px;line-height:1.5') + p(ajeno, 'font-size:14px;line-height:1.5;color:#5F5B54') + '</div></body></html>' };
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
