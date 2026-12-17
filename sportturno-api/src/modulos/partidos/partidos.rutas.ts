import { Router, type Response } from "express";
import { requerirSesion, sesionOpcional } from "../../middlewares/auth";
import { crearLimiteDeIntentos } from "../../middlewares/intentos";
import { buscarCanchaPorId } from "../canchas/canchas.repositorio";
import { buscarEquipoDeCapitan } from "../equipos/equipos.repositorio";
import {
  consultaBusqueda,
  datosCodigo,
  datosDesafio,
  datosInvitar,
  datosPartido,
  datosVincular,
  filtrosPartidos,
  parametrosDesafio,
  parametrosParticipante,
  parametrosPartido,
} from "./partidos.esquemas";
import {
  aceptarDesafio,
  aceptarInvitacion,
  desafiar,
  listarDesafios,
  rechazarDesafio,
  retirarDesafio,
  retirarRival,
  anotarse,
  bajarse,
  buscarCodigo,
  buscarPartido,
  buscarUsuarios,
  cancelarPartido,
  crearPartido,
  entrarConCodigo,
  invitar,
  listarInvitacionesDeUsuario,
  listarPartidosDeUsuario,
  listarPartidosPublicos,
  rechazarInvitacion,
  regenerarCodigo,
  sacarParticipante,
  vincularReserva,
  type Motivo,
} from "./partidos.repositorio";

// --- Topes, fáciles de cambiar ---

// Cuántos partidos por jugarse (futuros y no cancelados) puede tener creados
// un usuario a la vez. Evita que una sola persona llene el listado público.
const MAXIMO_PARTIDOS_CREADOS = 5;

// Cuántas invitaciones SIN RESPONDER puede tener un partido a la vez. Cuando
// alguien acepta o rechaza, se libera un lugar para invitar a otro.
const MAXIMO_INVITACIONES_PENDIENTES = 20;

// Cuántos desafíos SIN RESPONDER puede tener un "busco rival" a la vez.
const MAXIMO_DESAFIOS_PENDIENTES = 10;

// Cuántos resultados devuelve como máximo la búsqueda de usuarios.
const MAXIMO_RESULTADOS_DE_BUSQUEDA = 10;

// Códigos de invitación: cuántos intentos FALLIDOS se permiten cada 15
// minutos. Con 5 por usuario, adivinar uno entre más de un billón no es
// viable. El de la IP es más alto porque varias personas pueden compartir
// una misma red (un club, una casa).
const VENTANA_DE_INTENTOS_MS = 15 * 60 * 1000;
const intentosPorUsuario = crearLimiteDeIntentos(5, VENTANA_DE_INTENTOS_MS);
const intentosPorIp = crearLimiteDeIntentos(20, VENTANA_DE_INTENTOS_MS);

// Rutas de partidos. Cada una dice si es pública, con sesión opcional o
// protegida: en este módulo conviven las tres.
export const partidosRutas = Router();

// Mismo mensaje para todo lo que falla con un código: que no exista, que esté
// mal escrito o que esa persona no pueda usarlo. Así no se revela nada.
const CODIGO_INVALIDO = "El código no es válido";

// Qué se responde por cada motivo de rechazo: código HTTP y mensaje.
// 404: no existe (o es privado y no es tuyo). 409: existe, pero en su estado
// actual no admite la acción. 400: los datos enviados no sirven para esto.
const RECHAZOS: Record<Motivo, [number, string]> = {
  "no-encontrado": [404, "Partido no encontrado"],
  "ya-anotado": [409, "Ya estás anotado en este partido"],
  "no-anotado": [409, "No estás anotado en este partido"],
  "no-admitido": [409, "No podés anotarte a este partido. Pedile a quien lo organiza que te invite."],
  "es-creador": [409, "Creaste este partido y no podés bajarte. Si no vas a jugar, cancelalo."],
  cancelado: [409, "El partido fue cancelado"],
  empezado: [409, "El partido ya empezó"],
  completo: [409, "Partido completo: ya no queda lugar"],
  "ya-vinculado": [409, "El partido ya tiene una reserva vinculada"],
  "reserva-no-encontrada": [404, "Reserva no encontrada"],
  "reserva-no-confirmada": [409, "Esa reserva está cancelada"],
  "reserva-en-otro-partido": [409, "Esa reserva ya está vinculada a otro partido"],
  "reserva-de-otro-deporte": [400, "La reserva es de una cancha de otro deporte"],
  "reserva-de-otro-horario": [400, "La reserva no es para el día y la hora del partido"],
  "reserva-de-otra-cancha": [400, "La reserva es de una cancha distinta a la elegida para el partido"],
  "invitar-a-si-mismo": [400, "No podés invitarte a vos mismo"],
  "usuario-no-encontrado": [404, "Usuario no encontrado"],
  "ya-invitado": [409, "Ese jugador ya está invitado y todavía no respondió"],
  "invitado-ya-anotado": [409, "Ese jugador ya está anotado en el partido"],
  "tope-de-invitaciones": [
    409,
    `El partido ya tiene ${MAXIMO_INVITACIONES_PENDIENTES} invitaciones sin responder, que es el máximo`,
  ],
  "sin-invitacion": [404, "No tenés una invitación pendiente a este partido"],
  "sacar-a-si-mismo": [400, "No podés sacarte a vos mismo. Si no vas a jugar, cancelá el partido."],
  "participante-no-encontrado": [404, "Ese jugador no está anotado en el partido"],
  "codigo-invalido": [404, CODIGO_INVALIDO],
  // --- Partidos entre equipos ---
  "de-equipos": [409, "Este partido se juega entre equipos: entrá con tu equipo"],
  "no-es-de-equipos": [409, "Este partido no es entre equipos: no se puede desafiar"],
  "no-es-del-equipo": [
    409,
    "Este partido se juega entre equipos: solo pueden anotarse los jugadores de los equipos que juegan",
  ],
  "equipo-completo": [409, "Tu equipo ya está completo"],
  "equipo-no-encontrado": [404, "Equipo no encontrado"],
  "equipo-de-otro-deporte": [400, "El equipo es de otro deporte"],
  "desafiar-al-propio-equipo": [400, "No podés desafiar al partido con el mismo equipo que lo publicó"],
  "ya-tiene-rival": [409, "El partido ya tiene rival"],
  "ya-desafiado": [409, "Tu equipo ya desafió a este partido"],
  "tope-de-desafios": [
    409,
    `El partido ya tiene ${MAXIMO_DESAFIOS_PENDIENTES} desafíos sin responder, que es el máximo`,
  ],
  "equipo-ocupado": [409, "Ese equipo ya tiene otro partido a esa misma hora"],
  "desafio-no-encontrado": [404, "Desafío no encontrado"],
  "desafio-no-pendiente": [409, "Ese desafío ya fue respondido o retirado"],
};

function rechazar(res: Response, motivo: Motivo) {
  const [codigo, mensaje] = RECHAZOS[motivo];
  res.status(codigo).json({ error: mensaje });
}

// Responde el partido actualizado si salió bien, o el rechazo que corresponda.
async function responder(res: Response, resultado: "ok" | Motivo, id: number, usuarioId: number, estado = 200) {
  if (resultado !== "ok") {
    rechazar(res, resultado);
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
  const entreEquipos = datos.modo === "equipo_vs_equipo";

  let cupoMaximo = datos.cupoMaximo;
  let equipoLocalId: number | null = null;

  if (entreEquipos) {
    // "Busco rival": lo publica el capitán de un equipo, con ese equipo.
    if (datos.equipoLocalId == null) {
      res.status(400).json({ error: "equipoLocalId: es obligatorio en un partido entre equipos" });
      return;
    }
    // Tiene que ser un equipo del que soy capitán. Si no, "no existe".
    const equipo = await buscarEquipoDeCapitan(datos.equipoLocalId, usuarioId);
    if (!equipo) {
      res.status(404).json({ error: "Equipo no encontrado" });
      return;
    }
    if (equipo.deporte !== datos.deporte) {
      res.status(400).json({ error: "El equipo es de otro deporte" });
      return;
    }
    equipoLocalId = equipo.id;
  } else if (datos.visibilidad === undefined) {
    res.status(400).json({ error: "visibilidad: es obligatoria (publico o privado)" });
    return;
  }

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
  // Entre equipos, el cupo es el TOTAL de jugadores y cada equipo aporta la
  // mitad: tiene que ser par. (También lo exige la base.)
  if (entreEquipos && cupoMaximo % 2 !== 0) {
    res.status(400).json({
      error: "cupoMaximo: en un partido entre equipos tiene que ser par, porque cada equipo aporta la mitad",
    });
    return;
  }

  const resultado = await crearPartido(
    {
      creadorId: usuarioId,
      modo: datos.modo,
      equipoLocalId,
      deporte: datos.deporte,
      // Un partido entre equipos es siempre público.
      visibilidad: entreEquipos ? "publico" : datos.visibilidad!,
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
  if (resultado === "equipo-ocupado") {
    rechazar(res, "equipo-ocupado");
    return;
  }

  res.status(201).json(await buscarPartido(resultado.id, usuarioId));
});

// GET /partidos/mios   (protegida)
// Va ANTES de "/:id": si no, Express tomaría "mios" como si fuera un id.
partidosRutas.get("/mios", requerirSesion, async (req, res) => {
  res.json(await listarPartidosDeUsuario(req.sesion!.usuarioId));
});

// POST /partidos/codigo/entrar   { "codigo": "a1b2c3d4e5" }   (protegida)
// Entra al partido como confirmado. No hace falta estar invitado ni que el
// partido sea público: tener el código alcanza.
partidosRutas.post("/codigo/entrar", requerirSesion, async (req, res) => {
  const usuarioId = req.sesion!.usuarioId;
  const claveUsuario = `u:${usuarioId}`;
  const claveIp = `ip:${req.ip}`;

  // Contra quien prueba códigos al azar: pasado el límite de fallos no se
  // mira ni siquiera si el código es bueno, hasta que pasen los 15 minutos.
  if (intentosPorUsuario.bloqueado(claveUsuario) || intentosPorIp.bloqueado(claveIp)) {
    res.status(429).json({ error: "Demasiados intentos con códigos que no son válidos. Probá de nuevo en unos minutos." });
    return;
  }

  // Los códigos se guardan en minúsculas: se acepta igual si lo escriben en mayúsculas.
  const { codigo } = datosCodigo.parse(req.body);
  const resultado = await entrarConCodigo(codigo.toLowerCase(), usuarioId);

  if (typeof resultado === "string") {
    // Solo cuenta como intento fallido el código que no sirve. "Partido
    // completo" o "cancelado" son respuestas a un código que sí era bueno.
    if (resultado === "codigo-invalido") {
      intentosPorUsuario.registrarFallo(claveUsuario);
      intentosPorIp.registrarFallo(claveIp);
    }
    rechazar(res, resultado);
    return;
  }
  res.json(await buscarPartido(resultado.id, usuarioId));
});

// GET /partidos/:id   (sesión OPCIONAL)
// Un partido público lo ve cualquiera. Uno privado, solo su creador, sus
// participantes y sus invitados: para el resto responde 404, igual que si no
// existiera.
partidosRutas.get("/:id", sesionOpcional, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const partido = await buscarPartido(id, req.sesion?.usuarioId ?? null);
  if (!partido) {
    rechazar(res, "no-encontrado");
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

// --- Invitaciones (todas protegidas) ---

// POST /partidos/:id/invitaciones   { "usuarioId": 7 }   (solo el creador)
// Deja al usuario como "invitado". Responde el partido, que para el creador
// incluye la lista de invitados.
partidosRutas.post("/:id/invitaciones", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const { usuarioId: invitadoId } = datosInvitar.parse(req.body);
  const usuarioId = req.sesion!.usuarioId;
  const resultado = await invitar(id, usuarioId, invitadoId, MAXIMO_INVITACIONES_PENDIENTES);
  await responder(res, resultado, id, usuarioId, 201);
});

// POST /partidos/:id/invitaciones/aceptar   (el invitado)
partidosRutas.post("/:id/invitaciones/aceptar", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await aceptarInvitacion(id, usuarioId), id, usuarioId);
});

// POST /partidos/:id/invitaciones/rechazar   (el invitado)
// No responde el partido: si era privado, quien rechazó ya no puede verlo.
partidosRutas.post("/:id/invitaciones/rechazar", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const resultado = await rechazarInvitacion(id, req.sesion!.usuarioId);
  if (resultado !== "ok") {
    rechazar(res, resultado);
    return;
  }
  res.json({ rechazada: true });
});

// GET /partidos/:id/codigo   (solo el creador)
partidosRutas.get("/:id/codigo", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const codigo = await buscarCodigo(id, req.sesion!.usuarioId);
  if (codigo === null) {
    rechazar(res, "no-encontrado");
    return;
  }
  if (codigo === "de-equipos") {
    rechazar(res, "de-equipos");
    return;
  }
  res.json({ codigo });
});

// POST /partidos/:id/codigo/regenerar   (solo el creador)
// Devuelve el código nuevo. El anterior deja de funcionar en el acto.
partidosRutas.post("/:id/codigo/regenerar", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const codigo = await regenerarCodigo(id, req.sesion!.usuarioId);
  if (codigo === null) {
    rechazar(res, "no-encontrado");
    return;
  }
  if (codigo === "de-equipos") {
    rechazar(res, "de-equipos");
    return;
  }
  res.json({ codigo });
});

// DELETE /partidos/:id/participantes/:usuarioId   (solo el creador)
partidosRutas.delete("/:id/participantes/:usuarioId", requerirSesion, async (req, res) => {
  const { id, usuarioId: participanteId } = parametrosParticipante.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await sacarParticipante(id, usuarioId, participanteId), id, usuarioId);
});

// --- Partidos entre equipos: desafíos (todas protegidas) ---
// Quien no es el capitán que corresponde recibe 404, igual que en el resto.

// POST /partidos/:id/desafios   { "equipoId": 4 }   (capitán de otro equipo)
partidosRutas.post("/:id/desafios", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const { equipoId } = datosDesafio.parse(req.body);
  const resultado = await desafiar(id, req.sesion!.usuarioId, equipoId, MAXIMO_DESAFIOS_PENDIENTES);
  if (typeof resultado === "string") {
    rechazar(res, resultado);
    return;
  }
  res.status(201).json({ id: resultado.id, estado: "pendiente", equipoId });
});

// GET /partidos/:id/desafios   (solo el capitán local)
partidosRutas.get("/:id/desafios", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const desafios = await listarDesafios(id, req.sesion!.usuarioId);
  if (desafios === null) {
    rechazar(res, "no-encontrado");
    return;
  }
  res.json(desafios);
});

// POST /partidos/:id/desafios/:desafioId/aceptar   (solo el capitán local)
// Ese equipo pasa a ser el rival y los demás desafíos quedan rechazados.
partidosRutas.post("/:id/desafios/:desafioId/aceptar", requerirSesion, async (req, res) => {
  const { id, desafioId } = parametrosDesafio.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await aceptarDesafio(id, usuarioId, desafioId), id, usuarioId);
});

// POST /partidos/:id/desafios/:desafioId/rechazar   (solo el capitán local)
partidosRutas.post("/:id/desafios/:desafioId/rechazar", requerirSesion, async (req, res) => {
  const { id, desafioId } = parametrosDesafio.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await rechazarDesafio(id, usuarioId, desafioId), id, usuarioId);
});

// DELETE /partidos/:id/desafios/:desafioId   (el capitán que desafió, mientras esté pendiente)
partidosRutas.delete("/:id/desafios/:desafioId", requerirSesion, async (req, res) => {
  const { id, desafioId } = parametrosDesafio.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await retirarDesafio(id, usuarioId, desafioId), id, usuarioId);
});

// POST /partidos/:id/rival/retirarse   (solo el capitán del equipo rival)
// El partido vuelve a "buscando rival" y se sacan los jugadores del rival.
partidosRutas.post("/:id/rival/retirarse", requerirSesion, async (req, res) => {
  const { id } = parametrosPartido.parse(req.params);
  const usuarioId = req.sesion!.usuarioId;
  await responder(res, await retirarRival(id, usuarioId), id, usuarioId);
});

// Rutas que no empiezan con /partidos pero son parte de las invitaciones.
// Se montan en app.ts.

// GET /invitaciones/mias   (protegida)
export const invitacionesRutas = Router();
invitacionesRutas.get("/mias", requerirSesion, async (req, res) => {
  res.json(await listarInvitacionesDeUsuario(req.sesion!.usuarioId));
});

// GET /usuarios/buscar?q=ana   (protegida)
// Para elegir a quién invitar. Devuelve solo id y nombre.
export const usuariosRutas = Router();
usuariosRutas.get("/buscar", requerirSesion, async (req, res) => {
  const { q } = consultaBusqueda.parse(req.query);
  res.json(await buscarUsuarios(q, req.sesion!.usuarioId, MAXIMO_RESULTADOS_DE_BUSQUEDA));
});
