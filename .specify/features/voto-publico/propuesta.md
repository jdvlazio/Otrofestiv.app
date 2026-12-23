# Voto del público: propuesta sencilla

15 dic 2026. Sale de tres revisiones nuevas de `recorrido.md`. Pendiente de aprobación de Juan. Sin código.

**La promesa:** solo vota un pase que entró a la función.

## Cómo funciona
**Asistente:** 1) saca su pase una vez, con su correo; 2) lo muestra al entrar; 3) al terminar recibe «Califica» y toca de 1 a 5.
**Voluntario:** 1) confirma la función en pantalla; 2) escanea, sin detener a nadie.
**Festival:** 1) elige funciones y voluntarios; 2) recibe el acta.

## Qué recibe el festival
- El ganador, con una regla publicada de antemano.
- Por función: pases escaneados y votos (no es el aforo).
- Para cada director: cuántos calificaron su obra y cómo, desde 5 votos.

## Cambios frente al recorrido
1. **Cómo se gana.** Promedio ajustado: (votos × promedio + m × media del festival) / (votos + m). m se fija en el reglamento antes de empezar. Ejemplo con m = 30 y media 4,0: 20 votos de 4,9 quedan en 4,36; 300 votos de 4,6 quedan en 4,55.
2. **Enlace del voto.** Sirve hasta el cierre, no una sola vez. Abrirlo no vota; solo el toque. Muestra de quién es el pase.
3. **Cuándo se abre.** 10 min antes del fin programado; en obras muy cortas, cuando cierra la entrada (Juan, 23 dic. Antes: 30 min después del fin estimado).
4. **Recordatorio.** Uno, a las 9 a. m., solo a quien fue escaneado y no ha votado. (Apagado desde el 16 dic: un solo correo por persona, el código.)
5. **Conteo aparte.** Alguien distinto del voluntario cuenta asistentes. Si hay más escaneos que personas, esa función no suma hasta que se aclare. Reemplaza las alertas automáticas.
6. **Escaneo sin señal.** La ventana usa la hora del celular corregida con la del servidor; votos y cierre usan la del servidor.
7. **A quién se le escribe.** Solo a pases escaneados. Si el escaneo no ha subido, la persona puede votar desde su pase y queda pendiente.
8. **Error de función.** Misma obra: el voto se conserva. Otra obra: se anula y se reabre 24 h con aviso, antes del cierre general.
9. **Reemplazo de voluntario.** El coordinador invita y da de baja desde su celular.
10. **Obra vista dos veces.** Cuenta la primera función en que vota. El «día siguiente» se mide desde la fecha de inicio programada.
11. **Código de ingreso.** Reenvío a los 60 s; revisar los límites de Supabase y ensayar 50 inscripciones en un mismo wifi.

## Contra las trampas: una regla y tres candados
**La regla:** cada persona que entra vale máximo un voto. Un pase prestado, una captura o un enlace reenviado no crean votos de más: solo cambian quién usa ese voto. La trampa que importa es escanear más pases que personas.

1. **Un pase por persona en la puerta.** El lector solo abre desde 30 min antes hasta 20 min después del inicio, y no acepta pases creados después de ese cierre.
2. **Puerta neutral.** El coordinador asigna la puerta el mismo día. Nadie con relación con una obra en competencia escanea su función.
3. **Cuentas antes del resultado.** Otra persona cuenta asistentes. Si hay más escaneos que personas, la función no suma hasta aclararlo. Límite: en una sala con mucha gente sin pase, unas pocas capturas de más no se notan; por eso hace falta el candado 2.

**Opcional, decidir con datos del piloto:** que solo cuenten para el premio quienes vieron al menos dos obras distintas. Frena al grupo que va solo a votar por su amigo, pero deja fuera a público legítimo de una sola función.

**Descartado:** QR que cambia cada pocos segundos. Frena las capturas enviadas, pero elimina la captura como pase y complica Wallet.

## Orden
1. **Núcleo:** correo, pase en pantalla o captura, escaneo, voto, acta.
2. **Después:** Apple Wallet, luego Google Wallet.
3. **Si hace falta:** WhatsApp, cortos, notificaciones, panel completo.

## Lo que no resuelve
- Un pase prestado: C entra con la captura de A, y A vota.
- 20 amigos que entran de verdad y votan 5. El promedio ajustado reduce su peso; no lo impide.

## Lo que no sabemos
- Cuánta gente vota. Estimación de un revisor, sin datos: cerca del 10 % de la sala, unos 15 votos de 150. Se mide en una función real, sin premio en juego, antes de usarlo en serio.
- Si un voluntario alcanza. Cuenta con supuestos (6 s por pase, 10 min): alcanza hasta la mitad de la sala con pase; más, pide dos.
