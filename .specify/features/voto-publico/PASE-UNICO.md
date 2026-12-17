# Un solo pase para todos los festivales — análisis (16 dic 2026)

Propuesta para decisión de Juan. **Nada construido.** Cuatro revisores independientes y una segunda ronda de réplica con dos de ellos (experiencia y seguridad).

## Recomendación: una identidad y una sola tarjeta neutra
- Tarjeta de Wallet: «Otrofestiv · Tu pase» y una seña personal (iniciales). Sin festival ni fechas: no queda vieja.
- El festival (nombre, marca, obras) aparece en la web y en el lector.
- En el primer escaneo en otro festival se registra la entrada; la persona acepta participar con un toque en la web y ahí puede votar.
- Los dos revisores preferían una tarjeta por festival y cambiaron a esta versión, con condiciones.

## Descartado
- Pase por festival: repite la inscripción.
- Tarjeta que cambia al escanear: el cambio llega después de la puerta y ni Apple ni Google prometen cuándo. Puede sumarse luego, al aceptar participar.

## Condiciones antes del primer pase real
1. QR firmado con un código al azar, reemplazable, sin festival ni id del pase. Formato con versión y varias claves; el lector descarga anulados.
2. Autorización expresa al crear el pase, con prueba guardada, y borrado a pedido. Un abogado confirma si una autorización general para festivales participantes alcanza (Ley 1581, arts. 9 y 12; Decreto 1377, arts. 5, 8 y 11).
3. Cada festival recibe solo sus totales; obras, funciones, voluntarios, acta y clave de coordinación propias. Separar votos y email al cerrar el acta.
4. El lector borra cada QR al confirmarse la subida y muestra los rechazos (hoy `web/lector.js` descarta la cola sin mirarlos).
5. Sesiones con vencimiento.
6. Apple: `webServiceURL`, `authenticationToken` y registro desde la primera tarjeta; sin eso no se puede actualizar después. Probar el cambio de QR en teléfonos reales.
7. El frente aclara que es para votar, no una boleta.

## Volver a una tarjeta por festival si
Un festival exige su marca en el Wallet, el abogado rechaza la autorización general, o el pase empieza a dar entrada o premios (ahí tampoco bastaría esa opción).

## Precedentes
- Comprobados en página oficial: Cineville (una tarjeta, muchos cines, una entrada por función) y Museumkaart (una tarjeta, más de 500 museos).
- Leídos por un solo revisor: Sundance 2026, Tribeca y Sydney 2026 atan el voto a la entrada o credencial; SIFF usa un QR de la función.
- parkrun (código personal permanente): solo en un documento alojado por un tercero; la página oficial no se pudo abrir.
- No se encontró un festival de cine que comparta un pase permanente con otros para votar.
- Apple: en una tarjeta guardada cambia todo menos serie y token, sin garantía de entrega. Google: se modifica por API; no hay frase oficial que confirme el QR.

## Sin dato
Cuánta gente va a dos o más festivales, y si a los directores les importa tener su marca en el Wallet.
