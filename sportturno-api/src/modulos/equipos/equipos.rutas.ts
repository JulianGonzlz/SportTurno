import { Router, type Response } from "express";
import { requerirSesion } from "../../middlewares/auth";
import { datosEquipo, datosInvitarAEquipo, parametrosEquipo, parametrosMiembro } from "./equipos.esquemas";
import {
  aceptarInvitacionAEquipo,
  buscarEquipo,
  crearEquipo,
  invitarAEquipo,
  listarEquiposDeUsuario,
  listarInvitacionesAEquipos,
  rechazarInvitacionAEquipo,
  sacarMiembro,
  salirDelEquipo,
  type MotivoDeEquipo,
} from "./equipos.repositorio";

// --- Topes, fáciles de cambiar ---

// Cuántos equipos puede crear (y capitanear) un mismo usuario.
const MAXIMO_EQUIPOS_CREADOS = 5;
// Cuántos miembros aceptados puede tener un equipo, contando al capitán.
const MAXIMO_MIEMBROS = 20;
// Cuántas invitaciones SIN RESPONDER puede tener un equipo a la vez.
const MAXIMO_INVITACIONES_PENDIENTES = 20;

// Rutas PROTEGIDAS de equipos: todas piden token.
// Quien no es el capitán recibe 404 en las acciones de capitán, y quien no es
// miembro ni invitado recibe 404 al pedir el equipo: no se revela que existe.
export const equiposRutas = Router();
equiposRutas.use(requerirSesion);

const RECHAZOS: Record<MotivoDeEquipo, [number, string]> = {
  "no-encontrado": [404, "Equipo no encontrado"],
  "invitar-a-si-mismo": [400, "No podés invitarte a vos mismo"],
  "usuario-no-encontrado": [404, "Usuario no encontrado"],
  "ya-es-miembro": [409, "Ese jugador ya es parte del equipo"],
  "ya-invitado": [409, "Ese jugador ya está invitado y todavía no respondió"],
  "tope-de-invitaciones": [
    409,
    `El equipo ya tiene ${MAXIMO_INVITACIONES_PENDIENTES} invitaciones sin responder, que es el máximo`,
  ],
  "equipo-lleno": [409, `El equipo ya tiene ${MAXIMO_MIEMBROS} jugadores, que es el máximo`],
  "sin-invitacion": [404, "No tenés una invitación pendiente a este equipo"],
  "sacar-a-si-mismo": [400, "No podés sacarte a vos mismo del equipo"],
  "miembro-no-encontrado": [404, "Ese jugador no es parte del equipo"],
  "capitan-no-puede-salir": [409, "Sos el capitán: no podés salir del equipo"],
  "no-es-miembro": [409, "No sos parte de este equipo"],
};

// Responde el equipo actualizado si salió bien, o el rechazo que corresponda.
async function responder(res: Response, resultado: "ok" | MotivoDeEquipo, id: number, usuarioId: number, estado = 200) {
  if (resultado !== "ok") {
    const [codigo, mensaje] = RECHAZOS[resultado];
    res.status(codigo).json({ error: mensaje });
    return;
  }
  res.status(estado).json(await buscarEquipo(id, usuarioId));
}

// POST /equipos   { "nombre": "Los Pibes", "deporte": "futbol" }
equiposRutas.post("/", async (req, res) => {
  const datos = datosEquipo.parse(req.body);
  const usuarioId = req.sesion!.usuarioId;

  const resultado = await crearEquipo(usuarioId, datos, MAXIMO_EQUIPOS_CREADOS);
  if (resultado === "tope") {
    res.status(409).json({ error: `Ya creaste ${MAXIMO_EQUIPOS_CREADOS} equipos, que es el máximo` });
    return;
  }
  res.status(201).json(await buscarEquipo(resultado.id, usuarioId));
});

// GET /equipos/mios
equiposRutas.get("/mios", async (req, res) => {
  res.json(await listarEquiposDeUsuario(req.sesion!.usuarioId));
});

// GET /equipos/invitaciones/mias
// Va ANTES de "/:id": si no, Express tomaría "invitaciones" como un id.
equiposRutas.get("/invitaciones/mias", async (req, res) => {
  res.json(await listarInvitacionesAEquipos(req.sesion!.usuarioId));
});

// GET /equipos/:id   (miembros e invitados; para el resto, 404)
equiposRutas.get("/:id", async (req, res) => {
  const { id } = parametrosEquipo.parse(req.params);
  const equipo = await buscarEquipo(id, req.sesion!.usuarioId);
  if (!equipo) {
    res.status(404).json({ error: RECHAZOS["no-encontrado"][1] });
    return;
  }
  res.json(equipo);
});

// POST /equipos/:id/invitaciones   { "usuarioId": 7 }   (solo el capitán)
// A quién invitar se busca con GET /usuarios/buscar, igual que en los partidos.
equiposRutas.post("/:id/invitaciones", async (req, res) => {
  const { id } = parametrosEquipo.parse(req.params);
  const { usuarioId: invitadoId } = datosInvitarAEquipo.parse(req.body);
  const usuarioId = req.sesion!.usuarioId;
  const resultado = await invitarAEquipo(id, usuarioId, invitadoId, MAXIMO_INVITACIONES_PENDIENTES, MAXIMO_MIEMBROS);
  await responder(res, resultado, id, usuarioId, 201);
});

// POST /equipos/:id/invitaciones/aceptar   (el invitado)
equiposRutas.post("/:id/invitaciones/aceptar", async (req, res) => {
  const { id } = parametrosEquipo.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await aceptarInvitacionAEquipo(id, usuarioId, MAXIMO_MIEMBROS), id, usuarioId);
});

// POST /equipos/:id/invitaciones/rechazar   (el invitado)
// No responde el equipo: quien rechazó ya no puede verlo.
equiposRutas.post("/:id/invitaciones/rechazar", async (req, res) => {
  const { id } = parametrosEquipo.parse(req.params);
  const resultado = await rechazarInvitacionAEquipo(id, req.sesion!.usuarioId);
  if (resultado !== "ok") {
    const [codigo, mensaje] = RECHAZOS[resultado];
    res.status(codigo).json({ error: mensaje });
    return;
  }
  res.json({ rechazada: true });
});

// DELETE /equipos/:id/miembros/:usuarioId   (solo el capitán)
equiposRutas.delete("/:id/miembros/:usuarioId", async (req, res) => {
  const { id, usuarioId: miembroId } = parametrosMiembro.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await sacarMiembro(id, usuarioId, miembroId), id, usuarioId);
});

// DELETE /equipos/:id/yo   (me salgo del equipo)
// No responde el equipo: quien salió ya no puede verlo.
equiposRutas.delete("/:id/yo", async (req, res) => {
  const { id } = parametrosEquipo.parse(req.params);
  const resultado = await salirDelEquipo(id, req.sesion!.usuarioId);
  if (resultado !== "ok") {
    const [codigo, mensaje] = RECHAZOS[resultado];
    res.status(codigo).json({ error: mensaje });
    return;
  }
  res.json({ saliste: true });
});
