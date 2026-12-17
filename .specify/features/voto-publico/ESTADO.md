# Voto del público: estado al 16 dic 2026

Prototipo privado en `prototipo/`, rama local `feat/voto-publico-prototipo`. No se mergea a `main`: `pages.yml` publica toda la raíz y quedaría público.

## Decidido por Juan
- Califican asistentes, con pase QR de inscripción única. Sin tarjeta impresa, sin geolocalización y con poco celular en sala.
- El voto cierra a las 12:00 del día siguiente.
- El diseño debe lucir exactamente igual a la app: usa su CSS, fuentes e iconos servidos en vivo, sin copiarlos.
- Modelos sencillos contra trampas. Textos cortos, con la voz de la app.

## Reglas construidas
- Un voto por pase y obra, estrellas enteras de 1 a 5. Lector abierto de 30 min antes a 20 min después.
- El voto abre 30 min después del fin. Mínimo 5 votos. Acta tras el cierre general.

## Probar
`cd prototipo && npm ci && npm run probar` (16 dic: 39/39 reglas; con Postgres real 28 pasan y 1 se salta a propósito; RECORRIDO OK e INTERNET OK). Necesita Deno para `pruebas/internet.mjs`.

## Falta
1. Probar en iPhone real: cámara, Safari y deslizar las estrellas. Juan tiene dos iPhone y no tiene Android.
2. Que Juan apruebe los textos. Nuevo: título «Funciones» en el coordinador.
3. Revisar «Vista» en la hoja de calificar: se ve grande, porque la app no define tamaño para `.ctx-eyebrow`.
4. Comparar lado a lado con la app en vivo. No se hizo: levantar un servidor para capturarla fue denegado; no repetirlo sin OK de Juan.
5. En curso: Wallet, Apple primero y Google después (Juan, 15 dic). En la cuenta de Apple ya existen el identificador `pass.app.otrofestiv.voto` y su certificado (vence el 15 ene 2028); la llave está en `~/.otrofestiv/wallet-voto.key`, fuera del repositorio. `wallet.mjs` arma el pase. Desde el 16 dic está firmado con la cadena de Apple (`~/.otrofestiv/wwdrg4.pem`) y la página lo ofrece solo en iPhone; `pruebas/wallet.mjs` lo comprueba. Aceptado en el iPhone de Juan el 16 dic. El botón es la insignia original de Apple en español de Latinoamérica (`web/agregar-a-apple-wallet.svg`, licencia aceptada por Juan el 16 dic): no se modifica. Antes de publicar, sumar el crédito de marcas de Apple donde vaya la información legal. Diseño rehecho con pases de Southwest, Delta, Starbucks, Dunkin', REI y Ticketmaster: formato de tarjeta de tienda, banda con el símbolo, fechas arriba, email al reverso. El tamaño del QR y del pase los fija el iPhone; falta ver allí un nombre de festival largo. `fechas` sale de la primera y la última función. Google Wallet (16 dic): conectado con la cuenta real. Cuenta de negocio «Otrofestiv» en la consola de Google, emisor `3388000000023265871`; API activada en el proyecto `otrofestiv-play`; la firma la cuenta de servicio `wallet-voto`, sin permisos sobre la app y con nivel Developer en Wallet. Su llave está en `~/.otrofestiv/wallet-google.json` y el número en `~/.otrofestiv/wallet-google-emisor.txt`, fuera del repositorio. La plantilla `voto` ya existe en Google (`node wallet-google.mjs` la actualiza). Google abrió el enlace en Chrome y mostró el pase con logo, fondo y festival; no se guardó. `wallet-google.mjs` firma el enlace, la página lo ofrece solo en Android con el botón original de Google (`web/agregar-a-google-wallet.svg`, español de Latinoamérica) y `pruebas/wallet-google.mjs` lo comprueba. Falta: 1) verlo en un Android real (fechas y QR no salen en la vista previa); hasta publicar solo lo guardan los usuarios de la consola o las cuentas de prueba; 2) completar el perfil del negocio y pedir el acceso de publicación, con OK de Juan (hasta entonces el pase dice «TEST ONLY»; la consola promete respuesta en 2 o 3 días). El email no va en este pase porque los datos viajan en el enlace; la banda con el símbolo tampoco, porque Google pide la imagen publicada en internet. Costo: sin confirmar. Más adelante: WhatsApp, cortos, notificaciones y panel completo.

## Prueba en iPhone y iPad (15 dic)
- Pase, cámara, voto y cambio de nota funcionaron en iPhone 15 Pro (asistente) y iPad mini (voluntario), por Tailscale: `VOTO_IP=<ip de Tailscale> npm run iniciar`. Ese comando enciende el modo prueba (`VOTO_PRUEBA=1`); sin él no existen el reloj, «Sumar 12», reiniciar ni «Mensajes».
- Juan pidió la nota en estrellas arriba, sin «Le diste N». Hecho con dos revisores; falta su visto bueno.
- Lector rehecho tras la prueba: círculo con check, el resultado queda mientras la cámara vea el mismo pase y otro pase lo reemplaza al instante. Sin correo en pantalla (`recorrido.md` §10). Juan lo aprobó y confirmó que va sin correo (15 dic).
- Voluntario con el mismo diseño del pase (pedido de Juan, 15 dic): lo abierto va grande y primero, con «Escanear» a todo el ancho; el resto en chico. En la cámara, «Entraron» va en la columna del título y «Sin subir» abajo. Se mide con `pruebas/voluntario.mjs`. Falta verlo en el iPad.
- Coordinador con el mismo diseño (pedido de Juan, 15 dic): primero lo pendiente («Por revisar» y «Funciones»); grande la función que ya abrió y falta contar, o si no la próxima. El conteo solo aparece cuando la función abre (30 min antes). Se mide con `pruebas/coordinador.mjs`. Falta verlo en un aparato real.
- El pase del asistente dice «Entrada registrada» con el check verde cuando el registro sube, hasta que abre la votación. Falta verlo en el iPhone.
- La obra en el pase va grande, con el orden de la ficha de la app: afiche 120×180, título, dirección, día y hora, sala y estado en la misma columna («Entrada registrada», nota o cierre; opción A, elegida por Juan el 15 dic); debajo, solo el botón a todo el ancho. Lo pendiente primero y grande; lo ya votado o cerrado, en chico. Medido con `pruebas/ficha.mjs`. El prototipo no carga afiches reales. Falta verlo en el iPhone.
- Corregido el 16 dic (`pruebas/graves.mjs`, datos simulados; falta verlo en un aparato real): obra ya votada en otra función dice «Ya calificaste esta obra.» en el pase y al votar; si la votación cierra con la hoja abierta, lo dice y no invita a reintentar; «Falta confirmar tu entrada.» sobrevive a recargar.
- Coordinador, revisión triple (15 dic). Corregido en pantalla y cubierto por `pruebas/cuidados.mjs`: lo escrito no se pierde al redibujar, avisos fijos a la vista, sin conexión avisa, un toque por vez, corregir función pregunta, «Borrar» pide segundo toque (patrón de «Eliminar cuenta»), lo de prueba va aparte al final, el acta dice qué funciones no cuentan y por qué.
- Servidor, corregido (15 dic, OK de Juan): mover pases conserva lo que estaba por revisar, respeta un rechazo en el destino y guarda los votos (`voto_anulado`), que vuelven al mover de vuelta; si la persona votó de nuevo, vale el nuevo. Lo rechazado por la coordinación es definitivo: no hay botón para deshacerlo. `esquema.sql` se aplica en cada arranque, sin perder datos.
- «Función equivocada» reemplaza a «Mover pases» (15 dic, a pedido de Juan; textos aprobados por Juan): tres preguntas (quién escaneó, qué función tenía abierta, a cuál entró la gente), solo con opciones posibles. Por la hora, los pases buenos se quedan (`voto.por_corregir`); «Deshacer» revierte exacto la última (`voto.correccion`). Acta una hora después del último escaneo posible, para revisar (OK de Juan).
- Cuatro fallas graves de la revisión, corregidas (15 dic, OK de Juan; `pruebas/graves.mjs`): la estrella que se toca es la que se marca; un pedido sin respuesta se suelta a los 8 s y avisa; un error del servidor no quita el pase ni pide el email; «Función equivocada» con horarios cruzados pregunta el tramo.
  - Textos nuevos, aprobados por Juan (15 dic): «¿Desde qué hora?», «¿Hasta qué hora?», «Respondé todas las preguntas.», «Cargando…», «Guardando…».
  - Límite: si dentro del mismo tramo hay pases buenos y malos mezclados, se mueven todos los de ese tramo.
  - La app publicada tenía la misma falla de estrellas: corregida y publicada el 15 dic (PR 1817).
  - iPhone de Juan, Safari (15 dic): marcó 3, la cambió a 5 y guardó.
  - iPhone de Juan, pase sin internet (15 dic): con la página ya abierta, el lector del iPad lo leyó («Ya registrado»). Faltaba poder cerrar y volver a abrir sin internet:
  - Las páginas se guardan en el celular (`web/sw.js`, OK de Juan, 15 dic): después de abrirlas una vez con internet, el pase y el lector abren sin conexión. `pruebas/sin-internet.mjs` cierra el navegador, apaga el servidor y vuelve a abrir. Exige certificado de confianza: con el propio del prototipo el navegador no guarda nada. No se probó en aparatos reales: Juan prefirió no pedir el certificado de Tailscale para el prototipo (publica el nombre del computador). Se prueba en iPhone y Android cuando tenga dominio propio, antes de abrirlo al público. Un cambio en `web/` ahora se ve en la segunda recarga.
  - iPad de Juan, voluntario sin internet (15 dic): reconoció un pase ya leído y registró uno nuevo; al volver la conexión se fue «Sin subir: 1» y la función pasó de 1 a 2 entradas, sin nada por revisar.
  - Sin funciones abiertas, el lector ya no dice «Elegí tu función.» (a Juan lo confundió): dice «Todavía no podés escanear.» o «Ya no quedan funciones por escanear.» Textos aprobados por Juan.
  - iPad de Juan, voluntario (15 dic): registró el pase una sola vez, pero al mostrarlo de nuevo repetía «Registrado» si pasaban menos de 3 segundos. Corregido: ahora el plazo es 1,5 segundos, el mismo con que la pantalla vuelve a «Apuntá al pase». Confirmado en el iPad.
  - «Ya registrado» se distingue a simple vista (opción A de Juan, 15 dic): marco y círculo blancos, doble check y «Registrado a las 10:36 a. m. Puede entrar.». No va en amarillo porque ese color es «No es un pase de este festival». La hora es la de la primera lectura en ese aparato: si lo leyó otro, dice «Registrado», y la entrada se cuenta una sola vez. Juan confirmó en el iPad que se distingue. Sonido: sin hacer.
- Coordinador, en el servidor: corregido el 16 dic el tope del conteo (99.999) y lo de prueba, que solo existe en modo prueba. PENDIENTE: corregir una función puede aplazar el acta sin tope; aceptar un pase después del mediodía no le reabre el voto.
- Coordinador, decide Juan: tope de aplazamiento, cuánto se reabre el voto a un pase aceptado tarde, botón para retirar voluntarios (la ruta `baja` existe) y los textos nuevos.

## Espacio de votación en internet (16 dic)

- Juan decidió usar la base de la app, en un esquema aparte (`voto`) y con datos inventados. **Aplicada el 16 dic** como `0011_voto_publico_prueba`, con su sí. Copia en `supabase/migrations/`; desde ahora los cambios van en una migración nueva.
- Probado allá como `voto_servidor` con 4 pases inventados: entrada, repetido, a deshora, cancelada, votos, rechazos y acta. La app quedó igual (huellas de permisos y funciones, conteos). Sin probar allá: «Función equivocada», deshacer y avisos.
- `node migracion.mjs > migracion-propuesta.sql` arma la migración desde `esquema.sql` + `aislar.sql`; `pruebas/aislamiento.test.mjs` la aplica entera y prueba quién entra.
- Revisión independiente: nada bloquea. Corregido: rol reutilizado en silencio, carreras entre escanear/resolver/votar y las correcciones en bloque, índice de escaneos, acta sin festival o sin funciones, un solo festival exigido, registro sin borrar.
- Dos conexiones a la vez: probado en un Postgres real en el computador (`pruebas/a-la-vez.test.mjs`): lotes cruzados, votos repetidos, corregir y deshacer mientras entran datos, códigos y avisos. No se probó en Supabase.
- Antes del primer festival real: sumar `voto` al respaldo; congelar el acta al cerrar; ingreso propio para `voto_servidor`. En producción ese rol alcanzaría también `net` (cola y respuestas de pg_net), abierto a todos los roles por Supabase: resolver antes de darle ingreso.
- Falta decidir dónde se alojan las páginas: una Edge Function no sirve HTML en el dominio por defecto.

## Dónde se abren las páginas (16 dic: a Juan le parece bien `voto.otrofestiv.app`; nada creado)
- **Recomendado:** `voto.otrofestiv.app`, sitio aparte de la app; las páginas en un repositorio propio con GitHub Pages y los datos por una función de Supabase (solo JSON).
- **Descartado `otrofestiv.app/votar`:** comparte `sw.js`, almacenamiento y publicación con la app.
- **Descartado todo en Supabase:** sin dominio propio, el HTML sale como texto (docs de límites de Edge Functions).
- **Límite:** GitHub Pages no admite servicios comerciales (SaaS). Sirve para el ensayo; antes de venderlo se cambia el alojamiento y queda la misma dirección.
- **Trabajo:** ver «Antes del ensayo». `wallet.mjs` firma con un programa externo (`execFileSync`): hay que reescribirlo para Apple Wallet.

### Revisión independiente de seguridad y funcionamiento (16 dic)
Ensayo: sí, con los arreglos. Piloto con personas reales: todavía no.

**Antes del ensayo: hecho y probado en el computador (16 dic, con el sí de Juan)**
- El servidor quedó en partes: `nucleo.mjs` (reglas), `api.mjs` (rutas), `db-local.mjs` (PGlite) y `db-postgres.mjs` (Postgres). Ya no aplica el esquema en internet; reloj, «Sumar 12», reiniciar y Wallet solo existen en el computador.
- `funcion/index.ts` es la función para Supabase: solo JSON, un solo origen, claves separadas para coordinación y avisos, y se niega a arrancar si el usuario de la base no es `voto_servidor`.
- `node compilar.mjs <api> <web> [carpeta]` deja las páginas listas para publicar. No publica nada.
- El pase consulta al volver a la página y cada 60 s (antes 5 s); el coordinador, cada 10 s (antes 3 s). Los escaneos van en lotes de 20 y una sola consulta.
- `pruebas/internet.mjs` corre las páginas en una dirección, la función en otra y un Postgres real: inscripción, escaneo, aviso, voto y abrir sin conexión.

**En internet desde el 16 dic (con el sí de Juan)**
- `https://voto.otrofestiv.app`: repositorio público `jdvlazio/voto.otrofestiv.app`, solo con la salida de `compilar.mjs`; CNAME `voto` → `jdvlazio.github.io` en Porkbun; HTTPS obligatorio. Las cuatro páginas abren en 390×844 y el pase reabre sin conexión.
- Páginas conectadas con la función `voto` de ese proyecto (`verify_jwt=false`, us-east-2), que entra a la base como `voto_servidor` por `aws-1-us-east-2.pooler.supabase.com:6543` con el certificado verificado. Sus claves van en un solo secreto, `VOTO_CONFIG`, que guardó Juan; la copia local está en `.local/internet.json`, fuera del repositorio.
- **Recorrido probado en internet** (Chromium, 390×844, cámara simulada): inscripción, pase, escaneo, aviso, voto de 4 estrellas guardado en la base y pase sin conexión. También rechaza otros sitios y claves malas. El escaneo llegó directo a la función y el reloj se adelantó cambiando los horarios en la base.
- **Correcciones y acta probadas en internet (16 dic)** con 12 personas inventadas, desde la pantalla del coordinador en Chromium 390×844: «Función equivocada» con horarios cruzados movió 8 de 12 pases y anuló 3 votos; «Deshacer» dejó entradas y votos como antes; corregido otra vez, el acta esperó al cierre y dio los mismos votos, promedios y puntajes que un cálculo aparte. Después del cierre rechazó deshacer, cambiar el conteo y votar. Escaneos y votos llegaron directo a la función, y los horarios se corrieron en la base. Sin probar allá: resolver pases dudosos.
- **Ensayo con aparatos de Juan por internet (16 dic):** iPhone como asistente e iPad como voluntario; inscripción, pase, escaneo con cámara y voto de 5 estrellas, comprobados en la base. El código se lo pasó Claude y el horario se adelantó en la base. En el iPhone, con Safari cerrado y en modo avión, el pase volvió a abrir (lo confirmó Juan). El lector en el iPad sin conexión también funcionó por internet: Juan vio que se subió, y en la base quedó una sola entrada válida, recibida 17 segundos después de leerla. Cerrar y reabrir el lector sin conexión solo se probó en Chromium.
- Quedaron los datos inventados de esa prueba y de la del acta (14 pases), con los horarios corridos y el acta de entonces cerrada, más siete funciones inventadas del 16 dic (5:10 a 10:10 p. m.): hay que cargarlos de nuevo antes del ensayo. No se envían correos: el código se lee en el coordinador, en modo prueba.
- Proyecto de Supabase propio: `otrofestiv-voto` (`isyvfjjnlgyewkpufcjs`, us-east-2, plan gratis), con `migracion-propuesta.sql` instalada (migración `voto_publico`). Comprobado: las 13 funciones de esa migración son idénticas a las locales, 14 tablas con RLS (desde `voto_limites`, 14 funciones y 15 tablas), sin acceso para `anon`, `authenticated` ni `service_role`, y cero avisos de seguridad de Supabase. La función y los datos van ahí, no en el proyecto de la app.
- El límite gratis es de dos proyectos activos por persona dueña o administradora, sumando todas sus organizaciones (documentación de Supabase).

**Antes del ensayo: falta, cada paso con el sí de Juan**
- Verificar el dominio en la cuenta de GitHub (TXT `_github-pages-challenge-jdvlazio`). Al retirar la dirección, borrar primero el DNS.
- Decidir si se borra el espacio `voto` de prueba (datos inventados) que quedó en el proyecto de la app.
- Tarea programada de avisos: ya no hace falta, los recordatorios están apagados.
- Cargar funciones con horarios del día del ensayo.
- Solo correos inventados, modo prueba apagado al terminar.

**Antes del piloto**
- Límites al pedir códigos: hechos y probados en el computador (16 dic, `limites.sql`, `LIMITES` en `nucleo.mjs`). Por hora: 5 por email desde una misma red, 20 por email en total, 300 por red; sigue la espera de 60 s. En total, **80 por día**, de 7 p. m. a 7 p. m. en Colombia (medianoche UTC, cuando Resend reinicia su cuota). **En internet desde el 16 dic, con el sí de Juan.** Probado allá: la inscripción a 390×844 muestra la espera y el texto nuevo del pase; el sexto pedido del mismo email se rechaza y ofrece el último código.
  - Por qué 80: Resend gratis permite 100 correos por día y 3.000 por mes (resend.com/pricing, 16 dic), y los códigos de la app salen de la misma cuenta. Decisión de Juan: todo gratis hasta que haya festivales. El tope por mes no se controla: 80 diarios lo pasan en unos 38 días seguidos, sin contar los de la app. Sin confirmar que la cuenta siga en el plan gratis. El voto todavía no está conectado a Resend en internet (ver «Envío del código»).
  - **Un solo correo por persona**: el código. Se califica desde el botón del pase. Los recordatorios quedaron apagados (`VOTO_RECORDATORIOS=1` los enciende) y la tarea programada de avisos ya no hace falta.
  - Tope por red, comprobado en internet (16 dic): `cf-connecting-ip` llega con la dirección real. Si el visitante lo inventa, la red de Supabase rechaza el pedido (403); inventar `x-forwarded-for`, `x-real-ip` o parecidos no cambia nada. Supabase no lo documenta: volver a probarlo antes de un piloto. Si falta, la función lo deja en el registro.
  - Los topes de 300 por red y 80 por día no se llenaron en internet; se probaron en el computador.
  - Para una base nueva, las dos migraciones y en este orden: `migracion-limites.sql` (nunca durante una función: bloquea las tablas un momento), páginas, función.
  - Los topes se cambian con `VOTO_LIMITES` (JSON) sin tocar el programa.
  - Queda abierto en internet: una sola persona puede gastar los 80 del día con emails inventados (300 por red es más que 80) y dejar a los demás sin códigos hasta las 7 p. m. Idea para crecer gratis: quien ya entró a la app con su email no necesitaría otro código.
- Envío del código por correo: **publicado y apagado: todavía no se envió ningún correo** (16 dic, con el sí de Juan). Páginas `5afa99b` y función versión 6, idénticas a las del computador. Comprobado en internet: la función arranca, avisa en el registro «Sin VOTO_RESEND_CLAVE», sigue exigiendo el control antirobots y rechaza otros sitios. `correo.mjs`, por la API de Resend, desde `codigo@send.otrofestiv.app`, el mismo remitente de los códigos de la app. Probado con un Resend simulado (`pruebas/correo.test.mjs`, `pruebas/internet.mjs`).
  - Se enciende con un secreto aparte, `VOTO_RESEND_CLAVE`; para apagarlo, borrarlo. Sin él todo sigue igual. Conviene una clave de Resend que solo pueda enviar.
  - El código que sale por correo ya no queda escrito en la base. Los emails inventados (`.test`, `.example`…) nunca salen: se leen en el coordinador, como hasta ahora.
  - Si Resend no lo acepta, la persona ve «No se pudo. Intentá de nuevo.» y puede reintentar enseguida; ese pedido cuenta para los topes. Aceptado no quiere decir que haya llegado a la bandeja.
  - Diseño rehecho (16 dic): Juan rechazó el primero, sin logo ni estilo. Ahora lleva el logo «Otro» blanco y «festiv» ámbar (`web/logo-correo.png`, opaco), fondo y colores de la app y el código como protagonista. Referencias leídas en código: AWS, Linear, Notion, Plaid, Slack y Supabase. Medido a 390 y 320 con `pruebas/correo-marca.mjs`, también sin imágenes y en una simulación de correo aclarado. Sin probar en Gmail ni en Mail reales.
  - El logo se carga de `voto.otrofestiv.app/logo-correo.png`, ya publicado.
  - Código sin salir de la página: en iPhone, Apple lo documenta para Safari con la app Mail (iOS 17 o más). Con la app Gmail las fuentes se contradicen, y con la página en la pantalla de inicio no hay datos: se prueba con el iPhone de Juan. En Android no hay vía documentada de Gmail a una página; Gmail tiene un botón para copiar el código. El campo ya lleva `one-time-code`. Entrar con Google evitaría el código en ambos: idea sin decidir.
  - Diseño y texto **aprobados por Juan** (16 dic).
  - Falta, con el sí de Juan: que cree la clave en Resend, la guarde en Supabase y salga el primero, solo a su email.
- Control antirobots: **exigido en internet** (16 dic, con el sí de Juan). Publicadas las páginas (`aa21f8f`) y la función (versión 4); Juan guardó la clave secreta y un pedido sin prueba ya da `robot` (4 de 4). Juan pidió un código a mano, sin que le apareciera la casilla, y el pedido pasó (`juanda@ejemplo.test` en `voto.pedido`): la clave está bien. Sin probar: el caso en que aparece la casilla, y en qué teléfono y navegador lo hizo Juan. Es Cloudflare Turnstile, plan gratis. Casi nadie lo ve; si Cloudflare duda, aparece una casilla debajo del email y «Enviar código» espera a que se toque. `robots.mjs` (servidor), `web/robots.js` (inscripción), `pruebas/robots.test.mjs` y `pruebas/robots.mjs`.
  - Sin prueba válida no sale ningún código. Si Cloudflare se cae, tampoco: nadie nuevo se inscribe hasta que vuelva; los pases ya hechos siguen. Texto: «No se pudo. Intentá de nuevo.», que ya existía.
  - Probado con las claves públicas de prueba de Cloudflare, a 390 y 320. Con las claves reales, en el computador (16 dic): Cloudflare reconoce la clave guardada y a un navegador automático le pide tocar la casilla, sin dejar salir el código. Sin probar: que una persona pase con las claves reales, un teléfono real y Safari. Frena programas automáticos, no a una persona que pida códigos a mano.
  - Para ponerlo en internet, con el sí de Juan: ya existe la cuenta aparte «Otrofestiv» (dentro del usuario de Cloudflare de Juan, separada de 24·90 FC) con el control «Otrofestiv voto» (Managed, solo `voto.otrofestiv.app`). Las dos claves están en `.local/robots.json`, que no va al repo. La pública ya va en las páginas (`VOTO_ROBOTS_SITIO` al compilar). La secreta está en Supabase como secreto aparte, `VOTO_ROBOTS_SECRETA`, sin tocar `VOTO_CONFIG`. Para apagarlo: borrar ese secreto. En una instalación nueva, primero las páginas y después la clave: al revés, la inscripción se corta.
  - Revisado en internet sin la clave (16 dic): las cuatro páginas abren a 390×844 en Chromium, con el guardado sin conexión activo; la función responde bien a datos malos y rechaza otros sitios.
  - Textos aprobados por Juan (16 dic): «Usá el último código enviado. Podés pedir otro en N h.», «No podemos enviarte un código ahora. Probá en N h.» (minutos si falta una hora o menos), «Mostralo en la entrada. Al terminar la función, calificá desde acá.» y, en Wallet, «Mostralo en la entrada. Al terminar la función, abrí tu pase en la web para calificar.»
- `voto.sesion` con vencimiento y cierre; un acceso por coordinador.
- iPhone: Safari puede borrar lo guardado tras siete días de uso sin abrir el sitio; hace falta Wallet o QR por correo.
- Autorización de datos personales (sin revisar la ley), plazo de borrado, no guardar códigos en claro, `voto` en el respaldo.
- Alojamiento que permita servicios comerciales y encabezados propios (Cloudflare Pages es candidato).
