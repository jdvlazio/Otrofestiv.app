// ── src/storage/storage.js — Fase 8 Step 3 (CABLEADO) ─────────────────────────
//
// ESTADO: importado por src/main.js (Step 3). Encapsula TODO el I/O de
//   localStorage de la app. Único namespace de persistencia.
//
// DEPS: FESTIVAL_STORAGE_KEY (prefix de los user-state keys, scoped por festival)
//   se lee como bare-global → resuelto por el STATE BRIDGE de main.js (Step 2)
//   → state.get('FESTIVAL_STORAGE_KEY'). Late-binding: los métodos cierran sobre
//   el nombre, así que funcionan aunque el bridge/valor existan al call-time.
// NO encapsula (se quedan inline en main.js, vía _cloudSave/excepciones): cloud
//   sync, TMDB poster cache, otrofestiv_hint_cambiar, otrofestiv_display_name,
//   orf_build (SW staged rollout), splash lang preview (index.html, pre-módulo).
// Las wrappers saveX/loadState (orquestan storage + _cloudSave + notifications)
//   NO viven aquí — son controller-level (→ Wave 7).

// ── STORAGE ADAPTER START ────────────────────────────────────────────
// storage — encapsula localStorage I/O para 9 user-state items + 3 global keys.
// User-state methods usan FESTIVAL_STORAGE_KEY como prefix. Global keys NO.
// Cada método maneja serialización por tipo (Set ↔ array, object/array identity).
// Operaciones silent-fail en parse/quota errors (default en reads, no-op en writes) —
//   misma semántica que los try/catch silenciados de los callsites originales.
// NO encapsula: cloud sync (sigue via _cloudSave() en callers), TMDB poster cache,
//   otrofestiv_hint_cambiar, otrofestiv_display_name (Supabase), orf_build (SW staged rollout).
// Posición: este bloque se define AL INICIO de script 3 (antes de _I18N, _lang,
//   FESTIVAL_CONFIG y FESTIVAL_STORAGE_KEY) porque init code de _lang
//   (línea ~3433+) y bootstrap de festival (línea ~4170+) usan storage.getLang()
//   y storage.getActiveFestId() respectivamente. User-state methods cierran sobre
//   FESTIVAL_STORAGE_KEY vía closure — late binding, así que pueden definirse
//   antes de que FESTIVAL_STORAGE_KEY exista.
// Excepción única conocida: línea ~2456 (splash lang preview en script 2, anterior
//   a script 3) — esa línea SÍ usa localStorage.getItem inline porque storage
//   no existe cuando ese script corre. Documentada en spec.md como exception.
// Validate.py check [storage-encapsulation]: cualquier localStorage.(get|set)Item
//   FUERA de los marcadores START/END es un error. Si necesitás añadir un nuevo
//   user-state item, extendé el adapter — NO inline.
export const storage = {
  // ── User state (festival-prefixed) ──
  getWatchlist() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'wl'); return r?new Set(JSON.parse(r)):new Set(); } catch(e) { return new Set(); } },
  setWatchlist(s) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'wl', JSON.stringify([...s])); } catch(e) {} },

  getWatched() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'watched'); return r?new Set(JSON.parse(r)):new Set(); } catch(e) { return new Set(); } },
  setWatched(s) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'watched', JSON.stringify([...s])); } catch(e) {} },
  // watchedMeta — en QUÉ función se vio cada obra marcada fuera del Plan
  // ({title: {day,time,venue}}). «Tu festival» (#1055) cuenta días y sedes con
  // esto; sin el dato la obra cuenta como vista pero no suma día ni sede.
  getWatchedMeta() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'wmeta'); const p=r?JSON.parse(r):{}; return p&&typeof p==='object'&&!Array.isArray(p)?p:{}; } catch(e) { return {}; } },
  setWatchedMeta(o) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'wmeta', JSON.stringify(o||{})); } catch(e) {} },
  getNotWatched() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'notWatched'); return r?new Set(JSON.parse(r)):new Set(); } catch(e) { return new Set(); } },
  // ticketed — funciones del Plan marcadas «Tengo boleta» (#1077). Claves
  // «título|día|hora» (una función, no una obra: se compra la entrada a ESA).
  getCanceladasDichas() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'canceladas_dichas'); return r?new Set(JSON.parse(r)):new Set(); } catch(e) { return new Set(); } },
  setCanceladasDichas(s) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'canceladas_dichas', JSON.stringify([...s])); } catch(e) {} },
  getTicketed() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'tickets'); return r?new Set(JSON.parse(r)):new Set(); } catch(e) { return new Set(); } },
  setTicketed(s) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'tickets', JSON.stringify([...s])); } catch(e) {} },
  setNotWatched(s) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'notWatched', JSON.stringify([...s])); } catch(e) {} },

  getPrioritized() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'prio'); return r?new Set(JSON.parse(r)):new Set(); } catch(e) { return new Set(); } },
  setPrioritized(s) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'prio', JSON.stringify([...s])); } catch(e) {} },

  getFilmRatings() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'ratings'); return r?JSON.parse(r):{}; } catch(e) { return {}; } },
  setFilmRatings(o) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'ratings', JSON.stringify(o)); } catch(e) {} },

  getSavedAgenda() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'saved'); return r?JSON.parse(r):null; } catch(e) { return null; } },
  setSavedAgenda(o) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'saved', JSON.stringify(o)); } catch(e) {} },

  getAvailability() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'av3'); return r?JSON.parse(r):{}; } catch(e) { return {}; } },
  setAvailability(o) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'av3', JSON.stringify(o)); } catch(e) {} },

  // planCalculado — «¿ya calculaste alguna vez en ESTE festival?». No es un dato
  // del plan: es lo que distingue la PRIMERA vez de una recarga. El escenario
  // vive en memoria y muere al recargar, así que sin esta marca las dos
  // situaciones son indistinguibles y el auto-cálculo tiene que atender a las
  // dos igual. Local a propósito (cloud:null): si alguien entra desde otro
  // aparato, lo peor que pasa es que se le ofrezca una vez más.
  getPlanCalculado() { try { return localStorage.getItem(FESTIVAL_STORAGE_KEY+'calc1')==='1'; } catch(e) { return false; } },
  setPlanCalculado(v) { try { v ? localStorage.setItem(FESTIVAL_STORAGE_KEY+'calc1','1') : localStorage.removeItem(FESTIVAL_STORAGE_KEY+'calc1'); } catch(e) {} },

  // icsEntregados — los UID que YA le pasamos al calendario del usuario. No es
  // una copia de su calendario (no podemos leerlo): es memoria de lo que salió
  // de acá, y solo sirve para no volver a entregar lo mismo. Local por festival.
  getIcsEntregados() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'ics1'); const p=r?JSON.parse(r):[]; return Array.isArray(p)?p:[]; } catch(e) { return []; } },
  setIcsEntregados(a) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'ics1', JSON.stringify(a||[])); } catch(e) {} },

  // Nota del Diario «Contamos lo que estaba en tu Plan» — se ve una vez por festival.
  getDiarioNotaVista() { try { return localStorage.getItem(FESTIVAL_STORAGE_KEY+'dnota')==='1'; } catch(e) { return false; } },
  setDiarioNotaVista() { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'dnota','1'); } catch(e) {} },

  getLastRemovedSlots() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'lastslot'); if(!r) return []; const p=JSON.parse(r); return Array.isArray(p)?p:(p?[p]:[]); } catch(e) { return []; } },
  setLastRemovedSlots(a) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'lastslot', JSON.stringify(a)); } catch(e) {} },

  // cityFilter — la CIUDAD elegida en un festival multiciudad (FICDEH: 11).
  // Es CONTEXTO, no un filtro cualquiera: el usuario está en una ciudad y quiere
  // seguir estándolo la próxima vez que abra la app. Guarda el centinela completo
  // ('city:Bogotá') para poder devolvérselo tal cual a activeVenue.
  // Solo se persiste la CIUDAD; una sede concreta es un filtro momentáneo y muere
  // con la sesión. Scoped por festival (prefijo FESTIVAL_STORAGE_KEY).
  getCityFilter() { try { return localStorage.getItem(FESTIVAL_STORAGE_KEY+'city') || ''; } catch(e) { return ''; } },
  setCityFilter(v) { try { v ? localStorage.setItem(FESTIVAL_STORAGE_KEY+'city', v) : localStorage.removeItem(FESTIVAL_STORAGE_KEY+'city'); } catch(e) {} },

  // Últimas aperturas desde el buscador (máx. 5). Solo en el teléfono: no se sincroniza.
  getBuscadas() { try { const p=JSON.parse(localStorage.getItem(FESTIVAL_STORAGE_KEY+'buscadas')||'[]'); return Array.isArray(p)?p:[]; } catch(e) { return []; } },
  setBuscadas(v) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'buscadas', JSON.stringify(v)); } catch(e) {} },

  // filmDelays: post-p5.5 NO contiene _hist (separado a filmDelaysHistory).
  // El strip de _hist en lectura permite migración suave para usuarios con storage pre-p5.5.
  getFilmDelays() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'delays'); if(!r) return {}; const p=JSON.parse(r); const {_hist:_, ...clean}=p; return clean; } catch(e) { return {}; } },
  setFilmDelays(o) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'delays', JSON.stringify(o)); } catch(e) {} },

  // filmDelaysHistory: p5.5 key nuevo. Fallback al _hist anidado del key viejo si aún no se ha persistido el key nuevo (migración one-shot al primer save).
  getFilmDelaysHistory() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'delays_hist'); if(r) return JSON.parse(r); const old=localStorage.getItem(FESTIVAL_STORAGE_KEY+'delays'); if(!old) return {}; const parsed=JSON.parse(old); return parsed._hist||{}; } catch(e) { return {}; } },
  setFilmDelaysHistory(h) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'delays_hist', JSON.stringify(h)); } catch(e) {} },

  getViewmodes() { try { const r=localStorage.getItem(FESTIVAL_STORAGE_KEY+'viewmodes'); return r?JSON.parse(r):{}; } catch(e) { return {}; } },
  setViewmodes(o) { try { localStorage.setItem(FESTIVAL_STORAGE_KEY+'viewmodes', JSON.stringify(o)); } catch(e) {} },

  // Lo visto en un festival CUALQUIERA, por su prefijo — para el recap del año, que
  // recorre todos sin entrar a ninguno. Mismas claves que los métodos de arriba.
  getVistasDe(key) { const j=(k,d)=>{ try { const r=localStorage.getItem(key+k); return (r&&JSON.parse(r))||d; } catch(e) { return d; } };
    return {watched:new Set(j('watched',[])), notWatched:new Set(j('notWatched',[])), watchedMeta:j('wmeta',{}), ratings:j('ratings',{}), savedAgenda:j('saved',null)}; },
  // El resto de la fila de la cuenta (ver FESTIVAL_STATE), para CREARLA completa.
  getRestoDe(key) { const j=(k,d)=>{ try { const r=localStorage.getItem(key+k); return (r&&JSON.parse(r))||d; } catch(e) { return d; } };
    return {watchlist:j('wl',[]), prioritized:j('prio',[]), ticketed:j('tickets',[]), availability:j('av3',{}), saved_agenda:j('saved',null)}; },
  // ¿Hay una sesión guardada en este teléfono? (clave propia de supabase-js) — para
  // no confundir «no contestó» con «no tiene cuenta».
  haySesion() { try { return Object.keys(localStorage).some(k=>/^sb-.+-auth-token$/.test(k)); } catch(e) { return false; } },
  setVistasDe(key, e) { try { localStorage.setItem(key+'watched', JSON.stringify([...e.watched])); localStorage.setItem(key+'notWatched', JSON.stringify([...e.notWatched]));
    localStorage.setItem(key+'wmeta', JSON.stringify(e.watchedMeta)); localStorage.setItem(key+'ratings', JSON.stringify(e.ratings)); } catch(err) {} },

  // ── Cloud-sync metadata (F0 — multi-dispositivo) ──
  // cloud_synced_at: el updated_at de la última fila que este dispositivo empujó
  //   o bajó con éxito. cloud_dirty: hay mutaciones locales aún sin subir.
  // El boot-load usa ambos para no pisar ediciones locales ni datos ya frescos.
  // `key` opcional: escribe/lee los flags de un festival ESPECÍFICO (no el activo).
  // _doCloudSave lo usa para no marcar el festival equivocado cuando el upsert async
  // resuelve tras un cambio de festival. Default = FESTIVAL_STORAGE_KEY (activo).
  getCloudSyncedAt(key) { try { return localStorage.getItem((key||FESTIVAL_STORAGE_KEY)+'cloud_at')||null; } catch(e) { return null; } },
  setCloudSyncedAt(ts, key) { try { localStorage.setItem((key||FESTIVAL_STORAGE_KEY)+'cloud_at', ts); } catch(e) {} },
  getCloudDirty(key) { try { return localStorage.getItem((key||FESTIVAL_STORAGE_KEY)+'cloud_dirty')==='1'; } catch(e) { return false; } },
  setCloudDirty(v, key) { try { localStorage.setItem((key||FESTIVAL_STORAGE_KEY)+'cloud_dirty', v?'1':'0'); } catch(e) {} },

  // ── Global keys (NO prefix) ──
  getActiveFestId() { return localStorage.getItem('otrofestiv_festival'); },
  // Fichas del almacén (Etapa 2·B1): la última copia vista, para el próximo arranque.
  getFichas() { try { return JSON.parse(localStorage.getItem('otf_fichas_v1')||'{}')||{}; } catch(e) { return {}; } },
  setFichas(o) { try { localStorage.setItem('otf_fichas_v1', JSON.stringify(o||{})); } catch(e) {} },
  setActiveFestId(id) { try { localStorage.setItem('otrofestiv_festival', id); } catch(e) {} },

  // Idioma: clave v2 (12 jul 2026). La clave vieja 'otrofestiv_lang' se IGNORA
  // a propósito: quedó contaminada por la era del bug de mezcla (toques al
  // selector para "arreglar" la mezcla dejaban un override accidental
  // persistido para siempre, pisando el idioma del celular — el default
  // correcto). Regla: el idioma del DISPOSITIVO manda en el arranque; solo una
  // elección explícita POSTERIOR en el toggle (que escribe v2) lo pisa.
  // Identificador al azar del dispositivo para reportar retrasos sin cuenta
  // (migración 0006). No es una cuenta; null si no hay almacenamiento.
  getDispositivo() { try { let t = localStorage.getItem('otrofestiv_dispositivo'); if (!t) { t = crypto.randomUUID(); localStorage.setItem('otrofestiv_dispositivo', t); } return t; } catch (e) { return null; } },
  getLang() { return localStorage.getItem('otrofestiv_lang_v2'); },
  setLang(l) { try { localStorage.setItem('otrofestiv_lang_v2', l); localStorage.removeItem('otrofestiv_lang'); } catch(e) {} },

  getBuild() { return localStorage.getItem('otrofestiv_build'); },
  setBuild(b) { try { localStorage.setItem('otrofestiv_build', b); } catch(e) {} },

  // showPress — el interruptor de Prensa e Industria, POR FESTIVAL (la clave
  // lleva el storageKey). Vivia como localStorage crudo en loader.js.
  getShowPress(k) { try { return localStorage.getItem((k||'') + 'showPress') === '1'; } catch(e) { return false; } },
  setShowPress(k, v) { try { localStorage.setItem((k||'') + 'showPress', v ? '1' : '0'); } catch(e) {} },

  // reviewOk — los festivales EN REVISION ya desbloqueados con su clave.
  // Vivia como localStorage crudo en view/sheets.js.
  getReviewOk() { try { return JSON.parse(localStorage.getItem('otrofestiv_review_ok') || '[]') || []; } catch(e) { return []; } },
  addReviewOk(id) { try { const v = this.getReviewOk(); if (!v.includes(id)) { v.push(id); localStorage.setItem('otrofestiv_review_ok', JSON.stringify(v)); } } catch(e) {} },

  // equipo — los modos de quien coordina o escanea, compartidos con las páginas de
  // /equipo/ (web/datos/acceso.js usa las mismas dos llaves). La segunda la deja esa
  // página cuando se cierra sesión allá, para que la app termine de cerrar la suya.
  getEquipo() { try { const c = JSON.parse(localStorage.getItem('otrofestiv_equipo') || 'null'); return c && c.sesion && Array.isArray(c.roles) ? c : null; } catch(e) { return null; } },
  // Al cerrar, también se borra lo último que vio quien coordina (lo guarda /equipo/coordinador.js).
  setEquipo(c) { try { if (c) { localStorage.setItem('otrofestiv_equipo', JSON.stringify(c)); return; } localStorage.removeItem('otrofestiv_equipo'); Object.keys(localStorage).filter(k => k.startsWith('voto.coord.')).forEach(k => localStorage.removeItem(k)); } catch(e) {} },
  // Cuenta de este teléfono (id): sobrevive a que la sesión no se pueda renovar sin señal.
  getCuenta() { try { return localStorage.getItem('otrofestiv_cuenta') || ''; } catch(e) { return ''; } },
  setCuenta(id) { try { id ? localStorage.setItem('otrofestiv_cuenta', id) : localStorage.removeItem('otrofestiv_cuenta'); } catch(e) {} },
  getCierreEquipo() { try { return localStorage.getItem('otrofestiv_equipo_cerrar') === '1'; } catch(e) { return false; } },
  olvidarCierreEquipo() { try { localStorage.removeItem('otrofestiv_equipo_cerrar'); } catch(e) {} },
  // Lo que alguien escaneó sin señal y todavía no subió (lo guarda /equipo/lector.js,
  // una caja por festival y persona). La app lo sube si esa página no alcanzó.
  // Los festivales donde esa persona tiene algo guardado, también si ya no está en el equipo.
  festivalesConCola(correo) { try { const a='voto.lector.', z=`.${correo}`; return Object.keys(localStorage).filter(k => k.startsWith(a) && k.endsWith(z)).map(k => k.slice(a.length, -z.length)).filter(f => !f.includes('.')); } catch(e) { return []; } },
  getColaEquipo(festival, correo) { try { return JSON.parse(localStorage.getItem(`voto.lector.${festival}.${correo}`) || 'null')?.cola || []; } catch(e) { return []; } },
  quitarDeColaEquipo(festival, correo, subidos) { try { const k = `voto.lector.${festival}.${correo}`, g = JSON.parse(localStorage.getItem(k)), id = x => `${x.qr} ${x.funcion} ${x.hora}`, ya = new Set(subidos.map(id)); g.cola = g.cola.filter(x => !ya.has(id(x))); localStorage.setItem(k, JSON.stringify(g)); } catch(e) {} },
};
// ── STORAGE ADAPTER END ──────────────────────────────────────────────
