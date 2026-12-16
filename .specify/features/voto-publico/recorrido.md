# Voto del público — recorrido completo (v3, en papel)

Estado: v2 corregida tras dos auditorías; v3 suma formas de pase y arreglos de una función normal (lo nuevo de v3 no está auditado). Sin código. 14 dic 2026.
Alcance: piloto en un festival, salas con señal y al menos una persona en la puerta.

## Principio
Solo vota quien fue escaneado en la puerta de una función de esa obra. El QR da entrada, no votos.
El escaneo nunca frena a nadie: solo registra.

## Decisiones
- **Juan, 15 dic:** Apple Wallet y Google Wallet entran, más opciones prácticas para los menos tecnológicos.
- **Juan, 15 dic:** el voto de cada función cierra a las 12:00 del día siguiente (hora del festival).
- **Juan, 15 dic:** sin tarjeta impresa ni papeleta; todo va por celular.
- **Juan, 16 dic:** en la app, el pase vive en Mi Plan. Si ya está en la billetera del teléfono, que se abra directo ahí. Lugar exacto: por definir con diseño.
- **Juan, 16 dic:** nada más encima del calendario de Mi Plan; el acceso es el ícono QR y la palabra «Votar», junto a la lupa. Reemplaza la fila en Mi Plan (descartada).
- **Aprobado por Juan (16 dic 2026):** «Votar» en la barra del festival, con la misma píldora del selector (solo si el festival tiene voto), y función compacta con el ajuste de hora plegado detrás de «¿Empezó a tiempo?»; con retraso dice «Empezó 5 min tarde». Medido sobre la app publicada (BOGOSHORTS, 390, 375 y 360): el calendario empieza en y=269 en vez de 372 en curso, y en 254 en vez de 278 antes de la función. De 58 festivales ningún nombre se corta: cede primero el año y después la fecha. Dos revisores: se encuentra (4 de 5); la píldora se agregó por su observación y no se volvió a revisar. Duda abierta: el QR debe decir en su primera línea que se le muestra al voluntario. Se aplica con `maqueta-mi-plan/propuesta.mjs` sobre la app real abierta por `real.mjs`.
- **Abrir la billetera, según la documentación:** iPhone, `containsPass` y `passURL` de PassKit: pide código nativo y versión nueva. Android, enlace `pay.google.com/gp/v/object/{emisor}.{objeto}`, documentado para tarjetas de regalo: falta probarlo con el pase genérico y dentro de la app. Google avisa guardados y borrados por `callbackOptions`. Si no hay certeza de que el pase está, se abre el QR en la app.

## 0. Antes del festival
1. Otrofestiv activa el voto y marca las funciones que participan. Sala y hora salen del programa publicado en la app y se congelan 24 h antes.
2. **Voluntarios por invitación individual:** la organización da el correo de cada voluntario y Otrofestiv lo invita. Se puede dar de baja a cualquiera; sus escaneos quedan para revisión. Nada de código compartido.
3. Cartel reutilizable: «Inscríbete en Otrofestiv para calificar las películas. Muestra tu pase en la puerta.» + QR fijo a `otrofestiv.app/votar/<festival>`. Se prueba antes que abra el formulario y no la tienda, en iPhone y Android.
4. Tarjeta de una página para voluntarios (3 pasos).
5. Ensayo de 15 min en la sala real el día anterior, con los voluntarios.
6. El festival publica el enlace de inscripción en sus redes y boletería días antes: en la fila no hay tiempo.
7. Dos voluntarios en las funciones que se esperan llenas.
8. Textos legales: autorización de datos (Ley 1581), casilla «soy mayor de 18», política, reglamento. Validar con abogado.

## 1. Inscripción (una vez por festival)
Con app: ficha del festival → «Mi pase para votar» (si ya tiene sesión con ese correo, no pide código).
Sin app: QR del cartel o enlace del festival → `otrofestiv.app/votar/<festival>`.

1. Escribe su correo o su número de WhatsApp (el correo se normaliza: sin alias «+» ni puntos de Gmail; correos desechables bloqueados).
2. Recibe un código de 6 dígitos (vale 15 min). A los 30 s aparecen «reenviar» y «revisa spam».
3. Acepta la autorización y confirma mayoría de edad.
4. Ve su pase y la frase: **«Guárdalo: captura o billetera. Muéstralo en la puerta de cada función.»** También le llega por correo o WhatsApp.

Si cierra la pestaña: vuelve al enlace con el mismo correo y retoma. Si cambia de celular: correo + código, recupera el mismo pase.

## 2. El pase: un mismo QR, varias formas
La puerta escanea todas igual. La persona escoge la que prefiera:

| Forma | Para quién | Cómo vota |
|---|---|---|
| Apple Wallet | iPhone | enlace del correo, web o app |
| Google Wallet | Android | enlace del correo, web o app |
| App | quien ya usa Otrofestiv | tarjeta en el Plan |
| Correo o captura | cualquier celular, sin instalar nada | enlace del correo |
| WhatsApp | quien no usa correo | enlace por WhatsApp |

- QR con firma asimétrica (Ed25519): `versión | clave | festival | pase | firma`. El lector solo tiene la clave pública: no puede fabricar pases. Sin nombre ni correo.
- **Dos personas, un celular:** la pantalla del pase guarda varios, cada uno con su correo o número.
- El mismo pase puede estar en varias formas a la vez (billetera, correo, captura): es un solo QR y un solo voto por obra.
- Por verificar antes de prometerlo: aprobación y plazo de Google Wallet; costo y alta de WhatsApp; certificado de Apple.

## 3. En la puerta
**Alta (una vez):** el voluntario abre su invitación → entra con su correo → elige su sala. Se descargan la clave pública y las funciones del día.

**Cada función:**
1. El modo puerta muestra la función que toca en su sala. La confirma con un toque; 15 min antes de la siguiente propone cambiar.
2. La función queda grande en pantalla. Si ya terminó hace más de 30 min, avisa.

**Escaneo** (pitido + vibración; nadie se detiene):
- ✓ Registrado (verde).
- ✓✓ Ya registrado (blanco; con la hora de la primera lectura en ese aparato; no suma).
- ⚠ No se lee / otro festival (amarillo): entra igual. «Si no lee, que suba el brillo.»

Varios voluntarios pueden escanear la misma función. Contador en pantalla y aviso «N escaneos sin subir» si se cortó la señal; no deja cerrar sesión con escaneos pendientes.
**Regla del voluntario:** un pase por cada persona que entra.

**Persona sin pase en la fila:** se inscribe con el cartel mientras espera. Si no alcanza, entra igual y no vota.

## 4. Durante la función
Nada.

## 5. Votar
- El voto se abre **30 min después del fin programado**, y los avisos salen a esa hora: si la función se alarga, nadie recibe un aviso en plena película. (Avisos apagados desde el 16 dic: se califica desde el pase.)
- Con app: tarjeta en el Plan + notificación si las tiene.
- A todo pase digital: correo (o WhatsApp) «Califica <obra>» con enlace firmado de un solo uso que abre el voto sin pedir código.
- 1 a 5, un toque; se puede cambiar hasta el cierre.
- Programa de cortos: una tarjeta por corto, cada una opcional. «Obra» = cada corto.
- Un voto por persona por obra en todo el festival; cuenta para la **primera función** escaneada de esa obra.
- Función cancelada: la tarjeta dice «la función se canceló; no hay voto».

## 6. Reglas del servidor
Toda la lógica en funciones de la base, dentro de una transacción; nada en la app.
1. Voto válido solo si hay escaneo de ese pase en una función de esa obra.
2. Único por (pase, obra); cambiarlo reemplaza.
3. Votos imputados a una función ≤ escaneos de esa función.
4. Voto que llega antes que el escaneo (voluntario sin señal): queda **pendiente**, no rechazado.
5. El voto cierra a las 12:00 del día siguiente a la función. Gracia hasta las 18:00 de ese día solo para que suban escaneos atrasados y se validen los votos pendientes; no se reciben votos nuevos; después lo pendiente se descarta.
6. Vale la **hora del servidor**, nunca la del celular.
7. Escaneo fuera de ventana (más de 1 h antes o después) no habilita voto hasta que la organización lo revise.
8. Tope de escaneos por función = aforo de la sala.
9. Cada escaneo guarda: pase, función, voluntario, hora del celular, hora del servidor.

## 7. Organización
- Acceso con cuenta invitada por Otrofestiv. Una persona responsable revisa las alertas.
- Puede reasignar un bloque de escaneos a otra función si el voluntario tenía abierta la equivocada. Los pases que por la hora eran de la primera se quedan. Si es otra obra, esas notas no cuentan y la persona tiene 24 h para calificar la correcta. La última corrección se puede deshacer. Queda auditado.
- Desde las 18:00 hay una hora más, solo para revisar lo dudoso, contar y corregir. El acta sale a las 19:00, o más tarde si una corrección reabrió votos.
- Resultados ocultos hasta que cierre la última función que participa. Si el premio se anuncia en la clausura, la organización elige al activar el voto hasta qué función participa, para que todas cierren antes. Ninguna cifra con menos de 5 votos.
- Alertas (sin identificar personas; se revisan y se declaran, nunca anulan solas): pases creados el mismo día que votan una sola obra; escaneos distintos a menos de 3 s; mismo pase en dos salas a la vez; picos de un voluntario.
- Acta: por obra → votos, promedio, % de entradas que votaron, asistentes contados por el festival frente a escaneados, alertas, funciones sin puerta. Sin datos personales.

## 8. Casos aparte
- Sin celular: entra igual y no vota (va en el reglamento).
- Niños: no votan en el piloto.
- Función cancelada después de abrir el voto: esos votos se anulan y se declaran.
- Función sin voluntario: se declara en el acta; sin escaneo no hay voto (va en el reglamento).

## 9. Riesgo que se acepta (va en el reglamento)
- Alguien escaneado que se va sin ver la obra.
- **A no va, C entra mostrando la captura del pase de A, y A vota.** Se limita con «un pase por persona», el tope de aforo y la alerta de escaneos seguidos; no se elimina.
- Un voluntario cómplice. Se limita con la invitación individual y la baja con revisión.

## 10. Datos personales
Otrofestiv es responsable del vínculo pase–voto; el festival nunca lo recibe. El celular del voluntario no muestra correos y borra su registro al sincronizar. El vínculo se anonimiza en fecha fija tras el acta. Contrato y política: validar con abogado.

## 11. Prueba en casa (2 iPhone, festival privado, enlace secreto, datos aparte)
Recorrido base: A se inscribe en la web → B (voluntario invitado) escanea a A → termina la función → A vota desde el correo.

Casos:
1. A no va, C muestra la captura de A, A vota desde casa → pasa (riesgo aceptado); ver que el acta lo refleje.
2. Varios QR escaneados seguidos → alerta.
3. A vota sin escaneo → no puede.
4. Modo puerta sin invitación → no puede.
5. Escaneo repetido → no suma.
6. B sin señal; A vota antes de que suban los escaneos → pendiente, luego válido.
7. A con la hora del celular cambiada → no afecta.
8. Función equivocada en el lector → la organización reasigna.
9. Función cancelada con votos → se anulan.
10. Misma obra vista dos veces → un voto.
11. Bordes: votar 11:59 y 12:01 del día siguiente; escaneo que sube antes y después de las 18:00.
12. Código a Outlook/Hotmail → cronometrar.
13. Pase recuperado en otro celular → mismo QR, sirve.
14. Voluntario dado de baja con escaneos pendientes → quedan para revisión.
15. Apple Wallet desde Safari sin app.
16. Dos pases en un mismo celular → dos votos, uno por persona.
17. Función alargada → ningún aviso antes de los 30 min.

Pendiente sin Android: Google Wallet y el cartel en Android.
