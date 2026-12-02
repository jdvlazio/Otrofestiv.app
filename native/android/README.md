# native/android — la app de Otrofestiv para relojes Wear OS

Traducción del Apple Watch (`native/ios/OtrofestivWatch Watch App`) a Wear OS
(Galaxy Watch, Pixel Watch y otros). Mismo contenido y mismas reglas:

| Apple Watch (Swift) | Wear OS (Kotlin) |
|---|---|
| `WatchAuthManager` + `PlanStore` + `CatalogStore` | `WatchModel.kt` |
| `PlanCompute.swift` | `PlanCompute.kt` (los mismos casos de prueba en `PlanComputeTest.kt`) |
| `ContentView` / `ProgramView` / `FilmDetail` | `Screens.kt` |
| `WatchStrings.swift` | `Strings.kt` |
| WCSession | `PhoneLink.kt` (Wearable Data Layer) |
| `WatchAuthBridge.swift` (iPhone) | `phone/OtfWatchPlugin.java` (teléfono Android) |
| supabase-swift | `Supabase.kt` (HTTP directo, sin el SDK) |

## Carpetas

- `wear/`: el proyecto del reloj (Gradle, independiente del teléfono).
- `phone/`: el plugin de Capacitor para el teléfono Android. El proyecto del
  teléfono vive en `~/Otrofestiv.app/android`, que **no** está versionado. Este
  archivo es la fuente: se copia allá antes de compilar el teléfono.

## Compilar y probar el reloj

```bash
cd native/android/wear
JAVA_HOME=~/Library/Java/JavaVirtualMachines/jbr-17.0.14/Contents/Home ./gradlew :app:testDebugUnitTest :app:assembleDebug
```

Hace falta `local.properties` con `sdk.dir=/Users/d/Library/Android/sdk`
(no se versiona). El Java de Android Studio no sirve desde la terminal: lo mata
el sistema al arrancar; el JBR 17 de `~/Library/Java` sí.

Para el emulador hace falta la imagen de sistema de Wear OS (no está instalada):
Android Studio → Device Manager → Create device → Wear OS → Large Round.

## Integrar el puente en el teléfono (una vez)

1. Copiar `phone/OtfWatchPlugin.java` a
   `~/Otrofestiv.app/android/app/src/main/java/app/otrofestiv/`.
2. Registrarlo en `MainActivity.java`, **antes** de `super.onCreate`:
   ```java
   @Override
   public void onCreate(Bundle savedInstanceState) {
       registerPlugin(OtfWatchPlugin.class);
       super.onCreate(savedInstanceState);
   }
   ```
3. En `~/Otrofestiv.app/android/app/build.gradle`, en `dependencies`:
   `implementation 'com.google.android.gms:play-services-wearable:18.2.0'`
4. Compilar y subir el teléfono como siempre (checklist del APK en CLAUDE.md).

La web ya habla con el plugin (`src/controller/watch-bridge.js`, `_toWatch`).

## Reglas que importan

- **Mismo paquete y misma firma.** El reloj se publica como
  `app.otrofestiv.mobile`, firmado con la misma llave que el teléfono. Si no,
  el Data Layer no los conecta.
- **versionCode del reloj en otro rango** (`1_000_001` en adelante) para que
  nunca choque con el del teléfono en Play.
- **Se publica en la misma ficha de Play**, como formato «Wear OS».

## Pendiente

- Complication y Tile (la próxima función en la esfera).
- Ongoing Activity (lo que en iPhone es la Live Activity).
- Marcar el retraso con la corona giratoria (hoy solo con − y +).
- Copy por aprobar: «conectando con tu teléfono…», «Abrí Otrofestiv en tu
  teléfono», «Inicia sesión en Otrofestiv en tu teléfono» (en iPhone dicen «iPhone»).
- Prueba en un reloj físico.
