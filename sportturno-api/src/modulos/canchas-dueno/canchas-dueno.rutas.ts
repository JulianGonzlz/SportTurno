import { Router } from "express";
import { parametrosId } from "../complejos/complejos.esquemas";
import { buscarComplejoDeDueno } from "../complejos/complejos.repositorio";
import { datosActiva, datosCancha, datosHorario } from "./canchas-dueno.esquemas";
import {
  actualizarCancha,
  actualizarHorario,
  borrarHorario,
  buscarCanchaDeDueno,
  buscarHorarioDeDueno,
  cambiarActiva,
  crearCancha,
  crearHorario,
  listarCanchasDeComplejo,
  listarHorariosDeCancha,
} from "./canchas-dueno.repositorio";

// Rutas del PANEL DEL DUEÑO para sus canchas y horarios. Se montan en /dueno
// (ver app.ts), que ya exige sesión y rol dueño.
//
// Las rutas públicas de canchas (/canchas) están en otro módulo y no cambian.
export const canchasDeDuenoRutas = Router();

// Mismo 404 si no existe o si es de otro dueño: no se revela que existe.
const COMPLEJO_NO_ENCONTRADO = { error: "Complejo no encontrado" };
const CANCHA_NO_ENCONTRADA = { error: "Cancha no encontrada" };
const HORARIO_NO_ENCONTRADO = { error: "Horario no encontrado" };
const HORARIO_SUPERPUESTO = { error: "Ese horario se superpone con otro de la misma cancha ese día" };

// --- Canchas ---

// GET /dueno/complejos/:id/canchas
canchasDeDuenoRutas.get("/complejos/:id/canchas", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const duenoId = req.sesion!.usuarioId;

  if (!(await buscarComplejoDeDueno(duenoId, id))) {
    res.status(404).json(COMPLEJO_NO_ENCONTRADO);
    return;
  }
  res.json(await listarCanchasDeComplejo(duenoId, id));
});

// POST /dueno/complejos/:id/canchas
canchasDeDuenoRutas.post("/complejos/:id/canchas", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const datos = datosCancha.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  const canchaId = await crearCancha(duenoId, id, datos);
  if (canchaId === null) {
    res.status(404).json(COMPLEJO_NO_ENCONTRADO);
    return;
  }
  res.status(201).json(await buscarCanchaDeDueno(duenoId, canchaId));
});

// GET /dueno/canchas/:id
canchasDeDuenoRutas.get("/canchas/:id", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const cancha = await buscarCanchaDeDueno(req.sesion!.usuarioId, id);
  if (!cancha) {
    res.status(404).json(CANCHA_NO_ENCONTRADA);
    return;
  }
  res.json(cancha);
});

// PUT /dueno/canchas/:id   (se mandan todos los campos, igual que al crear)
canchasDeDuenoRutas.put("/canchas/:id", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const datos = datosCancha.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  if (!(await actualizarCancha(duenoId, id, datos))) {
    res.status(404).json(CANCHA_NO_ENCONTRADA);
    return;
  }
  res.json(await buscarCanchaDeDueno(duenoId, id));
});

// PATCH /dueno/canchas/:id/activa   { "activa": false }
// Desactivar saca la cancha de las pantallas públicas, pero NO cancela las
// reservas que ya tiene. La respuesta trae "reservasFuturas" para que el
// dueño sepa cuántas siguen en pie.
canchasDeDuenoRutas.patch("/canchas/:id/activa", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const { activa } = datosActiva.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  if (!(await cambiarActiva(duenoId, id, activa))) {
    res.status(404).json(CANCHA_NO_ENCONTRADA);
    return;
  }
  res.json(await buscarCanchaDeDueno(duenoId, id));
});

// --- Horarios ---

// GET /dueno/canchas/:id/horarios
canchasDeDuenoRutas.get("/canchas/:id/horarios", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const duenoId = req.sesion!.usuarioId;

  if (!(await buscarCanchaDeDueno(duenoId, id))) {
    res.status(404).json(CANCHA_NO_ENCONTRADA);
    return;
  }
  res.json(await listarHorariosDeCancha(duenoId, id));
});

// POST /dueno/canchas/:id/horarios
canchasDeDuenoRutas.post("/canchas/:id/horarios", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const datos = datosHorario.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  const horarioId = await crearHorario(duenoId, id, datos);
  if (horarioId === null) {
    res.status(404).json(CANCHA_NO_ENCONTRADA);
    return;
  }
  if (horarioId === "superpuesto") {
    res.status(409).json(HORARIO_SUPERPUESTO);
    return;
  }
  res.status(201).json(await buscarHorarioDeDueno(duenoId, horarioId));
});

// PUT /dueno/horarios/:id
// Cambiar un horario no toca las reservas ya hechas.
canchasDeDuenoRutas.put("/horarios/:id", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const datos = datosHorario.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  const resultado = await actualizarHorario(duenoId, id, datos);
  if (resultado === "superpuesto") {
    res.status(409).json(HORARIO_SUPERPUESTO);
    return;
  }
  if (!resultado) {
    res.status(404).json(HORARIO_NO_ENCONTRADO);
    return;
  }
  res.json(await buscarHorarioDeDueno(duenoId, id));
});

// DELETE /dueno/horarios/:id
// Borrar un horario no toca las reservas ya hechas. Responde 204: salió bien
// y no hay nada que devolver.
canchasDeDuenoRutas.delete("/horarios/:id", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  if (!(await borrarHorario(req.sesion!.usuarioId, id))) {
    res.status(404).json(HORARIO_NO_ENCONTRADO);
    return;
  }
  res.status(204).end();
});
