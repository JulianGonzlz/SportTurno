import { randomBytes } from "node:crypto";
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
  // "jugadores_sueltos": cada uno se anota por su cuenta.
  // "equipo_vs_equipo": un equipo publicó "busco rival" y juega contra otro.
  modo: "jugadores_sueltos" | "equipo_vs_equipo";
  // Los tres que siguen valen solo para "equipo_vs_equipo" (en el otro modo, null).
  // "anotados" son los jugadores de ese equipo confirmados en este partido.
  equipoLocal: { id: number; nombre: string; anotados: number } | null;
  // null = todavía "buscando rival".
  equipoRival: { id: number; nombre: string; anotados: number } | null;
  // La mitad del cupo: lo máximo que puede anotar cada equipo.
  cupoPorEquipo: number | null;
  deporte: "futbol" | "padel";
  visibilidad: "publico" | "privado";
  fechaHora: string;
  nivel: string | null;
  estado: "abierto" | "completo" | "cancelado" | "jugado";
  // true si la fecha del partido ya pasó. Lo calcula la base con su reloj.
  empezado: boolean;
  cupoMaximo: number;
  // Participantes confirmados (el creador cuenta) y lugares que quedan.
  // Un invitado que todavía no aceptó NO ocupa lugar.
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
  // "invitado" es que me invitaron y todavía no respondí.
  // En un partido entre equipos: "esCreador" es ser el capitán del equipo
  // local (quien lo publicó), "esCapitanRival" es ser el capitán del rival, y
  // "equipoId" es el equipo del partido con el que me puedo anotar (o null si
  // no soy de ninguno de los dos).
  yo: {
    esCreador: boolean;
    anotado: boolean;
    invitado: boolean;
    esCapitanRival: boolean;
    equipoId: number | null;
  } | null;
}

// Un partido con su lista de participantes.
// - Para todos: los confirmados, solo con el nombre.
// - Para el CREADOR, además: el id de cada uno (lo necesita para sacarlo) y
//   la lista de invitados que todavía no respondieron.
// - En un partido entre equipos, cada participante trae el equipo con el que
//   se anotó, y "misDesafios" son los desafíos pendientes que hice a este
//   partido con equipos de los que soy capitán.
export interface PartidoConParticipantes extends Partido {
  participantes: { nombre: string; usuarioId?: number; equipoId?: number }[];
  invitados?: { usuarioId: number; nombre: string; estado: "invitado" }[];
  misDesafios?: { id: number; equipo: { id: number; nombre: string } }[];
}

// Un desafío, como lo ve el capitán del equipo local.
export interface Desafio {
  id: number;
  estado: "pendiente" | "aceptado" | "rechazado" | "retirado";
  equipo: { id: number; nombre: string; cantidadMiembros: number };
  // Del capitán que desafía solo se muestra el nombre.
  capitan: { nombre: string };
}

// La misma consulta sirve para todos los listados y para el detalle.
// - $1 es el usuario que pregunta (o NULL si es un invitado sin cuenta): con
//   él se calcula si es el creador y cuál es su estado en el partido.
// - La cancha es la de la reserva enlazada si hay una, y si no la tentativa.
//   No se filtra por "activa": un partido conserva su cancha aunque se desactive.
const SELECT_PARTIDOS = `
  SELECT p.id,
         p.modo,
         el.id     AS local_id,
         el.nombre AS local_nombre,
         er.id     AS rival_id,
         er.nombre AS rival_nombre,
         (SELECT count(*)::int
          FROM participantes_partido pp
          WHERE pp.partido_id = p.id AND pp.estado = 'confirmado' AND pp.equipo_id = p.equipo_local_id) AS anotados_local,
         (SELECT count(*)::int
          FROM participantes_partido pp
          WHERE pp.partido_id = p.id AND pp.estado = 'confirmado' AND pp.equipo_id = p.equipo_rival_id) AS anotados_rival,
         er.creador_id = $1::int AS es_capitan_rival,
         -- El equipo con el que puedo jugar: si soy de los dos, el local.
         CASE
           WHEN EXISTS (SELECT 1 FROM miembros_equipo m
                        WHERE m.equipo_id = p.equipo_local_id AND m.usuario_id = $1::int AND m.estado = 'aceptado')
             THEN p.equipo_local_id
           WHEN EXISTS (SELECT 1 FROM miembros_equipo m
                        WHERE m.equipo_id = p.equipo_rival_id AND m.usuario_id = $1::int AND m.estado = 'aceptado')
             THEN p.equipo_rival_id
         END AS mi_equipo_id,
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
         (SELECT yo.estado
          FROM participantes_partido yo
          WHERE yo.partido_id = p.id AND yo.usuario_id = $1::int) AS mi_estado
  FROM partidos p
  JOIN usuarios u        ON u.id  = p.creador_id
  LEFT JOIN reservas r   ON r.id  = p.reserva_id
  LEFT JOIN canchas c    ON c.id  = COALESCE(r.cancha_id, p.cancha_tentativa_id)
  LEFT JOIN complejos co ON co.id = c.complejo_id
  LEFT JOIN equipos el   ON el.id = p.equipo_local_id
  LEFT JOIN equipos er   ON er.id = p.equipo_rival_id
`;

function filaAPartido(fila: any, haySesion: boolean): Partido {
  const entreEquipos = fila.modo === "equipo_vs_equipo";
  return {
    id: fila.id,
    modo: fila.modo,
    equipoLocal:
      entreEquipos && fila.local_id !== null
        ? { id: fila.local_id, nombre: fila.local_nombre, anotados: fila.anotados_local }
        : null,
    equipoRival:
      entreEquipos && fila.rival_id !== null
        ? { id: fila.rival_id, nombre: fila.rival_nombre, anotados: fila.anotados_rival }
        : null,
    cupoPorEquipo: entreEquipos ? fila.cupo_maximo / 2 : null,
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
    yo: haySesion
      ? {
          esCreador: fila.es_creador === true,
          anotado: fila.mi_estado === "confirmado",
          invitado: fila.mi_estado === "invitado",
          esCapitanRival: entreEquipos && fila.es_capitan_rival === true,
          equipoId: entreEquipos ? fila.mi_equipo_id : null,
        }
      : null,
  };
}

// Listado PÚBLICO: partidos públicos, abiertos y que todavía no empezaron.
// Un partido completo, cancelado o empezado no aparece.
// Siempre de UN modo: los de jugadores sueltos, o los que juegan entre
// equipos (los "busco rival", tengan o no rival todavía).
export async function listarPartidosPublicos(filtros: FiltrosPartidos): Promise<Partido[]> {
  const resultado = await db.query(
    `${SELECT_PARTIDOS}
     WHERE p.visibilidad = 'publico'
       AND p.estado = 'abierto'
       AND p.fecha_hora > LOCALTIMESTAMP
       AND p.modo = $4
       AND ($2::text IS NULL OR p.deporte = $2)
       AND ($3::date IS NULL OR p.fecha_hora::date = $3::date)
     ORDER BY p.fecha_hora, p.id`,
    [null, filtros.deporte ?? null, filtros.fecha ?? null, filtros.modo],
  );
  return resultado.rows.map((fila) => filaAPartido(fila, false));
}

// Partidos donde el usuario es el creador o está anotado, próximos y pasados.
// Incluye los CANCELADOS, para que quien participaba entienda qué pasó: al
// cancelar un partido sus participantes quedan registrados, y por eso siguen
// apareciendo acá. Quien se había bajado antes ya no lo ve.
// Las invitaciones sin responder NO van acá: van en "mis invitaciones".
// También van los partidos entre equipos en los que juega uno de MIS equipos,
// aunque todavía no me haya anotado: así cada jugador encuentra el partido.
export async function listarPartidosDeUsuario(usuarioId: number): Promise<Partido[]> {
  const resultado = await db.query(
    `${SELECT_PARTIDOS}
     WHERE p.creador_id = $1
        OR EXISTS (SELECT 1
                   FROM participantes_partido m
                   WHERE m.partido_id = p.id AND m.usuario_id = $1 AND m.estado = 'confirmado')
        OR (p.modo = 'equipo_vs_equipo'
            AND EXISTS (SELECT 1
                        FROM miembros_equipo me
                        WHERE me.usuario_id = $1
                          AND me.estado = 'aceptado'
                          AND (me.equipo_id = p.equipo_local_id OR me.equipo_id = p.equipo_rival_id)))
     ORDER BY p.fecha_hora, p.id`,
    [usuarioId],
  );
  return resultado.rows.map((fila) => filaAPartido(fila, true));
}

// Invitaciones que el usuario todavía no respondió, de partidos que no
// empezaron ni se cancelaron. Un partido que se completó mientras tanto sigue
// apareciendo (se ve "Completo"), para que entienda por qué ya no puede entrar.
export async function listarInvitacionesDeUsuario(usuarioId: number): Promise<Partido[]> {
  const resultado = await db.query(
    `${SELECT_PARTIDOS}
     WHERE p.estado <> 'cancelado'
       AND p.fecha_hora > LOCALTIMESTAMP
       AND EXISTS (SELECT 1
                   FROM participantes_partido m
                   WHERE m.partido_id = p.id AND m.usuario_id = $1 AND m.estado = 'invitado')
     ORDER BY p.fecha_hora, p.id`,
    [usuarioId],
  );
  return resultado.rows.map((fila) => filaAPartido(fila, true));
}

// Un partido con sus participantes. "usuarioId" es quien pregunta (o null).
// Devuelve null si no existe, o si es PRIVADO y quien pregunta no es el
// creador, ni un participante, ni un invitado: para los demás (incluido quien
// rechazó la invitación o fue sacado) es como si no existiera.
export async function buscarPartido(id: number, usuarioId: number | null): Promise<PartidoConParticipantes | null> {
  const resultado = await db.query(`${SELECT_PARTIDOS} WHERE p.id = $2`, [usuarioId, id]);
  const fila = resultado.rows[0];
  if (!fila) return null;

  const partido = filaAPartido(fila, usuarioId !== null);
  const puedeVerlo =
    partido.visibilidad === "publico" || partido.yo?.esCreador || partido.yo?.anotado || partido.yo?.invitado;
  if (!puedeVerlo) return null;

  // Solo id y nombre: nunca el email ni el teléfono.
  const filas = await db.query(
    `SELECT u.id, u.nombre, pp.estado, pp.equipo_id
     FROM participantes_partido pp
     JOIN usuarios u ON u.id = pp.usuario_id
     WHERE pp.partido_id = $1 AND pp.estado IN ('confirmado', 'invitado')
     ORDER BY pp.creado_en, u.id`,
    [id],
  );
  const confirmados = filas.rows.filter((f) => f.estado === "confirmado");
  const pendientes = filas.rows.filter((f) => f.estado === "invitado");

  // Partido entre equipos: cada jugador con su equipo, y mis desafíos pendientes.
  if (partido.modo === "equipo_vs_equipo") {
    const desafios =
      usuarioId === null
        ? { rows: [] }
        : await db.query(
            `SELECT d.id, e.id AS equipo_id, e.nombre AS equipo_nombre
             FROM desafios d
             JOIN equipos e ON e.id = d.equipo_id
             WHERE d.partido_id = $1 AND d.estado = 'pendiente' AND e.creador_id = $2
             ORDER BY d.id`,
            [id, usuarioId],
          );
    return {
      ...partido,
      participantes: confirmados.map((f) => ({ nombre: f.nombre, equipoId: f.equipo_id })),
      misDesafios: desafios.rows.map((d) => ({ id: d.id, equipo: { id: d.equipo_id, nombre: d.equipo_nombre } })),
    };
  }

  // El creador ve además los ids y a los invitados que no respondieron.
  if (partido.yo?.esCreador) {
    return {
      ...partido,
      participantes: confirmados.map((f) => ({ nombre: f.nombre, usuarioId: f.id })),
      invitados: pendientes.map((f) => ({ usuarioId: f.id, nombre: f.nombre, estado: "invitado" as const })),
    };
  }
  return { ...partido, participantes: confirmados.map((f) => ({ nombre: f.nombre })) };
}

// Busca usuarios por nombre para invitarlos. Devuelve SOLO id y nombre, a lo
// sumo "limite" resultados, y nunca a quien busca.
export async function buscarUsuarios(
  texto: string,
  quienBusca: number,
  limite: number,
): Promise<{ id: number; nombre: string }[]> {
  // % y _ son comodines de LIKE: se "escapan" para que se busquen como letras
  // comunes. Si no, buscar "%%%" devolvería a todos los usuarios.
  const literal = texto.replace(/[\\%_]/g, "\\$&");
  const resultado = await db.query(
    `SELECT id, nombre
     FROM usuarios
     WHERE nombre ILIKE '%' || $1 || '%' AND id <> $2
     ORDER BY nombre, id
     LIMIT $3`,
    [literal, quienBusca, limite],
  );
  return resultado.rows;
}

// El código de invitación de un partido. Solo para su creador: para cualquier
// otro devuelve null, igual que si el partido no existiera.
// En un partido entre equipos el código no se usa: devuelve "de-equipos".
export async function buscarCodigo(id: number, usuarioId: number): Promise<string | null | "de-equipos"> {
  const resultado = await db.query(
    "SELECT codigo_invitacion, modo FROM partidos WHERE id = $1 AND creador_id = $2",
    [id, usuarioId],
  );
  const fila = resultado.rows[0];
  if (!fila) return null;
  return fila.modo === "equipo_vs_equipo" ? "de-equipos" : fila.codigo_invitacion;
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
// confirmado de más, entre por donde entre: anotándose, aceptando una
// invitación o con el código. Es la última defensa: el control de acá abajo
// existe para poder responder un mensaje claro antes de llegar a ese error.

// Ejecuta "tarea" dentro de una transacción, con una conexión propia.
// (La usa también el módulo de equipos.)
export async function enTransaccion<T>(tarea: (conexion: PoolClient) => Promise<T>): Promise<T> {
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

type EstadoDeParticipante = "confirmado" | "invitado" | "rechazado";

interface PartidoBloqueado {
  creadorId: number;
  modo: "jugadores_sueltos" | "equipo_vs_equipo";
  // Solo en partidos entre equipos. El rival es null mientras se busca.
  equipoLocalId: number | null;
  equipoRivalId: number | null;
  visibilidad: "publico" | "privado";
  estado: string;
  deporte: string;
  empezado: boolean;
  cupoMaximo: number;
  // Confirmados (ocupan lugar) e invitados sin responder (no ocupan).
  anotados: number;
  invitados: number;
  canchaTentativaId: number | null;
  reservaId: number | null;
  // Estado en el partido del usuario que hace el pedido, o null si no tiene.
  // "rechazado" es tanto quien rechazó una invitación como quien fue sacado.
  miEstado: EstadoDeParticipante | null;
}

// Lee el partido y lo deja bloqueado hasta que termine la transacción.
async function bloquearPartido(conexion: PoolClient, id: number, usuarioId: number): Promise<PartidoBloqueado | null> {
  const resultado = await conexion.query(
    `SELECT creador_id, visibilidad, estado, deporte, cupo_maximo, cancha_tentativa_id, reserva_id,
            modo, equipo_local_id, equipo_rival_id,
            fecha_hora <= LOCALTIMESTAMP AS empezado
     FROM partidos
     WHERE id = $1
     FOR UPDATE`,
    [id],
  );
  const fila = resultado.rows[0];
  if (!fila) return null;

  // Con el partido ya bloqueado, estos conteos no pueden cambiar por otro pedido.
  const participantes = await conexion.query(
    `SELECT count(*) FILTER (WHERE estado = 'confirmado')::int AS anotados,
            count(*) FILTER (WHERE estado = 'invitado')::int   AS invitados,
            max(estado) FILTER (WHERE usuario_id = $2)         AS mi_estado
     FROM participantes_partido
     WHERE partido_id = $1`,
    [id, usuarioId],
  );
  return {
    creadorId: fila.creador_id,
    modo: fila.modo,
    equipoLocalId: fila.equipo_local_id,
    equipoRivalId: fila.equipo_rival_id,
    visibilidad: fila.visibilidad,
    estado: fila.estado,
    deporte: fila.deporte,
    empezado: fila.empezado,
    cupoMaximo: fila.cupo_maximo,
    anotados: participantes.rows[0].anotados,
    invitados: participantes.rows[0].invitados,
    canchaTentativaId: fila.cancha_tentativa_id,
    reservaId: fila.reserva_id,
    miEstado: participantes.rows[0].mi_estado,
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

// Deja al usuario como participante confirmado, tenga o no una fila de antes
// (por ejemplo si estaba invitado). El trigger de la base revisa el cupo.
// "equipoId" es el equipo con el que juega, en un partido entre equipos; en
// uno de jugadores sueltos es null.
async function confirmar(
  conexion: PoolClient,
  id: number,
  usuarioId: number,
  equipoId: number | null = null,
): Promise<void> {
  await conexion.query(
    `INSERT INTO participantes_partido (partido_id, usuario_id, estado, equipo_id)
     VALUES ($1, $2, 'confirmado', $3)
     ON CONFLICT (partido_id, usuario_id) DO UPDATE SET estado = 'confirmado', equipo_id = $3`,
    [id, usuarioId, equipoId],
  );
  await ajustarEstado(conexion, id);
}

// Códigos con los que el trigger de cupo rechaza a un participante.
// P0001 es el de un RAISE EXCEPTION común: el partido ya está lleno.
const ERROR_DE_TRIGGER = "P0001";
// Estos dos los define el trigger para los partidos entre equipos: el equipo
// ya completó su mitad, o el jugador no entra por uno de los dos equipos.
const EQUIPO_COMPLETO_EN_TRIGGER = "ST002";
const EQUIPO_INVALIDO_EN_TRIGGER = "ST003";
// Código de PostgreSQL para "se violó una restricción UNIQUE".
const VIOLACION_UNIQUE = "23505";

function codigoDeError(err: unknown): string | undefined {
  return (err as { code?: string }).code;
}

// Código de invitación: 10 caracteres hexadecimales (5 bytes al azar).
// randomBytes usa el generador seguro del sistema operativo: sus valores no
// se pueden predecir, a diferencia de Math.random.
function generarCodigo(): string {
  return randomBytes(5).toString("hex");
}

// El código tiene que ser único y lo exige la base. Que dos salgan iguales es
// casi imposible (hay más de un billón de combinaciones); si pasara, se
// intenta de nuevo con otro.
const INTENTOS_DE_CODIGO = 5;

// Dice si un equipo ya tiene OTRO partido (como local o como rival) a la
// misma fecha y hora que el partido dado. Un equipo no puede jugar dos
// partidos a la vez. Los cancelados no cuentan.
// "fechaHora" es texto sin zona; "partidoId" es el partido a no contar (o 0).
async function equipoOcupado(
  conexion: PoolClient,
  equipoId: number,
  fechaHora: string,
  partidoId: number,
): Promise<boolean> {
  const resultado = await conexion.query(
    `SELECT EXISTS (
       SELECT 1
       FROM partidos p
       WHERE p.id <> $3
         AND p.estado <> 'cancelado'
         AND p.fecha_hora = $2::timestamp
         AND (p.equipo_local_id = $1 OR p.equipo_rival_id = $1)
     ) AS ocupado`,
    [equipoId, fechaHora, partidoId],
  );
  return resultado.rows[0].ocupado;
}

interface PartidoNuevo {
  creadorId: number;
  modo: "jugadores_sueltos" | "equipo_vs_equipo";
  // Solo para "equipo_vs_equipo": el equipo que publica "busco rival".
  equipoLocalId: number | null;
  deporte: string;
  visibilidad: string;
  fechaHora: string;
  cupoMaximo: number;
  nivel: string | null;
  canchaId: number | null;
}

export type ResultadoCrear = { id: number } | "pasada" | "tope" | "equipo-ocupado";

// Crea el partido. En uno de jugadores sueltos anota al creador como primer
// participante; en uno entre equipos no anota a nadie (el capitán se anota
// después, como cualquier jugador de su equipo).
// Devuelve { id }, o por qué no se pudo: "pasada" (la fecha no es futura),
// "tope" (ya tiene el máximo de partidos creados por jugarse) o
// "equipo-ocupado" (el equipo ya tiene otro partido a esa hora).
export async function crearPartido(nuevo: PartidoNuevo, tope: number): Promise<ResultadoCrear> {
  for (let intento = 1; ; intento++) {
    try {
      return await crearPartidoConCodigo(nuevo, tope, generarCodigo());
    } catch (err) {
      // Lo único UNIQUE que puede chocar al crear es el código de invitación.
      if (codigoDeError(err) !== VIOLACION_UNIQUE || intento >= INTENTOS_DE_CODIGO) throw err;
    }
  }
}

function crearPartidoConCodigo(nuevo: PartidoNuevo, tope: number, codigo: string): Promise<ResultadoCrear> {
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
    if (nuevo.equipoLocalId !== null && (await equipoOcupado(conexion, nuevo.equipoLocalId, nuevo.fechaHora, 0))) {
      return "equipo-ocupado";
    }

    const partido = await conexion.query(
      `INSERT INTO partidos
         (creador_id, deporte, visibilidad, fecha_hora, cupo_maximo, nivel, cancha_tentativa_id, codigo_invitacion,
          modo, equipo_local_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        nuevo.creadorId,
        nuevo.deporte,
        nuevo.visibilidad,
        nuevo.fechaHora,
        nuevo.cupoMaximo,
        nuevo.nivel,
        nuevo.canchaId,
        codigo,
        nuevo.modo,
        nuevo.equipoLocalId,
      ],
    );
    const id: number = partido.rows[0].id;

    if (nuevo.modo === "jugadores_sueltos") {
      // El creador juega: queda confirmado y ocupa un lugar del cupo.
      await conexion.query("INSERT INTO participantes_partido (partido_id, usuario_id) VALUES ($1, $2)", [
        id,
        nuevo.creadorId,
      ]);
    }
    return { id };
  });
}

// Lo que puede salir mal en las acciones sobre un partido. La ruta traduce
// cada motivo a un código HTTP y un mensaje.
export type Motivo =
  | "no-encontrado"
  | "ya-anotado"
  | "no-anotado"
  | "no-admitido"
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
  | "reserva-en-otro-partido"
  | "invitar-a-si-mismo"
  | "usuario-no-encontrado"
  | "ya-invitado"
  | "invitado-ya-anotado"
  | "tope-de-invitaciones"
  | "sin-invitacion"
  | "sacar-a-si-mismo"
  | "participante-no-encontrado"
  | "codigo-invalido"
  // --- Partidos entre equipos ---
  | "de-equipos"
  | "no-es-de-equipos"
  | "no-es-del-equipo"
  | "equipo-completo"
  | "equipo-no-encontrado"
  | "equipo-de-otro-deporte"
  | "desafiar-al-propio-equipo"
  | "ya-tiene-rival"
  | "ya-desafiado"
  | "tope-de-desafios"
  | "equipo-ocupado"
  | "desafio-no-encontrado"
  | "desafio-no-pendiente";

// Un partido privado lo ven su creador, sus participantes y sus invitados.
// Para los demás (incluido un "rechazado") se trata como si no existiera.
function loPuedeVer(partido: PartidoBloqueado, usuarioId: number): boolean {
  return (
    partido.visibilidad === "publico" ||
    partido.creadorId === usuarioId ||
    partido.miEstado === "confirmado" ||
    partido.miEstado === "invitado"
  );
}

// Por qué el partido no admite gente nueva en este momento, o null si admite.
function motivoParaNoEntrar(partido: PartidoBloqueado): Motivo | null {
  if (partido.estado === "cancelado") return "cancelado";
  if (partido.empezado) return "empezado";
  if (partido.anotados >= partido.cupoMaximo) return "completo";
  return null;
}

// Anota al usuario como participante confirmado (botón "Anotarme").
// Si estaba invitado, anotarse equivale a aceptar la invitación.
export async function anotarse(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  try {
    return await enTransaccion(async (conexion) => {
      const partido = await bloquearPartido(conexion, id, usuarioId);
      if (!partido || !loPuedeVer(partido, usuarioId)) return "no-encontrado";
      if (partido.miEstado === "confirmado") return "ya-anotado";
      // Quien fue sacado (o rechazó la invitación) no vuelve por su cuenta:
      // el creador lo tiene que invitar de nuevo.
      if (partido.miEstado === "rechazado") return "no-admitido";

      // Partido entre equipos: se entra con uno de los dos equipos, y cada
      // equipo tiene su mitad del cupo.
      if (partido.modo === "equipo_vs_equipo") {
        if (partido.estado === "cancelado") return "cancelado";
        if (partido.empezado) return "empezado";

        const equipoId = await miEquipoEnElPartido(conexion, partido, usuarioId);
        if (equipoId === null) return "no-es-del-equipo";

        const delEquipo = await conexion.query(
          `SELECT count(*)::int AS cantidad
           FROM participantes_partido
           WHERE partido_id = $1 AND estado = 'confirmado' AND equipo_id = $2`,
          [id, equipoId],
        );
        if (delEquipo.rows[0].cantidad >= partido.cupoMaximo / 2) return "equipo-completo";

        await confirmar(conexion, id, usuarioId, equipoId);
        return "ok";
      }

      const motivo = motivoParaNoEntrar(partido);
      if (motivo) return motivo;

      await confirmar(conexion, id, usuarioId);
      return "ok";
    });
  } catch (err) {
    // Última defensa: el trigger de la base rechazó al participante de más.
    if (codigoDeError(err) === ERROR_DE_TRIGGER) return "completo";
    if (codigoDeError(err) === EQUIPO_COMPLETO_EN_TRIGGER) return "equipo-completo";
    if (codigoDeError(err) === EQUIPO_INVALIDO_EN_TRIGGER) return "no-es-del-equipo";
    throw err;
  }
}

// En un partido entre equipos: el equipo (local o rival) del que el usuario
// es miembro aceptado, o null si no es de ninguno. Si es de los dos, juega
// para el local. Mientras no hay rival, solo puede ser el local.
async function miEquipoEnElPartido(
  conexion: PoolClient,
  partido: PartidoBloqueado,
  usuarioId: number,
): Promise<number | null> {
  const resultado = await conexion.query(
    `SELECT equipo_id
     FROM miembros_equipo
     WHERE usuario_id = $1 AND estado = 'aceptado' AND equipo_id IN ($2, $3)
     ORDER BY (equipo_id = $2) DESC
     LIMIT 1`,
    [usuarioId, partido.equipoLocalId, partido.equipoRivalId],
  );
  return resultado.rows[0]?.equipo_id ?? null;
}

// Baja al usuario del partido: se borra su fila y se libera el lugar.
// Como no queda fila, más adelante puede volver a anotarse o entrar con el código.
export function bajarse(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, id, usuarioId);
    if (!partido || !loPuedeVer(partido, usuarioId)) return "no-encontrado";
    // El creador no se baja: si no va a jugar, cancela el partido.
    if (partido.creadorId === usuarioId) return "es-creador";
    if (partido.miEstado !== "confirmado") return "no-anotado";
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
    // Si era un "busco rival", los desafíos que esperaban respuesta se rechazan.
    await conexion.query("UPDATE desafios SET estado = 'rechazado' WHERE partido_id = $1 AND estado = 'pendiente'", [
      id,
    ]);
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
                r.inicio = (SELECT fecha_hora FROM partidos WHERE id = $3) AS mismo_horario,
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
    if (codigoDeError(err) === VIOLACION_UNIQUE) return "reserva-en-otro-partido";
    throw err;
  }
}

// ---------------------------------------------------------------------
// INVITACIONES
// ---------------------------------------------------------------------
// Un invitado tiene una fila en participantes_partido con estado "invitado".
// No ocupa lugar: el cupo cuenta solo a los "confirmado".

// El creador invita a un usuario registrado. "tope" es el máximo de
// invitaciones sin responder que puede tener el partido a la vez.
export function invitar(id: number, creadorId: number, invitadoId: number, tope: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    // Se pide el estado del INVITADO (no el del creador) dentro del partido.
    const partido = await bloquearPartido(conexion, id, invitadoId);
    // Solo el creador invita. Para cualquier otro, igual que cancelar o
    // vincular: "no-encontrado".
    if (!partido || partido.creadorId !== creadorId) return "no-encontrado";
    // A un partido entre equipos se entra con el equipo, no por invitación.
    if (partido.modo === "equipo_vs_equipo") return "de-equipos";
    if (invitadoId === creadorId) return "invitar-a-si-mismo";
    const motivo = motivoParaNoEntrar(partido);
    if (motivo) return motivo;

    const usuario = await conexion.query("SELECT 1 FROM usuarios WHERE id = $1", [invitadoId]);
    if (usuario.rowCount === 0) return "usuario-no-encontrado";

    if (partido.miEstado === "confirmado") return "invitado-ya-anotado";
    if (partido.miEstado === "invitado") return "ya-invitado";
    if (partido.invitados >= tope) return "tope-de-invitaciones";

    // Sin fila se crea; si estaba "rechazado" (rechazó antes o fue sacado),
    // vuelve a "invitado": así es como el creador lo deja volver.
    await conexion.query(
      `INSERT INTO participantes_partido (partido_id, usuario_id, estado)
       VALUES ($1, $2, 'invitado')
       ON CONFLICT (partido_id, usuario_id) DO UPDATE SET estado = 'invitado'`,
      [id, invitadoId],
    );
    return "ok";
  });
}

// El invitado acepta: pasa a confirmado, si todavía hay lugar.
export async function aceptarInvitacion(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  try {
    return await enTransaccion(async (conexion) => {
      const partido = await bloquearPartido(conexion, id, usuarioId);
      if (!partido || !loPuedeVer(partido, usuarioId)) return "no-encontrado";
      if (partido.miEstado === "confirmado") return "ya-anotado";
      if (partido.miEstado !== "invitado") return "sin-invitacion";
      const motivo = motivoParaNoEntrar(partido);
      if (motivo) return motivo;

      await confirmar(conexion, id, usuarioId);
      return "ok";
    });
  } catch (err) {
    if (codigoDeError(err) === ERROR_DE_TRIGGER) return "completo";
    throw err;
  }
}

// El invitado rechaza: queda "rechazado". Si el partido es privado, deja de verlo.
export function rechazarInvitacion(id: number, usuarioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, id, usuarioId);
    if (!partido || !loPuedeVer(partido, usuarioId)) return "no-encontrado";
    if (partido.miEstado !== "invitado") return "sin-invitacion";

    await conexion.query(
      "UPDATE participantes_partido SET estado = 'rechazado' WHERE partido_id = $1 AND usuario_id = $2",
      [id, usuarioId],
    );
    return "ok";
  });
}

// El creador saca a un participante confirmado. Queda "rechazado": no puede
// volver anotándose ni con el código, solo si el creador lo invita de nuevo.
export function sacarParticipante(id: number, creadorId: number, participanteId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    // Se pide el estado del PARTICIPANTE a sacar.
    const partido = await bloquearPartido(conexion, id, participanteId);
    if (!partido || partido.creadorId !== creadorId) return "no-encontrado";
    // En un partido entre equipos, quién juega lo decide cada equipo.
    if (partido.modo === "equipo_vs_equipo") return "de-equipos";
    if (participanteId === creadorId) return "sacar-a-si-mismo";
    if (partido.miEstado !== "confirmado") return "participante-no-encontrado";
    if (partido.estado === "cancelado") return "cancelado";
    if (partido.empezado) return "empezado";

    await conexion.query(
      "UPDATE participantes_partido SET estado = 'rechazado' WHERE partido_id = $1 AND usuario_id = $2",
      [id, participanteId],
    );
    // Si estaba completo, vuelve a abierto.
    await ajustarEstado(conexion, id);
    return "ok";
  });
}

// Entra a un partido con su código de invitación, como confirmado.
// Devuelve { id } del partido, o por qué no se pudo. "codigo-invalido" cubre
// todo lo que no hay que revelar: que el código no existe, o que existe pero
// esta persona fue sacada del partido (o rechazó la invitación).
export async function entrarConCodigo(codigo: string, usuarioId: number): Promise<{ id: number } | Motivo> {
  try {
    return await enTransaccion(async (conexion) => {
      // Buscar por el código y bloquear en el mismo paso: si el creador lo
      // regenera justo ahora, este pedido espera y ya no lo encuentra.
      const encontrado = await conexion.query("SELECT id FROM partidos WHERE codigo_invitacion = $1 FOR UPDATE", [
        codigo,
      ]);
      const id: number | undefined = encontrado.rows[0]?.id;
      if (id === undefined) return "codigo-invalido";

      const partido = await bloquearPartido(conexion, id, usuarioId);
      if (!partido || partido.miEstado === "rechazado") return "codigo-invalido";
      // A un partido entre equipos no se entra con código.
      if (partido.modo === "equipo_vs_equipo") return "de-equipos";
      // Ya está adentro: no es un error, se lo lleva al partido.
      if (partido.miEstado === "confirmado") return { id };
      const motivo = motivoParaNoEntrar(partido);
      if (motivo) return motivo;

      // Con el código no hace falta que el partido sea público ni estar invitado.
      await confirmar(conexion, id, usuarioId);
      return { id };
    });
  } catch (err) {
    if (codigoDeError(err) === ERROR_DE_TRIGGER) return "completo";
    throw err;
  }
}

// Cambia el código del partido por uno nuevo: el anterior deja de servir.
// Solo el creador; para cualquier otro devuelve null.
// En un partido entre equipos el código no se usa: devuelve "de-equipos".
export async function regenerarCodigo(id: number, usuarioId: number): Promise<string | null | "de-equipos"> {
  if ((await buscarCodigo(id, usuarioId)) === "de-equipos") return "de-equipos";

  for (let intento = 1; ; intento++) {
    try {
      const resultado = await db.query(
        "UPDATE partidos SET codigo_invitacion = $3 WHERE id = $1 AND creador_id = $2 RETURNING codigo_invitacion",
        [id, usuarioId, generarCodigo()],
      );
      return resultado.rows[0]?.codigo_invitacion ?? null;
    } catch (err) {
      // El código nuevo ya lo tenía otro partido: se prueba con otro.
      if (codigoDeError(err) !== VIOLACION_UNIQUE || intento >= INTENTOS_DE_CODIGO) throw err;
    }
  }
}

// ---------------------------------------------------------------------
// PARTIDOS ENTRE EQUIPOS: DESAFÍOS
// ---------------------------------------------------------------------
// Un equipo publica "busco rival" (un partido con modo equipo_vs_equipo y sin
// rival). Otros capitanes lo DESAFÍAN con su equipo. El capitán local acepta
// un desafío: ese equipo pasa a ser el rival y los demás quedan rechazados.
//
// Que un partido tenga un solo desafío aceptado lo garantiza además la base,
// con un índice único (desafios_un_aceptado_por_partido).

// El capitán de un equipo desafía a un partido que busca rival.
// Devuelve { id } del desafío, o por qué no se pudo.
export function desafiar(
  partidoId: number,
  usuarioId: number,
  equipoId: number,
  tope: number,
): Promise<{ id: number } | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, partidoId, usuarioId);
    if (!partido) return "no-encontrado";
    if (partido.modo !== "equipo_vs_equipo") return "no-es-de-equipos";

    // El equipo tiene que ser uno del que soy capitán. Si no, "no existe".
    const equipo = await conexion.query("SELECT deporte FROM equipos WHERE id = $1 AND creador_id = $2", [
      equipoId,
      usuarioId,
    ]);
    if (equipo.rowCount === 0) return "equipo-no-encontrado";
    if (equipoId === partido.equipoLocalId) return "desafiar-al-propio-equipo";
    if (equipo.rows[0].deporte !== partido.deporte) return "equipo-de-otro-deporte";

    if (partido.estado === "cancelado") return "cancelado";
    if (partido.empezado) return "empezado";
    if (partido.equipoRivalId !== null) return "ya-tiene-rival";

    const anteriores = await conexion.query(
      `SELECT count(*) FILTER (WHERE estado = 'pendiente')::int AS pendientes,
              max(estado) FILTER (WHERE equipo_id = $2)        AS el_mio
       FROM desafios
       WHERE partido_id = $1`,
      [partidoId, equipoId],
    );
    // Ya hay uno de este equipo esperando respuesta.
    if (anteriores.rows[0].el_mio === "pendiente" || anteriores.rows[0].el_mio === "aceptado") return "ya-desafiado";
    if (anteriores.rows[0].pendientes >= tope) return "tope-de-desafios";

    const fecha = await conexion.query("SELECT fecha_hora FROM partidos WHERE id = $1", [partidoId]);
    if (await equipoOcupado(conexion, equipoId, fecha.rows[0].fecha_hora, partidoId)) return "equipo-ocupado";

    // Si el equipo había desafiado antes y lo retiró (o se lo rechazaron),
    // se reutiliza esa fila: hay a lo sumo una por equipo y por partido.
    const desafio = await conexion.query(
      `INSERT INTO desafios (partido_id, equipo_id)
       VALUES ($1, $2)
       ON CONFLICT (partido_id, equipo_id) DO UPDATE SET estado = 'pendiente', creado_en = now()
       RETURNING id`,
      [partidoId, equipoId],
    );
    return { id: desafio.rows[0].id };
  });
}

// Desafíos de un partido. Solo para el capitán del equipo local: para
// cualquier otro devuelve null, igual que si el partido no existiera.
export async function listarDesafios(partidoId: number, usuarioId: number): Promise<Desafio[] | null> {
  const partido = await db.query(
    "SELECT 1 FROM partidos WHERE id = $1 AND creador_id = $2 AND modo = 'equipo_vs_equipo'",
    [partidoId, usuarioId],
  );
  if (partido.rowCount === 0) return null;

  // Primero los pendientes, que son los que esperan una respuesta.
  const resultado = await db.query(
    `SELECT d.id,
            d.estado,
            e.id     AS equipo_id,
            e.nombre AS equipo_nombre,
            u.nombre AS capitan_nombre,
            (SELECT count(*)::int
             FROM miembros_equipo m
             WHERE m.equipo_id = e.id AND m.estado = 'aceptado') AS cantidad_miembros
     FROM desafios d
     JOIN equipos e  ON e.id = d.equipo_id
     JOIN usuarios u ON u.id = e.creador_id
     WHERE d.partido_id = $1
     ORDER BY (d.estado = 'pendiente') DESC, d.creado_en, d.id`,
    [partidoId],
  );
  return resultado.rows.map((fila) => ({
    id: fila.id,
    estado: fila.estado,
    equipo: { id: fila.equipo_id, nombre: fila.equipo_nombre, cantidadMiembros: fila.cantidad_miembros },
    capitan: { nombre: fila.capitan_nombre },
  }));
}

// El capitán local acepta un desafío: ese equipo queda como rival y los demás
// desafíos pendientes pasan a rechazados.
export async function aceptarDesafio(partidoId: number, usuarioId: number, desafioId: number): Promise<"ok" | Motivo> {
  try {
    return await enTransaccion(async (conexion) => {
      const partido = await bloquearPartido(conexion, partidoId, usuarioId);
      // Solo el capitán local (quien publicó el partido).
      if (!partido || partido.creadorId !== usuarioId || partido.modo !== "equipo_vs_equipo") return "no-encontrado";

      const resultado = await conexion.query(
        "SELECT equipo_id, estado FROM desafios WHERE id = $1 AND partido_id = $2 FOR UPDATE",
        [desafioId, partidoId],
      );
      const desafio = resultado.rows[0];
      if (!desafio) return "desafio-no-encontrado";

      if (partido.estado === "cancelado") return "cancelado";
      if (partido.empezado) return "empezado";
      // Con el partido bloqueado, la segunda de dos aceptaciones simultáneas
      // llega acá cuando la primera ya puso al rival.
      if (partido.equipoRivalId !== null) return "ya-tiene-rival";
      if (desafio.estado !== "pendiente") return "desafio-no-pendiente";

      // Entre que desafió y ahora, ese equipo pudo haber arreglado otro partido.
      const fecha = await conexion.query("SELECT fecha_hora FROM partidos WHERE id = $1", [partidoId]);
      if (await equipoOcupado(conexion, desafio.equipo_id, fecha.rows[0].fecha_hora, partidoId)) {
        return "equipo-ocupado";
      }

      await conexion.query("UPDATE desafios SET estado = 'aceptado' WHERE id = $1", [desafioId]);
      await conexion.query(
        "UPDATE desafios SET estado = 'rechazado' WHERE partido_id = $1 AND estado = 'pendiente'",
        [partidoId],
      );
      await conexion.query("UPDATE partidos SET equipo_rival_id = $2 WHERE id = $1", [partidoId, desafio.equipo_id]);
      return "ok";
    });
  } catch (err) {
    // Última defensa: el índice único de la base no deja que un partido
    // tenga dos desafíos aceptados.
    if (codigoDeError(err) === VIOLACION_UNIQUE) return "ya-tiene-rival";
    throw err;
  }
}

// El capitán local rechaza un desafío pendiente.
export function rechazarDesafio(partidoId: number, usuarioId: number, desafioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, partidoId, usuarioId);
    if (!partido || partido.creadorId !== usuarioId || partido.modo !== "equipo_vs_equipo") return "no-encontrado";

    const resultado = await conexion.query(
      "SELECT estado FROM desafios WHERE id = $1 AND partido_id = $2 FOR UPDATE",
      [desafioId, partidoId],
    );
    const desafio = resultado.rows[0];
    if (!desafio) return "desafio-no-encontrado";
    if (desafio.estado !== "pendiente") return "desafio-no-pendiente";

    await conexion.query("UPDATE desafios SET estado = 'rechazado' WHERE id = $1", [desafioId]);
    return "ok";
  });
}

// El capitán que desafió retira su desafío, mientras siga pendiente.
// Para cualquier otro, el desafío "no existe".
export function retirarDesafio(partidoId: number, usuarioId: number, desafioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, partidoId, usuarioId);
    if (!partido) return "no-encontrado";

    const resultado = await conexion.query(
      `SELECT d.estado
       FROM desafios d
       JOIN equipos e ON e.id = d.equipo_id
       WHERE d.id = $1 AND d.partido_id = $2 AND e.creador_id = $3
       FOR UPDATE OF d`,
      [desafioId, partidoId, usuarioId],
    );
    const desafio = resultado.rows[0];
    if (!desafio) return "desafio-no-encontrado";
    // Uno ya aceptado no se retira por acá: es "retirar a mi equipo".
    if (desafio.estado !== "pendiente") return "desafio-no-pendiente";

    await conexion.query("UPDATE desafios SET estado = 'retirado' WHERE id = $1", [desafioId]);
    return "ok";
  });
}

// El capitán del equipo RIVAL retira a su equipo de un partido ya arreglado.
// El partido vuelve a "buscando rival" y los jugadores del rival que estaban
// anotados se sacan. Los del equipo local quedan como estaban.
export function retirarRival(partidoId: number, usuarioId: number): Promise<"ok" | Motivo> {
  return enTransaccion(async (conexion) => {
    const partido = await bloquearPartido(conexion, partidoId, usuarioId);
    if (!partido || partido.modo !== "equipo_vs_equipo" || partido.equipoRivalId === null) return "no-encontrado";

    // Solo el capitán del rival. Para cualquier otro, "no existe".
    const rival = await conexion.query("SELECT 1 FROM equipos WHERE id = $1 AND creador_id = $2", [
      partido.equipoRivalId,
      usuarioId,
    ]);
    if (rival.rowCount === 0) return "no-encontrado";
    if (partido.estado === "cancelado") return "cancelado";
    if (partido.empezado) return "empezado";

    await conexion.query("DELETE FROM participantes_partido WHERE partido_id = $1 AND equipo_id = $2", [
      partidoId,
      partido.equipoRivalId,
    ]);
    await conexion.query(
      "UPDATE desafios SET estado = 'retirado' WHERE partido_id = $1 AND equipo_id = $2 AND estado = 'aceptado'",
      [partidoId, partido.equipoRivalId],
    );
    await conexion.query("UPDATE partidos SET equipo_rival_id = NULL WHERE id = $1", [partidoId]);
    // Si estaba completo, vuelve a abierto.
    await ajustarEstado(conexion, partidoId);
    return "ok";
  });
}

// Cuando alguien deja un equipo (se va o lo sacan), se lo baja de los
// partidos por jugarse en los que estaba anotado con ese equipo: ya no puede
// jugar por él. Lo llama el módulo de equipos, dentro de su transacción.
export async function quitarDeLosPartidosDelEquipo(
  conexion: PoolClient,
  equipoId: number,
  usuarioId: number,
): Promise<void> {
  const quitados = await conexion.query(
    `DELETE FROM participantes_partido pp
     USING partidos p
     WHERE p.id = pp.partido_id
       AND pp.usuario_id = $1
       AND pp.equipo_id = $2
       AND p.estado IN ('abierto', 'completo')
       AND p.fecha_hora > LOCALTIMESTAMP
     RETURNING pp.partido_id`,
    [usuarioId, equipoId],
  );
  // En cada uno se liberó un lugar: si estaba completo, vuelve a abierto.
  for (const fila of quitados.rows) {
    await ajustarEstado(conexion, fila.partido_id);
  }
}
