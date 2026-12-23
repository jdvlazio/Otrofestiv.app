// Todo lo que recuerda la página, en un solo lugar. Lo escrito y sin guardar vive en «borrador», no en la pantalla: redibujar no lo borra.
export const limpio = () => ({ conteo: {}, quien: '', correo: '', salas: {}, sinDia: {}, vol: '', de: '', a: '', desde: '', hasta: '' });
export const E = {
  donde: 'funciones', modo: 'programa', elDia: null, sala: '', apartado: '', // qué se mira
  hoja: null, borrador: limpio(), armado: 0, // qué se está haciendo
  ult: null, obras: {}, acta: null, // lo último que dijo el servidor
  conCuenta: false, // se entró con la cuenta: se invita por email
  ocupado: false, quieto: 0, // un toque por vez
};
