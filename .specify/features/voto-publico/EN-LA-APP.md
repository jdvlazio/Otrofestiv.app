# Coordinador y voluntario dentro de Otrofestiv — propuesta (23 dic 2026)

**Estado: probado en el computador; se publica el 23 dic con el sí de Juan (base `voto_equipo`, función versión 20, PR 1848 de la app). Falta probar en iPhone y Android reales; la cámara dentro de la app necesita versión nueva de tiendas (mientras, `otrofestiv.app/equipo` en el navegador).** Pantallas: `node maqueta-en-la-app/maqueta.mjs <carpeta>`.
Reemplaza la primera versión (entrada en el inicio, con enlace): Juan pidió que viva en la cuenta y que el acceso lo dé el correo.

## La idea

Una sola cuenta. En «Cuenta», quien tiene un rol ve los modos: Asistente, Coordinador, Voluntario. Toca uno y la app cambia; vuelve por el mismo lugar.
Quien no tiene rol ve la cuenta igual que hoy.

**El rol es de la persona, no del festival que tenga abierto.** Por eso aparece desde cualquier festival y funciona aunque el suyo no esté montado.
No hay acceso «provisional»: es el mismo acceso, con el programa todavía vacío.

## Qué hacen las apps grandes

- **Airbnb**: el cambio entre viajar y hospedar está en el perfil, y lo ve solo quien hospeda. Los coanfitriones se invitan por correo o teléfono, con niveles
  de permiso; la invitación vence a los 14 días. https://www.airbnb.com/help/article/3546 · https://www.airbnb.com/help/article/1534
- **Facebook**: se cambia de perfil desde el menú de la cuenta. https://www.meta.com/help/connected-experiences/2184734935060605/
- **Luma**: quien recibe en la puerta tiene un rol propio, solo para escanear. https://help.luma.com/p/check-in-guests-for-in-person-events
- **Eventbrite**: hace lo contrario, una app aparte para organizadores. Es lo que Juan no quiere.

## La vida de un festival

| Momento | Qué ve el coordinador |
|---|---|
| Otrofestiv acuerda con el festival y registra el correo | Inicia sesión y ya tiene la fila «Coordinador», en cualquier festival abierto |
| Sin programa | «Todavía no hay funciones». Puede invitar voluntarios; las salas se asignan después |
| Se publica el programa | Las funciones aparecen solas |
| Terminó | Queda para consultar el acta |
| Edición siguiente | Es otro festival, con permisos nuevos. El equipo no se hereda solo |

## Cómo se construye (revisado por un Senior Dev)

1. **Registro** en la base del voto: festival, correo, rol, activo. Otrofestiv da de alta coordinadores; el coordinador, voluntarios.
2. **Confianza**: la app manda su sesión una vez; el servidor del voto le pregunta a la base de la app de quién es el correo (como ya hace el reloj en `watch-auth`)
   y da una sesión propia. El rol se revisa en cada pedido: quitarlo corta de inmediato.
3. **Pantallas en `otrofestiv.app/equipo/`**: mismo origen, misma sesión, y Android no las saca al navegador. Con su propio ingreso por correo para quien
   entra desde el navegador, donde la app muestra la página de tiendas. El código no se carga en la app del público.
4. **Cuidado con el service worker**: el de la app borra los demás cachés y recarga las páginas abiertas al publicar (`sw.js:30-43`). Hay que exceptuar
   `/equipo/`, o una publicación cortaría un escaneo.
5. **Cola sin conexión** por voluntario y no por sesión, para no perder escaneos al renovarla.
6. Hoy el servidor rechaza un festival sin funciones (`programa/revisar.mjs:19`): hay que permitirlo.

| Sin versión nueva en las tiendas | Con versión nueva |
|---|---|
| Los modos en la cuenta, el coordinador completo y el voluntario en el navegador | La cámara dentro de la app; abrir sin señal en iPhone |

Orden: registro y sesión → festival vacío que recibe programa → coordinador → modos en la cuenta → voluntario → tiendas → retirar los enlaces con clave.

## Riesgos y respuesta

- **Correo mal escrito**: «Todavía no entró» junto al nombre; vence a los 14 días sin ingreso.
- **Usa otro correo**: vale el que muestra su Cuenta.
- **Rol quitado con el teléfono sin señal**: lo escaneado después de la baja va a revisión.
- **Averiguar quién es coordinador**: cada quien consulta solo su propio correo.
- **La clave de «festival en revisión» no sirve para esto**: está en el código público (`src/view/sheets.js:55`). Frena un accidente, no a alguien decidido.
- **Cuenta de demostración de Apple**: tiene código fijo; nunca recibe un rol real.
- **Muchos ingresos el mismo día**: los códigos por correo tienen cupo diario. Los voluntarios entran días antes.
- **Guardar correos de voluntarios** es dato personal: va en el texto de datos que falta revisar con abogado.

Sin verificar: cámara, guardar el acta y uso sin conexión en teléfonos reales; duración de las sesiones; paso de festival vacío a festival con programa.

## Textos por aprobar

Asistente · Coordinador · Voluntario · Email · Invitar · «Todavía no entró» · «Van a aparecer acá cuando tengamos el programa. Ya podés invitar voluntarios.»

## Dar de alta a quien coordina (Otrofestiv)
Desde `prototipo/`: `node alta.mjs crear <id> "<nombre>"` (el id que va a tener el festival en la app), `node alta.mjs sumar <id> <email>`,
`node alta.mjs` para ver quién entró, `node alta.mjs quitar <id> <email>`. No se envía correo: hay que avisarle. El email es el de su cuenta
de Otrofestiv. Tiene 14 días para el primer ingreso; si se le pasan, se lo vuelve a sumar.

## Orden para publicar
1. Migración `migracion-equipo.sql`. 2. Función `voto`. 3. PR de la app. 4. Páginas de `voto.otrofestiv.app`. Volver atrás: revertir el PR y
desplegar la función anterior; la base se deja como está.
