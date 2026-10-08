import { Router, type Response } from "express";
import { requerirSesion, sesionOpcional } from "../../middlewares/auth";
import { buscarCanchaPorId } from "../canchas/canchas.repositorio";
import { datosPartido, datosVincular, filtrosPartidos, parametrosPartido } from "./partidos.esquemas";
import {
  anotarse,
  bajarse,
  buscarPartido,
  cancelarPartido,
  crearPartido,
  listarPartidosDeUsuario,
  listarPartidosPublicos,
  vincularReserva,
  type Motivo,
} from "./partidos.repositorio";

// Cuántos partidos por jugarse (futuros y no cancelados) puede tener creados
// un usuario a la vez. Evita que una sola persona llene el listado público.
const MAXIMO_PARTIDOS_CREADOS = 5;

// Rutas de partidos. Cada una dice si es pública, con sesión opcional o
// protegida: en este módulo conviven las tres.
export const partidosRutas = Router();

// Qué se responde por cada motivo de rechazo: código HTTP y mensaje.
// 404: no existe (o es privado y no es tuyo). 409: existe, pero en su estado
// actual no admite la acción. 400: los datos enviados no sirven para esto.
const RECHAZOS: Record<Motivo, [number, string]> = {
  "no-encontrado": [404, "Partido no encontrado"],
  "ya-anotado": [409, "Ya estás anotado en este partido"],
  "no-anotado": [409, "No estás anotado en este partido"],
  "es-creador": [409, "Creaste este partido y no podés bajarte. Si no vas a jugar, cancelalo."],
  cancelado: [409, "El partido fue cancelado"],
  empezado: [409, "El partido ya empezó"],
  completo: [409, "Partido completo"],
  "ya-vinculado": [409, "El partido ya tiene una reserva vinculada"],
  "reserva-no-encontrada": [404, "Reserva no encontrada"],
  "reserva-no-confirmada": [409, "Esa reserva está cancelada"],
  "reserva-en-otro-partido": [409, "Esa reserva ya está vinculada a otro partido"],
  "reserva-de-otro-deporte": [400, "La reserva es de una cancha de otro deporte"],
  "reserva-de-otro-horario": [400, "La reserva no es para el día y la hora del partido"],
  "reserva-de-otra-cancha": [400, "La reserva es de una cancha distinta a la elegida para el partido"],
};

// Responde el partido actualizado si salió bien, o el rechazo que corresponda.
async function responder(res: Response, resultado: "ok" | Motivo, id: number, usuarioId: number, estado = 200) {
  if (resultado !== "ok") {
    const [codigo, mensaje] = RECHAZOS[resultado];
    res.status(codigo).json({ error: mensaje });
    return;
  }
  res.status(estado).json(await buscarPartido(id, usuarioId));
}

// GET /partidos?deporte=futbol&fecha=2026-10-10   (PÚBLICA)
partidosRutas.get("/", async (req, res) => {
  const filtros = filtrosPartidos.parse(req.query);
  res.json(await listarPartidosPublicos(filtros));
});

// POST /partidos   (protegida)
partidosRutas.post("/", requerirSesion, async (req, res) => {
  const datos = datosPartido.parse(req.body);
  const usuarioId = req.sesion!.usuarioId;

  let cupoMaximo = datos.cupoMaximo;

  if (datos.canchaId != null) {
    // Mismo 404 si la cancha no existe o si está desactivada.
    const cancha = await buscarCanchaPorId(datos.canchaId);
    if (!cancha) {
      res.status(404).json({ error: "Cancha no encontrada" });
      return;
    }
    if (cancha.deporte !== datos.deporte) {
      res.status(400).json({ error: "La cancha elegida es de otro deporte" });
      return;
    }
    // Sin cupo, se usa el de la cancha.
    cupoMaximo = cupoMaximo ?? cancha.cantidadJugadores;
    if (cupoMaximo > cancha.cantidadJugadores) {
      res.status(400).json({
        error: `El cupo no puede superar los ${cancha.cantidadJugadores} jugadores de la cancha elegida`,
      });
      return;
    }
  }

  if (cupoMaximo === undefined) {
    res.status(400).json({ error: "cupoMaximo: es obligatorio si no elegís una cancha" });
    return;
  }

  const resultado = await crearPartido(
    {
      creadorId: usuarioId,
      deporte: datos.deporte,
      visibilidad: datos.visibilidad,
      fechaHora: datos.fechaHora,
      cupoMaximo,
      nivel: datos.nivel ?? null,
      canchaId: datos.canchaId ?? null,
    },
    MAXIMO_PARTIDOS_CREADOS,
  );
  if (resultado === "pasada") {
    res.status(400).json({ error: "fechaHora: el partido tiene que ser en una fecha y hora futuras" });
    return;
  }
  if (resultado === "tope") {
    res.status(409).json({
      error: `Ya tenés ${MAXIMO_PARTIDOS_CREADOS} partidos creados por jugarse, que es el máximo. Cancelá uno o esperá a que se juegue para crear otro.`,
    });
    return;
  }

  res.status(201).json(await buscarPartido(resultado.id, usuarioId));
});

// GET /partidos/mios   (protegida)
// Va ANTES de "/:id": si no, Express tomaría "mios" como si fuera un id.
partidosRutas.get("/mios", requerirSesion, async (req, res) => {
  res.json(await listarPartidosDeUsuario(req.sesion!.usuarioId));
});

// GET /partidos/:id   (sesión OPCIONAL)
// Un partido público lo ve cualquiera. Uno privado, solo su creador y sus
// participantes: para el resto responde 404, igual que si no existiera.
partidosRutas.get("/:id", sesionOpcional, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const partido = await buscarPartido(id, req.sesion?.usuarioId ?? null);
  if (!partido) {
    res.status(404).json({ error: "Partido no encontrado" });
    return;
  }
  res.json(partido);
});

// POST /partidos/:id/anotarme   (protegida)
partidosRutas.post("/:id/anotarme", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await anotarse(id, usuarioId), id, usuarioId, 201);
});

// DELETE /partidos/:id/anotarme   (protegida)
partidosRutas.delete("/:id/anotarme", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await bajarse(id, usuarioId), id, usuarioId);
});

// PATCH /partidos/:id/cancelar   (protegida, solo el creador)
partidosRutas.patch("/:id/cancelar", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await cancelarPartido(id, usuarioId), id, usuarioId);
});

// POST /partidos/:id/reserva   { "reservaId": 12 }   (protegida, solo el creador)
partidosRutas.post("/:id/reserva", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const { reservaId } = datosVincular.parse(req.body);
  const usuarioId = req.sesion!.usuarioId;

  const resultado = await vincularReserva(id, usuarioId, reservaId);
  // Este rechazo se arma aparte porque el mensaje lleva los dos números.
  if (typeof resultado === "object") {
    const { jugadores, cupo } = resultado.canchaChica;
    res.status(409).json({
      error: `Esta cancha es para ${jugadores} jugadores y tu partido tiene cupo para ${cupo}`,
    });
    return;
  }
  await responder(res, resultado, id, usuarioId);
});
