import { db } from "../../db";
import type { FiltrosCanchas } from "./canchas.esquemas";

// El repositorio es el único lugar del módulo que sabe SQL.
// Las rutas le piden datos y no conocen las tablas.

// Forma en que la API devuelve una cancha (lo que recibe la app).
export interface Cancha {
  id: number;
  nombre: string;
  deporte: "futbol" | "padel";
  cantidadJugadores: number;
  precio: number;
  complejo: {
    id: number;
    nombre: string;
    direccion: string;
    telefono: string | null;
    // La ubicación es la del complejo: todas sus canchas comparten el punto en el mapa.
    latitud: number;
    longitud: number;
  };
}

// La misma consulta base sirve para el listado y para el detalle.
// - "c.activa" va siempre: una cancha desactivada no existe para el público.
// - precio es NUMERIC y el driver lo devuelve como texto para no perder
//   precisión; con ::float8 llega como número, que alcanza para montos en pesos.
const SELECT_CANCHAS = `
  SELECT c.id,
         c.nombre,
         c.deporte,
         c.cantidad_jugadores,
         c.precio::float8 AS precio,
         co.id        AS complejo_id,
         co.nombre    AS complejo_nombre,
         co.direccion AS complejo_direccion,
         co.telefono  AS complejo_telefono,
         co.latitud,
         co.longitud
  FROM canchas c
  JOIN complejos co ON co.id = c.complejo_id
  WHERE c.activa
`;

// Convierte una fila plana de la base en el objeto anidado de la API.
function filaACancha(fila: any): Cancha {
  return {
    id: fila.id,
    nombre: fila.nombre,
    deporte: fila.deporte,
    cantidadJugadores: fila.cantidad_jugadores,
    precio: fila.precio,
    complejo: {
      id: fila.complejo_id,
      nombre: fila.complejo_nombre,
      direccion: fila.complejo_direccion,
      telefono: fila.complejo_telefono,
      latitud: fila.latitud,
      longitud: fila.longitud,
    },
  };
}

export async function listarCanchas(filtros: FiltrosCanchas): Promise<Cancha[]> {
  // $1 y $2 son parámetros: el valor viaja separado del SQL, así que no hay
  // riesgo de inyección. Si un filtro no vino (NULL), esa condición no filtra.
  const resultado = await db.query(
    `${SELECT_CANCHAS}
       AND ($1::text IS NULL OR c.deporte = $1)
       AND ($2::int  IS NULL OR c.cantidad_jugadores = $2)
     ORDER BY co.nombre, c.nombre`,
    [filtros.deporte ?? null, filtros.jugadores ?? null],
  );
  return resultado.rows.map(filaACancha);
}

export async function buscarCanchaPorId(id: number): Promise<Cancha | null> {
  const resultado = await db.query(`${SELECT_CANCHAS} AND c.id = $1`, [id]);
  const fila = resultado.rows[0];
  return fila ? filaACancha(fila) : null;
}

// Un turno de una cancha en una fecha. Las horas son de Argentina y van como
// texto sin zona: "2026-10-10T20:00:00".
export interface Turno {
  inicio: string;
  fin: string;
  // false si ya hay una reserva confirmada que se superpone con el turno.
  libre: boolean;
}

// Un turno de la grilla, haya empezado o no. Es la única función que sabe
// calcular turnos: la usan el listado público y las reservas.
interface TurnoDeGrilla extends Turno {
  // true si el turno ya empezó (o es de una fecha pasada).
  empezado: boolean;
}

async function turnosDeLaGrilla(canchaId: number, fecha: string): Promise<TurnoDeGrilla[]> {
  // Los turnos no están guardados: se calculan a partir de horarios_cancha.
  // 1. Se toman los horarios de la cancha para ese día de la semana
  //    (EXTRACT(DOW ...) da 0 = domingo, igual que la columna dia_semana).
  // 2. generate_series arma un turno cada "duracion" minutos, desde hora_inicio
  //    hasta el último que termina a hora_fin.
  // 3. Un turno está libre si ninguna reserva confirmada se superpone con él.
  const resultado = await db.query(
    `SELECT t.inicio,
            t.inicio + d.duracion AS fin,
            t.inicio <= LOCALTIMESTAMP AS empezado,
            NOT EXISTS (
              SELECT 1
              FROM reservas r
              WHERE r.cancha_id = h.cancha_id
                AND r.estado = 'confirmada'
                AND tsrange(r.inicio, r.fin) && tsrange(t.inicio, t.inicio + d.duracion)
            ) AS libre
     FROM horarios_cancha h
     CROSS JOIN LATERAL (
       SELECT make_interval(mins => h.duracion_turno_min) AS duracion
     ) d
     CROSS JOIN LATERAL generate_series(
       $2::date + h.hora_inicio,
       $2::date + h.hora_fin - d.duracion,
       d.duracion
     ) AS t(inicio)
     WHERE h.cancha_id = $1
       AND h.dia_semana = EXTRACT(DOW FROM $2::date)
     ORDER BY t.inicio`,
    [canchaId, fecha],
  );
  return resultado.rows;
}

// Turnos que se muestran al público. Los que ya empezaron no se listan: por
// eso una fecha pasada devuelve una lista vacía.
export async function listarTurnos(canchaId: number, fecha: string): Promise<Turno[]> {
  const turnos = await turnosDeLaGrilla(canchaId, fecha);
  return turnos
    .filter((turno) => !turno.empezado)
    .map(({ inicio, fin, libre }) => ({ inicio, fin, libre }));
}

// Busca el turno de la grilla que empieza exactamente en "inicio"
// ("2026-10-10T20:00:00"). Devuelve null si ese horario no es un turno de la
// cancha: así una reserva no puede inventar un horario ni una duración.
export async function buscarTurno(canchaId: number, inicio: string): Promise<TurnoDeGrilla | null> {
  // Los primeros 10 caracteres son la fecha: "2026-10-10".
  const turnos = await turnosDeLaGrilla(canchaId, inicio.slice(0, 10));
  return turnos.find((turno) => turno.inicio === inicio) ?? null;
}
