import { db } from "../../db";

// El repositorio es el único lugar del módulo que sabe SQL.

// Forma en que la API devuelve una reserva. Las horas son de Argentina y van
// como texto sin zona: "2026-10-10T20:00:00".
export interface Reserva {
  id: number;
  inicio: string;
  fin: string;
  estado: "confirmada" | "cancelada";
  // Cuánto valía el turno al reservar. No cambia aunque después cambie el
  // precio de la cancha.
  precio: number;
  // true si el turno ya empezó. Lo calcula la base con su reloj, para que la
  // app no tenga que comparar horas.
  empezada: boolean;
  creadoEn: string;
  cancha: {
    id: number;
    nombre: string;
    deporte: "futbol" | "padel";
    // Cantidad TOTAL de jugadores de la cancha. La app la usa para saber si
    // un partido entra en la cancha antes de vincular la reserva.
    cantidadJugadores: number;
    complejo: {
      id: number;
      nombre: string;
      direccion: string;
    };
  };
}

// La misma consulta sirve para el listado y para buscar una sola.
// No se filtra por "c.activa": si una cancha se desactiva después, quien la
// reservó tiene que seguir viendo su reserva.
const SELECT_RESERVAS = `
  SELECT r.id,
         r.inicio,
         r.fin,
         r.estado,
         r.precio::float8 AS precio,
         r.inicio <= LOCALTIMESTAMP AS empezada,
         r.creado_en,
         c.id      AS cancha_id,
         c.nombre  AS cancha_nombre,
         c.deporte,
         c.cantidad_jugadores,
         co.id        AS complejo_id,
         co.nombre    AS complejo_nombre,
         co.direccion AS complejo_direccion
  FROM reservas r
  JOIN canchas c    ON c.id  = r.cancha_id
  JOIN complejos co ON co.id = c.complejo_id
`;

function filaAReserva(fila: any): Reserva {
  return {
    id: fila.id,
    inicio: fila.inicio,
    fin: fila.fin,
    estado: fila.estado,
    precio: fila.precio,
    empezada: fila.empezada,
    creadoEn: fila.creado_en,
    cancha: {
      id: fila.cancha_id,
      nombre: fila.cancha_nombre,
      deporte: fila.deporte,
      cantidadJugadores: fila.cantidad_jugadores,
      complejo: {
        id: fila.complejo_id,
        nombre: fila.complejo_nombre,
        direccion: fila.complejo_direccion,
      },
    },
  };
}

// Código de PostgreSQL para "se violó una restricción de exclusión". Es lo que
// responde la base cuando reservas_sin_superposicion rechaza una reserva.
const VIOLACION_EXCLUSION = "23P01";

interface ReservaNueva {
  canchaId: number;
  usuarioId: number;
  inicio: string;
  fin: string;
}

// Qué puede pasar al crear una reserva:
// - { id }      se creó
// - "ocupado"   el turno ya estaba reservado (lo rechazó la base)
// - "tope"      el usuario ya tiene el máximo de reservas futuras
export type ResultadoCrear = { id: number } | "ocupado" | "tope";

// Crea la reserva dentro de una transacción: varios pasos que se aplican
// todos juntos o ninguno.
//
// Superposición: no se consulta antes "¿está libre?". Se inserta y decide la
// base: si dos personas piden el mismo turno a la vez, la restricción de
// exclusión deja pasar una sola.
//
// Tope: acá sí hay que contar antes de insertar. Para que dos pedidos
// simultáneos del MISMO usuario no cuenten los dos "4" y pasen los dos, lo
// primero es bloquear la fila del usuario (FOR UPDATE): el segundo pedido
// espera a que termine el primero y recién ahí cuenta.
export async function crearReserva(nueva: ReservaNueva, tope: number): Promise<ResultadoCrear> {
  // Una transacción necesita una conexión propia, no cualquiera del pool.
  const conexion = await db.connect();
  try {
    await conexion.query("BEGIN");
    await conexion.query("SELECT id FROM usuarios WHERE id = $1 FOR UPDATE", [nueva.usuarioId]);

    const cuenta = await conexion.query(
      `SELECT count(*)::int AS cantidad
       FROM reservas
       WHERE usuario_id = $1 AND estado = 'confirmada' AND inicio > LOCALTIMESTAMP`,
      [nueva.usuarioId],
    );
    if (cuenta.rows[0].cantidad >= tope) {
      await conexion.query("ROLLBACK");
      return "tope";
    }

    // El precio se copia de la cancha en la misma consulta: queda guardado el
    // que vale en este momento.
    const resultado = await conexion.query(
      `INSERT INTO reservas (cancha_id, usuario_id, inicio, fin, precio)
       SELECT c.id, $2, $3, $4, c.precio
       FROM canchas c
       WHERE c.id = $1
       RETURNING id`,
      [nueva.canchaId, nueva.usuarioId, nueva.inicio, nueva.fin],
    );
    await conexion.query("COMMIT");
    return { id: resultado.rows[0].id };
  } catch (err) {
    await conexion.query("ROLLBACK").catch(() => {});
    if ((err as { code?: string }).code === VIOLACION_EXCLUSION) return "ocupado";
    throw err;
  } finally {
    // Siempre se devuelve la conexión al pool, haya salido bien o mal.
    conexion.release();
  }
}

// Reservas de un usuario, de la más próxima en el tiempo a la más lejana.
export async function listarReservasDeUsuario(usuarioId: number): Promise<Reserva[]> {
  const resultado = await db.query(`${SELECT_RESERVAS} WHERE r.usuario_id = $1 ORDER BY r.inicio, r.id`, [
    usuarioId,
  ]);
  return resultado.rows.map(filaAReserva);
}

// Busca una reserva SOLO entre las del usuario: la de otra persona da null,
// igual que una que no existe.
export async function buscarReservaDeUsuario(id: number, usuarioId: number): Promise<Reserva | null> {
  const resultado = await db.query(`${SELECT_RESERVAS} WHERE r.id = $1 AND r.usuario_id = $2`, [id, usuarioId]);
  const fila = resultado.rows[0];
  return fila ? filaAReserva(fila) : null;
}

// Pasa la reserva a "cancelada" y devuelve true si la cambió.
// Todas las condiciones van en el mismo UPDATE (que sea del usuario, que esté
// confirmada y que no haya empezado), así se revisan y se aplican juntas.
//
// Si la reserva estaba enlazada a un partido, el partido pierde el enlace y
// vuelve a "cancha por confirmar" (conserva su cancha tentativa, si tenía).
// Las dos cosas van en una sola consulta (WITH ...), así no puede quedar un
// partido apuntando a una reserva cancelada.
export async function cancelarReserva(id: number, usuarioId: number): Promise<boolean> {
  const resultado = await db.query(
    `WITH cancelada AS (
       UPDATE reservas
       SET estado = 'cancelada'
       WHERE id = $1
         AND usuario_id = $2
         AND estado = 'confirmada'
         AND inicio > LOCALTIMESTAMP
       RETURNING id
     ),
     partido_suelto AS (
       UPDATE partidos
       SET reserva_id = NULL
       WHERE reserva_id IN (SELECT id FROM cancelada)
     )
     SELECT count(*)::int AS cantidad FROM cancelada`,
    [id, usuarioId],
  );
  return resultado.rows[0].cantidad === 1;
}

// --- Panel del dueño ---

// Una reserva vista por el dueño de la cancha. Del jugador solo van el nombre
// y el teléfono (si lo cargó): nunca el email.
export interface ReservaDeDueno {
  id: number;
  inicio: string;
  fin: string;
  estado: "confirmada" | "cancelada";
  precio: number;
  empezada: boolean;
  cancha: { id: number; nombre: string; complejo: { id: number; nombre: string } };
  jugador: { nombre: string; telefono: string | null };
}

interface FiltrosDeDueno {
  canchaId?: number;
  fecha?: string;
}

// Reservas de las canchas de un dueño. "co.dueno_id = $1" va siempre: es lo
// que impide ver reservas de canchas ajenas, se filtre por lo que se filtre.
export async function listarReservasDeDueno(duenoId: number, filtros: FiltrosDeDueno): Promise<ReservaDeDueno[]> {
  const resultado = await db.query(
    `SELECT r.id,
            r.inicio,
            r.fin,
            r.estado,
            r.precio::float8 AS precio,
            r.inicio <= LOCALTIMESTAMP AS empezada,
            c.id      AS cancha_id,
            c.nombre  AS cancha_nombre,
            co.id     AS complejo_id,
            co.nombre AS complejo_nombre,
            u.nombre   AS jugador_nombre,
            u.telefono AS jugador_telefono
     FROM reservas r
     JOIN canchas c    ON c.id  = r.cancha_id
     JOIN complejos co ON co.id = c.complejo_id
     JOIN usuarios u   ON u.id  = r.usuario_id
     WHERE co.dueno_id = $1
       AND ($2::int  IS NULL OR c.id = $2)
       AND ($3::date IS NULL OR r.inicio::date = $3::date)
     ORDER BY r.inicio, c.nombre, r.id`,
    [duenoId, filtros.canchaId ?? null, filtros.fecha ?? null],
  );
  return resultado.rows.map((fila) => ({
    id: fila.id,
    inicio: fila.inicio,
    fin: fila.fin,
    estado: fila.estado,
    precio: fila.precio,
    empezada: fila.empezada,
    cancha: {
      id: fila.cancha_id,
      nombre: fila.cancha_nombre,
      complejo: { id: fila.complejo_id, nombre: fila.complejo_nombre },
    },
    jugador: { nombre: fila.jugador_nombre, telefono: fila.jugador_telefono },
  }));
}
