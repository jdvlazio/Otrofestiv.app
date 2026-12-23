// Todo lo que lee quien coordina. Ningún texto se escribe en la vista ni en las acciones: guardián [voto-textos].
// \u00a0 y \n marcan dónde se corta la línea: antes de una preposición o conjunción, nunca después.
import { varios } from '../dominio/palabras.js';

export const entradas = n => varios(n, 'entrada', 'entradas');
export const funciones = n => varios(n, 'función', 'funciones');
export const obras = n => varios(n, 'obra', 'obras');
export const votos = n => varios(n, 'voto', 'votos');
export const asistentes = n => varios(n, 'asistente', 'asistentes');
export const escaneados = n => n ? varios(n, 'QR escaneado', 'QR escaneados') : 'Ningún QR escaneado';

export const VISTAS = { funciones: 'Funciones', voluntarios: 'Voluntarios', publico: 'Público', acta: 'Acta' };
export const GRUPOS = { entrando: 'Entrando ahora', contarHoy: 'Por contar hoy', contar: 'Por contar', proximas: 'Próximas', terminadas: 'Terminadas', canceladas: 'Canceladas' };

export const T = {
  vistas: 'Vistas', programa: 'Programa', porContar: 'Por contar', sala: 'Sala', todasLasSalas: 'Todas las salas', seccion: 'Sección', todasLasSecciones: 'Todas las secciones',
  prueba: 'Prueba · ', hoy: ', hoy', faltaContar: ', falta contar', enCurso: 'En curso', cancelar: 'Cancelar', cerrar: 'Cerrar', volver: 'Volver', listo: 'Listo', reintentar: 'Reintentar', cargando: 'Cargando…',
  quitarFiltro: t => `Quitar filtro ${t}`, porRevisarN: n => `${n} por revisar`,
  // Estados de toda la página
  sinConexion: 'Sin conexión', salioMal: 'Algo salió mal', salioMalAviso: 'Algo salió mal. Intentá de nuevo.',
  enlaceMalo: 'El enlace no funciona', enlaceMaloQue: 'Pedí uno nuevo a Otrofestiv.', sinFunciones: 'Todavía no hay funciones', sinFuncionesQue: 'Van a aparecer acá cuando\u00a0tengamos el programa.\nYa podés invitar voluntarios.',
  // Funciones
  selloCancelada: 'CANCELADA', selloMovida: 'REPROG.', antes: t => `Antes: ${t}`, abre: t => `Abre ${t}`, noCuenta: t => `No cuenta: ${t}`, cuenta: 'Cuenta para el resultado',
  contar: 'Contar', cambiar: 'Cambiar', contarEn: (t, donde) => `${t} asistentes en ${donde}`, nadaPorContar: 'Nada por contar', sinFuncionesEseDia: 'Sin funciones ese día',
  cambioMucho: 'El programa cambió mucho', cambioMuchoQue: 'No lo actualizamos solos, para no borrar funciones por error. Hablá con Otrofestiv para\u00a0revisarlo.',
  porRevisar: 'Por revisar', actaCerro: 'El acta ya cerró.', aceptar: 'Aceptar', rechazar: 'Rechazar', aceptada: 'Entrada aceptada', rechazada: 'Entrada rechazada',
  cuantos: '¿Cuántos entraron?', cuantosQue: n => `Todas las personas de la sala, con QR o sin\u00a0QR.\n${escaneados(n)}.`,
  asistentesEn: donde => `Asistentes en ${donde}`, guardar: 'Guardar', guardado: (n, t) => `Guardado: ${n} en ${t}`, faltaNumero: 'Ingresá un número.',
  // Voluntarios
  invitarVoluntario: 'Invitar voluntario', invitar: 'Invitar', invitarA: sala => `Invitar a ${sala}`,
  sinVoluntario: 'Sin voluntario', asignar: 'Asignar', asignado: n => `${n} quedó en esta función`, quitado: n => `${n} ya no está en esta función`,
  seCruza: (h, sala) => `Se cruza: ${h} · ${sala}`, masVoluntarios: 'Más voluntarios', quitar: 'Quitar', quitarA: n => `Quitar a ${n}`, asignarA: n => `Asignar a ${n}`,
  salasSin: 'Salas sin voluntario', voluntarios: 'Voluntarios', sinVoluntarios: 'Todavía no hay voluntarios', retirado: 'Retirado', todosLosDias: 'Todos los días',
  nombre: 'Nombre', nombreDe: 'Nombre del voluntario', queDias: '¿Qué días?', queSalas: '¿En qué salas?', crearInvitacion: 'Crear invitación',
  faltaNombre: 'Escribí el nombre.', nombreRepetido: 'Ese nombre ya está. Usá otro.', faltaSala: 'Elegí una sala.', faltaDia: 'Elegí un día.', sinCruce: 'Esas salas no tienen funciones esos días.',
  email: 'Email', emailDe: 'Email del voluntario', faltaEmail: 'Revisá el email.', sinSalas: 'Sin salas', elegirSalas: 'Elegir salas', salasGuardadas: n => `Salas de ${n} guardadas`,
  todaviaNoEntro: 'Todavía no entró', invitacionVencida: 'La invitación venció', invitarDeNuevo: 'Invitar de nuevo',
  yaPuedeEntrar: n => `${n} ya puede entrar`, avisale: correo => `Avisale que entre a su Cuenta de\u00a0Otrofestiv\ncon\u00a0${correo}.`, sinApp: 'Si no tiene la app: otrofestiv.app/equipo',
  invitacionDe: n => `Invitación de ${n}`, queEscanee: 'Que la escanee con su cámara.', nuevoQr: 'Nuevo QR', nuevoQrQue: 'El QR anterior deja de funcionar.', crear: 'Crear',
  retirar: 'Retirar', retirarVoluntario: 'Retirar voluntario', retirarQue: 'No va a poder escanear más. Lo que ya escaneó sigue contando.', yaRetirado: n => `${n} ya no puede escanear`,
  // Función equivocada
  equivocada: 'Función equivocada', corregirUna: 'Corregir una función', corregirUnaQue: 'Alguien escaneó con otra función abierta',
  ultima: 'Última corrección', ultimaQue: (n, quien, donde) => `${entradas(n)} de ${quien}, ahora en ${donde}`, deshacer: 'Deshacer', deshecha: 'Corrección deshecha',
  quienEscaneo: '¿Quién escaneó?', queAbierta: '¿Qué función tenía abierta?', aCualEntro: '¿A qué función entró la gente?', desdeQueHora: '¿Desde qué hora?', hastaQueHora: '¿Hasta qué hora?',
  corregirFuncion: 'Corregir función', corregir: 'Corregir', deQuien: (n, quien) => `${entradas(n)} de ${quien}`, teniaAbierta: 'Tenía abierta', genteEntroA: 'La gente entró a',
  quedan: (n, t) => `Por la hora, ${n === 1 ? 'otra entrada se queda' : `otras ${n} entradas se quedan`} en ${t}.`,
  vanAVotar: (a, de) => `Esas personas van a votar por\u00a0${a}. Si ya votaron por\u00a0${de}, ese voto no cuenta.`, corregido: (n, t) => `Corregido: ${entradas(n)} en ${t}`,
  // Público
  paginaPublico: 'Página del público', paginaPublicoQue: 'Mostrá este código.\nCada persona saca ahí su QR para votar.',
  // Acta
  acta: 'Acta', puntaje: 'Puntaje', puntajeDe: n => `Puntaje ${n}`, promedio: (v, p) => `${votos(v)} · promedio ${p}`, guardarActa: 'Guardar acta', archivoActa: (f, s) => `Acta ${f}${s ? ` ${s}` : ''}`,
  disponible: (dia, alas) => `Disponible el ${dia} ${alas}`, cuentan: n => n ? `${varios(n, 'función cuenta', 'funciones cuentan')} hasta ahora.` : 'Todavía no cuenta ninguna función.',
  todaviaNo: 'Todavía no cuentan', porContarN: n => varios(n, 'función por contar', 'funciones por contar'), noCuentan: 'No cuentan', sinVotos: 'Ninguna obra tiene votos suficientes.',
  pocosVotos: (n, minimo) => `${obras(n)} con menos de ${minimo} votos.`,
  columnas: ['Puesto', 'Obra', 'Dirección', 'Sección', 'Votos', 'Promedio', 'Puntaje'],
  // Solo para la prueba: no existirá en el producto
  soloPrueba: 'Solo para la prueba', abrirVotacion: 'Abrir votación', manana9: 'Mañana, 9:00', mananaMedio: 'Mañana, mediodía',
  cerrarActa: 'Cerrar acta', ahora: 'Ahora', sumar12: 'Sumar 12 de prueba', emailsAca: 'En la prueba, los emails llegan acá.',
  borrar: 'Borrar y empezar de nuevo', borrarOtra: 'Tocá de nuevo para confirmar', borrado: 'Se borró todo',
};

// Los códigos del servidor no salen a pantalla: acá se dicen en palabras simples. Guardián [voto-codigos-dichos].
const DICHO = {
  'ya está': 'Ese email ya está invitado.', correo: 'Revisá el email.', cuenta: 'Entrá de nuevo.',
  red: 'Sin conexión. Intentá de nuevo.', servidor: T.salioMalAviso, cancelada: 'función cancelada', 'función cancelada': 'función cancelada', 'número': T.faltaNumero, 'función': 'Elegí otra función.', 'acta cerrada': T.actaCerro,
  'sin pases': 'No hay entradas para corregir.', 'ya cambió': 'Eso ya cambió. Revisá de nuevo.', 'no hay nada por revisar': 'Ya estaba revisado.', 'primero invita a un voluntario': 'Primero invitá a alguien.',
  'pase creado después de la entrada': 'QR creado tarde', 'voluntario dado de baja': 'voluntario retirado', 'puerta no asignada': 'no era su función', 'fuera de horario': 'fuera de hora',
  'sin escaneos': 'ningún QR escaneado', 'escaneos por revisar': 'hay entradas por revisar', 'falta el conteo de asistentes': 'falta contar asistentes', 'más escaneos que asistentes': 'hay más QR que asistentes',
};
// Un motivo nuevo del servidor que todavía no tiene palabras no muestra su código.
export const dicho = codigo => DICHO[codigo] ?? T.salioMalAviso;
