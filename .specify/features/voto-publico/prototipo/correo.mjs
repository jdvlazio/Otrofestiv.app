import crypto from 'node:crypto';
// Los correos del voto: el código para entrar y, si se encienden, el recordatorio para votar. Salen por Resend desde el mismo dominio que los códigos de la app.
// El del código no lleva ningún link: se escribe en la página donde se pidió. En el recordatorio el link va dentro del botón «Votar», nunca escrito.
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
  + Object.entries(TINTAS).map(([n, c]) => `${G}.${n}{${liso(c)}}`).join('')
  // Letra negra sobre el botón: «n» da vuelta otra vez la letra (queda negra sobre blanco) y «w» la apoya sobre el ámbar.
  + `${G}.b{${liso(TINTAS.c)}}${G}.w{${liso('#FFFFFF')};mix-blend-mode:multiply}${G}.n{background:#000;mix-blend-mode:difference}`;
const letra = (t, n, e, tag = 'div') => `<div class="a ${n}"><div class="m"><${tag} class="d" style="margin:0;${LETRA};${e};color:${TINTAS[n]}">${t}</${tag}></div></div>`;
const fila = (t, e, celda = '') => `<tr><td ${celda} style="${e}">${t}</td></tr>`;
const hoja = (titulo, filas) => `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><meta name="format-detection" content="telephone=no"><title>${titulo}</title><style>${GMAIL}</style></head>`
  + `<body class="body" bgcolor="${FONDO}" style="margin:0;padding:0;background-color:${FONDO}"><table role="presentation" class="f" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${FONDO}" style="background-color:${FONDO}"><tr><td align="center" style="padding:24px 12px 48px">`
  + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:424px;text-align:left">'
  + fila(`<img src="${LOGO}" width="160" height="48" alt="Otrofestiv" style="display:block;border:0;${LETRA};color:#F59E0B;font-size:24px;line-height:32px;font-weight:800">`, 'padding:0 0 40px')
  + fila(letra(titulo, 't', 'font-size:24px;line-height:32px;font-weight:800;letter-spacing:-.5px', 'h1'), 'padding:0 12px 24px')
  + `${filas}</table></td></tr></table></body></html>`;
const caja = (t, e, celda = '') => '<tr><td style="padding:0 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate">' + fila(t, `${e};background-color:${CAJA};border:1px solid #2B2825;border-radius:12px`, `class="k" ${celda}bgcolor="${CAJA}"`) + '</table></td></tr>';
export function carta(codigo) {
  const titulo = 'Tu código para votar', uso = 'Ingresalo en la página donde lo pediste.\nVence en 10 minutos.', ajeno = 'Si no lo pediste, ignorá este correo.';
  return { subject: `${codigo} es tu código para votar`, text: `Otrofestiv\n\n${titulo}\n\n${codigo}\n\n${uso}\n\n${ajeno}\n`,
    html: hoja(titulo, caja(letra(codigo, 'c', 'text-align:center;font-size:40px;line-height:48px;font-weight:800;letter-spacing:6px;text-indent:6px'), 'padding:24px 0', 'align="center" ')
      + fila(letra(uso.replace('\n', '<br>'), 't', 'font-size:16px;line-height:24px'), 'padding:24px 12px 0')
      + fila(letra(ajeno, 's', 'font-size:14px;line-height:24px'), 'padding:16px 12px 0')) };
}
// obras: [{ titulo, enlace }], todo lo que le falta a esa persona. hasta: «hoy al mediodía».
export function cartaRecordatorio(obras, hasta) {
  const limpio = t => String(t).replace(/\s+/g, ' ').trim(), seguro = t => limpio(t).replace(/[&<>"]/g, c => `&#${c.charCodeAt()};`);
  const titulo = 'Tu voto cuenta', cierre = `Tenés hasta ${hasta}.`, ajeno = 'Te escribimos porque entraste a la sala\ny todavía no votaste.', varias = obras.length > 1;
  const boton = enlace => `<a href="${seguro(enlace)}" style="display:block;text-decoration:none;border-radius:8px;overflow:hidden;background-color:${TINTAS.c}" class="b"><div class="w"><div class="n"><div class="d" style="${LETRA};font-size:16px;line-height:24px;font-weight:800;padding:12px 0;text-align:center;color:#000000">Votar</div></div></div></a>`;
  return { subject: varias ? `Te faltan ${obras.length} obras por votar` : `¿Cuánto te gustó ${limpio(obras[0].titulo)}?`,
    text: `Otrofestiv\n\n${titulo}\n\n${cierre}\n\n${obras.map(o => `¿Cuánto te gustó ${limpio(o.titulo)}?\nVotar`).join('\n\n')}\n\n${ajeno}\n`,
    html: hoja(titulo, fila(letra(cierre, 't', 'font-size:16px;line-height:24px'), 'padding:0 12px 24px')
      + obras.map((o, i) => (i ? fila('', 'height:16px;line-height:16px;font-size:0') : '') + caja(letra(`¿Cuánto te gustó ${seguro(o.titulo)}?`, 't', 'font-size:16px;line-height:24px;font-weight:600') + '<div style="height:16px;line-height:16px;font-size:0"></div>' + boton(o.enlace), 'padding:16px')).join('')
      + fila(letra(ajeno.replace('\n', '<br>'), 's', 'font-size:14px;line-height:24px'), 'padding:24px 12px 0')) };
}

// Cada servicio: a dónde se pide, con qué cabeceras y con qué forma. Todos reciben lo mismo: para, asunto, texto y html.
const json = x => JSON.stringify(x), partes = de => { const [, name, email] = /^(.*) <(.+)>$/.exec(de); return { name, email }; };
const sha = x => crypto.createHash('sha256').update(x).digest('hex'), hmac = (k, x) => crypto.createHmac('sha256', k).update(x).digest();
// La firma de Amazon (SigV4), para no sumar un paquete entero.
export function firmar({ id, secreto, region, servicio, url, metodo = 'POST', cuerpo = '', ahora = new Date() }) {
  const u = new URL(url), t = ahora.toISOString().replace(/[-:]|\.\d+/g, ''), dia = t.slice(0, 8), alcance = `${dia}/${region}/${servicio}/aws4_request`;
  const pedido = [metodo, u.pathname, '', `host:${u.host}`, `x-amz-date:${t}`, '', 'host;x-amz-date', sha(cuerpo)].join('\n');
  const llave = [dia, region, servicio, 'aws4_request'].reduce(hmac, `AWS4${secreto}`), firma = hmac(llave, ['AWS4-HMAC-SHA256', t, alcance, sha(pedido)].join('\n')).toString('hex');
  return { 'x-amz-date': t, authorization: `AWS4-HMAC-SHA256 Credential=${id}/${alcance}, SignedHeaders=host;x-amz-date, Signature=${firma}` };
}
const SERVICIOS = {
  resend: ({ clave, url = URL_RESEND }, { de, para, marca, ...c }) => ({ url, cabeceras: { authorization: `Bearer ${clave}`, 'idempotency-key': marca }, body: json({ from: de, to: [para], ...c }) }),
  brevo: ({ clave, url = 'https://api.brevo.com/v3/smtp/email' }, { de, para, subject, html, text }) => ({ url, cabeceras: { 'api-key': clave }, body: json({ sender: partes(de), to: [{ email: para }], subject, htmlContent: html, textContent: text }) }),
  zepto: ({ clave, url = 'https://cpaas.zoho.com/v1.1/email' }, { de, para, subject, html, text }) => ({ url, cabeceras: { authorization: `Zoho-enczapikey ${clave}` },
    body: json({ from: { address: partes(de).email, name: partes(de).name }, to: [{ email_address: { address: para } }], subject, htmlbody: html, textbody: text }) }),
  // clave: «id:secreto».
  amazon: ({ clave, region = 'us-east-1', url = `https://email.${region}.amazonaws.com/v2/email/outbound-emails` }, { de, para, subject, html, text }) => {
    const [id, secreto] = clave.split(':'), body = json({ FromEmailAddress: de, Destination: { ToAddresses: [para] }, Content: { Simple: { Subject: { Data: subject }, Body: { Html: { Data: html }, Text: { Data: text } } } } });
    return { url, cabeceras: firmar({ id, secreto, region, servicio: 'ses', url, cuerpo: body }), body }; },
};
// Los servicios, en orden de preferencia: [{ tipo, clave, dia }]. «dia» es lo más que se manda por ahí en un día. Uno mal escrito frena el arranque: mejor eso que descubrirlo en la puerta.
export function servicios(lista) {
  const via = lista.map(s => s.via ?? s.tipo);
  if (!lista.length) throw new Error('VOTO_CORREOS sin ningún servicio');
  for (const s of lista) if (!Object.hasOwn(SERVICIOS, s.tipo) || !s.clave || !Number.isInteger(s.dia) || s.dia < 1 || (s.tipo === 'amazon' && !/^[^:]+:[^:]+$/.test(s.clave))) throw new Error(`Servicio de correo mal escrito: ${s.tipo}`);
  if (new Set(via).size !== via.length) throw new Error('Dos servicios de correo con el mismo nombre');
  return lista.map((s, i) => ({ ...s, via: via[i] }));
}

// Sin clave ni servicios devuelve null: no sale ningún correo. True solo si un servicio lo aceptó (no prueba que haya llegado a la bandeja).
// Con varios, «elegir» dice cuál tiene lugar hoy; si uno falla se pasa al siguiente, y el que falló descansa cinco minutos para no demorar a los demás.
// El registro nunca lleva el email, el código ni la clave.
const cartero = arma => ({ clave, url, lista = clave ? [{ via: 'resend', tipo: 'resend', clave, url }] : [], pedir = fetch, plazo = 4000, pausa = 700, descanso = 3e5, reloj = Date.now } = {}) => {
  if (!lista.length) return null;
  const caidos = new Map();
  async function por(s, para, carta, espera = plazo) {
    // Un solo plazo para los dos intentos, y la misma marca: si el primero sí entró, Resend no lo manda dos veces.
    const signal = AbortSignal.timeout(espera), limite = Date.now() + espera;
    try {
      for (let i = 0; ; i++) {
        const { url: a, cabeceras, body } = SERVICIOS[s.tipo](s, { de: s.de ?? DE, para, ...carta });
        const r = await pedir(a, { method: 'POST', signal, body, headers: { 'content-type': 'application/json', 'user-agent': 'otrofestiv-voto/1.0', ...cabeceras } });
        if (r.ok) return { ok: true };
        const e = await r.json().catch(() => ({})), name = [e?.name, e?.code, e?.error?.code, e?.data?.error_code].find(x => typeof x === 'string') ?? '';
        // Solo se reintenta lo que pasa solo: muchos por segundo, o una falla del servicio. Una cuota llena, no.
        if (i || Date.now() + pausa >= limite || !(r.status >= 500 || name === 'rate_limit_exceeded' || (r.status === 429 && s.tipo !== 'resend'))) { console.error(`Correo sin enviar por ${s.via}: ${r.status} ${/^[\w ]{1,60}$/.test(name) ? name : ''}`);
          // Un 400 suele ser por esa dirección, no por el servicio: descansa solo si está caído, sin permiso o sin cupo.
          return { ok: false, cansa: ![400, 422].includes(r.status) || /credit|quota|limit|SMI_115|LE_102|TM_5001/i.test(name) }; }
        await new Promise(x => setTimeout(x, pausa));
      }
    } catch (e) { console.error(`Correo sin respuesta de ${s.via}: ${e.name}`); return { ok: false, cansa: true }; }
  }
  return async (para, ...x) => {
    const elegir = typeof x.at(-1) === 'function' ? x.pop() : null, { marca = crypto.randomUUID(), ...cuerpo } = arma(...x), carta = { marca, ...cuerpo };
    if (!elegir) return (await por(lista[0], para, carta)).ok;
    const probados = [], descansan = lista.map(s => s.via).filter(v => reloj() < (caidos.get(v) ?? 0));
    // Dos servicios como mucho, dos segundos y medio cada uno: la página deja de esperar a los ocho.
    while (probados.length < 2) {
      // Si solo quedan los que descansan, se prueban igual.
      let v = null;
      // Si la base falla acá no salió nada: se contesta que no, y el código se borra.
      try { v = await elegir([...probados, ...descansan]) ?? (descansan.length ? await elegir(probados) : null); } catch (e) { console.error(`Correo sin servicio: ${e.name}`); return false; }
      const s = lista.find(z => z.via === v);
      if (!s) break;
      const r = await por(s, para, carta, Math.min(plazo, 2500));
      if (r.ok) { caidos.delete(v); return true; }
      probados.push(v); if (r.cansa) caidos.set(v, reloj() + descanso);
    }
    if (!probados.length) console.error('Correo sin enviar: ningún servicio con lugar hoy');
    return false;
  };
};
export const correo = cartero(codigo => carta(codigo));
export const recordatorio = cartero((obras, hasta, marca) => ({ marca, ...cartaRecordatorio(obras, hasta) }));
