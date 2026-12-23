// Lo que lee el equipo al entrar y en su Cuenta. Los que ya existen en la app se dicen igual que allá (src/i18n/i18n.js).
export const C = {
  cuenta: 'Cuenta', cerrarSesion: 'Cerrar sesión', cerrando: 'Cerrando…', cancelar: 'Cancelar', salirIgual: 'Cerrar sesión igual', sinSubir: n => `Sin subir: ${n}. Esperá a\u00a0tener conexión.`,
  modos: { asistente: 'Asistente', coordinador: 'Coordinador', voluntario: 'Colaborador' },
  entrar: 'Entrar', entrarQue: 'Ingresá tu email y te enviamos un\u00a0código de 8 dígitos.', email: 'tu@email.com', tuEmail: 'Tu email', enviar: 'Enviar código',
  revisa: 'Revisá tu email', revisaQue: correo => `Enviamos un código de 8 dígitos a\u00a0${correo}`, codigo: 'Código', confirmar: 'Confirmar',
  sinEquipo: 'Ese email no está en ningún equipo', sinEquipoQue: correo => `Pedile al festival\nque te invite con\u00a0${correo}.`, otroEmail: 'Usar otro email',
  sinPermiso: 'Ya no estás en este equipo', sinPermisoQue: 'Hablá con quien coordina.', volverAEntrar: 'Volver a entrar',
  sinFunciones: 'Todavía no tenés funciones', sinFuncionesQue: 'Van a aparecer acá\ncuando te asignen una función.',
};
const FALLAS = {
  red: 'Sin conexión. Intentá de nuevo.', codigo: 'Código incorrecto o expirado. Intentá de nuevo.', correo: 'Revisá tu email.',
  espera: 'Esperá un minuto y pedí otro código.', cuenta: 'No se pudo. Intentá de nuevo.', servidor: 'No se pudo. Intentá de nuevo.',
};
export const falla = codigo => FALLAS[codigo] ?? FALLAS.servidor;
