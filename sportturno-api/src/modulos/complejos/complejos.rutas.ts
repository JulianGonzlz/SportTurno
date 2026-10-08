import { Router } from "express";
import { datosComplejo, parametrosId } from "./complejos.esquemas";
import {
  actualizarComplejo,
  buscarComplejoDeDueno,
  crearComplejo,
  listarComplejosDeDueno,
} from "./complejos.repositorio";

// Rutas del PANEL DEL DUEÑO para sus complejos. Se montan en /dueno/complejos
// (ver app.ts), que ya exige sesión y rol dueño: acá req.sesion siempre existe
// y es de un dueño.
export const complejosRutas = Router();

// Mismo 404 si el complejo no existe o si es de otro dueño.
const NO_ENCONTRADO = { error: "Complejo no encontrado" };

// POST /dueno/complejos
complejosRutas.post("/", async (req, res) => {
  const datos = datosComplejo.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  const id = await crearComplejo(duenoId, datos);
  res.status(201).json(await buscarComplejoDeDueno(duenoId, id));
});

// GET /dueno/complejos
complejosRutas.get("/", async (req, res) => {
  res.json(await listarComplejosDeDueno(req.sesion!.usuarioId));
});

// GET /dueno/complejos/:id
complejosRutas.get("/:id", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const complejo = await buscarComplejoDeDueno(req.sesion!.usuarioId, id);
  if (!complejo) {
    res.status(404).json(NO_ENCONTRADO);
    return;
  }
  res.json(complejo);
});

// PUT /dueno/complejos/:id   (se mandan todos los campos, igual que al crear)
complejosRutas.put("/:id", async (req, res) => {
  const { id } = parametrosId.parse(req.params);
  const datos = datosComplejo.parse(req.body);
  const duenoId = req.sesion!.usuarioId;

  if (!(await actualizarComplejo(duenoId, id, datos))) {
    res.status(404).json(NO_ENCONTRADO);
    return;
  }
  res.json(await buscarComplejoDeDueno(duenoId, id));
});
