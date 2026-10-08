import type { PoolClient } from "pg";
import { db } from "../../db";
import type { FiltrosPartidos } from "./partidos.esquemas";

// El repositorio es el único lugar del módulo que sabe SQL.

// ---------------------------------------------------------------------
// LECTURA
// ---------------------------------------------------------------------

// Forma en que la API devuelve un partido. La fecha es hora de Argentina y va
// como texto sin zona: "2026-10-10T20:00:00".
export interface Partido {
  id: number;
  deporte: "futbol" | "padel";
  visibilidad: "publico" | "privado";
  fechaHora: string;
  nivel: string | null;
  estado: "abierto" | "completo" | "cancelado" | "jugado";
  // true si la fecha del partido ya pasó. Lo calcula la base con su reloj.
  empezado: boolean;
  cupoMaximo: number;
  // Participantes confirmados (el creador cuenta) y lugares que quedan.
  anotados: number;
  lugaresLibres: number;
  // Del creador solo se muestra el nombre.
  creador: { nombre: string };
  // La cancha del partido, o null si todavía no se eligió ninguna.
  cancha: { id: number; nombre: string; complejo: { nombre: string; direccion: string } } | null;
  // true si hay una reserva enlazada: la cancha es segura. Con false la cancha
  // está "por confirmar" (es solo la que el creador tiene pensada, o ninguna).
  canchaConfirmada: boolean;
  // Mi relación con el partido. null si el pedido vino sin sesión.
  yo: { esCreador: boolean; anotado: boolean } | null;
}

// Un partido con su lista de participantes: solo los nombres.
export interface PartidoConParticipantes extends Partido {
  participantes: { nombre: string }[];
}

// La misma consulta sirve para el listado público, "mis partidos" y el detalle.
// - $1 es el usuario que pregunta (o NULL si es un invitado): con él se
//   calcula si es el creador y si está anotado.
// - La cancha es la de la reserva enlazada si hay una, y si no la tentativa.
//   No se filtra por "activa": un partido conserva su cancha aunque se desactive.
const SELECT_PARTIDOS = `
  SELECT p.id,
         p.deporte,
         p.visibilidad,
         p.fecha_hora,
         p.nivel,
         p.estado,
         p.fecha_hora <= LOCALTIMESTAMP AS empezado,
         p.cupo_maximo,
         (SELECT count(*)::int
          FROM participantes_partido pp
          WHERE pp.partido_id = p.id AND pp.estado = 'confirmado') AS anotados,
         u.nombre AS creador_nombre,
         p.reserva_id IS NOT NULL AS cancha_confirmada,
         c.id         AS cancha_id,
         c.nombre     AS cancha_nombre,
         co.nombre    AS complejo_nombre,
         co.direccion AS complejo_direccion,
         p.creador_id = $1::int AS es_creador,
         EXISTS (SELECT 1
                 FROM participantes_partido yo
                 WHERE yo.partido_id = p.id AND yo.usuario_id = $1::int AND yo.estado = 'confirmado') AS anotado
  FROM partidos p
  JOIN usuarios u        ON u.id  = p.creador_id
  LEFT JOIN reservas r   ON r.id  = p.reserva_id
  LEFT JOIN canchas c    ON c.id  = COALESCE(r.cancha_id, p.cancha_tentativa_id)
  LEFT JOIN complejos co ON co.id = c.complejo_id
`;

function filaAPartido(fila: any, haySesion: boolean): Partido {
  return {
    id: fila.id,
    deporte: fila.deporte,
    visibilidad: fila.visibilidad,
    fechaHora: fila.fecha_hora,
    nivel: fila.nivel,
    estado: fila.estado,
    empezado: fila.empezado,
    cupoMaximo: fila.cupo_maximo,
    anotados: fila.anotados,
    lugaresLibres: Math.max(fila.cupo_maximo - fila.anotados, 0),
    creador: { nombre: fila.creador_nombre },
    cancha:
      fila.cancha_id === null
        ? null
        : {
            id: fila.cancha_id,
            nombre: fila.cancha_nombre,
            complejo: { nombre: fila.complejo_nombre, direccion: fila.complejo_direccion },
          },
    canchaConfirmada: fila.cancha_confirmada,
    // Sin sesión, $1 es NULL y "es_creador" también: se devuelve null entero.
    yo: haySesion ? { esCreador: fila.es_creador === true, anotado: fila.anotado } : null,
  };
}

// Listado PÚBLICO: partidos públicos, abiertos y que todavía no empezaron.
// Un partido completo, cancelado o empezado no aparece.
export async function listarPartidosPublicos(filtros: FiltrosPartidos): Promise<Partido[]> {
  const resultado = await db.query(
    `${SELECT_PARTIDOS}
     WHERE p.visibilidad = 'publico'
       AND p.estado = 'abierto'
       AND p.fecha_hora > LOCALTIMESTAMP
       AND ($2::text IS NULL OR p.deporte = $2)
       AND ($3::date IS NULL OR p.fecha_hora::date = $3::date)
     ORDER BY p.fecha_hora, p.id`,
    [null, filtros.deporte ?? null, filtros.fecha ?? null],
  );
  return resultado.rows.map((fila) => filaAPartido(fila, false));
}

// Partidos donde el usuario es el creador o está anotado, próximos y pasados.
// Incluye los CANCELADOS, para que quien participaba entienda qué pasó: al
// cancelar un partido sus participantes quedan registrados, y por eso siguen
// apareciendo acá. Quien se había bajado antes ya no lo ve.
export async function listarPartidosDeUsuario(usuarioId: number): Promise<Partido[]> {
  const resultado = await db.query(
    `${SELECT_PARTIDOS}
     WHERE p.creador_id = $1
        OR EXISTS (SELECT 1
                   FROM participantes_partido m
                   WHERE m.partido_id = p.id AND m.usuario_id = $1 AND m.estado = 'confirmado')
     ORDER BY p.fecha_hora, p.id`,
    [usuarioId],
  );
  return resultado.rows.map((fila) => filaAPartido(fila, true));
}

// Un partido con sus participantes. "usuarioId" es quien pregunta (o null).
// Devuelve null si no existe, o si es PRIVADO y quien pregunta no es el
// creador ni un participante: para los demás es como si no existiera.
export async function buscarPartido(id: number, usuarioId: number | null): Promise<PartidoConParticipantes | null> {
  const resultado = await db.query(`${SELECT_PARTIDOS} WHERE p.id = $2`, [usuarioId, id]);
  const fila = resultado.rows[0];
  if (!fila) return null;

  const partido = filaAPartido(fila, usuarioId !== null);
  const puedeVerlo = partido.visibilidad === "publico" || partido.yo?.esCreador || partido.yo?.anotado;
  if (!puedeVerlo) return null;

  // Solo el nombre: nunca el email ni el teléfono de los participantes.
  const participantes = await db.query(
    `SELECT u.nombre
     FROM participantes_partido pp
     JOIN usuarios u ON u.id = pp.usuario_id
     WHERE pp.partido_id = $1 AND pp.estado = 'confirmado'
     ORDER BY pp.creado_en, u.id`,
    [id],
  );
  return { ...partido, participantes: participantes.rows };
}

// ---------------------------------------------------------------------
// ESCRITURA
// ---------------------------------------------------------------------
// Todo lo que cambia un partido va en una transacción (varios pasos que se
// aplican todos o ninguno) y empieza BLOQUEANDO la fila del partido con
// FOR UPDATE. Así dos pedidos sobre el mismo partido se atienden de a uno: el
// segundo espera a que termine el primero y recién ahí mira cómo quedó.
//
// Además la base tiene un trigger (validar_cupo_partido) que rechaza un
// participante de más. Es la última defensa: el control de acá abajo existe
// para poder responder un mensaje claro antes de llegar a ese error.

// Ejecuta "tarea" dentro de una transacción, con una conexión propia.
async function enTransaccion<T>(tarea: (conexion: PoolClient) => Promise<T>): Promise<T> {
  const conexion = await db.connect();
  try {
    await conexion.query("BEGIN");
    const resultado = await tarea(conexion);
    await conexion.query("COMMIT");
    return resultado;
  } catch (err) {
    await conexion.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    // Siempre se devuelve la conexión al pool, haya salido bien o mal.
    conexion.release();
  }
}

interface PartidoBloqueado {
  creadorId: number;
  visibilidad: "publico" | "privado";
  estado: string;
  deporte: string;
  empezado: boolean;
  cupoMaximo: number;
  anotados: number;
  canchaTentativaId: number | null;
  reservaId: number | null;
  // Si el usuario que hace el pedido está anotado.
  anotado: boolean;
}

// Lee el partido y lo deja bloqueado hasta que termine la transacción.
async function bloquearPartido(conexion: PoolClient, id: number, usuarioId: number): Promise<PartidoBloqueado | null> {
  const resultado = await conexion.query(
    `SELECT creador_id, visibilidad, estado, deporte, cupo_maximo, cancha_tentativa_id, reserva_id,
            fecha_hora <= LOCALTIMESTAMP AS empezado
     FROM partidos
     WHERE id = $1
     FOR UPDATE`,
    [id],
  );
  const fila = resultado.rows[0];
  if (!fila) return null;

  // Con el partido ya bloqueado, este conteo no puede cambiar por otro pedido.
  const participantes = await conexion.query(
    `SELECT count(*)::int AS anotados,
            count(*) FILTER (WHERE usuario_id = $2)::int AS yo
     FROM participantes_partido
     WHERE partido_id = $1 AND estado = 'confirmado'`,
    [id, usuarioId],
  );
  return {
    creadorId: fila.creador_id,
    visibilidad: fila.visibilidad,
    estado: fila.estado,
    deporte: fila.deporte,
    empezado: fila.empezado,
    cupoMaximo: fila.cupo_maximo,
    anotados: participantes.rows[0].anotados,
    canchaTentativaId: fila.cancha_tentativa_id,
    reservaId: fila.reserva_id,
    anotado: participantes.rows[0].yo === 1,
  };
}

// Deja el estado de acuerdo con el conteo: "completo" si se llegó al cupo,
// "abierto" si no. Corre en la misma transacción que el cambio de
// participantes, así el estado nunca queda desfasado del conteo.
// Un partido cancelado o jugado no se toca.
async function ajustarEstado(conexion: PoolClient, id: number): Promise<void> {
  await conexion.query(
    `UPDATE partidos p
     SET estado = CASE
           WHEN (SELECT count(*)
                 FROM participantes_partido pp
                 WHERE pp.partido_id = p.id AND pp.estado = 'confirmado') >= p.cupo_maximo
           THEN 'completo'
           ELSE 'abierto'
         END
     WHERE p.id = $1 AND p.estado IN ('abierto', 'completo')`,
    [id],
  );
}

interface PartidoNuevo {
  creadorId: number;
  deporte: string;
  visibilidad: string;
  fechaHora: string;
  cupoMaximo: number;
  nivel: string | null;
  canchaId: number | null;
}

// Crea el partido y anota al creador como primer participante.
// Devuelve { id }, o por qué no se pudo: "pasada" (la fecha no es futura) o
// "tope" (ya tiene el máximo de partidos creados por jugarse).
export function crearPartido(nuevo: PartidoNuevo, tope: number): Promise<{ id: number } | "pasada" | "tope"> {
  return enTransaccion(async (conexion) => {
    // Bloquear la fila del usuario hace que dos pedidos simultáneos de la
    // misma persona se cuenten de a uno (igual que en el tope de reservas).
    await conexion.query("SELECT id FROM usuarios WHERE id = $1 FOR UPDATE", [nuevo.creadorId]);

    // La comparación con "ahora" la hace la base, con el reloj de Argentina.
    const control = await conexion.query(
      `SELECT $2::timestamp > LOCALTIMESTAMP AS futura,
              (SELECT count(*)::int
               FROM partidos
               WHERE creador_id = $1 AND estado <> 'cancelado' AND fecha_hora > LOCALTIMESTAMP) AS creados`,
      [nuevo.creadorId, nuevo.fechaHora],
    );
    if (!control.rows[0].futura) return "pasada";
    if (control.rows[0].creados >= tope) return "tope";

    // El código de invitación lo genera la base sola (todavía no se usa).
    const partido = await conexion.query(
      `INSERT INTO partidos (creador_id, deporte, visibilidad, fecha_hora, cupo_maximo, nivel, cancha_tentativa_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id`,
      [
        nuevo.creadorId,
        nuevo.deporte,
        nuevo.visibilidad,
        nuevo.fechaHora,
        nuevo.cupoMaximo,
        nuevo.nivel,
        nuevo.canchaId,
      ],
    );
    const id: number = partido.rows[0].id;

    // El creador juega: queda confirmado y ocupa un lugar del cupo.
    await conexion.query("INSERT INTO participantes_partido (partido_id, usuario_id) VALUES ($1, $2)", [
      id,
      nuevo.creadorId,
    ]);
    return { id };
  });
}

// Lo que puede salir mal en las acciones sobre un partido. La ruta traduce
// cada motivo a un código HTTP y un mensaje.
export type Motivo =
  | "no-encontrado"
  | "ya-anotado"
  | "no-anotado"
  | "es-creador"
  | "cancelado"
  | "empezado"
  | "completo"
  | "ya-vinculado"
  | "reserva-no-encontrada"
  | "reserva-no-confirmada"
  | "reserva-de-otro-deporte"
  | "reserva-de-otro-horario"
  | "reserva-de-otra-cancha"
  | "reserva-en-otro-partido";

// Un partido privado ajeno se trata como si no existiera.
function loPuedeVer(partido: PartidoBloqueado, usuarioId: number): boolean {
  return partido.visibilidad === "publico" || partido.creadorId === usuarioId || partido.anotado;
}

// Código de PostgreSQL de un RAISE EXCEPTION, que es lo que lanza el trigger
// de cupo cuando el partido ya está lleno.
const ERROR_DE_TRIGGER = "P0001";
// Código de PostgreSQL para "se violó una restricción UNIQUE".
const VIOLACION_UNIQUE = "23505";

// Anota al usuario como participante confirmado.
export async function anotarse(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  try {
    return await enTransaccion(async (conexion) => {
      const partido = await bloquearPartido(conexion, id, usuarioId);
      if (!partido || !loPuedeVer(partido, usuarioId)) return "no-encontrado";
      if (partido.anotado) return "ya-anotado";
      if (partido.estado === "cancelado") return "cancelado";
      if (partido.empezado) return "empezado";
      if (partido.anotados >= partido.cupoMaximo) return "completo";

      await conexion.query(
        `INSERT INTO participantes_partido (partido_id, usuario_id, estado)
         VALUES ($1, $2, 'confirmado')
         ON CONFLICT (partido_id, usuario_id) DO UPDATE SET estado = 'confirmado'`,
        [id, usuarioId],
      );
      await ajustarEstado(conexion, id);
      return "ok";
    });
  } catch (err) {
    // Última defensa: el trigger de la base rechazó al participante de más.
    if ((err as { code?: string }).code === ERROR_DE_TRIGGER) return "completo";
    throw err;
  }
}

// Baja al usuario del partido: se borra su fila y se libera el lugar.
export function bajarse(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, id, usuarioId);
    if (!partido || !loPuedeVer(partido, usuarioId)) return "no-encontrado";
    // El creador no se baja: si no va a jugar, cancela el partido.
    if (partido.creadorId === usuarioId) return "es-creador";
    if (!partido.anotado) return "no-anotado";
    if (partido.estado === "cancelado") return "cancelado";
    if (partido.empezado) return "empezado";

    await conexion.query("DELETE FROM participantes_partido WHERE partido_id = $1 AND usuario_id = $2", [
      id,
      usuarioId,
    ]);
    // Si estaba completo, vuelve a abierto.
    await ajustarEstado(conexion, id);
    return "ok";
  });
}

// Cancela el partido. Solo el creador: para cualquier otro es "no-encontrado".
// Los participantes quedan registrados. Si había una reserva enlazada se
// suelta el enlace, pero la reserva NO se cancela: sigue siendo del creador.
export function cancelarPartido(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, id, usuarioId);
    if (!partido || partido.creadorId !== usuarioId) return "no-encontrado";
    // Cancelar uno ya cancelado no es un error.
    if (partido.estado === "cancelado") return "ok";
    if (partido.empezado) return "empezado";

    await conexion.query("UPDATE partidos SET estado = 'cancelado', reserva_id = NULL WHERE id = $1", [id]);
    return "ok";
  });
}

// Rechazo propio de vincular: el partido tiene más cupo que jugadores admite
// la cancha de la reserva. Lleva los dos números para armar el mensaje.
export interface CanchaChica {
  canchaChica: { jugadores: number; cupo: number };
}

// Enlaza una reserva del creador al partido: desde ahí la cancha del partido
// es la de la reserva y deja de estar "por confirmar".
export async function vincularReserva(
  id: number,
  usuarioId: number,
  reservaId: number,
): Promise<"ok" | Motivo | CanchaChica> {
  try {
    return await enTransaccion(async (conexion) => {
      const partido = await bloquearPartido(conexion, id, usuarioId);
      if (!partido || partido.creadorId !== usuarioId) return "no-encontrado";
      if (partido.estado === "cancelado") return "cancelado";
      if (partido.empezado) return "empezado";
      if (partido.reservaId !== null) return "ya-vinculado";

      // La reserva tiene que ser del mismo usuario. También se bloquea, para
      // que no la cancelen justo mientras se enlaza.
      const resultado = await conexion.query(
        `SELECT r.estado,
                r.cancha_id,
                c.deporte,
                c.cantidad_jugadores,
                r.inicio =(SELECT fecha_hora FROM partidos WHERE id = $3) AS mismo_horario,
                EXISTS (SELECT 1 FROM partidos otro WHERE otro.reserva_id = r.id) AS en_otro_partido
         FROM reservas r
         JOIN canchas c ON c.id = r.cancha_id
         WHERE r.id = $1 AND r.usuario_id = $2
         FOR UPDATE OF r`,
        [reservaId, usuarioId, id],
      );
      const reserva = resultado.rows[0];
      if (!reserva) return "reserva-no-encontrada";
      if (reserva.estado !== "confirmada") return "reserva-no-confirmada";
      if (reserva.en_otro_partido) return "reserva-en-otro-partido";
      if (reserva.deporte !== partido.deporte) return "reserva-de-otro-deporte";
      if (!reserva.mismo_horario) return "reserva-de-otro-horario";
      if (partido.canchaTentativaId !== null && reserva.cancha_id !== partido.canchaTentativaId) {
        return "reserva-de-otra-cancha";
      }
      // El cupo del partido tiene que entrar en la cancha. Con cancha
      // tentativa esto ya se revisó al crear el partido; hace falta para los
      // partidos creados sin cancha.
      if (partido.cupoMaximo > reserva.cantidad_jugadores) {
        return { canchaChica: { jugadores: reserva.cantidad_jugadores, cupo: partido.cupoMaximo } };
      }

      await conexion.query("UPDATE partidos SET reserva_id = $2 WHERE id = $1", [id, reservaId]);
      return "ok";
    });
  } catch (err) {
    // Última defensa: partidos.reserva_id es UNIQUE, así que la base no deja
    // que una misma reserva quede enlazada a dos partidos.
    if ((err as { code?: string }).code === VIOLACION_UNIQUE) return "reserva-en-otro-partido";
    throw err;
  }
}
