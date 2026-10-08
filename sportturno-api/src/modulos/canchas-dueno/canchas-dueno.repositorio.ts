import { db } from "../../db";
import type { DatosCancha, DatosHorario } from "./canchas-dueno.esquemas";

// El repositorio es el único lugar del módulo que sabe SQL.
//
// Regla de todo el panel del dueño: cada consulta llega hasta la tabla
// complejos y exige "co.dueno_id = <el del token>". Así la cancha o el
// horario de otro dueño se comportan igual que uno que no existe.

// ---------------------------------------------------------------------
// CANCHAS
// ---------------------------------------------------------------------

// Una cancha vista por su dueño. A diferencia de la pública, incluye las
// desactivadas y cuántas reservas tiene por delante.
export interface CanchaDeDueno {
  id: number;
  complejoId: number;
  nombre: string;
  deporte: "futbol" | "padel";
  cantidadJugadores: number;
  precio: number;
  activa: boolean;
  // Reservas confirmadas que todavía no empezaron.
  reservasFuturas: number;
}

const SELECT_CANCHAS = `
  SELECT c.id,
         c.complejo_id,
         c.nombre,
         c.deporte,
         c.cantidad_jugadores,
         c.precio::float8 AS precio,
         c.activa,
         (SELECT count(*)::int
          FROM reservas r
          WHERE r.cancha_id = c.id
            AND r.estado = 'confirmada'
            AND r.inicio > LOCALTIMESTAMP) AS reservas_futuras
  FROM canchas c
  JOIN complejos co ON co.id = c.complejo_id
  WHERE co.dueno_id = $1
`;

function filaACancha(fila: any): CanchaDeDueno {
  return {
    id: fila.id,
    complejoId: fila.complejo_id,
    nombre: fila.nombre,
    deporte: fila.deporte,
    cantidadJugadores: fila.cantidad_jugadores,
    precio: fila.precio,
    activa: fila.activa,
    reservasFuturas: fila.reservas_futuras,
  };
}

export async function listarCanchasDeComplejo(duenoId: number, complejoId: number): Promise<CanchaDeDueno[]> {
  const resultado = await db.query(`${SELECT_CANCHAS} AND c.complejo_id = $2 ORDER BY c.nombre, c.id`, [
    duenoId,
    complejoId,
  ]);
  return resultado.rows.map(filaACancha);
}

// Devuelve null si no existe o si es de otro dueño.
export async function buscarCanchaDeDueno(duenoId: number, id: number): Promise<CanchaDeDueno | null> {
  const resultado = await db.query(`${SELECT_CANCHAS} AND c.id = $2`, [duenoId, id]);
  const fila = resultado.rows[0];
  return fila ? filaACancha(fila) : null;
}

// Devuelve el id de la cancha creada, o null si el complejo no existe o es de
// otro dueño. El INSERT toma el complejo de un SELECT que ya filtra por dueño:
// si no es suyo, no hay fila que insertar.
export async function crearCancha(duenoId: number, complejoId: number, datos: DatosCancha): Promise<number | null> {
  const resultado = await db.query(
    `INSERT INTO canchas (complejo_id, nombre, deporte, cantidad_jugadores, precio)
     SELECT co.id, $3, $4, $5, $6
     FROM complejos co
     WHERE co.dueno_id = $1 AND co.id = $2
     RETURNING id`,
    [duenoId, complejoId, datos.nombre, datos.deporte, datos.cantidadJugadores, datos.precio],
  );
  return resultado.rows[0]?.id ?? null;
}

// Devuelve false si no existe o si es de otro dueño (no cambia nada).
export async function actualizarCancha(duenoId: number, id: number, datos: DatosCancha): Promise<boolean> {
  const resultado = await db.query(
    `UPDATE canchas c
     SET nombre = $3, deporte = $4, cantidad_jugadores = $5, precio = $6
     FROM complejos co
     WHERE co.id = c.complejo_id AND co.dueno_id = $1 AND c.id = $2`,
    [duenoId, id, datos.nombre, datos.deporte, datos.cantidadJugadores, datos.precio],
  );
  return resultado.rowCount === 1;
}

// Activa o desactiva una cancha. Solo cambia la columna "activa": las reservas
// que ya tiene NO se tocan.
export async function cambiarActiva(duenoId: number, id: number, activa: boolean): Promise<boolean> {
  const resultado = await db.query(
    `UPDATE canchas c
     SET activa = $3
     FROM complejos co
     WHERE co.id = c.complejo_id AND co.dueno_id = $1 AND c.id = $2`,
    [duenoId, id, activa],
  );
  return resultado.rowCount === 1;
}

// ---------------------------------------------------------------------
// HORARIOS
// ---------------------------------------------------------------------

export interface Horario {
  id: number;
  canchaId: number;
  // 0 = domingo.
  diaSemana: number;
  // "HH:MM" en hora de Argentina. La de fin puede ser "24:00".
  horaInicio: string;
  horaFin: string;
  duracionTurnoMin: number;
  // Cuántos turnos completos salen de este horario, y los minutos que quedan
  // sin usar al final si el rango no es múltiplo de la duración.
  cantidadTurnos: number;
  minutosSobrantes: number;
}

// - left(...::text, 5) recorta "18:00:00" a "18:00".
// - EXTRACT(EPOCH ...) / 60 da los minutos que dura el horario.
const SELECT_HORARIOS = `
  SELECT h.id,
         h.cancha_id,
         h.dia_semana,
         left(h.hora_inicio::text, 5) AS hora_inicio,
         left(h.hora_fin::text, 5)    AS hora_fin,
         h.duracion_turno_min,
         (EXTRACT(EPOCH FROM h.hora_fin - h.hora_inicio) / 60)::int AS minutos
  FROM horarios_cancha h
  JOIN canchas c    ON c.id  = h.cancha_id
  JOIN complejos co ON co.id = c.complejo_id
  WHERE co.dueno_id = $1
`;

function filaAHorario(fila: any): Horario {
  return {
    id: fila.id,
    canchaId: fila.cancha_id,
    diaSemana: fila.dia_semana,
    horaInicio: fila.hora_inicio,
    horaFin: fila.hora_fin,
    duracionTurnoMin: fila.duracion_turno_min,
    cantidadTurnos: Math.floor(fila.minutos / fila.duracion_turno_min),
    minutosSobrantes: fila.minutos % fila.duracion_turno_min,
  };
}

export async function listarHorariosDeCancha(duenoId: number, canchaId: number): Promise<Horario[]> {
  const resultado = await db.query(`${SELECT_HORARIOS} AND h.cancha_id = $2 ORDER BY h.dia_semana, h.hora_inicio`, [
    duenoId,
    canchaId,
  ]);
  return resultado.rows.map(filaAHorario);
}

export async function buscarHorarioDeDueno(duenoId: number, id: number): Promise<Horario | null> {
  const resultado = await db.query(`${SELECT_HORARIOS} AND h.id = $2`, [duenoId, id]);
  const fila = resultado.rows[0];
  return fila ? filaAHorario(fila) : null;
}

// Código de PostgreSQL para "se violó una restricción de exclusión". Es lo que
// responde la base cuando horarios_sin_superposicion rechaza un horario.
const VIOLACION_EXCLUSION = "23P01";

function esSuperposicion(err: unknown): boolean {
  return (err as { code?: string }).code === VIOLACION_EXCLUSION;
}

// Devuelve el id del horario creado; null si la cancha no existe o es de otro
// dueño; "superpuesto" si se cruza con otro horario de esa cancha ese día.
// Igual que en las reservas, no se consulta antes: decide la base.
export async function crearHorario(
  duenoId: number,
  canchaId: number,
  datos: DatosHorario,
): Promise<number | null | "superpuesto"> {
  try {
    const resultado = await db.query(
      `INSERT INTO horarios_cancha (cancha_id, dia_semana, hora_inicio, hora_fin, duracion_turno_min)
       SELECT c.id, $3, $4, $5, $6
       FROM canchas c
       JOIN complejos co ON co.id = c.complejo_id
       WHERE co.dueno_id = $1 AND c.id = $2
       RETURNING id`,
      [duenoId, canchaId, datos.diaSemana, datos.horaInicio, datos.horaFin, datos.duracionTurnoMin],
    );
    return resultado.rows[0]?.id ?? null;
  } catch (err) {
    if (esSuperposicion(err)) return "superpuesto";
    throw err;
  }
}

// Devuelve true si lo cambió; false si no existe o es de otro dueño;
// "superpuesto" si con el cambio se cruzaría con otro horario.
export async function actualizarHorario(
  duenoId: number,
  id: number,
  datos: DatosHorario,
): Promise<boolean | "superpuesto"> {
  try {
    const resultado = await db.query(
      `UPDATE horarios_cancha h
       SET dia_semana = $3, hora_inicio = $4, hora_fin = $5, duracion_turno_min = $6
       FROM canchas c
       JOIN complejos co ON co.id = c.complejo_id
       WHERE c.id = h.cancha_id AND co.dueno_id = $1 AND h.id = $2`,
      [duenoId, id, datos.diaSemana, datos.horaInicio, datos.horaFin, datos.duracionTurnoMin],
    );
    return resultado.rowCount === 1;
  } catch (err) {
    if (esSuperposicion(err)) return "superpuesto";
    throw err;
  }
}

// Borra el horario. Las reservas ya hechas en esos turnos NO se tocan.
export async function borrarHorario(duenoId: number, id: number): Promise<boolean> {
  const resultado = await db.query(
    `DELETE FROM horarios_cancha h
     USING canchas c
     JOIN complejos co ON co.id = c.complejo_id
     WHERE c.id = h.cancha_id AND co.dueno_id = $1 AND h.id = $2`,
    [duenoId, id],
  );
  return resultado.rowCount === 1;
}
