import { Router } from "express";
import { requerirSesion } from "../../middlewares/auth";
import { buscarCanchaDeDueno } from "../canchas-dueno/canchas-dueno.repositorio";
import { buscarCanchaPorId, buscarTurno } from "../canchas/canchas.repositorio";
import { datosReserva, filtrosReservasDeDueno, parametrosReserva } from "./reservas.esquemas";
import {
  buscarReservaDeUsuario,
  cancelarReserva,
  crearReserva,
  listarReservasDeDueno,
  listarReservasDeUsuario,
} from "./reservas.repositorio";

// Cuántas reservas confirmadas y futuras puede tener un usuario a la vez.
// Evita que una sola persona se quede con todos los turnos. Al cancelar una o
// al pasar el turno, se libera un lugar.
const MAXIMO_RESERVAS_FUTURAS = 5;

// Rutas PROTEGIDAS de reservas: todas piden token. Pueden usarlas los dos
// roles (jugador y dueño), por eso no llevan requerirRol.
export const reservasRutas = Router();
reservasRutas.use(requerirSesion);

// POST /reservas   { "canchaId": 1, "inicio": "2026-10-10T20:00:00" }
reservasRutas.post("/", async (req, res) => {
  const datos = datosReserva.parse(req.body);
  const usuarioId = req.sesion!.usuarioId;

  // Mismo 404 si la cancha no existe o si está desactivada.
  const cancha = await buscarCanchaPorId(datos.canchaId);
  if (!cancha) {
    res.status(404).json({ error: "Cancha no encontrada" });
    return;
  }

  // El horario tiene que ser un turno real de la cancha. De ese turno sale
  // también el "fin": la app no lo manda.
  const turno = await buscarTurno(cancha.id, datos.inicio);
  if (!turno) {
    res.status(400).json({ error: "Ese horario no es un turno de la cancha" });
    return;
  }
  if (turno.empezado) {
    res.status(400).json({ error: "Ese turno ya empezó" });
    return;
  }

  const resultado = await crearReserva(
    { canchaId: cancha.id, usuarioId, inicio: turno.inicio, fin: turno.fin },
    MAXIMO_RESERVAS_FUTURAS,
  );
  if (resultado === "tope") {
    res.status(409).json({
      error: `Ya tenés ${MAXIMO_RESERVAS_FUTURAS} reservas pendientes, que es el máximo. Cancelá una o esperá a que pase para reservar otra.`,
    });
    return;
  }
  if (resultado === "ocupado") {
    res.status(409).json({ error: "Ese turno ya fue reservado" });
    return;
  }

  res.status(201).json(await buscarReservaDeUsuario(resultado.id, usuarioId));
});

// GET /reservas/mias
reservasRutas.get("/mias", async (req, res) => {
  res.json(await listarReservasDeUsuario(req.sesion!.usuarioId));
});

// PATCH /reservas/:id/cancelar
reservasRutas.patch("/:id/cancelar", async (req, res) => {
  const { id } = parametrosReserva.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;

  const cancelada = await cancelarReserva(id, usuarioId);
  // Se vuelve a leer para responder la reserva o explicar por qué no se canceló.
  const reserva = await buscarReservaDeUsuario(id, usuarioId);

  if (!reserva) {
    // No existe o es de otra persona: mismo 404, para no revelar que existe.
    res.status(404).json({ error: "Reserva no encontrada" });
    return;
  }
  if (!cancelada && reserva.estado === "confirmada") {
    // Sigue confirmada y no se pudo cancelar: es porque el turno ya empezó.
    res.status(409).json({ error: "El turno ya empezó: la reserva no se puede cancelar" });
    return;
  }

  // Cancelar una reserva que ya estaba cancelada también responde 200.
  res.json(reserva);
});

// Rutas del PANEL DEL DUEÑO. Se montan en /dueno/reservas (ver app.ts), que
// ya exige sesión y rol dueño.
export const reservasDeDuenoRutas = Router();

// GET /dueno/reservas?canchaId=3&fecha=2026-10-10
reservasDeDuenoRutas.get("/", async (req, res) => {
  const filtros = filtrosReservasDeDueno.parse(req.query);
  const duenoId = req.sesion!.usuarioId;

  // Filtrar por una cancha ajena responde 404, igual que si no existiera.
  if (filtros.canchaId !== undefined && !(await buscarCanchaDeDueno(duenoId, filtros.canchaId))) {
    res.status(404).json({ error: "Cancha no encontrada" });
    return;
  }

  res.json(await listarReservasDeDueno(duenoId, filtros));
});
