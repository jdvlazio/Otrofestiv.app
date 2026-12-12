---
name: tiendas-y-apk
description: Apps de Otrofestiv en App Store y Play (estado, enlaces, server.url, versionCode, minSdk), compilar y subir el Android desde la terminal y el checklist OBLIGATORIO antes de cada build de APK/AAB. Úsalo para cualquier build nativo, subida a tiendas o diagnóstico sobre instalaciones.
---

# Las apps en las tiendas

**Las DOS están PUBLICADAS y disponibles al público**, aprobadas y verificadas
desde hace tiempo. No están en pruebas cerradas.

- **iOS:** https://apps.apple.com/co/app/otrofestiv/id6769367002 — gratis.
  `IPHONEOS_DEPLOYMENT_TARGET = 26.0` (proyecto Xcode en el repo: `native/ios/`).
- **Android:** https://play.google.com/store/apps/details?id=app.otrofestiv.mobile

> ⚠️ Este bloque decía «Closed testing — Alpha» mucho después de que ambas apps
> estuvieran publicadas, y el dato de versionCode se quedó en JUN 2026. Un
> ayudante que lea este archivo como contexto —que es lo que este archivo ES—
> concluye que la app no se puede instalar, y de ahí saca diagnósticos falsos
> sobre por qué no hay usuarios. Pasó el 15 ago 2026.
> **El estado de las tiendas se consulta en App Store Connect y Play Console,
> no acá.** Lo que vive acá son los enlaces y el procedimiento; el ESTADO no,
> porque este archivo no puede saberlo y mentir es peor que callar.

- **server.url:** `https://otrofestiv.app` — la app carga desde producción, no desde bundle local
- **Compilar y subir (Android), desde la terminal (28 sep 2026):** `./gradlew bundleRelease` en `~/Otrofestiv.app/android` firma solo (keystore y alias en `~/.gradle/gradle.properties`, contraseñas en el Llavero de macOS — nunca en archivos) y `python3 scripts/play-subir.py <aab> --pista alpha` lo sube con la cuenta de servicio `otrofestiv-subidas@otrofestiv-play` (clave en `~/.otrofestiv/`, SOLO pistas de prueba; producción se promueve a mano). `--probar` muestra los versionCode de cada pista sin cambiar nada.
- **versionCode:** nunca reutilizar uno ya publicado — el actual se consulta con `play-subir.py --probar` o en Play Console
- **minSdk 24 / targetSdk 36:** Play rechaza bundles con minSdk < 24 («protección automática»)

### Checklist OBLIGATORIO antes de cada build de APK (lección del v6/v7 congelado)

El repo nativo (`~/Otrofestiv.app`) empaqueta una copia de la web en `www/` →
`android/app/src/main/assets/public/`. **Esa copia NO se sincroniza sola**: el
v6/v7 de Play Store se compiló con un bundle de JUN 2 y los testers quedaron
congelados en código viejo pese a los deploys web. Antes de CADA build:

1. **Refrescar `www/`** con la web actual (desde el repo web en `main` limpio):
   copiar `index.html`, `sw.js`, `version.json`, `manifest.json`, iconos, y
   rsync `src/`, `festivals/`, `assets/`, `fonts/`.
2. **`npx cap copy android`** (regenera `assets/public/` + `assets/capacitor.config.json`).
3. **Verificar el bundle compilado:** `grep 'main.js?v=' android/app/src/main/assets/public/index.html`
   debe coincidir con el build de `version.json` en producción.
4. **Verificar server.url compilado:** `android/app/src/main/assets/capacitor.config.json`
   debe contener `"url": "https://otrofestiv.app"`. Sin él, el APK sirve el
   bundle local para siempre, sin ningún mecanismo de update (Capgo fue
   eliminado — `.specify/memory/constitution.md`).
5. **Subir versionCode** en `android/app/build.gradle` (nunca reutilizar).

> ⚠️ El repo nativo comparte remote con el repo web — **NUNCA commitear/pushear
> desde `~/Otrofestiv.app`** (clobbearía `main` de producción). Su config vive
> solo en working tree; `build.js` del nativo es legacy pre-Fase 8 (no usar).

