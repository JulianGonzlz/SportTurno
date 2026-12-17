import type { PoolClient } from "pg";
import { db } from "../../db";
import { enTransaccion, quitarDeLosPartidosDelEquipo } from "../partidos/partidos.repositorio";
import type { DatosEquipo } from "./equipos.esquemas";

// El repositorio es el único lugar del módulo que sabe SQL.
//
// El CAPITÁN de un equipo es quien lo creó (equipos.creador_id). Los miembros
// están en miembros_equipo con un estado: "invitado" (todavía no respondió),
// "aceptado" (es parte del equipo) o "rechazado" (dijo que no, o fue sacado).

// ---------------------------------------------------------------------
// LECTURA
// ---------------------------------------------------------------------

// Forma en que la API devuelve un equipo.
export interface Equipo {
  id: number;
  nombre: string;
  deporte: "futbol" | "padel";
  // Del capitán solo se muestra el nombre.
  capitan: { nombre: string };
  // Miembros aceptados (el capitán cuenta).
  cantidadMiembros: number;
  // Mi relación con el equipo.
  yo: { esCapitan: boolean; estado: "aceptado" | "invitado" };
}

// Un equipo con sus miembros: solo los nombres.
// Para el CAPITÁN, además: el id de cada uno (lo necesita para sacarlo) y los
// invitados que todavía no respondieron.
export interface EquipoConMiembros extends Equipo {
  miembros: { nombre: string; esCapitan: boolean; usuarioId?: number }[];
  invitados?: { usuarioId: number; nombre: string }[];
}

// $1 es el usuario que pregunta. El JOIN con "yo" hace que la consulta solo
// devuelva equipos en los que esa persona tiene una fila: a un equipo ajeno
// no se llega por acá, y por eso responde igual que uno que no existe.
const SELECT_EQUIPOS = `
  SELECT e.id,
         e.nombre,
         e.deporte,
         u.nombre AS capitan_nombre,
         e.creador_id = $1 AS es_capitan,
         (SELECT count(*)::int
          FROM miembros_equipo m
          WHERE m.equipo_id = e.id AND m.estado = 'aceptado') AS cantidad_miembros,
         yo.estado AS mi_estado
  FROM equipos e
  JOIN usuarios u         ON u.id = e.creador_id
  JOIN miembros_equipo yo ON yo.equipo_id = e.id AND yo.usuario_id = $1
`;

function filaAEquipo(fila: any): Equipo {
  return {
    id: fila.id,
    nombre: fila.nombre,
    deporte: fila.deporte,
    capitan: { nombre: fila.capitan_nombre },
    cantidadMiembros: fila.cantidad_miembros,
    yo: { esCapitan: fila.es_capitan, estado: fila.mi_estado },
  };
}

// Equipos de los que soy parte (aceptado).
export async function listarEquiposDeUsuario(usuarioId: number): Promise<Equipo[]> {
  const resultado = await db.query(`${SELECT_EQUIPOS} WHERE yo.estado = 'aceptado' ORDER BY e.nombre, e.id`, [
    usuarioId,
  ]);
  return resultado.rows.map(filaAEquipo);
}

// Equipos a los que me invitaron y todavía no respondí.
export async function listarInvitacionesAEquipos(usuarioId: number): Promise<Equipo[]> {
  const resultado = await db.query(`${SELECT_EQUIPOS} WHERE yo.estado = 'invitado' ORDER BY e.nombre, e.id`, [
    usuarioId,
  ]);
  return resultado.rows.map(filaAEquipo);
}

// Un equipo con sus miembros. Devuelve null si no existe o si quien pregunta
// no es miembro ni está invitado (incluido quien rechazó o fue sacado).
export async function buscarEquipo(id: number, usuarioId: number): Promise<EquipoConMiembros | null> {
  const resultado = await db.query(
    `${SELECT_EQUIPOS} WHERE e.id = $2 AND yo.estado IN ('aceptado', 'invitado')`,
    [usuarioId, id],
  );
  const fila = resultado.rows[0];
  if (!fila) return null;
  const equipo = filaAEquipo(fila);

  // Solo id y nombre: nunca el email ni el teléfono. El capitán va primero.
  const filas = await db.query(
    `SELECT u.id, u.nombre, m.estado, u.id = e.creador_id AS es_capitan
     FROM miembros_equipo m
     JOIN usuarios u ON u.id = m.usuario_id
     JOIN equipos e  ON e.id = m.equipo_id
     WHERE m.equipo_id = $1 AND m.estado IN ('aceptado', 'invitado')
     ORDER BY (u.id = e.creador_id) DESC, u.nombre, u.id`,
    [id],
  );
  const aceptados = filas.rows.filter((f) => f.estado === "aceptado");
  const pendientes = filas.rows.filter((f) => f.estado === "invitado");

  if (equipo.yo.esCapitan) {
    return {
      ...equipo,
      miembros: aceptados.map((f) => ({ nombre: f.nombre, esCapitan: f.es_capitan, usuarioId: f.id })),
      invitados: pendientes.map((f) => ({ usuarioId: f.id, nombre: f.nombre })),
    };
  }
  return { ...equipo, miembros: aceptados.map((f) => ({ nombre: f.nombre, esCapitan: f.es_capitan })) };
}

// Un equipo del que el usuario es CAPITÁN, o null. Lo usan los partidos para
// revisar que quien publica "busco rival" o desafía sea el capitán.
export async function buscarEquipoDeCapitan(
  id: number,
  usuarioId: number,
): Promise<{ id: number; deporte: "futbol" | "padel" } | null> {
  const resultado = await db.query("SELECT id, deporte FROM equipos WHERE id = $1 AND creador_id = $2", [
    id,
    usuarioId,
  ]);
  return resultado.rows[0] ?? null;
}

// ---------------------------------------------------------------------
// ESCRITURA
// ---------------------------------------------------------------------
// Igual que en los partidos: cada cambio va en una transacción que empieza
// bloqueando la fila del equipo, para que dos pedidos simultáneos sobre el
// mismo equipo se atiendan de a uno.

// Lo que puede salir mal. La ruta lo traduce a un código HTTP y un mensaje.
export type MotivoDeEquipo =
  | "no-encontrado"
  | "invitar-a-si-mismo"
  | "usuario-no-encontrado"
  | "ya-es-miembro"
  | "ya-invitado"
  | "tope-de-invitaciones"
  | "equipo-lleno"
  | "sin-invitacion"
  | "sacar-a-si-mismo"
  | "miembro-no-encontrado"
  | "capitan-no-puede-salir"
  | "no-es-miembro";

// Crea el equipo. El creador queda como capitán y como miembro aceptado.
// Devuelve { id }, o "tope" si ya creó el máximo de equipos.
export function crearEquipo(creadorId: number, datos: DatosEquipo, tope: number): Promise<{ id: number } | "tope"> {
  return enTransaccion(async (conexion) => {
    // Bloquear la fila del usuario hace que dos pedidos simultáneos de la
    // misma persona se cuenten de a uno.
    await conexion.query("SELECT id FROM usuarios WHERE id = $1 FOR UPDATE", [creadorId]);
    const cuenta = await conexion.query("SELECT count(*)::int AS cantidad FROM equipos WHERE creador_id = $1", [
      creadorId,
    ]);
    if (cuenta.rows[0].cantidad >= tope) return "tope";

    const equipo = await conexion.query(
      "INSERT INTO equipos (nombre, deporte, creador_id) VALUES ($1, $2, $3) RETURNING id",
      [datos.nombre, datos.deporte, creadorId],
    );
    const id: number = equipo.rows[0].id;
    await conexion.query("INSERT INTO miembros_equipo (equipo_id, usuario_id, estado) VALUES ($1, $2, 'aceptado')", [
      id,
      creadorId,
    ]);
    return { id };
  });
}

interface EquipoBloqueado {
  capitanId: number;
  aceptados: number;
  invitados: number;
  // Estado en el equipo del usuario por el que se pregunta, o null si no tiene fila.
  estado: "aceptado" | "invitado" | "rechazado" | null;
}

// Lee el equipo y lo deja bloqueado hasta que termine la transacción.
// "usuarioId" es la persona cuyo estado interesa (no siempre quien hace el pedido).
async function bloquearEquipo(conexion: PoolClient, id: number, usuarioId: number): Promise<EquipoBloqueado | null> {
  const resultado = await conexion.query("SELECT creador_id FROM equipos WHERE id = $1 FOR UPDATE", [id]);
  const fila = resultado.rows[0];
  if (!fila) return null;

  const miembros = await conexion.query(
    `SELECT count(*) FILTER (WHERE estado = 'aceptado')::int AS aceptados,
            count(*) FILTER (WHERE estado = 'invitado')::int AS invitados,
            max(estado) FILTER (WHERE usuario_id = $2)       AS estado
     FROM miembros_equipo
     WHERE equipo_id = $1`,
    [id, usuarioId],
  );
  return {
    capitanId: fila.creador_id,
    aceptados: miembros.rows[0].aceptados,
    invitados: miembros.rows[0].invitados,
    estado: miembros.rows[0].estado,
  };
}

// El capitán invita a un usuario registrado: queda "invitado".
export function invitarAEquipo(
  id: number,
  capitanId: number,
  invitadoId: number,
  topeDePendientes: number,
  topeDeMiembros: number,
): Promise<"ok" | MotivoDeEquipo> {
  return enTransaccion(async (conexion) => {
    // Se pide el estado del INVITADO dentro del equipo.
    const equipo = await bloquearEquipo(conexion, id, invitadoId);
    // Solo el capitán invita. Para cualquier otro, el equipo "no existe".
    if (!equipo || equipo.capitanId !== capitanId) return "no-encontrado";
    if (invitadoId === capitanId) return "invitar-a-si-mismo";

    const usuario = await conexion.query("SELECT 1 FROM usuarios WHERE id = $1", [invitadoId]);
    if (usuario.rowCount === 0) return "usuario-no-encontrado";

    if (equipo.estado === "aceptado") return "ya-es-miembro";
    if (equipo.estado === "invitado") return "ya-invitado";
    if (equipo.aceptados >= topeDeMiembros) return "equipo-lleno";
    if (equipo.invitados >= topeDePendientes) return "tope-de-invitaciones";

    // Sin fila se crea; si estaba "rechazado" (rechazó antes o fue sacado),
    // vuelve a "invitado".
    await conexion.query(
      `INSERT INTO miembros_equipo (equipo_id, usuario_id, estado)
       VALUES ($1, $2, 'invitado')
       ON CONFLICT (equipo_id, usuario_id) DO UPDATE SET estado = 'invitado'`,
      [id, invitadoId],
    );
    return "ok";
  });
}

// El invitado acepta: pasa a ser miembro, si el equipo no está lleno.
export function aceptarInvitacionAEquipo(
  id: number,
  usuarioId: number,
  topeDeMiembros: number,
): Promise<"ok" | MotivoDeEquipo> {
  return enTransaccion(async (conexion) => {
    const equipo = await bloquearEquipo(conexion, id, usuarioId);
    // Sin fila o "rechazado": para esta persona el equipo no existe.
    if (!equipo || equipo.estado === null || equipo.estado === "rechazado") return "no-encontrado";
    if (equipo.estado === "aceptado") return "ya-es-miembro";
    if (equipo.aceptados >= topeDeMiembros) return "equipo-lleno";

    await conexion.query(
      "UPDATE miembros_equipo SET estado = 'aceptado' WHERE equipo_id = $1 AND usuario_id = $2",
      [id, usuarioId],
    );
    return "ok";
  });
}

// El invitado rechaza: queda "rechazado" y deja de ver el equipo.
export function rechazarInvitacionAEquipo(id: number, usuarioId: number): Promise<"ok" | MotivoDeEquipo> {
  return enTransaccion(async (conexion) => {
    const equipo = await bloquearEquipo(conexion, id, usuarioId);
    if (!equipo || equipo.estado === null || equipo.estado === "rechazado") return "no-encontrado";
    if (equipo.estado !== "invitado") return "sin-invitacion";

    await conexion.query(
      "UPDATE miembros_equipo SET estado = 'rechazado' WHERE equipo_id = $1 AND usuario_id = $2",
      [id, usuarioId],
    );
    return "ok";
  });
}

// El capitán saca a un miembro. Queda "rechazado": para volver, el capitán lo
// tiene que invitar de nuevo. Además se lo baja de los partidos por jugarse
// en los que estaba anotado con este equipo.
export function sacarMiembro(id: number, capitanId: number, miembroId: number): Promise<"ok" | MotivoDeEquipo> {
  return enTransaccion(async (conexion) => {
    const equipo = await bloquearEquipo(conexion, id, miembroId);
    if (!equipo || equipo.capitanId !== capitanId) return "no-encontrado";
    if (miembroId === capitanId) return "sacar-a-si-mismo";
    if (equipo.estado !== "aceptado") return "miembro-no-encontrado";

    await conexion.query(
      "UPDATE miembros_equipo SET estado = 'rechazado' WHERE equipo_id = $1 AND usuario_id = $2",
      [id, miembroId],
    );
    await quitarDeLosPartidosDelEquipo(conexion, id, miembroId);
    return "ok";
  });
}

// Un miembro se va del equipo. Se borra su fila (puede volver si lo invitan)
// y se lo baja de los partidos por jugarse en los que estaba con este equipo.
// El capitán no puede irse: el equipo quedaría sin nadie que lo maneje.
export function salirDelEquipo(id: number, usuarioId: number): Promise<"ok" | MotivoDeEquipo> {
  return enTransaccion(async (conexion) => {
    const equipo = await bloquearEquipo(conexion, id, usuarioId);
    if (!equipo || equipo.estado === null || equipo.estado === "rechazado") return "no-encontrado";
    if (equipo.capitanId === usuarioId) return "capitan-no-puede-salir";
    if (equipo.estado !== "aceptado") return "no-es-miembro";

    await conexion.query("DELETE FROM miembros_equipo WHERE equipo_id = $1 AND usuario_id = $2", [id, usuarioId]);
    await quitarDeLosPartidosDelEquipo(conexion, id, usuarioId);
    return "ok";
  });
}
