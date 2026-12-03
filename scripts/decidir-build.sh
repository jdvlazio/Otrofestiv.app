#!/bin/sh
# decidir-build.sh — ¿esta publicación necesita un número de build nuevo?
# (3 dic 2026, aprobado por Juan.)
#
# Un build nuevo hace que cada app abierta se RECARGUE entera al verlo: la gente
# veía el programa a medio pintar (sin botones ni pósters) y al rato otra carga.
# Con 14 publicaciones al día en pleno festival, casi todas de datos, pasaba a
# cada rato. Los datos no lo necesitan: llegan solos y sin recargar por el
# refresco en caliente (src/controller/live-refresh.js), que compara el
# contenido, no la versión.
#
# Regla: si desde el commit que está en producción solo cambiaron datos
# (festivals/, assets/, catalogo/, pipeline/… ver la lista abajo), se conserva
# el build de producción. Cualquier otra cosa —o cualquier
# duda: sin red, commit desconocido, formato raro— → build nuevo, como siempre.
#
# Uso: sh scripts/decidir-build.sh [<contenido de version.json de producción>]
# Imprime el build a conservar, o nada si toca uno nuevo. Nunca falla.
prod_json="$1"
if [ -z "$prod_json" ]; then
  prod_json=$(curl -fsS --max-time 15 "https://otrofestiv.app/version.json?x=$(date +%s)" 2>/dev/null) || prod_json=''
fi
[ -n "$prod_json" ] || { echo "· sin version.json de producción → build nuevo" >&2; exit 0; }
commit=$(printf '%s' "$prod_json" | python3 -c "import json,sys;print(json.load(sys.stdin).get('commit',''))" 2>/dev/null)
build=$(printf '%s' "$prod_json" | python3 -c "import json,sys;print(json.load(sys.stdin).get('android',''))" 2>/dev/null)
printf '%s' "$build" | grep -Eq '^[0-9]{12}$' || { echo "· build de producción ilegible → build nuevo" >&2; exit 0; }
printf '%s' "$commit" | grep -Eq '^[0-9a-f]{40}$' || { echo "· commit de producción ilegible → build nuevo" >&2; exit 0; }
git cat-file -e "$commit^{commit}" 2>/dev/null || { echo "· commit $commit no está en la historia → build nuevo" >&2; exit 0; }
# Lo que NO cambia la app que corre en el teléfono: datos y su taller. Todo lo
# demás (src/, index.html, sw.js, fonts/, scripts/ —que estampan la copia—,
# .github/, raíz…) cuenta como código. Ante la duda, código.
otros=$(git diff --name-only "$commit" HEAD \
  | grep -Ev '^(festivals|assets|catalogo|pipeline|docs|tests|native|design-previews|tools|supabase|\.specify)/|^CLAUDE\.md$' || true)
if [ -n "$otros" ]; then
  echo "· cambió código desde $commit → build nuevo:" >&2
  printf '%s\n' "$otros" | head -20 | sed 's/^/    /' >&2
  exit 0
fi
echo "· solo datos desde $commit → se conserva el build $build" >&2
echo "$build"
