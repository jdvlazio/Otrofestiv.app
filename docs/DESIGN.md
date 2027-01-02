# DESIGN.md — Contrato normativo de diseño · Otrofestiv

> Fuente de verdad **visual** de la app. Es a los cambios de CSS lo que `CLAUDE.md`
> es a la arquitectura. **Antes de cualquier cambio de CSS en componentes de lista,
> leer este documento.**
>
> Mantenido a mano (no autogenerado). Cada decisión canónica nueva la aprueba el
> Product Owner (Juan) antes de implementarse.

---

## 0 · Regla de uso (LEER PRIMERO)

> **Antes de cualquier cambio de CSS en componentes de lista, leer este documento.
> Cualquier valor que no esté aquí requiere decisión explícita del Product Owner
> antes de implementar.**

Corolarios:
- No introducir valores nuevos de color/tamaño/peso para datos ya tipados aquí
  (título, venue/meta, sección, hora). Si un componente necesita desviarse, es una
  **excepción** y va a la §5 con su razón — aprobada por el PO.
- Cero valores raw de spacing/tipografía/radio: todo vía `var(--…)` (regla heredada
  de CLAUDE.md). Las excepciones raw existentes están listadas en §5.
- Este documento describe el **canónico aprobado**, no el estado histórico. Si el
  código difiere, el código está mal.
- **Fuente ejecutable de la verdad**: cada regla de diseño tiene un guardián en
  `validate.py` (o un `.spec.js` de Playwright) que rompe el build si se viola.
  Este doc es la referencia legible; los guardianes son la aplicación. Índice de
  guardianes de diseño en §8 (por tema) y en los comentarios de `validate.py`.

---

## 1 · Tokens del sistema

Valores resueltos, extraídos de `:root` en `index.html`.

### Spacing (escala base-2)
| Token | Valor | Uso |
|---|---|---|
| `--sp-1` | 4px | micro: gaps inline, separaciones mínimas |
| `--sp-2` | 8px | xs: gaps entre elementos, padding vertical de ítems |
| `--sp-3` | 12px | sm: padding componentes pequeños |
| `--sp-4` | 16px | md: **margen lateral de toda la app**, pantallas y hojas (`tests/margen-unico.spec.js`) |
| `--sp-5` | 24px | lg: padding secciones y contenedores |
| `--sp-6` | 32px | xl: separación entre secciones |
| `--sp-7` | 48px | empty-state hero |
| `--sp-btn` | 14px | padding vertical de botones primarios full-width |

### Tipografía — tamaños
| Token | Valor | Uso típico |
|---|---|---|
| `--t-badge` | 8px | badges diminutos |
| `--t-xs` | 9px | metadata densa (excepción calendario) |
| `--t-label` | 10px | etiquetas, **sección (terciario)** |
| `--t-sm` | 11px | **venue/meta (secundario)**, subtítulos |
| `--t-caption` | 12px | captions |
| `--t-base` | 13px | **título (primario)**, cuerpo |
| `--t-md` | 16px | hora destacada, inputs (anti-zoom iOS) |
| `--t-lg` | 20px | números de día, headings |
| `--t-display` | 30px | display |
| `--t-icon` | 15px | íconos inline (corazón) |
| `--flag-size` | 13px (= `--t-base`) | flags/emojis de país |

### Tipografía — pesos
| Token | Valor | Uso |
|---|---|---|
| `--w-thin` | 400 | **texto secundario (venue/meta)** — peso base |
| `--w-regular` | 500 | cuerpo intermedio |
| `--w-semi` | 600 | **sección (terciario)**, énfasis suave |
| `--w-bold` | 700 | **título (primario)**, separador de hora |
| `--w-display` | 800 | display / wordmark |

> Nota de naming: `--w-thin` = 400 es el peso **base** del cuerpo (el nombre "thin"
> es un legado del token, no implica un peso ultraligero). Es el peso canónico del
> texto secundario.

### Radios
| Token | Valor |
|---|---|
| `--r-sm` | 4px |
| `--r-md` | 8px |
| `--r` | 12px |
| `--r-sheet` | 28px (squircle generoso — 18 jul 2026) |
| `--r-pill` | 999px |

### Color — superficies (NEGRO TOTAL, Juan 30 dic 2026)
Fondo negro absoluto y grises con un azul que apenas se intuye (B≥G≥R). Reemplaza
los negros cálidos del 18 jul: en las fichas abiertas se leían café. Los únicos
colores de la app son el ámbar, los semánticos y el tinte del afiche. Tono cálido
PROHIBIDO en superficies y textos (guardián `[cool-neutrals]`). La hoja está en el
límite de lo que se separa del fondo: no oscurecerla más.
| Token | Valor |
|---|---|
| `--bg` | #000000 |
| `--surf` | #040405 |
| `--surf-2` | #070809 |
| `--surf-3` | #0F1012 |
| `--card-a` | #0C0D0F |
| `--card-b` | #121315 |
| `--card-p` | #040405 |

### Color — bordes (dos niveles semánticos)
| Token | Valor | Uso |
|---|---|---|
| `--bdr` | #1C1D20 | chrome estructural: nav, headers, separadores fuertes |
| `--bdr-l` | #111214 | separación de contenido: filas de lista (el tono de TODA divisoria de lista) |

### Color — texto
| Token | Valor | Contraste sobre `--bg` | Rol |
|---|---|---|---|
| `--white` | #F3F3F4 | ~19:1 | **primario** (título) |
| `--white-60` | rgba(243,243,244,.6) | ~9:1 | **terciario** (sección) |
| `--white-65` | rgba(243,243,244,.65) | — | variantes |
| `--white-45` | rgba(243,243,244,.45) | — | deshabilitado |
| `--white-30` | rgba(243,243,244,.3) | — | muy tenue |
| `--gray` | #8E9196 | **~6.6:1 (pasa WCAG AA)** | **secundario** (venue/meta) |
| `--gray2` | #54575C | **~2.9:1 (falla AA)** | de-énfasis fuerte / íconos no críticos |
| `--gray3` | #45484D | — | placeholders de input |

### Color — acentos
| Token | Valor | Uso |
|---|---|---|
| `--amber` | #F59E0B | acento primario, hora, CTA, estado activo |
| `--amber-d` | #D97706 | amber oscuro |
| `--green` | #15915C | "en curso" / visto / ahora |
| `--charla` / `--taller` / `--encuentro` | #A45BC6 / #53B8B0 / #C1C4C9 | actividades: morado, jade, plata. Dueño: `familiaActividad()`; sin azul, guardián `[sin-azul]` (Juan, 30 dic 2026) |
| `--bol-*` | macizos | papel de la boleta del calendario, uno por familia y estado |
| `--red` | #E6383C | conflicto / destructivo |
| `--yellow` | #E5A020 | duración larga / advertencia |
| `--black` | #000 | texto sobre amber (CTA) |

Opacidades de amber disponibles: `-06 -08 -10 -12 -20 -30 -35 -40 -50 -55 -60 -70 -85`.
Familias análogas para green / red / yellow / overlay.

### Transiciones
| Token | Valor | Uso |
|---|---|---|
| `--tr-fast` | 100ms ease | hover de color |
| `--tr-base` | 150ms ease | micro-interacción (botones, badges) |
| `--tr-smooth` | 200ms ease | overlays, opacidades |
| `--tr-enter` | 300ms ease-out | entradas al DOM |
| `--sheet-in` | transform .38s cubic-bezier(.34,1.56,.64,1) | apertura SPRING de TODO bottom-sheet |
| `--sheet-out` | transform .3s cubic-bezier(.32,0,.67,0) | cierre ease-in de TODO bottom-sheet |

Los 9 bottom-sheets usan `--sheet-in`/`--sheet-out` (guardián `[sheet-spring]`);
un sheet nuevo con curva propia rompe el build.

### Pósters (ratio 2:3)
| Token | Dimensión | Uso |
|---|---|---|
| `--poster-xs-w/h` | 17 % del ancho, entre 56 y 72 (66×99 a 390) | toda lista (Programa, Intereses, Planear, Mi Plan, buscador, prioridades, sede, «Tus mejores») |
| `--poster-md-w/h` | 72×108 | chip standalone (prio strip) |
| `--poster-lg-w/h` | 25 % del ancho, entre 96 y 112 (98×146 a 390) | ficha (con las funciones que tenga) y calificar |

**Calificar tras ver (1 ene 2027).** Las estrellas y su pista van junto al póster, alineadas con el título y al pie de él; los botones quedan debajo. La pregunta «¿La calificás?» no se ve: es el nombre del control para el lector de pantalla. Es la ÚNICA hoja de calificar: la abren el check-in, la ficha, Intereses y el Diario. Bajar la nota a cero y guardar la quita. Lo vigilan `tests/calificar-compacto.spec.js` y `tests/calificar-una-hoja.spec.js`.

Dos tamaños que crecen con el teléfono (1 ene 2027, `[poster-dos]`): el póster lidera la fila y la
ficha sin agrandar textos ni botones. Ninguna lista ni hoja escribe su medida a mano.

Junto a un póster, el texto arranca SIEMPRE en su borde de arriba, nunca centrado (Juan, 1 ene 2027;
lo mide `tests/texto-arriba.spec.js`).

### Fuente
`--font: 'Plus Jakarta Sans', sans-serif;` (con fallback calibrado `Plus Jakarta Sans Fallback`).

---

## 2 · Componente canónico `film-list-item`

Cuatro contextos muestran una película en lista (Programa, Intereses, Planear,
Mi Plan). Comparten un **núcleo canónico** y difieren solo en **variantes
controladas por contexto**.

### 2.0 · Núcleo constante (los 4 contextos)

| Elemento | Valor canónico |
|---|---|
| **Poster** | `--poster-xs` (66×99 a 390) · `border-radius:var(--r-sm)` · `background:var(--surf-2)` |
| **Título** | `font-size:var(--t-base)` · `font-weight:var(--w-bold)` · `color:var(--white)` |
| **Venue/meta** | `font-size:var(--t-sm)` · `font-weight:var(--w-thin)` · `color:var(--gray)` |
| **Sección** (donde aplique) | `font-size:var(--t-label)` · `font-weight:var(--w-semi)` · `color:var(--white-60)` |
| **gap interno** | `var(--sp-3)` |
| **align-items** | `flex-start` |
| **Offset horizontal del poster** | **16px** desde el borde de pantalla en los 4 (vía padding del item o del contenedor — ver §2.6) |

### 2.0.1 · Variantes por contexto

| Variante | Hora | Acciones | Divisor |
|---|---|---|---|
| **`--program`** (`.plist-item`) | header sticky agrupador (`.plist-time-hdr`, `t-label`/`w-bold`/`amber`) — agrupa funciones del mismo slot | ♥ corazón (toggle watchlist) | **sin divisor por item** |
| **`--interests`** (`.int-item`) | — (no aplica; muestra días/próxima) | 🔖 priorizar + ♥ Intereses | **sin divisor por item** |
| **`--plan-edit`** (`#ag-result .saved-item`, Planear) | **protagonista en info**: `t-md`/`w-bold`/`amber`, dentro de `.saved-info` arriba del título | Cambiar (switch, gris) + Quitar (X, rojo) | **sin divisor por item** — agrupa por día (border-top en day landmark) |
| **`--plan-saved`** (`.mplan-row`, Mi Plan) | **protagonista en info**: `t-md`/`w-bold`/`amber`, dentro de `.mplan-ri` arriba del título (tappable, sin subrayado) | Quitar (X, rojo) | **sin divisor por item** — agrupa por día |
| **`--plan-saved`** (`.suggestion-item`, Sugerencias en Mi Plan) | **protagonista en info**: `t-md`/`w-bold`/`amber`, dentro de `.suggestion-info` arriba del título | + Añadir / ↩ Restaurar (`.suggestion-add`, pill) | **sin divisor por item** |

> **Decisiones A–D (PR sistema unificado, aprobadas por el PO):**
> - **A — Hora:** Planear y Mi Plan unifican a `t-md`/`w-bold`/`amber` dentro de info, arriba del título. Mi Plan pierde el subrayado punteado de la hora — sigue tappable (`toggleFilmAlternatives`); el affordance es el contexto, no el subrayado.
> - **B — Offset horizontal:** **16px** en los 4. Programa y Planear ya estaban; Intereses bajó 32→16 (item flush, `.ag-view` aporta los 16) y Mi Plan 29→16 (la lista del día salió del card `.mplan-wrap`).
> - **C — align-items:** `flex-start` en los 4 (Mi Plan dejó de ser `center`).
> - **D — Divisor:** Planear y Mi Plan **agrupan por día sin divisor por item**. Programa e Intereses mantenían la raya; **se retiró el 30 dic 2026** (Juan): ninguna lista de obras la lleva. Separa el aire: 24 px entre pósters (`padding-block: sp-3`) en las cinco.

### 2.1–2.5 · Anatomía por contexto

Valores **canónicos aprobados** por contexto:

### 2.1 · `.plist-item` — Programa día (lista de horarios)

| Clase | Propiedades canónicas |
|---|---|
| `.plist-item` | `display:flex; align-items:flex-start; gap:var(--sp-3); padding:var(--sp-3) var(--sp-4)` |
| `.plist-poster` | `--poster-xs; border-radius:var(--r-sm); background:var(--surf-2); object-fit:cover; flex-shrink:0` |
| `.plist-info` | `flex:1; min-width:0` |
| `.plist-title` | **`font-size:var(--t-base); font-weight:var(--w-bold); color:var(--white)`**; `margin-bottom:2px; display:flex; align-items:center; gap:var(--sp-1)` |
| `.plist-title-txt` | `flex:1; min-width:0` + ellipsis |
| `.plist-meta` | **`font-size:var(--t-sm); font-weight:var(--w-thin); color:var(--gray)`**; `margin-bottom:var(--sp-1)` |
| `.plist-sec` | **`font-size:var(--t-label); font-weight:var(--w-semi); color:var(--white-60)`**; `margin-top:2px; letter-spacing:.2px` |
| `.plist-heart` | `font-size:var(--t-icon); color:var(--amber); padding:6px; border-radius:50%; align-self:center` |
| `.plist-time-hdr` | **`font-size:var(--t-label); font-weight:var(--w-bold); color:var(--amber)`**; `padding:var(--sp-1) var(--sp-3) var(--sp-1); background:var(--surf); border-top:1px solid var(--bdr); letter-spacing:.5px; position:sticky` — **sin border-bottom**. `background:var(--surf)` **requerido por `position:sticky`** — sin él el texto flota sobre posters al scrollear |

> **«Plan» es un nombre, no un sustantivo común** (16 ago 2026). «Mi Plan» es un
> concepto de la app, así que la palabra va **en mayúscula siempre**, incluso en
> posesivo: «en tu Plan», «Fuera de tu Plan», «armar tu Plan». Convivían 20
> strings con mayúscula y 36 con minúscula —y la misma frase escrita de las dos
> formas según el día (`plan_en_tu_plan` «En tu Plan» vs `toast_en_tu_plan` «en tu
> plan»)—. Se eligió esta regla sobre la alternativa («mayúscula solo cuando
> nombra el objeto») porque ésta **se puede verificar sola**: la vigila
> `[plan-concepto]`, que cubre las 3 locales y el fallback estático de
> `index.html`. No toca «Planear», «planner», «Planejar» ni los verbos.

> **La ley de los dos gestos** (16 ago 2026, revisión de UX Writer). El **corazón
> lleno** significa siempre «está en tus Intereses; tocá para sacarlo» — en la
> grilla, en la lista, en la ficha, en Intereses y en Planear. La **✕** significa
> siempre «sale de esta lista» y nunca borra más que la lista donde estás parado
> (Mi Plan, disponibilidad). Nacieron de un choque real: la ✕ de Planear borraba
> interés, prioridad y vista con el mismo icono que en Mi Plan solo saca del plan
> — dos mutaciones muy distintas, y la destructiva era la que menos avisaba. En el
> mismo movimiento, la fila de Intereses ganó el corazón que le faltaba: era la
> única lista de la app que no se podía podar desde donde se lee.

### 2.2 · `.int-item` — Intereses

| Clase | Propiedades canónicas |
|---|---|
| `.int-item` | `display:flex; align-items:flex-start; gap:var(--sp-3); padding:var(--sp-3) var(--sp-4)` |
| `.int-item-poster` | `--poster-xs; border-radius:var(--r-sm); background:var(--surf-2); flex-shrink:0` |
| `.int-item-info` | `flex:1; min-width:0` |
| `.int-item-title` | **`font-size:var(--t-base); font-weight:var(--w-bold); color:var(--white)`**; `margin-bottom:2px` |
| `.int-item-days` | `margin-bottom:2px; line-height:1.3` |
| `.int-item-meta` | **`font-size:var(--t-sm); font-weight:var(--w-thin); color:var(--gray)`**; `margin-bottom:var(--sp-1)` |
| `.int-item-sec` | **`font-size:var(--t-label); font-weight:var(--w-semi); color:var(--white-60)`**; `margin-bottom:var(--sp-1)` |
| `.int-item-actions` | `display:flex; flex-direction:column; align-items:center; gap:var(--sp-1); align-self:center` — **dos** controles: prioridad (`.int-prio-btn`) + Intereses (`.int-wl-btn`, corazón lleno ámbar) |

### 2.3 · `#ag-result .saved-item` — **Planear** (plan calculado, variante `--plan-edit`)

> ⚠️ `.saved-item` se renderiza vía `mkAgendaRow` **solo en Planear** (`#ag-result`),
> NO en Mi Plan. Mi Plan usa `.mplan-row` (§2.5). Los valores abajo son los
> overrides scoped a `#ag-result`; la regla base `.saved-item` (sin scope) es legado.

| Clase | Propiedades canónicas (`#ag-result`) |
|---|---|
| `.saved-item` | `display:flex; align-items:flex-start; gap:var(--sp-3); padding:var(--sp-3) 0; border-bottom:none` (agrupa por día) |
| `.saved-time` (hora, dentro de `.saved-info`) | **`font-size:var(--t-md); font-weight:var(--w-bold); color:var(--amber)`**; `margin-bottom:2px; letter-spacing:normal` |
| `.saved-info` | `flex:1; min-width:0` |
| `.saved-title` | **`font-size:var(--t-base); font-weight:var(--w-bold); color:var(--white)`** |
| `.saved-venue` | **`font-size:var(--t-sm); font-weight:var(--w-thin); color:var(--gray)`**; `margin-top:2px` |
| `.lb-poster`/`-ph` | `--poster-xs; border-radius:var(--r-sm)` |
| `.col-end` acciones | Cambiar (`.ag-fi-btn`, switch, gris) + **Intereses** (`.ag-fi-btn.wl`, corazón lleno, `color:var(--amber)`). En las cards el ícono va **sin disco** (30 dic 2026); el toque sigue en 44 px |
| `.ag-day-band` (day landmark) | Banda sólida `surf-2` a sangre, igual que el separador de horas de Programa (`.plist-time-hdr`): día en `t-label`/`w-bold`/ámbar con tracking `.1em`, sin conteo (1 ene 2027: las obras están debajo y el total arriba), y **`position:sticky`** — sin el sticky no ancla nada. `.first` con `margin-top:sp-3`. |
| ~~`.ag-day-label`~~ | **Retirada el 18 ago 2026.** La reemplazó `.ag-day-band`; sus reglas quedaron huérfanas en el CSS (cero usos en `src/`) y esta tabla siguió documentándolas medio día — el doc describía una pantalla que ya no existía. |

### 2.5 · `.mplan-row` — **Mi Plan** (lista del día, variante `--plan-saved`)

> La lista del día vive **fuera** del card `.mplan-wrap` (que conserva solo el
> calendario semanal) → lista plana alineada con los otros tabs (poster a 16px).

| Clase | Propiedades canónicas |
|---|---|
| `.mplan-row` | `display:flex; align-items:flex-start; gap:var(--sp-3); padding:var(--sp-3) 0; border-bottom:none` (agrupa por día) |
| `.mplan-row.active` | `background:var(--amber-08)` (sin border-left que desplace) |
| `.mplan-ri` (info) | `flex:1; min-width:0` — contiene hora → endtime → título → venue |
| `.mplan-t1` (hora, tappable) | **`font-size:var(--t-md); font-weight:var(--w-bold); color:var(--amber)`**; `margin-bottom:2px`; **sin subrayado**; `data-action="toggleFilmAlternatives"` (Cambiar) |
| `.mplan-t2` (endtime/★/en curso) | `font-size:var(--t-xs); color:var(--gray2)` |
| `.mplan-rtitle` | **`font-size:var(--t-base); font-weight:var(--w-bold); color:var(--white)`** |
| `.mplan-rvenue` | **`font-size:var(--t-sm); color:var(--gray)`** |
| `.col-end` acción | Quitar (`.ag-fi-btn.del`, X) |
| `.mplan-list-hdr` (day landmark) | el mismo rótulo que Sugerencias (`.suggestion-day-lbl`): `t-md`/`w-semi`/`white`, al filo del póster, sin conteo ni borde (1 ene 2027) |
| `.count-badge.cb-neutral` | El número solo, en gris, sin anillo ni fondo (30 dic 2026). `cb-amber`/`cb-green` conservan su píldora: son estados |

### 2.6 · Mecánica del offset de 16px

El poster queda a 16px del borde en los 4, pero la fuente del inset difiere:
- **Programa**: contenedor `.programa-list` flush (0) + item `padding-left:var(--sp-4)` = 16.
- **Intereses / Planear / Mi Plan**: viven dentro de `.ag-view` (`padding-x:var(--sp-4)` = 16); el item va flush (`padding-x:0`) y hereda los 16 del contenedor.
- Mi Plan: la lista se sacó del card `.mplan-wrap` para no sumar el borde del card al inset.

### 2.7 · `.mplan-wk-block` — Mi Plan, calendario semanal (EXCEPCIÓN — ver §5)

Bloque posicionado en absoluto sobre una timeline px-precisa, con fondo teñido.
**No sigue el canónico de listas planas** por su contexto de densidad.

| Clase | Propiedades (excepción documentada) |
|---|---|
| `.mplan-wk-block` | `position:absolute; padding:5px 10px` (raw, ver §5); **boleta**: esquinas mordidas con `mask` (6px), sin filete ni radio; relleno `--tk` macizo (`--bol-obra`, `--bol-prio`, `--bol-charla`, `--bol-taller`, `--bol-encuentro`, `--bol-curso`, `--bol-elegida`). **Es la forma de TODO el calendario** (Juan, 27 dic 2026): también `.mplan-wk-open` (abierta), `.mplan-wk-ghost` y `.mplan-wk-tail` (retraso, salida) y la imagen de «Compartir» (`_boleta()` en `share.js`). Ningún filete lateral |
| `.mplan-wk-time` | `font-size:var(--t-xs); color:var(--white-60)` — neutro sobre fondo amber-tinted (EXCEPCIÓN) |
| `.mplan-wk-title` | `font-size:var(--t-sm); font-weight:var(--w-semi); color:var(--white); line-height:1.3` |
| `.mplan-wk-venue` | `font-size:var(--t-xs); color:var(--white-60); margin-top:3px` — `t-xs` (EXCEPCIÓN al `t-sm` canónico) |

---

## 3 · Decisiones de diseño aprobadas (canónicas)

Aprobadas por el PO. Ya reflejadas en §2 y aplicadas en `index.html`.

| # | Componente · propiedad | Canónico |
|---|---|---|
| 1 | `.plist-item` padding | `var(--sp-2) var(--sp-4)` (8/16) — paridad lateral con `.int-item` |
| 2 | `.plist-meta` | `gray` / `w-thin` 400 / `t-sm` 11px |
| 3 | `.plist-sec` | `t-label` 10px / `white-60` / `w-semi` (ya conforme — sin cambio) |
| 4 | `.int-item-meta` | `gray` / `w-thin` 400 / `t-sm` 11px |
| 5 | `.int-item-sec` | `t-label` 10px / `white-60` / `w-semi` (sube de `t-xs` a `t-label`) |
| 6 | `.saved-venue` | `gray` / `w-thin` 400 **explícito** / `t-sm` 11px |
| 7 | `.plist-poster` bg | `var(--surf-2)` (antes `surf-3`) — paridad con `.int-item-poster` |
| 8 | `.plist-time-hdr` | `background:var(--surf)` (requerido por `position:sticky`), sin `border-bottom`, `border-top:1px solid var(--bdr)`, `font-weight:var(--w-bold)` (700, antes 800) |
| 9 | `.mplan-wk-venue` | **EXCEPCIÓN** — contexto calendario denso, valores propios (`t-xs`) |
| 10 | `.mplan-wk-time` | **EXCEPCIÓN** — `gray` sobre fondo amber-tinted |

### Card o sección — la regla del contenedor (17 ago 2026)

Contada sobre la app entera: **solo 5 componentes usan fondo de card**
(`card-a`/`card-b`), y ninguno es una sección de contenido.

| Componente | Qué es |
|---|---|
| `.ag-film-item` | un ÍTEM (una fila de película) |
| `.ag-summary` | un RESUMEN (una unidad de datos) |
| `.film-alts` | un PANEL que se abre encima |
| `.filter-drop` | un MENÚ |

Las secciones de contenido —Prioridades, Intereses, Sugerencias, Diario, el día
de Mi Plan— son **todas planas**: solo margen y su banda `sec-hdr` a sangre
(x=0, ancho completo). Sus filas (`.suggestion-item`, `.int-item`) usan
**padding horizontal cero**, así que el contenido arranca en el margen de la app
(16px) y todas las listas quedan alineadas entre sí.

> **Regla:** card = una cosa individual o una superficie que aparece encima.
> Sección = una lista de cosas, con su banda. La urgencia de una sección se
> comunica con el LENGUAJE de advertencia (icono `alert` + badge ámbar), no con
> un borde.

`.checkin-wrap` («Sin confirmar») era la única violación: card entre dos
secciones planas, con una píldora inline de encabezado que flotaba a 17px
mientras sus filas arrancaban a 33 — 16px de desajuste y un tercer estilo de
encabezado inexistente en el resto de la app. Migrada a sección plana el 17 ago.

**Rationale del color secundario (`gray` #888 sobre `gray2` #555):** `#555` da
~2.7:1 de contraste sobre `--bg` → **falla WCAG AA** (mín. 4.5:1 para texto pequeño).
`#888` da ~5.6:1 → **pasa AA**. A 11px + peso 400, la legibilidad pesa más que el
de-énfasis extremo. Por eso el canónico de venue/meta es `gray`.

---

## 8 · Modernización visual (campaña 18 jul 2026)

Rediseño aprobado por el PO, en producción, cada pieza con su guardián ejecutable.

### 8.0 · Orden de los botones de un modal (`[modal-orden]`)
`.conflict-modal-btns` es `flex-direction:column`, así que **el orden del DOM es
el orden vertical**. La regla: el **botón de escape va siempre último**, debajo
del que confirma.

Dos razones, las dos medidas. Una, la consistencia: había tres emisores
(`feedback.js::showConflictModal`, `feedback.js::_showModal` —el genérico, con
seis llamadas— y `handlers.js::confirmReplace`) y el tercero los ponía al revés.
Medido con rects a 390×844: «SACAR DE MI PLAN» daba Sacar en y=423 y Cancelar en
y=471; «¿REEMPLAZAR FUNCIÓN?» daba Cancelar en y=460 y «Sí, reemplazar» en
y=497. En móvil el pulgar aprende una posición, y esta cambiaba según el modal.

Dos, la seguridad: con el escape abajo, el toque accidental más probable —el de
la zona donde descansa el pulgar— es el inofensivo. Es además el idiom de la
action sheet de iOS, que es la forma que este modal ya tiene (`.cancel` es texto
gris sin fondo, subordinado).

### 8.1 · Chrome de vidrio (`[chrome-glass]`)
El chrome (topbar + nav inferior) es **una lámina de vidrio translúcido**, no un
muro. `.topbar::before` y `.main-nav` (fixed) llevan `background:rgba(14,13,12,.5/.55)`
+ `backdrop-filter:blur(28px) saturate(200%)` → el contenido pasa como color
difuminado bajo el chrome. Reglas: **alpha ≤ 0.6** y `backdrop-filter` presente;
**cero `border` opaco** en las piezas del chrome (topbar, nav, mode-bar, nav-row,
hdr-ag, fs/pv/search headers). El chrome se separa por aire y jerarquía, no por líneas.

### 8.2 · Motion — sheets, skeletons, bloom (`[sheet-spring]`)
- **Sheets**: apertura `--sheet-in` (spring con mini-rebote), cierre `--sheet-out`
  (ease-in). Los 9 bottom-sheets suscritos; curva propia = build roto.
- **Skeletons**: `.poster-card`/`.plist-poster`/`.c-film-thumb` muestran un shimmer
  (`@keyframes poster-skel`, 8 ciclos, anulado por `prefers-reduced-motion`)
  mientras carga la imagen; la imagen hace fade-in encima.
- **Bloom ambiental**: el color de la ficha (§8.4) FLORECE con `--amb-o` (@property,
  transición .6s), no aparece de golpe; prewarm del muestreo en `pointerdown`.

### 8.3 · Color ambiental de la ficha (`[poster-ambient]`)
El header de la ficha respira el color dominante del póster. `posterAmbient()` en
`view/helpers.js` es el **ÚNICO sampler** (canvas 24×24, dominante por ÁREA
`sat×frecuencia` con piso .12, clamp sat ≤.55 / lum .30–.42 a la paleta). CORS
negado o data-URI → fallback al acento de sección. `getImageData` fuera de
helpers.js o `--amb` a mano = build roto. Safari iOS: muestrear con URL propia
(TMDB→w92) para no heredar la entrada de caché sin-CORS del `<img>`.

### 8.3c · Línea de resultado — lo que salió (`.dato-resultado`)
- **`.dato-resultado`** es la gemela en blanco de `.dato-linea`: misma fórmula
  `texto · texto`, pero `t-md` (16px), `--w-semi` y `--white`. Se usa UNA vez por
  pantalla, para el desenlace de una operación que el usuario pidió.
- **Por qué** (auditoría 18 ago 2026, Juan): en Planear el insumo («16 obras · 1
  con prioridad · ⚠ 8 cruces») y el resultado («8 obras · 2 días») eran la misma
  línea gris con la misma fórmula, separadas solo por el botón. El lector tenía
  que deducir por posición cuál era cuál, y la advertencia —lo único en ámbar—
  pesaba más que la respuesta. Ahora el color separa lo que ENTRA de lo que SALIÓ.
- **El matiz reusa el canon gris**: `<span class="dato-linea">· 8 sin cupo</span>`
  DENTRO de la línea blanca. Es una línea de dato, no la variante 90 de gris.
- **Proximidad**: el resultado pertenece a la banda del día que va debajo, no al
  CTA de arriba. Medido: 12px abajo (margen de la banda) contra 20 arriba.
- **El número no se recalcula**: «N sin cupo» sale del mismo `_excVivas` que
  alimenta el badge de «No incluidas». Guardián vivo: **T93** compara ese N con
  las filas realmente pintadas, y falla si alguien lo saca de otro conteo.

- **Antes de calcular manda el insumo** (Juan, 31 dic 2026): «8 actividades por
  planear» es `.pre-titular`, con el mismo cuerpo que `.dato-resultado`, y el resto
  («4 ya en tu Plan · +1 sin hora fija · ⚠ cruce») va debajo en `.dato-linea`. En
  cuanto hay resultado en pantalla el titular es él: nunca dos blancos a la vez.
- **Un taller en una sola sede la dice una vez** (`.blq-sede`), y cada día junta sus
  horas. Con sedes distintas o una sesión cancelada, cada sesión conserva su fila.
- **Las obras de un programa van sin número**: el orden es el de la lista y el total
  está en el encabezado. La pregunta de disponibilidad va sin icono.

- **El choque de horario pone las dos obras frente a frente** (Juan, 31 dic 2026):
  `.conflict-arena.duelo`, los afiches de margen a margen, en la línea de los
  botones (16 px entre ellos, 24 arriba y abajo), y el dato debajo, sin cajas ni «vs». Con
  más de una obra enfrente no caben: van en lista, con el afiche de 56 px.

### 8.3b · Línea de dato — el canon (`[dato-linea]`)
- **`.dato-linea`** es la línea que informa sin ser sección ni banda: el insumo
  de Planear, un vacío colapsado, una cifra al pie de un bloque. Anatomía única:
  `t-base` (13px), `line-height 1.4`, `--gray`, y `sp-1` de ritmo entre hermanas.
  El matiz semántico va en un `<span class="dato-alerta">` (ámbar) DENTRO de la
  misma línea — la fórmula es `texto · texto`, nunca dos filas.
- **Por qué existe** (auditoría 18 ago 2026): la app tenía **89 clases** distintas
  de «texto pequeño gris» (`.hint`, `.cnt-line`, `.excl-reason`, `.plist-meta`,
  `.suggestion-meta`…). Ninguna era dueña, así que cada pantalla elegía tamaño y
  ritmo propios y las líneas nuevas se veían sueltas y pequeñas.
- **Espaciado — la ley de proximidad, medida**: el hueco DENTRO de un grupo debe
  ser como mucho la mitad del hueco ENTRE grupos (1:2). Medido en Planear antes
  del arreglo: 0px dentro del grupo y **44px** hacia el CTA — más que `sp-6`, el
  token de «entre secciones». Ahora: `sp-1` entre líneas, `sp-4` al CTA.
- El guardián congela la familia en su tamaño actual: no obliga a migrar las 89
  de golpe, pero impide sumar la 90 sin decidirlo, y verifica que el canon siga
  vivo con su `t-base` y su ritmo.

### 8.3d · Pantalla completa vacía — una sola altura (30 dic 2026)
- Dueño: `src/view/vacios.js`. El icono va a 286px bajo la barra del festival (373 a
  390×844) en Intereses, Planear y Mi Plan, antes, durante y después del festival. Si lo
  de encima fuera más alto, quedan 32px de aire. Nunca se centra en un alto fijo.
- Cada pestaña dice lo suyo y el texto cabe en un renglón. «Ha terminado» lo dice la
  banda, en todas las pestañas. Prueba viva: `tests/vacios-altura.spec.js`.

### 8.6 · Color de un aviso — qué significa (`[aviso-color]`)
- **Ámbar = te pide algo ahora.** El cruce de horarios en la línea de insumo
  (`.dato-alerta`), la próxima función (`.ctx-aviso.amb`), el Plan desactualizado
  (`.prio-stale`). Si el usuario tiene que hacer algo o decidir algo, va ámbar,
  con el triángulo de alerta o el reloj según el caso.
- **Gris = te informa, no te exige.** La razón por la que una obra no entró
  (`.excl-reason`), el encabezado neutro de contexto (`.ctx-aviso`).
- **Verde / rojo = estado, no pedido.** Verde: en curso (`.ctx-aviso.grn`). Rojo:
  lo grave — retraso confirmado, severidad alta (`.delay-warn`, `.aviso-pill.sev-red`).
- **Blanco = matiz dentro de una ficha** (`.aviso-txt`).
- **En Mi Plan el calendario va primero** (Juan, 16 dic 2026): nada nuevo encima de
  él. La función (`.ctx-funcion`) usa una sola línea: estado, lo que falta
  (`.ctx-resta`, blanco) y el ajuste de hora (`.ctx-tarde`, gris; ámbar si ya hay
  retraso marcado). La barra y el − / + se abren al tocarla.
- **La pastilla y el toast son superficie**, no texto teñido: ahí el fondo ES el
  componente (`.aviso-pill`, `.prio-toast.warn`).
- **Por qué existe la regla** (Juan, 18 ago 2026): «Plan desactualizado» salió en
  blanco por inercia —herencia del banner de prioridades— y él preguntó si no
  debía ser ámbar. El precedente ya existía en la app; lo que faltaba era estar
  escrito: §1 define el ámbar como «acento, hora, CTA, estado activo», nunca como
  advertencia, y la familia había quedado con 6 tokens repartidos a ojo. El
  guardián congela la clasificación: un aviso nuevo no entra sin decidir a qué
  familia pertenece.
- **Tamaño**: todos los avisos son `--t-sm` (11px) y ninguno lleva caja (§ regla
  del 29 jul, guardián `[aviso-sin-caja]`). El color es lo único que varía.

### 8.5 · Botones con icono — alineación (`[icono-texto]`)
- Un `<button>` cuyo markup pone `${ICONS.x}` **seguido de texto** DEBE llevar
  `display:inline-flex` + `align-items:center` (+ `gap`). Sin eso el SVG se
  apoya en la línea BASE del texto y flota: medido 3px de desfase en el «+» de
  «Agendar» (`.excl-include-btn`, cazado por Juan el 18 ago 2026 en producción).
- El guardián mira SOLO elementos `<button>` con icono **y** texto: los
  contenedores de icono solo (chevrons, cierres) no tienen nada que alinear.
- Por qué no lo vio `[button-canon]`: ese guardián audita color, fondo, radio y
  peso — la anatomía declarada en julio. Nunca miró la geometría INTERNA. Dos
  guardianes, dos preguntas distintas sobre el mismo componente.

### 8.4 · Botones — regla dueña única (`[button-canon]`)
- **PRIMARIO**: UNA regla CSS dueña (`--amber-cta` / negro / `--r-pill` / `--sp-btn`
  / `t-base` / `w-bold` / hover .88). 10 clases suscritas; un primario nuevo se
  SUMA al selector, no re-declara. `w-display` prohibido en botones.
  El fondo es **degradado, no plano** (`--amber-cta`, 28 jul 2026): un ámbar
  saturado a ancho completo se lee como rectángulo de color; el degradado
  vertical mínimo le devuelve materia sin cambiar el color ni la identidad.
  Fuera de la regla dueña lo consumen los 3 primarios con anatomía propia
  (`.pel-sheet-action-btn.btn-primary`, `.av-sheet-confirm`, `.sheet-cta`).
  El guardián parsea propiedades: fondo ámbar + texto negro en un botón = CTA
  primario, y debe usar el token.
- **LETRA** (1 ene 2027, `tests/botones-misma-letra.spec.js`): botones vecinos, misma letra.
  A lo ancho, `t-base`; los tres de la ficha, `t-caption` (a 13 «En Intereses» toca el borde a 360).
- **ALTO** (31 dic 2026, `[boton-alto]`): dos medidas. **44** (`--btn-h`) toda acción grande;
  **26** (`--btn-h-sm`) el botón que va dentro de una fila, como «Agendar», con área de toque
  de 44. Ni 41 ni 46 ni 58: `tests/boton-alto.spec.js` abre las hojas y mide lo dibujado.
  Las pastillas de ELEGIR de una hoja (días y tipo en «¿Cuándo NO podés ir?») miden **36**
  (2 ene 2027). Las ventanas de confirmar usan la misma letra (`t-base`) que toda acción de 44.
- **CANCEL**: una regla dueña (texto `--gray` `t-sm` `w-semi`, sin caja).
- **Secundario/terciario**: outline pill 1px `--bdr`, texto informativo SIEMPRE
  `--gray` (nunca `gray2`), radio pill.
- **«Agendar»** (30 dic 2026, elegido por Juan): `.suggestion-add` y `.excl-include-btn`
  son UN botón: pastilla de 26, contorno `--bdr-btn`, texto `--white-65` `t-sm`
  `w-regular`, solo la palabra, SIN «+». Descartados y no se reproponen: relleno, ámbar,
  boleta, calendario, vidrio. En la ficha las funciones van sin rayas: día 52, hora 48,
  pin + 8, botón al margen, filas de 48 sobre un solo eje.
- **ESTADO ACTIVO**: clase `.on` ÚNICA — `.active`/`.selected` prohibidos.

### 8.4.1 · Velo de los sheets — escalera CSS en el compositor

> **REVISADO 29 jul 2026 — el driver rAF fue retirado.** Lo que sigue arriba de
> la línea es la doctrina vigente; abajo queda el historial, que sigue siendo
> válido como física de WebKit pero llevó a la conclusión equivocada.

**Regla vigente: el velo se anima SOLO por `opacity`, en CSS, y vive en el
compositor.** Dos capas —los pseudo-elementos de `.pel-sheet-overlay`— con radio
**fijo** (`.55` y `.84 × --blur-veil`, que componen en cuadratura ≈ el valor
aprobado de 10px) y opacidad escalonada (0ms / 110ms, 220ms lineal). Cerrar:
ambas a la vez, 200ms. Cero JS.

**Toda ventana, el mismo desenfoque (2 ene 2027):** los demás fondos usan
`blur(var(--blur-veil))`; ninguno escribe su propio radio. Lo mide
`tests/ventanas-iguales.spec.js`, junto con el título de «Cambiar festival».
**Sin rayita arriba (2 ene 2027):** prometía «arrastrá para cerrar» y ninguna
ventana respondía. Las ventanas sin ✕ arrancan su contenido a `--sp-5`.

**Por qué se cayó el driver rAF (medido en device, 7 de 7 aperturas):** rAF corre
en el **hilo principal**, que es exactamente el que el sheet bloquea ~230ms
mientras se construye. El velo progresaba hasta ~68%, **se congelaba 233ms** y
**saltaba a 100% en un frame** — lo que se percibía como "tardío y abrupto". No
era la curva, ni el radio, ni el momento de arranque, ni la View Transition:
era **inanición de la animación**. Ninguna cantidad de tuning arregla una
animación que se detiene.

**La lección de arquitectura, que aplica a TODA animación de apertura:** si debe
sobrevivir a la construcción de un sheet, tiene que correr en el compositor
(`opacity` / `transform` vía CSS). Reproducido en banco: bajo el mismo bloqueo de
230ms, el driver rAF se congela; cualquier variante de opacity-CSS lo atraviesa
sin detenerse.

**Consecuencia aceptada:** como la opacidad no atenúa el `backdrop-filter`
(hallazgo 1 de abajo, sigue siendo cierto), cada capa **entra de golpe**. La
progresión no se construye rampeando un radio sino **escalonando capas**. Con dos
peldaños la apertura son dos tiempos en ~230ms. Si en device se lee escalonado,
la perilla es el `transition-delay` del `::after` (acercar los peldaños) o sumar
una tercera capa — al costo de otro `backdrop-filter` a pantalla completa.

**Método que lo cazó (repetible):** frames del video del device a 30fps + varianza
del laplaciano **acotada a la franja de fondo por encima del borde del sheet**
(detectar ese borde por frame ANTES de medir — un ROI mal elegido produjo un
diagnóstico falso). Buscar la firma *congelamiento → salto en un frame*. Para
reproducir en banco: Playwright WebKit con `recordVideo` (el video captura frames
del compositor aunque el hilo principal esté muerto; los screenshots no sirven).

---

**Historial (hasta 28 jul 2026) — driver rAF, retirado.** El radio iba
`k² × --blur-veil` y la opacidad `k` (easeOutCubic, 360ms abrir / 200ms cerrar).

**Por qué 38px y no 14 (29 jul 2026).** Reporte: "amplía el recorrido de foco a
desenfoque, no el tiempo". Medido el viaje a tres escalas espaciales:

| radio | detalle fino | estructura media | **estructura grande** |
|---|---|---|---|
| 14 | 2.36 | 6.22 | 9.12 |
| 26 | 2.41 | 6.82 | 10.32 |
| **38** | 2.37 | **6.87** | **10.81** |
| 50 | 2.31 | 6.61 | 10.77 |

- **El detalle fino satura a ~3px de radio**: medido ahí, todos los techos dan
  el mismo viaje, y de ahí salió el "techo ~12px" del que partimos. Era una
  conclusión de una métrica mal elegida.
- Lo que da la sensación de recorrido es la **estructura grande** (formas, no
  texto): ahí el viaje crece hasta ~38px y **satura** — 50px no aporta y sí
  cuesta compositor.
- Corolario de método: medir desenfoque con una sola escala espacial engaña.
  Submuestrear (1/6, 1/12) antes de medir el gradiente.

**Bajado a 10px, en dos pasos (38 → 19 → 10, mismo día).** 38px era el máximo
del viaje medible; 19px seguía tapando de más. El criterio que sí funciona: el
fondo debe seguir leyéndose como **"la lista, desenfocada"** —es la referencia
de dónde estabas—, no convertirse en mancha.

**La métrica dice cuánto CAMBIA el fondo, no cuánto DEBE tapar.** El punto de
llegada es decisión de diseño y se juzga en device; el máximo medible no es el
valor correcto. Dos rondas de feedback se fueron en confundir una cosa con la
otra. Curva resultante: `0.7 → 4.8 → 9.2 → 10px` en ~400ms. Tinte `--veil-tint` (negro 42%): el velo desenfoca, no apaga.
Guardián `[no-animated-blur]`: ninguna `transition` incluye `backdrop-filter`.

**Por qué — hallazgos del banco aislado** (4 variantes lado a lado, transición
de 3s en cámara lenta, medidas por captura en WebKit del iOS Simulator):

1. **La opacidad CSS no atenúa el `backdrop-filter`.** Con blur fijo y fade de
   opacidad, al 45% de opacidad ya se mide **84%** del desenfoque: la opacidad
   funde el tinte, pero el filtro entra casi entero apenas la capa se ve. Por
   eso "blur fijo + opacity" (intentos 5–6) seguía brincando.
2. **`transition` del radio también revienta temprano**, con cualquier curva
   (ease-out, expo, ease-in): mismo perfil que el fijo.
3. **Pisar los valores por frame desde JS traza la curva honesta** — 35% cuando
   corresponde 35%. Es la única variante que progresa, y no depende del
   interpolador del motor. ⚠️ **Cierto solo con el hilo principal libre**, que es
   como estaba el banco. En la app real el sheet bloquea ese hilo y la curva
   honesta se convierte en congelamiento + salto (ver arriba). El banco aislado
   midió bien la física y mal la condición de operación: **todo banco de
   animación tiene que reproducir el jank del caso real.**
4. **La nitidez perceptual muere a ~5px de radio.** Aunque la rampa fuera
   perfecta, un radio lineal "salta" a la vista: el radio debe crecer ∝ k²
   (lento al inicio) para que el desenfoque se *vea* progresar.

Historial de intentos (los 6 primeros fueron a ciegas — cada uno corrigió el
síntoma del anterior sin la causa):

| # | Enfoque | Resultado |
|---|---|---|
| 1 | blur fijo 4px, opacity 200ms | imperceptible |
| 2–4 | `transition` del radio (18→10→6px, 3 curvas) | brinco (causas 2 y 4) |
| 5–6 | blur fijo + fade de opacity | brinco (causa 1) |
| 7 | driver rAF: radio ∝ k², opacidad k | progresión real **en banco**; en device se congelaba 233ms y saltaba |
| 8–9 | animar los pseudo-elementos del View Transition | póster fantasma en device → revertido (#443/#444/#445) |
| 10 ✅ | **escalera CSS de 2 capas, solo `opacity`** | sin congelamiento: la animación no depende del hilo principal |

Reglas de método que esto deja:
- **Animación sobre `backdrop-filter` se valida con banco aislado en cámara
  lenta + medición por frame** (screenshots → nitidez con PIL). Ni Chromium ni
  "se ve bien en el Mac" cuentan como evidencia; la grabación de pantalla del
  dispositivo real es el árbitro final.
- **Nunca `will-change` sobre un elemento con `backdrop-filter`** (crear o
  destruir la capa recalcula el backdrop → brinco).
- El driver ancla su t0 en el **primer frame propio**: el jank de construir el
  DOM del sheet ocurre antes y no se come el arranque.
- El velo no espera al sheet (`--sheet-in`, .38s) ni al color ambiental
  (`--amb-o`, .6s): capas independientes.
- `prefers-reduced-motion`: el driver salta al estado final, sin animación.

### 8.4.2 · View transition del root — crossfade sin bache (estado VIGENTE)

Estado actual (el que quedó tras revertir, 29 jul 2026):
`::view-transition-old(root){animation:none}` — el snapshot viejo queda opaco
debajo — y `new(root)` entra encima con `vtFadeIn .22s`. En un crossfade
siempre debe quedar una capa opaca (sin eso había un bache a negro medible).

**REVERTIDO — animar el velo dentro de la VT (intentos del 29 jul).** Se probó
desenfocar el snapshot viejo (`filter` en `old(root)`), descartar `new(root)` y
sacar el chrome del snapshot con `view-transition-name` propio. En Playwright
las métricas daban bien (retroceso 0.0pt), **en device el póster quedaba como
un fantasma sin que el fondo se desenfocara**: manipular qué snapshots existen
y cuáles se ocultan rinde distinto en WKWebView que en el WebKit de escritorio.
Lección: **los pseudo-elementos de View Transitions son territorio
motor-específico — cualquier cambio ahí se valida en el dispositivo real ANTES
de mergear, no después.** El síntoma pendiente ("el desenfoque del fondo recién
se ve cuando la VT libera la vista, ~400ms tras el tap") queda documentado como
problema ABIERTO: mientras la VT corre, sus snapshots tapan el DOM y el velo
del driver rAF trabaja invisible debajo.

### 8.4.2b · El viaje del póster es FLIP, NUNCA View Transitions (29 jul 2026)

**La View Transition del root quedó RETIRADA.** Acumuló tres modos de fallo, los
tres invisibles en escritorio y visibles solo en el device:

| # | Síntoma en device | Causa |
|---|---|---|
| 1 | el velo aparecía de golpe ~400ms tarde | los snapshots TAPAN el DOM real: el velo corría invisible debajo |
| 2 | póster fantasma (#443/#444, revertido) | animar los pseudo-elementos es territorio motor-específico |
| 3 | texto congelado de la ficha ANTERIOR sobre el grid | el snapshot capturaba textura vieja con la GPU cargada |

**Lo que los une: nada que ocurra debajo de un snapshot es visible, y el snapshot
es una foto que el motor decide cuándo y cómo tomar.** Ninguna curva, duración ni
easing arregla eso — por eso siete intentos de tuning fallaron.

**Motor vigente — FLIP en el compositor.** Un CLON del póster (`.poster-flight`,
`position:fixed`) viaja de la card a su posición final por `transform`
(translate+scale). Compositor puro: sobrevive al hilo principal ocupado y **no
tapa nada**. El sheet (spring 380ms) y el velo (escalera §8.4.1) corren visibles
desde el primer frame. Un solo timeline, tres actores, cero snapshots.

Detalle que importa: al arrancar, el sheet aún está en `translateY(100%)`, así
que el rect de destino se **proyecta** (posición del póster relativa al sheet +
posición final del sheet) en vez de leerse — leerlo daría el rect de fuera de
pantalla y el póster volaría al lugar equivocado.

Guardián `[poster-morph]`: exige `.poster-flight` animado por `transform` y
**falla si `startViewTransition` reaparece** en la apertura.

### 8.4.3 · Presupuesto de capas — un scrim cerrado no debe pintar

**Regla: todo overlay a pantalla completa lleva `visibility:hidden` cuando está
cerrado**, con la transición retrasada (`visibility 0s linear .4s`) para que siga
visible durante todo el fundido de salida — la animación de cierre no cambia ni
un frame. `opacity:0` NO basta: el elemento se sigue pintando, su
`backdrop-filter` sigue vivo y el compositor le mantiene la capa.

**De dónde salió (29 jul 2026).** Buscando el "bloqueo de 230ms" al abrir una
ficha, el perfil de CPU descartó al JS (`openPelSheet` = 5.8ms con throttle 4x;
la tarea más larga del hilo principal, 22ms). El trace de timeline lo mandó al
render, y el `LayerTree` de CDP dio el número: **46 capas compuestas, una docena
a viewport completo**, casi todas scrims cerrados con blur. En device (DPR 3)
cada capa a pantalla completa es ~11.8MB de backing → **~140MB permanentes**.
Esa presión de GPU es lo que hunde los frames del teléfono; el "bloqueo" era el
device rindiendo a ~4fps, no una tarea larga.

Resultado tras esconder los 9 scrims: **46 → 36 capas, 35.3 → 22.8MB** (medido
en CSS px; en device el ahorro es ~9× por el DPR).

**Método:** `CDPSession` → `LayerTree.enable` → `layerTreeDidChange` da capas con
tamaños; `Profiler` da self-time de JS; `Tracing` con
`disabled-by-default-devtools.timeline` da Layout/Paint/Raster. Los tres juntos
distinguen "JS lento" de "demasiadas capas", que se sienten igual desde afuera.

⚠️ **Chromium de escritorio no reproduce el costo de GPU del iPhone**: medido,
quitar TODO el `backdrop-filter` no bajó el raster (238ms sin blur vs 192ms con
blur — ruido). El conteo de capas sí es una métrica válida acá porque es
estructural, no depende de la GPU.

### 8.4.5 · El póster NO viaja: la card sube completa (decisión, 29 jul 2026)

**Regla: al abrir una ficha, la card sube con todo dentro. El póster no se mueve
de la card al sheet.** Guardián `[poster-morph]` falla si vuelve cualquiera de los
dos motores que se intentaron (`startViewTransition` o un clon `.poster-flight`).

Se intentó **dos veces, con motores distintos, y dio CINCO defectos visuales
distintos** — todos invisibles en escritorio y solo detectables en device:

| Motor | Defecto |
|---|---|
| View Transition | el velo corría **invisible** bajo los snapshots y aparecía de golpe al liberar |
| View Transition | **póster fantasma** (#443/#444, revertido) |
| View Transition | **texto congelado** de la ficha anterior superpuesto al grid |
| Clon FLIP | el **radio se inflaba** por `transform:scale()` y caía de golpe al soltar |
| Clon FLIP | la imagen **se re-encuadraba** (origen `center` vs destino `center top`) |
| Clon FLIP | en pósters generativos el **título desaparecía** al aterrizar (el del sheet se regenera SIN título) y la **banda de sección "aparecía"** porque el blur del vuelo borraba una card de 56px |

**El patrón, que es la lección:** cada arreglo destapaba otro defecto porque
**origen y destino no son el mismo objeto**. Difieren en tamaño, recorte, radio
y —en los generativos— en **contenido**. Una animación que finge que son el mismo
objeto tiene que mentir en algún frame, y en device siempre se nota cuál.

Medido tras retirarlo, con 230ms de bloqueo del hilo inyectado: el velo llega al
87% en 33ms y asienta al 99% en 67ms, sin escalones ni congelamientos. Lo que
queda es lo que siempre funcionó, y ambos viven en el compositor:

- el **spring** de la card (`--sheet-in`)
- el **velo en escalera** (§8.4.1)
- el **stagger** de la meta (`vt-in` / `vtRise`), CSS puro sobre el DOM real

**Lo que SÍ se conserva del intento FLIP**, porque era un defecto real e
independiente: **un póster = un radio**. Había tres en juego (card 12px, ficha
8px, thumb de corto 4px); las **6 superficies** usan `--r-poster`. Guardián
`[poster-radius]`. Desde el 2 ene 2027 también la lista de Programa, el afiche del
festival (Palmarés, Diario, inicio y sus hojas) y las tiras: `[poster-radio-unico]`
lee además los `style=` de `src/`, y `tests/poster-esquinas.spec.js` mide lo dibujado.

### 8.4.4 · Orden de los avisos en una ficha (regla única, 29 jul 2026)

**Todo sheet —película, corto, evento— ordena igual:**

```
1. IDENTIDAD    póster · título · banderas/duración · dirección·género·año ·
                sección · Letterboxd            ← el último dato de la obra
2. FUNCIÓN      cabecera · notice-banner (cancelada/reprogramada) · fila(s)
                de día·hora·sede
3. MATICES      meta-banner: Q&A · inscripción previa · función compartida
4. SINOPSIS
5. CTAs
```

Dos principios lo fijan:

- **Lo que INVALIDA va antes; lo que MATIZA va después.** El aviso de
  cancelada/reprogramada niega la hora que le sigue: hay que leerlo primero. El
  Q&A y la función compartida califican una función válida — leerlos antes
  obliga a sostener un modificador sin conocer aún lo que modifica, justo en el
  camino más recorrido de la ficha.
- **Los avisos van SIEMPRE antes de la sinopsis**, nunca sueltos entre la
  sinopsis y los botones.

**Corrección (29 jul 2026): la ficha de un corto SÍ tiene bloque de función.**
Esta sección decía que no lo tenía «porque el horario vive en su programa». Era
la descripción de un bug, no una regla: el corto se veía sin día, hora ni sede, y
quien buscaba el corto de un amigo no sabía cuándo verlo. El horario vive en el
programa, sí — así que **la ficha lo hereda**:

- **Todas** las funciones de **todos** sus programas. Un corto se programa en dos
  bloques distintos (Ecocidio: 13 AGO Cacodelphia + 15 AGO Cine York). Mostrar
  solo el primero es peor que no mostrar nada: el usuario confía en una única
  función y se pierde la otra. `_findParentPrograms` (plural).
- **Con la misma fila**, no con una línea de texto aparte: `_screeningRows` es el
  **dueño único** de `día · hora · sede [· Añadir]` y lo consumen las dos fichas.
  Guardián `[screening-row-single-owner]`. La duplicación ERA el bug: la ficha de
  corto no pintaba función porque su constructor no la tenía.
- Cabecera **«Función»** a secas —la fila es idéntica a la de una película y el
  aviso justo debajo ya explica que esa función incluye el programa entero— y el
  botón «Añadir» apunta al **programa**, no al corto (agregar un corto agrega su
  programa completo; `addSuggestion` solo entiende títulos que existen en FILMS).
- Sin función anunciada (bloque-catálogo sin sesión) → **vacío explícito**
  «Sin función anunciada». Callar dejaba la ficha muda y el usuario no podía
  distinguir «no hay dato» de «no hay función». Tests AF04–AF06.
- **El aviso de cancelada/reprogramada también se hereda.** Está indexado por
  título de programa, así que la ficha del corto solo lo ve si pregunta por sus
  owners. Sin eso mostraba la hora vieja sin advertencia: mandar a alguien a una
  sala vacía es peor que no decirle la hora. `_noticeRows` es el **dueño único**
  y lo consumen las dos fichas; va ARRIBA de la fila porque la INVALIDA.

> De dónde sale: el mismo aviso de «función compartida» vivía en dos sitios
> distintos —tras la función en la ficha, tras la sinopsis en el corto— porque
> se movió uno y en el otro solo se cambió el texto. Un concepto en dos lugares
> es un concepto que el usuario tiene que aprender dos veces. **Al tocar un
> aviso, revisar TODAS las superficies que lo pintan**, no solo la que se está
> mirando: hoy son la ficha de película y la de corto.

### 8.4.6 · Banda AVISOS: sitio exclusivo para lo que matiza (30 jul 2026)

**Lo que INVALIDA se queda en FUNCIÓN; lo que MATIZA tiene banda propia.** Q&A,
programa e inscripción vivían dentro del bloque de FUNCIÓN, compitiendo con el día,
la hora y la sede — y la palabra «función» aparecía tres veces en cuatro líneas. La
ficha ya organiza en bandas con rótulo (FUNCIÓN, SINOPSIS); los avisos no tenían la
suya y vivían de prestado.

```
🕐 FUNCIÓN
   JUE 13 · 19:30 · Alianza Francesa
⚠ AVISOS
   ⟨Q&A⟩         Con referentes · +30 min estimados
   ⟨PROGRAMA⟩    Verás las otras obras
   ⟨INSCRIPCIÓN⟩ Reservá tu lugar
```

- **Dueño único `_avisosBand`**, consumido por la ficha de película y la de corto.
  Guardián `[avisos-en-banda]`: un `.meta-banner-label` suelto = alguien volvió a
  colgar un aviso fuera.
- **Cancelada/reprogramada entra PRIMERA y en rojo** (§8.4.6 lo detalla): la banda
  tiene dos niveles de severidad — ámbar matiza, rojo invalida.
- **En Mi Plan, el aviso trae su SALIDA.** El badge dice qué pasó; el botón dice
  qué hago: *Actualizar* muda la entrada a la hora nueva —reusando el flujo de
  conflictos, sin moverla sola— y *Buscar reemplazo* la quita y lleva a
  Sugerencias con el hueco libre. Nada se mueve ni se borra sin que el usuario lo
  pida. La hora va tachada **en la hora misma**, no en la fila: `text-decoration`
  se propaga al dibujar y no se puede cancelar desde un hijo, así que la regla en
  el contenedor tachaba también el badge y el propio botón.
- **Todos los avisos llevan pastilla.** Sin ella, el que no la tenía se leía como
  de otra especie. La pastilla es el único recuadro que sobrevive (§8.4.7).
- **Q&A, inscripción y GRATIS se derivan de la FUNCIÓN, no de la obra.** Leerlos
  del film dejaba muda la ficha de un corto —que no tiene film propio, solo las
  funciones que hereda de su programa—. Si el rasgo está en algunas funciones y
  no en todas, el aviso **nombra cuáles**; si no, mentiría sobre las otras.
  GRATIS solo aparece en festival de ticketing **mixto**: marca la excepción
  cuando casi todo se paga (mismo predicado que el badge del listado).
- **Alineación por grid, no por píxeles**: `max-content 1fr`. La columna de
  pastillas la define la etiqueta más ancha **de cada idioma** —106px en ES,
  118px en EN con `RSVP REQUIRED`— sin un solo valor fijo ni condicional por
  locale. `padding-left: 0` → las pastillas caen en el riel de **16px**, el mismo
  del día de la fila y del cuerpo de la sinopsis. Test AF10 lo fija como invariante.

**Vocabulario, con evidencia.** «Función compartida» y «shared screening» **no
existen en la industria**: lo establecido es *doble programa* / *programa de cortos*,
y el sustantivo que los cubre a ambos es **PROGRAMA** — que es como los propios
festivales llaman al contenedor en nuestros datos (FINCA: *«… — Programa 1»*,
Cinemancia: *«Programa de cortos 4»*, Olhar: *«PGM 07»*). Descartado «doble» por
falso: los slots compartidos llegan a **4 obras** y mezclan duraciones (106 min +
5 min en FINCA). Descartado nombrar el contenedor al estilo Sundance
(*«part of Shorts Program 4»*) porque **a veces no hay programa**. Descartado
*TENÉ EN CUENTA* como rótulo: es un imperativo, no un sustantivo — un rótulo de
banda tiene que poder completar *«esta es la ___ de la película»*.

### 8.4.5b · «Función compartida»: un solo sustantivo (29 jul 2026)

El bloque decía **«función» tres veces en cuatro líneas**: rótulo del bloque
(FUNCIONES), rótulo del aviso (FUNCIÓN COMPARTIDA) y su propia frase («Otros
títulos en la misma función»). Los dos rótulos eran el mismo sustantivo, y el del
aviso era un resumen de su cuerpo.

```
🕐 FUNCIONES ②
   SÁB 15 · 18:00 · Cine York        [+ Agregar]
   JUE 13 · 19:00 · Cacodelphia
 ● COMPARTIDA                                    ← .meta-banner, igual que Q&A
   Verás también otros títulos.
```

- **El rótulo del bloque queda NEUTRO.** Meter «compartida» ahí es un error de
  categoría —el rótulo nombra el bloque, compartida es propiedad de la fila— y
  además mentiría cuando una obra tiene dos funciones y solo una es compartida
  (hoy no ocurre en FINCA; es estructuralmente posible).
- **El adjetivo y la consecuencia viven en un `.meta-banner`**, el MISMO componente
  que Q&A e inscripción previa: punto ámbar, rótulo y texto, sin caja. El rótulo dice
  «COMPARTIDA» a secas — no repite el sustantivo del bloque.
  *Intento descartado (mismo día):* una nota gris sin punto ni rótulo (`.fn-note`).
  Comunicaba demasiado silenciosamente y, peor, **inventaba un segundo lenguaje para
  los avisos** justo al lado del Q&A, que usa el canon y funciona. Todo aviso de la
  ficha usa `.meta-banner`: uno solo.
- **La explicación no es el accesorio, es el mensaje.** «Compartida» es vocabulario
  nuestro; lo que informa al espectador es *verás también otros títulos*. Dos
  intentos previos de suprimirla fallaron por eso («programa completo» no dice qué
  es programa ni qué es completo).
- Descartado nombrar el contenedor al estilo Sundance («part of Shorts Program 4»)
  o IFFR («preceded by»): **a veces no hay programa** —dos largos comparten slot en
  FINCA— así que la solución no puede depender de que exista un nombre.

### 8.4.7 · Ningún aviso lleva caja (regla, 29 jul 2026)

**Un aviso es una NOTA al margen, no una tarjeta.** El recuadro competía con las
superficies reales —`sec-hdr`, filas de función— y pesaba más que su contenido.
Sin fondo, sin borde, sin radio en: `.meta-banner`, `.notice-banner-row`,
`.prio-stale`, `.notice-detail-amber/-green`. Guardián `[aviso-sin-caja]`.

**La pastilla del badge SÍ se queda:** ahí el fondo *es* el componente, no una caja
alrededor de un texto. Corolario de copy: **el badge dice el estado, el texto dice
solo lo que el badge no puede decir.** El aviso decía «RESCHEDULED» y luego
«Reprogramada → …»: la misma palabra dos veces. Hoy el texto es solo el dato nuevo
(«Ahora dom 16 · 17:00 · Cine York»), y la fecha va en día legible, no en ISO.

### 8.5 · Iconos — ver `docs/ICONS.md`
Fuente única `ICONS` (`components.js`); `aria-hidden` de fábrica; escala icono ≈
texto (11 en t-label/t-xs, 13 base, 14–16 icon-only); stroke 1.75 universal;
`currentColor` (excepto ámbar de sec-hdr). Semántica: **★ = calificación**
(`[star-semantics]`), **🔖 bookmark = prioridad**, ♥ = interés, ✓ = visto.
**Días y horas NO llevan icono** (eje de tiempo, no categoría). Guardianes
`[icon-single-source]`, `[star-semantics]`.

### 8.6 · Divisorias — líneas solo funcionales
Divisoria decorativa (coronar sheets, separar zonas del chrome) = PROHIBIDA. Solo
sobreviven las **funcionales de lista** (`--bdr-l` entre ítems, con `:last-child`
sin borde): entre obras DENTRO de un programa (ficha), opciones de menú, funciones sin
confirmar. Toda divisoria de lista usa `--bdr-l` (el tenue), nunca `--bdr`.
Las listas de obras con póster (Programa, Intereses, «Lo que viste», Sugerencias,
buscador) **no llevan raya** desde el 30 dic 2026: el póster ya marca cada fila.
La hoja de sede tampoco (1 ene 2027): la hora en ámbar hace de eje, filas de 48 como en la ficha.

### 8.7 · Banderas de país (`[country-flags]`, `[paises-generados]`, `[banderas-paridad]`)
Un país **siempre** produce bandera. Nunca globo 🌍.

La tabla NO se escribe a mano: la genera `scripts/generate-paises.js` a partir de
ICU (`Intl.DisplayNames`, español e inglés) y la bandera se **calcula** del código
ISO. Escribe los dos consumidores —`src/domain/paises.js` para el app y
`pipeline/paises.json` para el pipeline— y `[paises-generados]` comprueba que
nadie los haya retocado. Un país nuevo, un alias o una etiqueta sin bandera se
añade **en el generador**, nunca en el archivo generado.

El motor es uno por lado y hace lo mismo: `countryToFlags()`
(`src/domain/banderas.js`) y `lib.banderas()`. Parten por coma, barra y
paréntesis —«España (Austria)» son dos países— y por « y » o guion **solo si el
token entero no resuelve**: «Antigua y Barbuda» y «Guinea-Bissau» son un país
cada uno. `[banderas-paridad]` comprueba que los dos den la misma respuesta sobre
todos los países del repo.

Y una bandera son **dos** «regional indicator»: un número impar es media bandera
y se dibuja como una letra en un recuadro. `[country-flags]` lo cuenta, porque es
un error fácil de escribir —derivar banderas recorriendo el string carácter a
carácter en vez de por pares— que no rompe nada ni da error.

Por qué tanto aparato: hasta sep 2026 había dos tablas a mano con dos
normalizaciones distintas. Cinemancia escribió «Países bajos» con b minúscula, el
pipeline lo normalizaba y el app comparaba exacto, y «Koki, Ciao» mostró un globo
teniendo su 🇳🇱 en el dato, con el festival en curso. Al destapar el guardián
aparecieron 23 países más en la misma situación.

### 8.8 · Ficha — el título le hace sitio a la X (`sheet-close.spec.js`)
`.pel-sheet-title::before` es un espaciador flotante que reserva la esquina
sup-der (44px de la X de cerrar); el título largo envuelve alrededor en la 1ª
línea. Guardián mide el TEXTO real (Range) con título largo → solape con la X = 0.

### 8.10 · Transición de póster compartido — hero morph (`[poster-morph]`)
Al abrir la ficha desde un póster del grid, el póster **se transforma** en el de
la ficha (View Transitions API): morphea posición+forma+radio y **LLEGA desde
blur→foco + opacidad** (no salta — enfoca al aterrizar). El contenido de la ficha
entra con fade-up escalonado y el color ambiental (§8.3) florece sincronizado al
aterrizaje. Cableado en `main.js` (`_openPelMorph`, envuelve `openPelSheet` en
`startViewTransition`). **Degrada solo**: sin `startViewTransition` (Safari<18) o
`prefers-reduced-motion` → apertura normal con spring. Curva `cubic-bezier(.22,.61,.36,1)`.

### 8.11 · Elegir festival — muro de afiches en las DOS superficies (`[festival-chooser-canon]`)
Origen: feedback real de un usuario (20 jul 2026) — *"¿cómo vuelvo al menú donde
estaban los festivales?"*. Había **dos implementaciones de la misma decisión**: el
riel de afiches de la entrada y una lista de texto (miniaturas de 27px) en el sheet
→ no se reconocían como el mismo lugar.

- **Fuente única:** `_festivalCardHTML` (`view/components.js`) construye la card-afiche.
  La usan `_renderSplashRailHTML` (entrada) y `_renderFestivalSelectorHTML` (sheet).
  Lo ÚNICO que difiere es la acción: el splash **selecciona** (el usuario confirma con
  "Entrar"); el sheet **carga directo** (no hay confirmación).
- **El sheet ES el riel del splash** (2ª iteración): `_renderFestivalSelectorHTML` ya no
  tiene render propio — delega en `_renderSplashRailHTML` y solo cambia la acción. La 1ª
  iteración inventó estructura propia (3 encabezados de grupo + un rótulo por card)
  cuando el splash ya lo resolvía mejor: **un** riel con divisor vertical "ANTERIORES"
  (siempre que haya pasados, también sin vigentes: ahí abre el riel — 17 dic 2026)
  + el bloque `.splash-info` de 4 líneas (nombre / descriptor / CIUDAD con punto verde
  si está en curso / FECHAS), que se actualiza con la card centrada al desplazar.
  `_fillFestInfo(festId, scope)` sirve a las dos superficies (busca por CLASE dentro
  del scope, no por id global, para que ambos bloques convivan).
- **Desde el splash 2027 (24 dic 2026)** comparten la fábrica de cards y los divisores,
  pero no el contenido: el splash muestra un riel corto con su propio bloque de tres
  datos (`textosSplash`) y una vista por meses; el sheet sigue con todos los festivales
  y las 4 líneas de `_fillFestInfo`. En los dos, lo pasado va a la izquierda. Reglas en la skill `splash-selector`.
- **Ojo con los dos rieles:** desde este rediseño hay DOS `.splash-rail` en el DOM (el
  del splash y el del sheet, que se renderiza en el boot). Toda query de `.splash-card`
  debe ir **acotada a su riel** — con `document.querySelectorAll` global, elegir en el
  splash le borraba la marca `.on` al sheet (cazado por 4 tests flaky, entre ellos T08).
- **El wordmark vuelve al inicio** (`data-action="backToSplash"`): 2ª vía para cambiar
  de festival, patrón de toda app web. Implementado como **reload**, no re-mostrando el
  nodo, porque `dismissSplash()` hace `s.remove()` — el splash no queda oculto, se
  elimina; recrearlo sería una segunda implementación del arranque. El estado vive en
  `localStorage`, así que recargar no pierde nada.
- **El header es un CONTROL, no un título:** nombre + chevron viven juntos dentro de
  `.hdr-fest-pill`; las fechas quedan **fuera**, como dato. Antes el nombre estaba
  tipografiado como título de pantalla y el chevron colgaba al otro extremo, pegado a
  las fechas → se leía como control de fecha. Sacar el chevron de la píldora revierte
  el problema (el guardián lo bloquea).
- **Programa va en TRES filas** (Juan, 1 ene 2027; antes cuatro): logo + buscar +
  cuenta · festival + Sección, Lugar, Prensa y vista · días. En Programa las
  fechas del festival no se escriben (los días están debajo); en las demás pantallas
  sí. Buscar vive arriba en **todas**: un control va siempre en el mismo sitio.
- **El idioma vive en la Cuenta** (Juan, 1 ene 2027), no en la cabecera: la app ya arranca
  en el del teléfono. Entre el centro de la lupa y el de la cuenta hay 44 px.
- **La Cuenta es una lista** (`.cta-fila`, 52 px, margen `--sp-4`): Idioma · Privacidad ·
  Cerrar sesión · Eliminar. Se cierra con ✕; lo que se pierde al borrar se dice al confirmar.
- **Los días van al mismo paso** (46 px cada uno, tres letras). El de hoy dice «Hoy»
  en vez de su día de la semana, esté elegido o no; no hay botones Hoy/Mañana aparte.
  «Mañana» escrito se descartó: ocupaba el doble y rompía el ritmo. Dueño del rótulo:
  `_syncDtabs` (pipeline.js). Prueba: `tests/programa-tres-filas.spec.js`.

### 8.12 · «En tu Plan» = la fila es una boleta (ficha y Programa)
Desde el 28 dic 2026 (antes, una barra ámbar a la izquierda; Juan retiró los filetes
laterales de toda la app). La fila que ya está en tu Plan lleva de fondo la boleta de
Mi Plan (`.pel-sheet-screening.in-plan::before`, `.plist-item.in-plan::before`,
`amber-12`, misma máscara que `.mplan-wk-block`). Es un fondo detrás del contenido:
**no consume ancho**, así que día, hora y sede siguen alineados con las demás filas
(un badge a la derecha partía el nombre de la sede: reporte de Juan, 20 jul 2026).
La etiqueta «En tu Plan» queda para lectores de pantalla (`.sr-only`). «Agendar»
(acción) sí va a la derecha. Regla general: **estado → color/fondo (costo cero);
acción → control a la derecha.**

### 8.13 · Header del Recuerdo — título + chip de estado (una línea)
Mi Plan post-festival: el header es `Viste N películas` + un **chip de estado** en la
misma línea (`.recap-hdr` > `.ctx-main-title` + `.recap-chip`), no un subtítulo suelto
debajo. El chip reusa la paleta de `.count-badge`: **verde** (`--green-12/green/20`)
`Todo calificado` = logrado · **ámbar** (`--amber-10/amber/30`) `N sin calificar` =
pendiente. Sin ceja de nombre+fecha (ya lo da el selector) y **alineado al ritmo de
los días** (`padding-left:2px` = `.saved-day-lbl`), no indentado de más. Solo 2 estados
(el título nunca varía porque el header solo aparece con vistas>0). Decisión de Juan
(21 jul 2026); reemplazó el `.pad-sm` + `.ctx-sub` huérfano (clase `.pad-sm` retirada).

### 8.9 · Geometría FLUSH (`geometry.spec.js` G01)
El primer contenido de cada tab —y de la sub-vista TODO— arranca PEGADO al chrome
(gap ≤ 2px). Bandas de sección del grid full-bleed (±2px). Medición SIEMPRE en
viewport móvil 390×844.

---

## 4 · Reglas de derivación

Jerarquía tipográfica para **listas planas** (plist / int / saved):

| Rol | Color | Peso | Tamaño |
|---|---|---|---|
| **Primario** (título) | `--white` (#F3F3F4) | `--w-bold` (700) | `--t-base` (13px) |
| **Secundario** (venue/meta) | `--gray` (#888) | `--w-thin` (400) | `--t-sm` (11px) |
| **Terciario** (sección) | `--white-60` | `--w-semi` (600) | `--t-label` (10px) |

Reglas universales:
- **Texto primario:** `--white` siempre.
- **Texto secundario (venue/meta):** `--gray` / `--w-thin` / `--t-sm` — universal en
  listas planas. Peso **declarado explícito** (no heredar el default del browser).
- **Texto terciario (sección):** `--white-60` / `--w-semi` / `--t-label` — universal
  donde aplique.
- **Placeholder de póster:** `--surf-2` siempre (thumbnail principal de lista).
- **Separadores de hora:** `background:var(--surf)` (requerido por `position:sticky`
  — sin él el texto flota sobre posters al scrollear), `border-top:1px solid var(--bdr)`,
  sin `border-bottom`, `font-weight:var(--w-bold)`.

---

## 5 · Excepciones documentadas

Desviaciones **intencionales** del canónico, con razón explícita. Aprobadas por el PO.

| Componente | Desviación | Razón |
|---|---|---|
| `.mplan-wk-venue` | `t-xs` (9px) en vez del `t-sm` (11px) canónico | Bloque de calendario semanal denso: múltiples eventos en columnas estrechas con altura px-precisa. 11px desbordaría. |
| `.mplan-wk-time` | `color:var(--white-60)` sobre fondo amber-tinted (no amber) | La hora ya está implícita en la posición vertical del bloque (timeline). El neutro evita competir con el relleno, que es el que dice el estado. |
| `.mplan-wk-block` | `padding:5px 10px` (valores raw) | Layout px-preciso sobre timeline absoluta; los tokens base-2 (8/12/16) no encajan en la densidad del calendario. Única excepción raw aprobada en componentes de lista. |
| `.plist-poster-stack .ps-back/.ps-front` | `background:var(--surf-3)` | Variante de póster apilado (programas con varios títulos); fondo del offset decorativo, **no** es el placeholder principal. **Pendiente de revisión del PO** si debe alinearse a `surf-2`. |

---

## 7 · Capitalización (sistema de 4 categorías)

Toda string de UI cae en una de 4 categorías. La capitalización se decide por
**ROL**, no por idioma — la misma key usa la misma categoría en es/en/pt.

| Categoría | Regla | Cuándo | Ejemplos |
|---|---|---|---|
| **ALLCAPS** | TODO MAYÚSCULAS | navegación (bottom nav), días abreviados, badges de estado | PROGRAMA · LUN · GRATIS · CANCELADA · REPROG. · AHORA · Q&A · EQUIPO PRESENTE |
| **Title Case** | Cada Palabra Mayúscula | nombres propios de la app, días largos, premieres | Tu Plan · Mi Plan · Intereses · Prioridades · Viernes · World Premiere |
| **Sentence case** | Solo Primera mayúscula | headers de sección, CTAs, descripciones, toasts, mensajes | Disponibilidad · Sugerencias · Añadir · "Tu plan puede estar desactualizado" |
| **minúscula** | todo minúscula | fragmentos que se concatenan en oraciones | min · anterior · función · "está en tu plan." |

### 7.1 · Distinción clave: metadata (ALLCAPS) vs headers de app (Title/Sentence)

La decisión de diseño (opción B) mantiene **dos lenguajes visuales** separados:

- **Metadata / estado / navegación** → **ALLCAPS**. Son etiquetas de sistema:
  badges (GRATIS, CANCELADA, PASADO), nav (PROGRAMA), días-chip (LUN), estado
  en vivo (AHORA, EN CURSO).
- **Headers de la app** → **NO ALLCAPS** (Title o Sentence). Son títulos de
  sección que el usuario lee como contenido: Disponibilidad, Sugerencias,
  Prioridades, Intereses, Tu Plan. Render vía `.sec-hdr` / `.int-section-hdr-lbl`
  — **sin** `text-transform`.

### 7.2 · Secciones de festival (caso especial)

Las **secciones del programa del festival** (Spotlight+, Gala, U.S. Narrative
Competition…) vienen del **JSON del festival**, no de i18n. Se muestran en
**ALLCAPS vía `text-transform:uppercase`** en CSS (`.carta-sr-section`,
`.poster-grid-sep`) — el string original conserva su capitalización editorial.
Esto las agrupa visualmente con la metadata sin alterar el dato fuente.

### 7.3 · Reglas de borde

- **"Plan" / "Mi Plan" / "Tu Plan"** son nombre propio → siempre Title Case,
  incluso dentro de oraciones y CTAs ("Calcular mi Plan", "Tu Plan aparece aquí").
- **Nombres de tab/sección** (Intereses, Prioridades, Sugerencias, Ya vistas,
  Programa) → Title Case incluso mid-sentence ("Se moverá a Ya vistas en Intereses").
- **Premieres** (World / International / U.S. / New York Premiere) → término de
  industria de festivales; **se mantiene en inglés en los 3 idiomas** (decisión
  intencional, no traducir).
- **Días**: cortos ALLCAPS (chips de nav: LUN/MON/SEG), largos Title Case
  (landmarks: Lunes/Monday/Segunda).
- **Badges con `·`**: la parte tras el símbolo sigue la regla del badge (ALLCAPS).
- **Labels del sheet header** (sinopsis/función/descripción): se guardan en
  **minúscula**; el CSS aplica `text-transform:uppercase` en el header del sheet.
  No capitalizar en la string.
- **Nombres de idioma** (`lang_es`="Español"): en su propio idioma, en los 3.
- **Badges "short"**: cuando un badge tiene variante corta para chips compactos
  (notice_reprog_short = "REPROG."), sigue siendo ALLCAPS como el full. No hay
  variante Title Case de un badge.

---

## 5.9 · Un estado, un recurso: cancelada no se difumina

**Regla (Juan, 21 ago 2026).** El **difuminado** (`opacity`) significa **una sola
cosa: «ya pasó»**. Una función **cancelada** se dice en **gris**
(`filter:grayscale(1)`) y con su badge. Nunca las dos cosas, y nunca el
difuminado para cancelada.

**Por qué.** Cancelada usaba `opacity` en tres superficies distintas —la grilla,
el listado y la tarjeta de día—, el mismo recurso que «ya pasó». Dos verdades
distintas con la misma cara: una función caída se leía como una función vieja. En
el listado además se apilaban (`.45` × `.5`) y una cancelada ya pasada quedaba al
22%: ilegible, y diciendo dos veces lo mismo. El gris estaba libre.

**Cuándo coinciden manda cancelada.** Si una función está cancelada y además su
hora ya pasó, va en gris y **sin** difuminar: que sea tarde es lo de menos si no
va a ocurrir.

**El badge se ancla a la retícula, no a un margen.** `--poster-badge-top` sale de
la anatomía del póster propio (POSTERS.md §6.0): la sección arranca en 1u y su
caja tiene un **techo de 3,4u**, así que 4,4u es el punto más bajo al que puede
llegar por más líneas que ocupe; +0,25u de aire = **4,65u de las 12u (38,75%)**.
A `top:5px` el badge caía sobre el rótulo de sección —no en un caso raro: en
**todo** póster nuestro, siempre—. Un porcentaje medido a ojo sobre un rótulo de
una línea habría vuelto a fallar con uno de dos.

**Guardián:** `[cancelada-no-difumina]` cuida las dos mitades — que el badge
ancle en el token y que nadie vuelva a difuminar una cancelada. La segunda
importa más: volver a difuminarla no se ve roto, se ve normal.

---

## 5.10 · Un aplazado deja de ser noticia cuando sus fechas pasan

**Regla (Juan, 23 ago 2026).** Un festival **aplazado** vive con los vigentes
mientras sus **fechas anunciadas** no hayan pasado. Cuando pasan, baja al grupo
de **pasados** del riel — pero **sigue siendo aplazado**.

**Por qué la bisagra y no «siempre a pasados».** FICMA se aplazó por el terremoto
el 10 de agosto, con su festival por delante. Mandarlo al fondo habría escondido
justo lo que la gente necesitaba leer. Esa razón **caduca**: seis días después
del 17 —su cierre anunciado— ya no era noticia, era ruido en la zona de los
vigentes. La bisagra es `festivalEndStr`: la fecha que el propio festival había
anunciado.

**Dónde vive: en la presentación, no en el estado.** `_postponedElapsed()` la
usan el orden (`_sortFestivals`) y la partición del riel. `_classifyFestival`
**sigue devolviendo `postponed`**, así que el festival conserva todo lo que ese
estado protege: no cuenta como en curso, no se preselecciona, su plan no se
rehidrata, y su banner sigue explicando por qué no hay festival.

**La tentación que hay que resistir:** «simplificar» haciendo que el
clasificador devuelva `past` para un aplazado vencido. Se vería idéntico en el
riel y rompería en silencio las cuatro protecciones de arriba — el bug del sismo
otra vez, y de los que no se ven hasta que alguien abre la app.

**Guardián:** `[aplazado-caduca]`.

---

## 6 · Relación con CLAUDE.md

- `CLAUDE.md` → contrato de **arquitectura** (capas, patrones, reglas de proceso).
- `DESIGN.md` (este) → contrato **visual** (tokens, anatomía de componentes,
  jerarquía tipográfica).

Ambos son fuente de verdad. Ante un cambio visual, este documento manda; ante un
cambio estructural, manda CLAUDE.md.
