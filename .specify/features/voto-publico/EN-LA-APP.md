# Coordinador y voluntario dentro de Otrofestiv — propuesta (23 dic 2026)

**Estado: diseño, sin construir. Espera la aprobación de Juan.** Pantallas: `node maqueta-en-la-app/maqueta.mjs <carpeta>`.

## Recorrido

| Momento | Qué pasa |
|---|---|
| Toca la invitación (o escanea su QR) con la app | Se abre Otrofestiv directo en su pantalla |
| Toca la invitación sin la app | Se abre en la web, igual que hoy. No se le exige instalar nada |
| Vuelve a abrir la app | En el inicio aparece «Coordinar FICCI 65» o «Escanear en FICCI 65» |
| Quiere usar la app como público | Toca «Otrofestiv», como en toda la app, y vuelve al inicio |
| Público sin invitación | No ve nada nuevo |
| La invitación deja de servir | La pantalla lo dice (textos que ya existen) y la entrada desaparece del inicio |
| Tiene las dos invitaciones | El inicio muestra la última que usó; la otra se abre desde su enlace |

Textos nuevos, por aprobar: «Coordinar FICCI 65», «Escanear en FICCI 65». En inglés: «Coordinate FICCI 65», «Scan at FICCI 65».

## Cómo se construye

**Decisión: la app abre dentro de sí las páginas de `voto.otrofestiv.app`.** No se copian los módulos a `src/`: habría dos copias que mantener,
y el público cargaría código que no usa. Así, un arreglo del coordinador llega a la web y a la app a la vez, sin pasar por las tiendas.

1. **App web (`src/`)**: recibe la invitación (rol, id del festival, enlace), la guarda en el teléfono y pinta la entrada del inicio. El nombre sale de
   `FESTIVAL_CONFIG`; no consulta la base del voto, así que la CSP no cambia. Solo acepta enlaces de `voto.otrofestiv.app`. Con pruebas y guardián.
2. **Páginas del voto**: «Otrofestiv» vuelve al inicio cuando se está dentro de la app; avisar que una invitación ya no sirve; nombres de sala que no se
   cortan después de una preposición (hoy: «Patio de / Banderas»).
3. **Enlace que abre la app**: `apple-app-site-association` y `assetlinks.json` en `voto.otrofestiv.app/.well-known/`, **solo** para las páginas del
   coordinador y del voluntario. La del público sigue siempre en la web. Android necesita la huella de firma de Play (la tiene Stores).
4. **iPhone**: `associated-domains`, recibir el enlace, permiso de cámara con su texto (por aprobar).
5. **Android**: filtro del enlace en el manifiesto, `allowNavigation` para `voto.otrofestiv.app`, permiso de cámara.
6. **Stores** compila y sube las dos versiones.

Los pasos 4, 5 y 6 exigen versión nueva en las dos tiendas. Sin ella la invitación abre la web: por eso el coordinador **no** sale antes con una
publicación normal, como se había dicho; entraría solo escribiendo una clave a mano. Se recomienda que los dos roles salgan juntos.

## Por probar en teléfonos antes de ofrecerlo

- Cámara dentro de la app, en iPhone y Android.
- Voluntario sin conexión: con la pantalla ya abierta guarda y sube después. **Abrirla en frío sin conexión dentro de la app de iPhone puede no funcionar**
  (depende de que la app deje guardar esas páginas); si falla, se resuelve en el paso 4 o el voluntario abre antes de llegar a la sala.
- Guardar el acta (compartir el archivo) dentro de la app.
- Volver atrás en Android sin cerrar la app.

## Medidas

390×844: entrada centrada, 44 px de alto, 8 px bajo la pista. En 360×640 ocupa el lugar de la pista y el afiche baja a 160 px; el conjunto termina 6 px más
abajo que hoy. En ese tamaño «Otrofestiv» y «¿A cuál festival vas?» ya están pegados en la app publicada: no viene de este cambio.
