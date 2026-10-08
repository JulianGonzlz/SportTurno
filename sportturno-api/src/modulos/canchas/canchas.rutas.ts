import { Router } from "express";
import { consultaHorarios, filtrosCanchas, parametrosCancha } from "./canchas.esquemas";
import { buscarCanchaPorId, listarCanchas, listarTurnos } from "./canchas.repositorio";

// Rutas PÚBLICAS de canchas: no piden token.
export const canchasRutas = Router();

// GET /canchas?deporte=futbol&jugadores=10
canchasRutas.get("/", async (req, res) => {
  const filtros = filtrosCanchas.parse(req.query);
  res.json(await listarCanchas(filtros));
});

// GET /canchas/:id
canchasRutas.get("/:id", async (req, res) => {
  const { id } = parametrosCancha.parse(req.params);
  const cancha = await buscarCanchaPorId(id);
  if (!cancha) {
    // Mismo 404 si no existe o si está desactivada.
    res.status(404).json({ error: "Cancha no encontrada" });
    return;
  }
  res.json(cancha);
});

// GET /canchas/:id/horarios?fecha=2026-10-10
canchasRutas.get("/:id/horarios", async (req, res) => {
  const { id } = parametrosCancha.parse(req.params);
  const { fecha } = consultaHorarios.parse(req.query);
  const cancha = await buscarCanchaPorId(id);
  if (!cancha) {
    res.status(404).json({ error: "Cancha no encontrada" });
    return;
  }
  // El precio es el de la cancha: hoy todos sus turnos valen lo mismo.
  res.json({ canchaId: id, fecha, precio: cancha.precio, turnos: await listarTurnos(id, fecha) });
});
