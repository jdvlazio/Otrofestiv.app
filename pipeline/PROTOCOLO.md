# Otrofestiv · Protocolo de producción de festivales

**Este documento es EL proceso** — de la fuente al festival en producción.
La doctrina de enrichment (qué se acepta de TMDB/Letterboxd y por qué) y el
historial de errores viven en **`docs/PIPELINE.md`**, que manda en su tema:
ante cualquier conflicto sobre datos de terceros, PIPELINE prevalece.

Reescrito el 9 ago 2026 tras montar FICDEH (443 funciones, 11 ciudades) y
FICMA (90 funciones desde un PDF de imágenes). Todo lo que dice aquí se pagó.

> **Si vas a hacer a mano algo que tiene comando, para.** Cinco de los siete
> pasos tienen herramienta genérica —`enriquecer.py`, `geocodificar.py`,
> `ensamblar.py` + `publicar.py`, `correr.py`, `tools/audit.html`— y una
> plantilla del plan con cada clave explicada (`festival.plan.example.json`).
> Montando QAFF Bogotá (2 sep 2026) se hicieron a mano cuatro pasos que tenían
> comando, y cada uno produjo exactamente el defecto que el comando evita: un
> enriquecido con la forma equivocada que se leía sin error y no enriquecía
> nada, un plan sin cabecera ni `pasos`, un `config.js` con comillas que ningún
> guardián lee. Doce vueltas para encontrarlos uno a uno. El camino corto es
> `python3 pipeline/correr.py <id>`; todo lo demás es el camino largo.

> **Un cambio chico es UN comando: `python3 pipeline/corto.py <id>`** (28 oct 2026).
> Horas, salas, sedes o duraciones de unas pocas funciones: se escribe la
> afirmación y `corto.py` rearma desde el primer paso que la lee, muestra el
> diff función por función y publica con los mismos guardianes. Segundos, no
> una tarde. `correr.py` completo es solo para cuando la fuente cambió en muchos
> puntos — nunca «por las dudas» (Miradas, 28 oct: unas horas → el pipeline
> entero). Y un PR de datos no toca `validate.py`: el candado lo frena en el Mac.

---

## 0 · Lo primero es el issue de radar

Antes de abrir la web del festival: **leer su issue de radar**, y bajarlo con
`pipeline/radar.py <id>` para que quede como fuente versionada.

Y correr `pipeline/radar_fuentes.py`: ningún festival se espera, se descarta ni se reporta
"sin información" por una sola fuente. Se miran las ocho clases (web, redes, sede, anfitrión,
boletería, prensa, obras, convocatoria) y queda escrito qué dijo cada una (`docs/RADAR.md`).

No es burocracia, es lo más barato que hay. El radar vigila cada festival desde
meses antes y escribe lo que cambia: cuándo la web seguía congelada en el año
pasado mientras la bio ya anunciaba la edición, qué talleres aparecieron y qué
día, qué sede nueva salió. Eso no lo puede reconstruir un onboarding de una
tarde por más fuentes que abra.

LO QUE COSTÓ APRENDERLO (16 sep 2026, #NarrarElFuturo): publiqué la sala del
miércoles como «Sala» —un rótulo, no un lugar, en una universidad con cuatro— y
seis conversatorios sin marcar. Las dos cosas estaban en el issue **ocho días
antes**, con esas palabras: «#RTMeetTheCreators (proyección + conversatorio con
quien la dirigió)» y «mié 16 SEP | 3:00 p. m. | Aula Magistral 704-M16». Se
redescubrieron por Instagram, tarde y a empujones.

`radar.py` además CRUZA: toda sala que el radar nombró cerca de una sede nuestra
tiene que existir en el crudo, o el paso falla. Probado por mutación contra ese
mismo error. El número de issue se declara en el plan (`festival.radar`), porque
las decisiones viven en el plan y no en la memoria de quien monta.

## 0·bis · Instagram se LEE, y la mitad del dato está dentro de la imagen

**Qué publicó una cuenta: `python3 pipeline/historial.py --cuenta <cuenta>`. Nunca
Apify ni Bright Data directo.** Hay un solo historial (`fuentes/ig-vigia/`, gratis)
y un registro de qué días de cada cuenta se leyeron (`fuentes/historial/consultas.jsonl`).
`--rellenar <cuenta> --desde F` paga SOLO los días sin leer; `--buscar «texto»` busca en
todos los posts y láminas; `--huecos` dice qué falta leer. Llamar a mano vuelve a bajar
lo guardado: del 21 al 25 oct 2026 eso se comió más de la mitad del plan de Apify.

**Un «no hay posts» no es prueba.** Medido el 28 dic 2026: Bright Data dio 0 posts de
@quibdoafricafilmfestival en los días de sus ganadores y, minutos después, 9; otra vez
trajo 12 y calló el resto. Por eso el vacío se pregunta dos veces, y cada respuesta solo
cuenta como leída hasta su post más viejo. No se cierra un festival con días sin leer
(`bandeja.py` lo rechaza), ni se le dice a Juan «no publicaron»: se dice hasta qué día
se leyó y en qué fuentes.

**Premios: `festivals/staging/<id>-palmares.json` es el almacén** (`pipeline/premios.py`
lo muestra junto). Cada premio lleva `fuente`; `anunciadas` lista las categorías que el
festival dijo que iba a premiar, y las que no aparezcan van a `sin_publicar` con el
porqué. Se publica con `publicar.py`; nunca se edita el palmarés en el JSON de la app.

**Triple lectura (festivales que cierran desde el 29 dic 2026).** Antes de publicar un
palmarés: un subagente que NO ve el almacén mira las láminas y escribe su lista, y
`python3 pipeline/premios.py --cotejar <id> --ojos lista.json` la compara con la nuestra
y con el texto que lee la máquina. Si algo difiere no se publica: se mira la fuente. El
formato y qué se puede declarar `--a-ojo` están en la cabecera de `premios.py`.

Es la fuente donde más festivales publican antes que en su web, y la que peor se
extrae si uno solo mira el pie. Tres hechos medidos en #NarrarElFuturo (16 sep
2026), que valen para cualquier festival:

1. **El pie viene cortado a ~2170 caracteres** sin sesión — en el embed Y en la
   página pública, también en su `og:description`. De dos posts de programa nos
   faltaba el final y no hay forma anónima de completarlo.
2. **Sin sesión se ven ~10 posts.** El muro de registro corta el scroll del
   perfil, y el bloque «More posts» del propio post devuelve los mismos.
3. **El dato de verdad está PINTADO.** Una lámina de carrusel trae título,
   dirección, país, año, sede, hora, el sello de sección y a veces el
   conversatorio. El pie no repite nada de eso.

Por eso el orden es: **descubrir en el navegador** (regla vieja: el fetch de
texto da falsos negativos, cicatriz de QAFF), **bajar las láminas** —el embed
las sirve sin sesión— y **leerlas con `pipeline/ocr.py`**, que usa el OCR del
sistema, cachea por hash y lee las 42 de un festival en seis segundos. Mirarlas
a ojo no escala, y la que no se mira es justo la que falta.

**Y se leen CUATRO veces, por caminos que fallan distinto (22 sep 2026).** Con
Jardín verifiqué «tres veces» y se me cayó una película igual: las tres lecturas
compartían camino —el mismo motor y el mismo parser sobre la misma imagen a
distinto tamaño—, así que cuando el parser tiraba algo lo tiraban las tres y
coincidían. *Coincidir no es verificar.* `pipeline/ig-lecturas.py <shortcode>`
corre cuatro que fallan por motivos distintos:

| | lectura | qué caza que las otras no |
|---|---|---|
| A | Vision con corrección de idioma | el camino de siempre |
| B | Vision **sin** corrección | lo que el modelo de idioma REESCRIBE: en la lámina 1 de Itagüí A leyó «CIUDAD DE ITAGUI» y B «CIUDAD DE ITAGÜI» |
| C | Vision sobre la lámina al doble | lo que se pierde por tamaño: el «(SO2E6)» de «Cien años de soledad» |
| D | el texto ALT del post | sin OCR: ni motor ni píxeles compartidos (a veces Instagram no lo sirve) |

Y la quinta, que manda sobre las cuatro: **mirar la lámina**. `--ojos <json>`
cruza lo transcrito a mano como una lectura más — es la regla que Juan puso tras
Jardín, que el parser no se cree hasta haber comparado cada imagen con lo que
sacó. En Itagüí las 38 funciones transcritas a ojo quedaron corroboradas por las
tres de OCR con una sola diferencia, y explicada.

Compara TOKENS —horas en 24h, duraciones, años, fechas, nombres propios—, nunca
registros parseados: un comparador que pasa por el parser hereda su punto ciego.
Recorta la franja de patrocinadores por geometría (`y > 0.88`), que es logotipo
y no programación: sin ese corte, el 100% de las 175 discrepancias de la primera
corrida eran «COMFAMA» contra «comtama».

El OCR sirve además como VERIFICACIÓN independiente: cruzar las horas y los
títulos pintados contra la parrilla ya extraída encuentra lo que falta sin
depender de que el festival lo haya escrito en texto. Ojo con dos cosas al
cruzar: un título largo llega partido en dos líneas («HOW THINGS ARE / BETWEEN
US») y el rótulo del festival aparece en todas las láminas.

Lo que sigue necesitando sesión —descubrir más allá de esos ~10 posts, los pies
enteros, las historias— se hace con una **cuenta secundaria**, nunca con la del
festival ni la personal: Instagram limita cuentas por lectura automatizada, y lo
que se pierde entonces es la cuenta, no el raspador.

## 1 · Qué pedir para empezar

Al festival u organizador, en el primer contacto:

1. **La programación completa en PDF** — idealmente el archivo original con
   texto seleccionable. Si es exportación en imagen (posts de Instagram a PDF,
   como FICMA) también sirve: el OCR del sistema lo lee — solo cuesta más.
2. **El Excel o la hoja con que la armaron**, si existe. Suele traer sinopsis,
   países y duraciones que el impreso no alcanza a mostrar. ⚠ Preguntar si
   algún FORMATO significa algo: en FICDEH las filas en rojo estaban dadas de
   baja y eso constaba SOLO en el color.
3. **El listado de sedes con dirección exacta** y el número de sala por función.
4. **Los afiches** (del festival y de las obras) en una carpeta de Drive.
5. **Los enlaces de inscripción o compra**, si los hay.
6. Y el acuerdo: **si algo cambia, nos avisan** — trabajamos sobre la versión
   que nos pasen y necesitamos saber cuál es la vigente.

Además: nombre oficial, fechas, ciudad(es), y el `id` corto (`ficma2026`).

**Jerarquía de fuentes** — se declara por festival y por escrito en el
ensamblador. La de FICDEH: guía PDF > Excel oficial > web > tiquetera. La web
corrige publicando de nuevo: el barrido se repite durante el festival.

---

## 2 · El proceso, paso a paso

### Paso 0 · Inventario de TODO lo que el festival publicó (12 nov 2026)

Antes de transcribir nada: `python3 pipeline/fuentes_descubrir.py <fid> --raiz web=… --raiz bio=…`.
Las raíces se sacan del perfil de Instagram SIN sesión: la web y **cada link de la
bio** (Linktree, Drive, formulario, FilmFreeway…). Si no hay web o no hay bio,
`--raiz _sin_web="porqué"` / `_sin_bio="porqué"`. El comando recorre la web y la
bio (2 saltos) y anota cada PDF, formulario, Drive, imagen y página de programa en
`festivals/staging/<fid>-fuentes.json`. **Cada fuente se abre y se marca**:
`--marcar <url|prefijo> usada|descartada "porqué"`. Un formulario de inscripción
de una actividad se carga como `registration_url` (afirmación). Por qué existe:
Villa de Leyva tenía su programa completo en un PDF de la home y FICFUSA nueve
formularios en el Linktree de la bio; los dos se publicaron incompletos porque
mirábamos lo conocido, no lo publicado. `[inventario-fuentes]` frena si queda
algo sin revisar; `publicar.py` frena si el recorrido tiene más de 24 h.

### Paso 0·b · Fuentes a su carpeta

Todo original va a **`fuentes/<fest-id>/`** (gitignored — decenas de MB, y el
repo sirve GitHub Pages). El escritorio es de TRÁNSITO: nada de trabajo vive
ahí, y macOS le pega a los archivos un `com.apple.macl` que puede impedir
abrirlos después (`xattr -c` lo limpia). Los scripts leen con ruta relativa al
repo (`f'{REPO}/fuentes/…'`), nunca rutas absolutas de una máquina.

`fuentes/` es UNA carpeta compartida por todas las copias de trabajo
(`~/Developer/Otrofestiv-fuentes`, ver docs/TRABAJO-EN-PARALELO.md).

**Fuentes vivas (20 oct 2026).** Toda fuente que CAMBIA mientras el festival
corre (la página de programación, la API, el PDF que se re-publica) se declara
en `fuentes_vivas` del plan, con su URL y cómo se baja (`wp-json` paginado,
`pagina`, o el `cmd` de su script). `python3 pipeline/correr.py <id> --bajar`
las baja todas, verifica el contenido (un 200 no prueba nada) y anota la hora
en `fuentes/<id>/_bajadas.json`. Con el festival vigente (de 2 días antes a su
fin), una fuente con más de 24 h FRENA a `correr.py` y a `publicar-datos.py`.
Antes cada uno bajaba lo que tenía comando y lo demás quedaba viejo en silencio:
FICCALI verificó contra la página del 6 oct; Fantasmagoría re-armó con la v2.
`[fuentes-vivas-declaradas]` en validate.py avisa qué festival vigente con
pipeline todavía no las declara. Un festival SIN fuente web viva (Guatapé: todo
sale de láminas de IG) declara `"fuentes_vivas": []` con su porqué en
`_nota_fuentes_vivas`; vacía sin nota no cuenta como declarada.

### Paso 1 · Parser propio → formato intermedio

Cada fuente es única; **el parser es desechable** y no se generaliza. Lo que
no es negociable es su SALIDA: `festivals/staging/<id>-crudo.json` en el
formato intermedio (§4), con `_provenance.capturado` — `lib.provenance()` lo
pone solo. Lo derivado se versiona (un OCR completo cabe en staging); el
binario original no.

### Paso 2 · Enriquecer — un comando

```bash
TMDB_API_KEY=… python3 pipeline/enriquecer.py <id> --posters
```

TMDB **verificado** (director + año ±1 o duración ±3 min — `ficha_verifica()`),
`title_en` cuando difiere, `lbSlug` por el atajo `letterboxd.com/tmdb/<id>`,
sinopsis ES/EN, géneros, pósters a `assets/<id>/`. Lo que no verifica **no
entra**: los «sin ficha» se dan de alta en TMDB (PIPELINE.md Fase 3b) o quedan
sin ficha, jamás se adivina un homónimo.

**Y el encuadre de pósters, obligatorio** (docs/POSTERS.md §3):

```bash
python3 pipeline/encuadrar-posters.py <id> --aplicar
```

REGLA (Juan, 9 ago 2026): **todo póster cubre exactamente la proporción y el
tamaño del placeholder** — 780×1170, 2:3. Ni marco visible, ni hueco, ni recorte
del afiche. Es un cálculo, no un ajuste a ojo.

Dos pasos en uno, siempre desde el archivo ORIGINAL (re-descargarlo si hace
falta: encadenar recortes sobre recortes acumula deformación):

1. **Caja de contenido** — se descarta el borde uniforme. Solo cuenta como marco
   lo que aparece en los DOS lados opuestos: un marco rodea. Un borde claro de
   un solo lado es arte —el cielo de «The Dig»— y recortarlo mutila el afiche.
2. **Escala al lienzo con zoom mínimo** — la caja se lleva a 780×1170 estirando
   el eje que falte, con un 4% de overscan que se recorta al centro. Ese zoom se
   traga las 1–2 filas de transición que deja el antialias del borde, a cambio
   de un 2% por lado que no se percibe. Afinar más el detector para ahorrarse
   ese 2% arriesga comerse arte, que es peor.

**Qué cuenta como marco, calibrado con píxeles reales:** una línea PLANA (poca
varianza a lo ancho), sea blanca, negra o gris. En «El juego de la vida» el
marco son dos filas —255 y 178— y exigir «casi blanco» dejaba fuera la segunda,
que es justo la línea gris que se veía. El arte tiene varianza alta desde la
primera fila (117 ahí mismo).

El script **verifica su propio resultado**: al terminar mide de nuevo y reporta
cuántos quedan con borde y cuántos fuera de lienzo. Objetivo 0 y 0; lo que
quede es arte de un solo lado.

Un `posterSource:editorial` (still 16:9) se respeta: su marco lo encuadra a 16/9.

Correcciones en `festivals/staging/<id>-correcciones.json`:
`titulo_oficial` (el OCR/programa escriben mal → se corrige contra el afiche)
vs `alias` (el festival rebautizó → se busca por el nombre de distribución,
se conserva el del festival).

**Los cruces dudosos se deciden** (`[cruce-sin-decidir]`, 5 nov 2026): `python3 pipeline/preonboarding.py` los lista; cada uno se resuelve con `misma_obra` {título: {festival, titulo, _por_que}}, que hereda los datos, o con `no_heredar` en `<fid>-correcciones.json`.

**El pre-onboarding se cierra completo** (`[preonboarding-completo]`, 18 oct 2026): un festival que todavía no salió y ya tiene `<fid>-catalogo.json` no pasa los validadores si alguna obra no tiene afiche ni su porqué en `sin_afiche`. Medir con `python3 pipeline/preonboarding.py`.

#### Paso 2·bis · Obras sin ficha: el registro de altas (15 nov 2026)

«¿Tiene ficha en TMDB? ¿Tiene afiche original? ¿Se da de alta?» se decide con
**evidencia escrita**, no con el criterio libre de quien investigue (BOGOSHORTS:
ayudantes que dijeron cumplir y no miraron las fuentes de afiche; una ficha
declarada a mano; un afiche recortado a mano; un título en NFD). Todo pasa por
`pipeline/altas.py` y queda en `festivals/staging/<fid>-altas.json`:

1. `python3 pipeline/altas.py <fid> --sondar` — lo corre `correr.py` solo tras
   enriquecer en pre-onboarding (o con `"altas": true` en el plan). TMDB por
   título, variantes (sin acentos, sin subtítulo, original/inglés, con y sin
   año), filmografía de cada director (movie + tv) e IMDb `/find`. Ficha
   existente **solo** si casa el candado (director ✓ + año ±1 o duración ±3), y
   entonces escribe ella misma la ficha en `fichas` con `_registro`.
2. `--pendientes` — por obra, las fuentes de `FUENTES_OBLIGATORIAS` (en
   `altas.py`, única lista) sin evidencia. Cada una se anota con
   `--fuente <título> <clave> <url> --resultado "…"`, o
   `--na <título> <clave> --por-que "…"` (un videoclip suma
   `canal_oficial_artista` y suele justificar N/A en las demás). Sin URL ni
   porqué la fuente **no está revisada**. Si no se pudo mirar la fuente misma
   (un buscador que no existe, un catálogo que no se abrió) y solo se buscó
   alrededor, va con `--parcial "qué NO se miró"`: queda **pendiente**, no cuenta.
   Si la búsqueda encuentra una ficha que el sondeo no pudo verificar:
   `--ficha <título> <tmdb_id> --evidencia "por qué es ESA obra" --respaldo imdb,letterboxd`
   (2+ fuentes del registro con URL, no N/A ni parciales; el director de la obra
   tiene que estar en los créditos de TMDB).
3. `--preparar <título> --url <afiche> --origen "<dónde>"` — baja el afiche a
   `fuentes/<fid>/altas/`, lo pasa por `afiche_criterio`, lo deja en JPG con
   proporción 0,66–0,71 (recorte centrado, documentado en el registro),
   normaliza el título a NFC y emite `<slug>.tmdb.json` para los helpers del
   skill tmdb-alta (`wiz` / `personas` / `alta`). En Chrome solo se ejecuta eso.
   Sin afiche que sirva: `--sin-afiche <título> --por-que "…"`.
4. `--registrar-alta <título> <tmdb_id>` — marca `alta_hecha` y escribe la ficha
   en `fichas`. **Ninguna ficha se escribe a mano.**

Guardianes: `[alta-sin-evidencia]` (festival por salir: toda obra sin ficha con
su entrada completa), `[ficha-sin-registro]` (toda ficha nueva de `fichas` con
entrada `ficha_existente`/`alta_hecha` del mismo tmdb_id), `[titulo-nfc]`
(crudos/catálogos de staging en NFC). Deuda congelada en
`pipeline/altas-deuda.json`; baja con `python3 pipeline/altas.py --bajar-deuda`.

### Paso 3 · Sedes

**Primero la tabla canónica, a mano.** La fuente nombra el mismo lugar de
varias maneras y cada variante parte o duplica funciones — la lección más cara
de FICDEH. La sala va FUERA del nombre (campo `sala` de la función); la tabla
es explícita, nunca heurística sobre el guion.

**La cascada de sedes (27 nov 2026): ninguna se queda «sin información».**
Cada sede baja por estos pasos hasta tener pin; ninguno se salta:

| Paso | Qué | Quién |
|---|---|---|
| 1 | almacén de sedes (`catalogo/sedes.json`) | script |
| 2 | Google Places por nombre + ciudad (regla fija de `gmaps.elegir`) | script |
| 3 | Google Geocoding de la dirección publicada | script |
| 4 | variantes del nombre (sin «Auditorio», sin «- Ciudad», partes) | script |
| 5 | **búsqueda web de la DIRECCIÓN**: alcaldía, prensa, IG/FB del lugar y del festival | **Claude, obligatorio** |
| 6 | solo si 5 no dio nada: a Juan, con lo que se buscó escrito | persona |

En el paso 5 la pregunta no es «¿dónde está?» sino «¿qué dirección publica
alguien de este lugar?», y después «¿en qué edificio queda?». Así salió el
Auditorio Juan Carlos Escobar (piso 6 del CAMI de Itagüí) en un minuto. La
dirección encontrada vuelve a Google (paso 3); el pin nunca se escribe a mano.

```bash
python3 pipeline/geocodificar.py <id> --centro LAT,LNG   # pasos 1–4
python3 pipeline/geocodificar.py <id> --pendientes       # qué falta y qué buscar en la web
python3 pipeline/geocodificar.py <id> --direccion "SEDE" "Cra. 51 #51-55" --fuente URL   # paso 5 encontrado
python3 pipeline/geocodificar.py <id> --sin-resultado "SEDE" "qué se buscó y dónde"      # paso 5 vacío → 6
python3 pipeline/sedes-html.py   <id> --centro LAT,LNG   # paso 6: Juan, a mano
```

`publicar.py` **no publica** con una sede sin pin verificado, ni con
`--forzar`: dice si le falta el paso 5 o si ya está en el 6.

Lo verificado a mano lleva `_prec:"manual"` y es **intocable**. Dos sedes
reales en el mismo predio se declaran con `_nota` (el guardián
`[sedes-apiladas]` pregunta por todo par a <60 m).

### Paso 4 · Decisiones de contenido — con Juan

- **Secciones**: nombre VERBATIM del festival; nuestra capa es emoji + inglés
  + arquetipo (los 9 canónicos de `ARCHETYPE_COLORS` — un gate lo exige).
- **Proyecciones conjuntas**: ¿el festival le puso NOMBRE al conjunto? →
  Programa (`is_cortos` + `film_list`). ¿Obras independientes en una función?
  → anclaje (`sharedSlotIsOneScreening`). La duda se resuelve contra el
  programa oficial, nunca por deducción.
- **Talleres multi-día**: UN bloque — `is_recurring` en cada sesión; la app
  ofrece «Añadir las N sesiones».
- **Acceso — CASILLA OBLIGATORIA, no se deja en blanco.** `is_free` /
  `ticket_url` (solo compra) / `requires_registration` + `registration_url`
  (van en la FUNCIÓN — cada actividad tiene su formulario). La traducción de la
  palabra del festival a esos campos la hace `lib.acceso_campos()`, una sola
  vez, con las frases reales de FICDEH, FICMA, FINCA y la Cinemateca.
  **Si el festival aún no lo publicó se escribe `lib.DESCONOCIDO`**: no saber es
  legítimo y se declara; no mirar, no. Un festival vigente cuyas funciones
  callan queda ROJO (`[boleteria-muda]`), y `lib.cargar_crudo()` ya no acepta un
  crudo mudo — falla en el paso 1, meses antes de que se vea en la app.
- **Copy**: toda string nueva pasa por Juan. El tagline del splash expande la
  sigla; el lema del año vive en el afiche.

### Paso 5 · El camino genérico — un ensamblador, un publicador

**Desde el 17 ago 2026 el festival NO escribe su ensamblador.** Escribe su
`pipeline/<id>.plan.json` —identidad, tabla de sedes, mapa de secciones— y
corre:

```bash
python3 pipeline/ensamblar.py <id>    # crudo + plan → staging/<id>-build.json
python3 pipeline/publicar.py <id>     # build → festivals/<id>.json, validando
```

Lo que pone el genérico, igual para todos: `day_order`, banderas desde el país,
«N min», «Sede - Ciudad», la casilla de acceso vía `lib.acceso_campos()`, los
cortos como `is_cortos` + `film_list`, el país de un programa derivado de sus
obras, y el enriquecimiento por obra —también dentro de un bloque de cortos—.

**Si un festival necesita una regla nueva, se añade AL GENÉRICO.** Escribir un
ensamblador aparte es cómo se perdieron los 6 enlaces de TuBoleta de
CineAutopsia y las 415 banderas de FICDEH: no eran doce errores distintos, era
el mismo error doce veces. Lo vigila `[pipeline-generico]`.

**`publicar.py` se niega a borrar lo que ya está en producción.** Compara la
cobertura campo a campo con el JSON publicado y **aborta** si el build trae
menos: es exactamente lo que pasó con FICDEH, cuyo build estaba atrasado y
habría borrado 415 banderas y 13 salas en silencio. Con `--forzar` se publica
igual, pero hay que escribirlo a mano.

**Plantilla del plan:** `pipeline/festival.plan.example.json`.

**El plan tiene contrato, como el crudo.** `lib.cargar_plan()` lo pasa antes
del primer paso —lo llaman `correr.py`, `ensamblar.py` y el guardián
`[plan-contrato]`— y falla a la cara con TODO lo que falte, junto: cabecera,
`pasos`, secciones con arquetipo de los 9, la forma de cada sidecar (un
enriquecido que es diccionario y no `{obras:[…]}` se leía sin error y no
enriquecía nada), y el calendario sin huecos (`dias_vacios` los declara).
`prioLimit` no se escribe: se calcula. Montando QAFF Bogotá (2 sep 2026) esas
seis ausencias salieron una por vuelta, al final de la cadena; con el contrato
salen en la primera corrida.

**Solo se publica lo que corrió el runner.** `correr.py` sella el build tras
cada paso que lo reescribe (`_corrido`: quién, cuándo, con qué plan — el SHA del
archivo); `publicar.py` no acepta un build sin sello ni con el sello de un plan
que cambió después. Una cadena a mano no llega a `festivals/`. El escape es
`--forzar`, escrito a mano y dicho en voz alta.

**La sala es de la función.** Como dicen §3 y §4: campo `sala` en el crudo. El
ensamblador la honraba solo desde la tabla de sedes; ahora la que trae la
función gana, y la tabla manda en el NOMBRE de la sede.

### Paso 5·bis · El ensamblador propio (legado)

El ensamblador del festival junta crudo + enriquecido + geo y escribe el JSON
final. La jerarquía de fuentes va COMENTADA en su cabecera, y toda excepción
(duración corregida, título del afiche, cambio anunciado después del PDF) en
**tabla explícita con fecha**, nunca editando el crudo.

Para la duración hay una tabla genérica: `festivals/staging/<id>-duraciones.json`
(`titulo`, `min`, `fuente`, `por_que`), que `ensamblar.py` aplica después de
conservar lo publicado. Para retirar a propósito un dato ya publicado, la
equivalente es `<id>-quitar.json` (`titulo`, `campo`, `por_que`). Las dos abortan
si apuntan a una obra que no está en el build.

#### La palabra la pone el festival — no se traduce en la salida

**Si la fuente ya trae la palabra, se PASA.** El error no es capturar mal un
dato: es capturarlo bien y traducirlo en la línea que lo escribe.

```python
e['event_kind'] = 'ponencia' if f['tipo'] == 'charla' else 'masterclass'   # ✗
e['event_kind'] = f['tipo']                                                # ✓
```

Esa línea real de FICDEH traducía **las dos** palabras. El festival dice
`charla` y `taller`; la app imprimía **PONENCIA** en 18 actividades y
**MASTERCLASS** en 11 —«Producción y Animación 2D», «Actuación para cine»—,
ninguna de las cuales lo era. FICMA tenía la misma línea con `charla`. Estuvo
en producción hasta el 10 ago 2026 y no lo cazó ningún guardián: el dato era
válido, solo que era **nuestra palabra**.

Cómo se reconoce, en dos formas:

- `X if fuente == 'A' else 'B'` con `B` literal en la línea de salida.
- un mapa cuyos VALORES no aparecen en ningún sidecar.

Y una prueba rápida: buscar la palabra de salida en `festivals/staging/`. Si no
está en ninguna fuente, la pusimos nosotros.

Ojo con el falso positivo: renombrar **no** siempre es traducir. FICDEH titula
su sección «🛠️ Formación» aunque el `tipo` sea `taller`, y es correcto — sus
propios pósters se llaman `formacion-actuacion-para-cine.jpg`. QAFF renombra
sus 15 categorías porque el widget de calendario las publica en mayúsculas y
con erratas («PRISMA FEMININO») mientras su web las escribe bien.

**Cuando el festival se nombra de dos formas, se elige una y se DECLARA en el
código**: qué superficie manda y por qué. Sin esa nota, el siguiente que pase
lee el renombre como el bug de arriba y lo «arregla» al revés.

La config va en `FESTIVAL_CONFIG` de **`src/config.js`** (registrarla ahí es
parte legítima de un PR de datos). **Desde el 20 nov 2026 la escribe
`python3 pipeline/alta-festival.py <id>`** desde el plan, junto con todo lo
demás que la app necesita (ver Paso 7). `generate-config.js` queda para casos
sin plan. **El JSON del
festival NUNCA lleva bloque `config{}`** — `validate-festivals.js` lo bloquea.

### Paso 6 · El plan del festival + runner

Los pasos 1–5 se declaran en `pipeline/<id>.plan.json` y se corren con:

```bash
python3 pipeline/correr.py <id>          # en orden, aborta al primer fallo
python3 pipeline/correr.py <id> --lista  # ver pasos e inventario con edades
```

El runner muestra la EDAD de cada sidecar (`capturado`): un sidecar viejo
junto a uno recién escrito es la señal de circuito roto que faltó el 8 ago.

### Paso 7 · Alta en la app, ensayo, QA visual, publicar

**Lección del Under (20 nov 2026): los requisitos de publicar aparecían de a
uno, al final.** Cada guardián cortaba en el primer fallo y lo de la app se
hacía a mano en seis lugares. Ahora son dos comandos, y el segundo se corre
DESDE EL PRIMER DÍA del montaje, no al final:

```bash
python3 pipeline/alta-festival.py <id>            # la app lista para el festival, desde el plan
python3 pipeline/alta-festival.py <id> --ensayo   # + TODOS los guardianes, una sola lista
```

`alta-festival.py` escribe, solo si falta: la entrada de `FESTIVAL_CONFIG`
(días y rótulos derivados de las fechas; nombre, subtítulo y sigla copiados del
plan), `SECTION_EN` y `SECTION_ARCHETYPES` (de `festival.secciones` del plan,
con `en` y `archetype`), la entrada de `docs/radar-ancla.json`, y regenera las
huellas y fechas del afiche de portada. **No inventa nada
editorial**: si al plan le falta el subtítulo, el inglés de una sección o el
afiche en `assets/keyart/<id-app>.jpg`, lo lista como pendiente y no escribe esa
pieza. Correrlo dos veces no cambia nada.

`--ensayo` corre `publicar-datos.py --ensayo`: catálogo, validate-festivals,
cada chequeo rojo de validate.py por su nombre, todas las compuertas de
`publicar.py` (sello, contrato, afiches, sinopsis, cruce, catálogo, pérdida),
igualdad con el pipeline, tests de navegador y afiches en la web. No sube nada.
Se publica cuando el ensayo pasa.

**Sinopsis de más de 350 caracteres** (23 nov 2026): después de sumar las obras al
catálogo se condensan con [SINOPSIS-CORTA.md](SINOPSIS-CORTA.md) (uno redacta, otro
verifica; el original se guarda). Las frena `[sinopsis-larga]` en el push.

**Español e inglés** (24 nov 2026): una obra con sinopsis la tiene en los dos idiomas.
Se escriben juntas al condensar; `python3 pipeline/sinopsis_par.py <id>` dice qué
falta y `[sinopsis-par]` lo frena. También al sumar una obra a un festival en curso.

**El sello** (24 nov 2026): otro agente, distinto del que redactó, lee dirección, año,
español e inglés contra la fuente y los sella (`python3 pipeline/sello_obra.py --sellar
lote.json`). Sin sello, o si algo cambia después, `[sello-obra]` no deja publicar. El texto
que llegó se guarda entero en `catalogo/originales.json` y no se edita.

**Buscar la fuente de una sinopsis** (26 nov 2026): nunca a criterio del agente.
`python3 pipeline/buscar_sinopsis.py <work_id>` recorre siempre los mismos lugares (fuentes
guardadas, Instagram guardado, TMDB, Letterboxd, IMDb, web oficial, Filmaffinity) y escribe
las consultas web exactas; quien busca las corre tal cual (`--pendiente <id>`) y anota una
por una (`--anotar`). Todo queda en `catalogo/busquedas/<id>.json`. «No hay fuente» solo con
el registro completo: `--sin-fuente`, y `[busqueda-completa]` lo exige.
Si la obra **no tiene ninguna sinopsis**, el mismo comando la busca por título y dirección:
`--pendiente` da los archivos guardados que la nombran (con lo que sigue al título) y las
consultas web; cada uno se anota «sin resultado» o con el texto hallado (`texto` + `donde`/`url`),
que la máquina comprueba ahí mismo. TMDB se consulta por título y la dirección se confirma en
los créditos; si la obra no tiene ese número, el hallazgo lo confirma una persona.

**El primer inglés de una obra** que solo publica español: `python3 pipeline/obra_unica.py
--decidir <work_id> sinopsis.en "<texto>" --motivo "…" --quien "…" --bajar`. Nunca escribiendo `synopsis_en` en el JSON del festival a mano.

**La función y su acceso** (24 nov 2026): después de `alta-festival.py` (su
config entra en la huella) y antes de la primera publicación, (1) el inventario
de fuentes sin nada `sin-revisar`; (2) `festivals/staging/<id>-acceso.json`: cómo se entra por
función, sala, sede o festival, «declarado» con cita y url o «sin-aviso» con la URL de todo lo
inventariado, también lo descartado; (3) `sello_funcion.py --lote <id> <archivo>`, otro agente lee cada función contra su
fuente, y `--sellar`. `publicar-datos.py` frena si falta algo (también en `--ensayo`); también el CI del PR (`--ci`); con las
funciones ya publicadas solo avisa y se sella después. Formato en `pipeline/sello_funcion.py`.

**La obra es la fuente** (24 nov 2026): `[obra-fuente]`. Orden: publicar →
`catalogo_construir.py --escribir` (da los ids) → `obra_fuente.py <id> --sembrar --quien X`
→ `catalogo_construir.py --escribir` → `sello_obra.py --original` y `--sellar` → push.
Después, un dato de la obra se cambia en el almacén y baja a todos los festivales que la
publican con el mismo comando; nunca en el festival. Se echa atrás con `deshacer.py`.

    python3 pipeline/obra_unica.py --decidir <work_id> <campo> <valor> --motivo "…" --quien "…" --bajar
    python3 pipeline/obra_unica.py --decidir-lote <archivo.json> --bajar   # muchas: entran todas o ninguna
    python3 pipeline/bajar.py [--escribir] [--archivados]                  # lo ya decidido que falte bajar

`bajar.py` es la misma función que usa `publicar.py`, re-arma el catálogo y dice qué sellos
quedan por rehacer. El enlace de Letterboxd (`lbSlug`) baja por aquí: `xref.letterboxd`. Quitar
un dato en todos los festivales pide `--borrar`. Un afiche nuevo se compara antes de bajar
(`afiches_unicos.py --revisar`).

**Excepciones como dato, no como código** (20 nov 2026): una actividad sin
duración publicada o un título que dice «instalación» sin ser exposición se
declaran en `festivals/staging/<id>-correcciones.json` —`sin_duracion` y
`no_es_abierta`, `{"<título>": {"_por_que": "..."}}`—, sin pedir un PR de
código. Sin porqué no cuentan.

```bash
python3 validate.py                      # guardianes — incluye los del pipeline
node scripts/validate-festivals.js <id>
node --test tests/unit/*.test.js
```

**QA visual en móvil (390px), sin excepción**: splash (afiche entero, orden
por fecha), grid por día (ningún día vacío, pósters sin romper), ficha
(metaline, sinopsis, Letterboxd solo si hay slug, CTAs canon), planear (el
worker genera escenarios), Mi Plan, cambio de festival limpia estado. Mirar la
app encuentra lo que ninguna validación ve: el póster roto, el filtro
desbordado y el badge invertido salieron los tres en pantalla.

**Publicar los datos (desde el 18 oct 2026): un comando, sin esperar el CI de
la app.** Los datos se publican APARTE del código (migración 0009, `docs/DATOS.md`):

```bash
python3 pipeline/publicar-datos.py <id>          # p. ej. bhff-2026 — ~2 min
python3 pipeline/publicar-datos.py <id> --probar # solo guardianes, no sube nada
```

Corre los mismos guardianes de un PR de datos (validate-festivals, validate.py,
«igual a lo que genera publicar.py» si hay pipeline, tests de navegador de ese
festival) y publica al almacén: la app lo ve en minutos. **Una corrección de
datos se publica así PRIMERO**; el PR de abajo va después, sin apuro, para dejar
la historia en main (al entrar, el job «Datos al almacén» lo republica: el
almacén nunca queda atrás de main). Volver atrás: revertir el archivo y correr
el comando otra vez.

PR de historia: `node scripts/bump-version.js` → commit (los 5 archivos del bump
JUNTOS) → push → PR **de datos** (la frontera código/datos es un guardián de
CI; antes, a diario, `pipeline/integrar.py` y, tras el commit, `integrar.py --revisar <id>`; mezcla deliberada = etiqueta `frontera-ok`) → CI verde → merge (el dueño
de la rama la lleva hasta el final) → **verificar el deploy de Pages y el JSON
en producción con curl**, no asumirlo.

---

## 2·bis · Cuando al festival le pasa algo

Terremotos, paros, clima, duelo. Pasó dos veces en 24 horas —FICMA aplazado y
FICDEH cancelando cuatro ciudades, ambos por el sismo del 10 ago 2026— así que
esto es doctrina, no anécdota.

**Lo primero, y decide todo lo demás: qué declaró el festival.** No se traduce
ni se interpreta. Si dicen «aplazado» no escribimos «cancelado», y al revés. Es
la misma regla del Paso 5 aplicada a la peor semana del festival.

| El festival dice | Mecanismo | Precedente |
|---|---|---|
| «se aplaza todo» | `status:{kind:'postponed', since, note, note_en, url}` en FESTIVAL_CONFIG | FICMA 17 |
| «cancelamos en estas ciudades» | `NOTICES` con alcance `cities:[…]` | FICDEH 2026 |
| «esta función cambia o se cae» | `NOTICES` por `title` + `date` | ya existía |

**Un solo elemento ruidoso: el banner, y descartable.** Todo lo demás es estado
en su sitio — la card atenuada con su badge, el planificador que la esquiva, el
«Buscar reemplazo» que solo ve quien la tenía en Mi Plan. La regla de Juan del
29 jul 2026 sigue mandando: *el aviso es una NOTA al margen, no una tarjeta*.

**Reglas que costaron caro:**

- **Las palabras son del festival, con enlace al comunicado.** `note` verbatim;
  `note_en` es traducción nuestra y se consulta antes — un comunicado de
  tragedia no suele tener versión en inglés.
- **No prometer lo que no se sabe.** «Pendiente nueva fecha» es de una función
  REPROGRAMADA. En una cancelación no hay fecha pendiente, y prometerla es peor
  que callar.
- **El dato del festival NO se toca.** Aplazar o cancelar es una capa; las
  funciones, sedes y secciones se quedan. Revertir = fechas nuevas y borrar la
  capa, sin re-onboarding.
- **Un festival que canceló parte NO terminó**, y uno aplazado tampoco. Modo
  Recuerdo no puede inventar recuerdos de funciones que no ocurrieron.
- **Ocultar es el último recurso.** `group:'test'` saca el festival del riel sin
  explicar nada: sirve como parche de minutos mientras se monta el estado, no
  como solución. Se usó así el 10 ago y se declaró parche en el propio código.
- **Verificar en producción**, no asumirlo: el JSON servido y el config, con curl.

**Y lo que dispara todo:** el comunicado suele salir primero en Instagram, no en
la web. El [radar](../docs/RADAR.md) vigila la web y la ficha de Proimágenes;
para el aviso urgente, la fuente sigue siendo el ojo humano.

---

## 2·ter · Verificar — el parser no se revisa a sí mismo

Escrito el 15 sep 2026 tras montar #NarrarElFuturo con el festival ya en curso.
Nueve errores reales llegaron hasta el JSON publicado antes de que alguien los
viera; **seis los cazó este método, no la lectura del dato**. Lo que sigue se
pagó ese día, uno por uno.

### Antes de escribir: mirar

```bash
python3 pipeline/sondear.py <url|archivo> [--bloque <clase>]
```

Enseña qué bloque se repite, qué formas de línea hay, qué etiquetas usa la
fuente y cuántos de cada cosa. Diez segundos. Ese día el mismo parser se
reescribió TRES veces por suponer la forma de la fuente —el día venía como
«Martes 15» y el regex aceptaba «Mié»; el `<a>` metía 180 caracteres y la
ventana era de 120; «la primera imagen que diga poster» era un resto de
plantilla presente en todas las fichas—. Cada vez que se miró primero, salió
a la primera.

### Un parser por fuente, un sidecar por parser, UN escritor del crudo

El crudo lo escribe solo el paso de fusión. Dos parsers que apunten al mismo
archivo no fallan: el segundo borra al primero en silencio (8 funciones y 27
obras perdidas sin un error en pantalla). Lo vigila `[sidecar-dos-escritores]`.
Y la primera versión de ese guardián pasó en verde con el choque reproducido a
propósito: **un guardián nuevo se muta antes de confiar en él**, siempre.

### La fusión: quién manda en qué

Cuando dos fuentes del festival hablan de lo mismo, se DECLARA cuál manda en
cada campo, no se mezcla:

- la **tarjeta del programa** decide QUÉ obras tiene un programa — la ruta de
  la ficha no: la web archivaba cuatro cortos bajo un programa en el que no se
  proyectan;
- la **ficha de la obra** completa CÓMO es cada una (sinopsis, póster, ficha
  técnica);
- una tercera fuente independiente (la agenda de la Cinemateca) **contrasta**,
  no aporta: sus valores no se copian a mano —«Camboya, 2026» contra la ficha
  que decía «Argentina, 2025»—, se nombra el título y la ficha pone el resto.

### Verificar lo descartado, no solo lo transcrito

**Cobertura inversa primero**: cada actividad de cada fuente, ¿está publicada?
Un taller entero se cayó del festival porque su rango horario usaba guion
(«9:00am - 1:00pm») y el regex exigía « a ». Tres relecturas de lo transcrito no
lo vieron; la primera pasada por lo descartado, sí.

### Una relectura con la lógica del parser se aprueba a sí misma

La primera revisión dio «0 problemas» sobre tres pósters corruptos, porque
repetía la misma regla equivocada. La revisión que sirve es **una SEGUNDA
EXTRACCIÓN INDEPENDIENTE** —otro rol, sin ver el código ni los sidecars— y un
diff campo por campo contra la primera. Ninguna de las dos es la verdad: **la
discrepancia es el dato**. Ese día una regla de póster perdía 7 afiches y la
otra 8; la unión de las dos señales dio 42 de 42.

### Los números tienen que cuadrar

Suma de las obras de un programa = duración declarada del programa. Ese control
encontró un corto que faltaba (84 + 3 = 87) y desmintió un razonamiento que
sonaba bien —«26 min 28 s no dura 27», truncar segundos— que se comía 18
minutos del catálogo: las duraciones declaradas cuadraban con la suma
REDONDEADA. **El dato manda sobre el argumento.**

### Umbrales y normalizaciones se miden, no se eligen

«Sinopsis = más de 160 caracteres» perdió dos sinopsis reales de 120 y 131.
Quitar lo no alfanumérico ANTES de planchar a ascii borró la eñe de «Niños» y
dejó una obra sin su póster. Todo número o regla que uno pone «porque sí» es
una hipótesis sobre la fuente, y se comprueba contra ella.

---

## 3 · Checklist de publicación

- [ ] **Inventario de fuentes** (`<fid>-fuentes.json`): web + bio de IG como raíces, recorrido de ≤ 24 h, NADA `sin-revisar`
- [ ] Fuentes en `fuentes/<id>/` · derivados en staging con `capturado`
- [ ] Tabla de sedes canónica hecha · 0 salas dentro de nombres de sede
- [ ] Slots compartidos DECIDIDOS (programa vs anclaje vs separadas)
- [ ] **Acceso declarado en TODAS las funciones** (gratis / boletería /
      inscripción / `desconocido` explícito) — nunca en blanco
- [ ] Secciones verbatim + arquetipo de los 9 + inglés
- [ ] Enriquecimiento verificado · sin-ficha resueltos o declarados
- [ ] Sedes: verificadas o `_prec:"manual"`; pendientes DECLARADAS
- [ ] `_etapa` dice la verdad (se actualiza al publicar)
- [ ] `alta-festival.py <id>` sin pendientes
- [ ] `alta-festival.py <id> --ensayo` pasa (validate.py, validate-festivals, publicar.py, tests)
- [ ] QA visual
- [ ] Gate humano de Juan: revisión film-por-film (`tools/audit.html?fest=<id>`)
- [ ] Después de publicar: `python3 pipeline/matriz.py` y republicar la **Matriz de obras** (Artifact, `pipeline/matriz.html` + el `matriz.json` generado) en su misma URL: https://claude.ai/artifact/MXLnqMqR2iT4J3MXQMGEh6

---

## 4 · El formato intermedio — un shape, N lectores, M herramientas

Los PARSERS son desechables; las HERRAMIENTAS son permanentes. Lo que las une
es UN formato. Todo parser, venga de donde venga, escribe:

```json
{ "_provenance": { "fuente": "…", "capturado": "AAAA-MM-DD" },
  "funciones": [ { "titulo": "…", "dia": "AAAA-MM-DD", "hora": "HH:MM",
                   "sede": "…", "sala": "", "ciudad": "",
                   "director": "…", "pais": "…", "anio": 2026,
                   "duracion_min": 90, "has_qa": false,
                   "acceso": "Entrada libre | Boletería en … | desconocido",
                   "ticket_url": "", "en_app": true } ] }
```

y las herramientas genéricas leen eso, nunca el JSON propio de un festival.
`capturado` es obligatorio: sin fecha no se sabe si un sidecar está viejo —
así se escondió el bug de las 48 salas de FICDEH. **`acceso` también**: el campo
existía desde el principio, FICDEH lo capturaba y FICMA lo declaraba en prosa, y
aun así ningún ensamblador lo convertía en los campos que la app lee. Los 6
enlaces de TuBoleta de CineAutopsia estaban en la fuente y no llegaron al JSON
(17 ago 2026). Un campo que nadie exige es un campo que algún día no se llena.

Las funciones comunes viven en **`pipeline/lib.py`** (antes reescritas por
triplicado): `norm`, `hora24`, `rango_horario`, `curl_get`, `tmdb_get`,
`director_coincide`, `ficha_verifica`, `sede_sala`, `dias_config`, `banderas`,
`provenance`, `cargar_crudo`. `python3 pipeline/lib.py` corre su selftest —
los casos reales que cada una resolvió, incluidos los que costaron un bug.

Guardianes del pipeline en `validate.py`: `[id-festival]` (la clave del festival va sin guiones:
`festicineantioquia-2026` → `festicineantioquia2026`), `[staging-provenance]` (sidecar
nuevo sin fecha = error), `[pipeline-circuito]` (escrito-sin-lector junto a su
gemelo leído-sin-escritor = error), `[sedes-apiladas]` y `[sala-en-sede]`
(warnings sobre festivales activos).

Los pipelines de FICDEH y FICMA (pre-formato) no se migran: son históricos.
Primer festival montado enteramente con esto: SiembraFest.

---

## 5 · Convenciones que nunca cambian

- **La palabra la pone el festival.** Si la fuente la trae, se pasa; no se
  traduce en la línea de salida (Paso 5). `event_kind` lo vigila
  `[event-kind-conocido]` en `scripts/validate-festivals.js`.
- **Venue**: `"Nombre de la Sede - Ciudad"`, siempre. La sala aparte.
- **Horas**: 24h con dos dígitos (`"09:30"`). **Duración**: `"90 min"`.
- **Días**: `dayShort` ES (`"VIE 12"`) + `dayShort_en` (`"FRI 12"`).
- **Flags**: emoji de bandera (`"🇨🇴🇨🇦"`) — `lib.banderas()`.
- **Objeto film canónico**: `poster` y `lbSlug` EN el film, no en mapas raíz.
- **`poster: ""` prohibido**: imagen real o ausencia del campo.
- **TMDB_API_KEY** jamás en el bundle: `''` en producción, env en scripts.
- **keyArt** del splash: 2:3 por estirado (`scripts/compose-keyart.py`),
  write-once (el SW cachea), huella registrada (`scripts/keyart-huellas.py`).
