---
name: splash-selector
description: Reglas del splash de Otrofestiv (riel de afiches, preselección, orden por fecha, campo priority y tagline). Úsalo al tocar el splash, el orden de festivales, `priority` o `fullName`/tagline en FESTIVAL_CONFIG, o al montar un festival nuevo.
---

# Splash: selector de festival

- **Splash 2027 (Juan, 24 dic 2026).** Riel **corto** (`idsDelRiel`, `src/view/splash.js`): en curso, aplazados, próximos a ≤14 días y los recién terminados hasta completar cinco. El resto está en **«todos los festivales»**, que se abre con el botón «¿A cuál festival vas?» o con la flecha «Ver todos» del final de los anteriores.
  - **Un solo sentido del tiempo (Juan, 24 dic 2026):** pasados a la izquierda, en curso, próximos a la derecha; igual en la vista por meses y en el sheet «cambiar festival». El riel arranca en lo que está en curso; si no hay, en el próximo; si todo terminó, en lo más reciente. «Anteriores» nombra lo de su izquierda y va donde terminan los pasados; «Próximos», lo de su derecha. Lo que está en curso NO lleva rótulo. **Una raya por frontera, nunca dos seguidas:** si tras los pasados vienen directo los próximos, solo «Próximos» (SP7).
  - **Lo que ya pasó va APAGADO y con «Anteriores» al lado, también en el centro** (Juan, 24 dic 2026, contra una versión que lo mostraba encendido): nunca puede parecer vigente (SP9).
  - **«Ver todos» (Juan, 24 dic 2026):** al final de los anteriores, a la izquierda, con flecha a la izquierda; nunca en el arranque. El riel trae siempre al menos dos terminados. Abre en el mes del afiche elegido; «¿A cuál festival vas?» abre en el mes actual (SP2, SP8).
  - **Siempre hay uno elegido:** el recordado (si no terminó) o el del arranque. «Entrar» nunca se apaga. Deslizar elige el del centro mientras se mueve; un scroll sin gesto no elige nada (T42b).
  - **Tres datos, siempre a la misma altura:** nombre, frase (hasta dos renglones) y «lugar · fecha» en uno. Nada brinca al pasar de un festival a otro (SP3).
  - **Cortes:** nunca tras una palabra débil (de, la, y…) ni dentro del nombre del lugar (`partirFrase`, SP3 y SP4).
  - **Lugar, una sola vez:** si el nombre o la frase ya dicen la ciudad, no se repite (el lector de pantalla sí la oye). País solo fuera de Colombia; departamento (`region`) solo si el municipio se repite: `[municipio-repetido]`.
  - **Fecha** en minúscula; el año solo si no es el actual.
  - **Por meses** (`src/controller/splash-meses.js`): abre en el mes actual o el siguiente con festivales; un festival que cruza dos meses está en los dos. Los años van arriba y tocarlos lleva al mismo mes o al más cercano; con un solo año no hay nada que tocar. Tocar un festival entra directo. Atrás, Escape y ✕ cierran.
  - Descartado por Juan: zoom del afiche al entrar, lámina «17 más», mapa, texto de ayuda.
- **Splash — REGLA MADRE del orden (9 ago 2026):** dentro de cada tier el riel ordena **por FECHA**: los próximos, el que **empieza antes primero**; los que están en curso, el que **termina antes**; los pasados, del más viejo al más reciente (quedan a la izquierda). Existe un campo `priority` en `FESTIVAL_CONFIG` que desempata antes que la fecha — **es para un empujón puntual y se QUITA después**. Lo llevó FINCA unos días por una nota de prensa y se retiró: una excepción editorial permanente erosiona la regla. Ojo: cuando dos festivales arrancan a la MISMA hora (FICDEH y FINCA, ambos 12 AGO 00:00) el desempate lo decide el orden de declaración en el config, que es estable pero no es una decisión — si importa, hay que declararla.
- **Splash — qué va en el tagline:** el subtítulo **expande la sigla**, no repite el nombre ni trae el lema de la edición. «FICMA» no le dice nada a quien llega de fuera → `Feria Internacional de Cine de Manizales`. El lema del año se lee en el afiche, que está justo encima; ponerlo ahí gasta la única línea de contexto disponible. Mismo criterio en FICDEH.
