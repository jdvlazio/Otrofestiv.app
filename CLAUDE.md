# CLAUDE.md — Otrofestiv
> Generado automáticamente por `scripts/generate-claude-md.js`.
> No editar a mano — los cambios se sobreescriben al regenerar.
> Para modificar secciones estáticas, editar el template en el script.
>
> El hash del último commit NO va acá a propósito: cambiaba en cada rama y hacía
> de este archivo un conflicto garantizado por PR, sin aportar nada que `git log`
> no diga mejor.

---

## Qué es Otrofestiv

PWA mobile-first para planear asistencia a festivales de cine. Permite explorar el programa, armar una watchlist, detectar conflictos de horario y generar un plan optimizado. Vanilla JS/HTML sin dependencias externas; la app se carga como módulo ES desde `src/main.js` vía `index.html` (en migración a módulos por capas — Fase 8). Desplegado en GitHub Pages.

- **Repo:** `jdvlazio/Otrofestiv.app`
- **URL producción:** `https://otrofestiv.app`
- **Deploy:** automático — GitHub Pages sirve la raíz de `main` (build legacy). Cada push/merge a `main` dispara el deploy. No hay paso manual.

---

## Bootstrap de sesión

```bash
git clone https://<GITHUB_TOKEN>@github.com/jdvlazio/Otrofestiv.app.git /home/claude/repo \
  && cd /home/claude/repo \
  && git config user.email "claude@anthropic.com" \
  && git config user.name "Claude"
```

Después del clone, leer en este orden:
1. Este archivo (`CLAUDE.md`)
2. `docs/ARQUITECTURA.md` — diseño, reglas, componentes, patrones
3. Si el trabajo involucra datos de festival: `docs/SCHEMA.md`
4. Si el trabajo involucra onboarding de un festival nuevo: `pipeline/PROTOCOLO.md` — **es EL proceso**.
   Antes de escribir una línea, tener abiertos `pipeline/correr.py` (el runner),
   `pipeline/enriquecer.py` (TMDB verificado + Letterboxd + pósters, un comando) y
   `pipeline/festival.plan.example.json` (la plantilla del plan). Si vas a hacer a mano
   algo que tiene comando, para. `docs/PIPELINE.md` es la doctrina de TMDB/LB y el
   historial de errores: manda en su tema, no es el proceso.

---

## Protocolo de trabajo con Juan

Juan es Product Owner, diseñador y developer. Claude ejecuta; Juan audita y aprueba.

**Reglas inamovibles del proceso:**

1. **Arquitectura antes de ejecución.** Toda decisión no trivial requiere propuesta + aprobación antes de tocar código.
2. **Cambios quirúrgicos.** Solo se modifica lo pedido. Cero modificaciones no solicitadas.
3. **Copy es un artefacto de diseño.** Toda nueva string o corrección requiere discusión semántica con Juan como Content Designer + UX Writer. Sin excepciones.
4. **Validar antes de commitear.** Siempre correr `python3 validate.py` antes de proponer un commit.
5. **El número de build NO va en el PR.** Lo estampa la publicación (`.github/workflows/pages.yml`) desde el 20 oct 2026: bumpear en la rama hacía chocar a todo PR con el siguiente. `require-bump` frena un PR que traiga `version.json`.
6. **Sin regresiones.** Verificar qué cambió y por qué después de cada entrega.
7. **Código de la app acá, datos del festival allá.** El trabajo está partido en dos
   chats con worktrees separados. La pregunta que decide dónde va un cambio es una
   sola: *¿esto es código o es un festival?*

| | Dueño | Qué toca | Ramas |
|---|---|---|---|
| **Main** | código de la app | `src/`, `validate.py`, `tests/`, `scripts/` | `feat/*`, `fix/*` |
| **Onboarding** | datos de festival | `festivals/`, `assets/`, `src/config.js` | `feat/<festival>-catalogo` |

8. **Una sesión, una copia de trabajo** (20 oct 2026). Toda sesión trabaja en su
   propio worktree; la carpeta principal `~/Developer/Otrofestiv` no se edita nunca
   y queda en `main`. `fuentes/` es un enlace a la carpeta compartida
   `~/Developer/Otrofestiv-fuentes`. Una copia nueva se prepara con
   `sh scripts/preparar-copia.sh` (lo corre solo el hook de inicio de sesión).
   Ver `docs/TRABAJO-EN-PARALELO.md`.

**Quien es dueño de la rama la lleva hasta el final: push _y_ merge.** El trabajo no
se parte a la mitad entre dos chats — así nace la pregunta «¿y ahora quién mergea?».
Juan autoriza en el chat dueño de la rama.

Si un cambio necesita las dos cosas (un campo nuevo en el dato + soporte en la app),
van **dos PR, primero el de app**: así el dato nunca llega a producción antes que el
código que sabe leerlo. El workflow `frontera.yml` lo verifica; para la excepción
deliberada existe la etiqueta `frontera-ok`.

---

## Estado del proyecto

### Festivales

La lista y su estado NO se copian acá: cambian a diario. Se consultan en vivo con
`node scripts/generate-claude-md.js --festivales` (lee `src/config.js`).

### Features activas (desde `.specify/features/`)

- `mesa-de-luz/` — fase actual: **spec**
- `voto-publico/` — fase actual: **vacío**

---

## Documentación de referencia

| Archivo | Qué contiene |
|---|---|
| `docs/ARQUITECTURA.md` | Design system completo, reglas de diseño, mapa de funciones, patrones canónicos |
| `pipeline/PROTOCOLO.md` | EL proceso de onboarding: fuente → producción (pasos, formato intermedio, checklist) |
| `docs/PIPELINE.md` | Doctrina de enrichment (TMDB/LB) + historial de errores — manda en su tema |
| `docs/SCHEMA.md` | Schema normativo del JSON de festival |
| `.specify/memory/constitution.md` | Rationale de decisiones de arquitectura clave |
| `.specify/features/` | Specs y planes de features en desarrollo |
| `validate.py` | Validador: JS syntax, divs críticos, CSS, patrones prohibidos |

---

## Reglas críticas (resumen — ver `docs/ARQUITECTURA.md` para detalle)

- **CTA primario:** fondo amber sólido, texto negro. Siempre.
- **Pósters:** solo vía `getFilmPoster(f)` o `getCortoItemPoster(item)`. Nunca directo.
- **Iconos:** solo Lucide. Flags de países y emojis de categoría son la única excepción.
- **Conflictos de horario:** siempre `screensConflict()`. Nunca comparaciones manuales.
- **Tokens:** todo valor de spacing, tipografía y radio usa `var(--)`. Cero valores raw.
- **Regex en index.html:** prohibido para transformaciones estructurales de >10 ocurrencias.
- **Timezone:** Colombia (UTC-5). Nunca `toISOString()` para lógica de fechas.
- **i18n:** la fuente de verdad es `src/i18n/i18n.js` (bloque `_I18N`, es+en). Toda string nueva va ahí — es lo que lee `t()` y lo que valida `validate.py [i18n-complete]`. Los `i18n/*.json` legacy ya no existen (retirados; medido 5 sep 2026: 0 archivos). El `sync-i18n.py` fue retirado (apuntaba a un `_I18N` en `index.html` que la Fase 8 movió a `src/i18n/i18n.js`).
- **Splash (riel de afiches, preselección, orden por fecha, `priority`, tagline):** reglas completas en la skill `.claude/skills/splash-selector/`. Leerla antes de tocar el splash o el orden/tagline de un festival.

---

## APIs

- **TMDB:** `$TMDB_API_KEY` (variable de entorno — nunca hardcodeada)
- **GitHub token:** en el bootstrap command de arriba

---

## Las apps en las tiendas

**Las DOS están PUBLICADAS** (iOS y Android). El estado se consulta en App Store Connect y Play Console, no acá.
Enlaces, server.url, versionCode, compilar y subir el Android y el **checklist OBLIGATORIO antes de cada build de APK** están en la skill `.claude/skills/tiendas-y-apk/`: leerla antes de cualquier build o subida. **NUNCA commitear/pushear desde `~/Otrofestiv.app`.**
---

## CI — GitHub Actions

- **bump-and-validate.yml:** corre `python3 validate.py` **y** los unit tests de dominio (`node --test tests/unit/*.test.js`) — ambos deben pasar para que el job quede verde. (Pese al nombre, NO hace bump: el número lo estampa `pages.yml` al publicar, desde el 20 oct 2026.) Ojo: cambiar la firma/deps de una fn de dominio (ej. un nuevo `import` interno) suele requerir actualizar `tests/lib/load-domain.js` (DEFAULT_FNS) además del test.
- **playwright.yml:** tests de regresión T01–T10, viewport 390×844 (iPhone 14), simTime frozen para festivales activos.
- **Update iOS/Android:** `bump-version.js` (en pages.yml, al publicar) avanza `version.json.ios` junto con `.android` (mismo build, sin staged rollout). El cliente recarga vía poll de `version.json` en cada reapertura.

---

## Comandos silenciosos (solo muestran fallos)

```bash
python3 validate.py >/dev/null 2>&1 && echo 'validate OK' || python3 validate.py 2>&1 | tail -40   # repite con detalle solo si falla
node --test --test-reporter=dot tests/unit/*.test.js                  # un punto por test, detalle solo si falla
```

---

## Herramientas del pipeline

```bash
sh scripts/install-hooks.sh                # UNA VEZ por clon/worktree: hooks + driver de merge
python3 validate.py                        # validar antes de commitear
# node scripts/bump-version.js — ya NO a mano: lo corre pages.yml al publicar (20 oct 2026)
node scripts/generate-claude-md.js         # regenerar este archivo cuando cambie el estado del proyecto
node scripts/generate-config.js --help     # generar entrada FESTIVAL_CONFIG
python3 scripts/enrich-festival.py --help  # enriquecer JSON con TMDB
python3 pipeline/geocodificar.py <id> --centro LAT,LNG  # sedes desde Google Maps (GOOGLE_MAPS_API_KEY)
```
