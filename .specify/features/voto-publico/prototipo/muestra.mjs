// El festival de muestra: para que Apple y Google revisen la cámara cualquier día y a cualquier hora, con todo inventado.
// La cuenta de revisores (DEMO) tiene un código fijo: solo entra acá, y solo a escanear. No sirve en ningún festival de verdad.
import { MUESTRA } from './web/dominio/muestra.js';
export { MUESTRA };
export const DEMO = 'demo@otrofestiv.app';
// Se agrega a cada consulta de permisos (e = voto.equipo).
export const PERMITIDO = `(e.correo_norm<>'${DEMO}' or (e.festival='${MUESTRA}' and e.rol='voluntario'))`;
const OBRAS = [['muestra-a', 'Obra de muestra A', 'Dirección A', 'Sala 1'], ['muestra-b', 'Obra de muestra B', 'Dirección B', 'Sala 2']], PASES = ['a', 'b', 'c'];

export const muestra = ({ q, uno, ahora, qrDe }) => {
  // Las horas se corren solas: al abrir el lector quedan siempre 15 minutos o más para escanear. Al correrlas, lo escaneado antes se borra y se empieza limpio.
  const renovarMuestra = () => q(`with f as (update voto.funcion set inicio=$1::timestamptz+interval '10 min' where obra in(select id from voto.obra where festival=$2)
      and inicio not between $1::timestamptz-interval '5 min' and $1::timestamptz+interval '11 min' returning id),
    v as (delete from voto.voto where funcion in(select id from f)) delete from voto.escaneo where funcion in(select id from f)`, [ahora(), MUESTRA]);
  return {
    renovarMuestra,
    // Se puede repetir: no duplica nada y devuelve los mismos QR.
    async crearMuestra() {
      const t = ahora();
      await q(`insert into voto.festival(id,nombre,tz,m,minimo) values($1,'Festival de muestra','America/Bogota',10,5) on conflict do nothing`, [MUESTRA]);
      await q(`insert into voto.voluntario(id,nombre,festival) values($1,'Equipo de muestra',$1) on conflict do nothing`, [MUESTRA]);
      for (const [id, titulo, direccion, sala] of OBRAS) {
        await q('insert into voto.obra(id,titulo,direccion,festival) values($1,$2,$3,$4) on conflict do nothing', [id, titulo, direccion, MUESTRA]);
        await q('insert into voto.funcion(id,obra,sala,inicio,duracion) values($1,$1,$2,$3,90) on conflict do nothing', [id, sala, t]);
        await q('insert into voto.asignacion(voluntario,funcion) values($1,$2) on conflict do nothing', [MUESTRA, id]);
      }
      await q(`insert into voto.equipo(festival,correo,correo_norm,rol,voluntario,desde,entro) values($1,$2,$2,'voluntario',$1,$3,$3) on conflict do nothing`, [MUESTRA, DEMO, t]);
      const qr = [];
      for (const p of PASES) {
        const correo = `${p}@muestra.test`;
        // El celular solo ve el código del QR, nunca el id del pase: el código también tiene que decir que es de muestra (web/dominio/muestra.js).
        await q(`insert into voto.pase(id,correo,correo_norm,creado,qr) values($1,$2,$2,$3,'${MUESTRA}-'||replace(gen_random_uuid()::text,'-','')) on conflict do nothing`, [`muestra-${p}`, correo, t]);
        qr.push(await qrDe((await uno('select id from voto.pase where correo_norm=$1', [correo])).id));
      }
      await renovarMuestra(); return { ok: true, qr };
    },
  };
};
