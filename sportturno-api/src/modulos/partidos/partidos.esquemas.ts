import { z } from "zod";
import { ENTERO_MAXIMO } from "../canchas/canchas.esquemas";
import { horario } from "../reservas/reservas.esquemas";

// Validan los datos de los pedidos de partidos. Si algo no cumple, zod lanza
// un error que el manejador de errores transforma en un 400.

// Cupo de un partido: cuántos jugadores en total, contando al que lo crea.
export const CUPO_MINIMO = 2;
// Fútbol 11 son 22 jugadores; 30 deja lugar para suplentes.
export const CUPO_MAXIMO = 30;

// La columna "nivel" de la base es texto libre. Los valores permitidos se
// fijan acá, para que todos los partidos usen los mismos tres.
export const NIVELES = ["principiante", "intermedio", "avanzado"] as const;

const id = z.number().int().positive().max(ENTERO_MAXIMO);

// Los dos tipos de partido.
// - jugadores_sueltos: cada uno se anota por su cuenta.
// - equipo_vs_equipo: un equipo publica "busco rival" y juega contra otro.
const MODOS = ["jugadores_sueltos", "equipo_vs_equipo"] as const;

// POST /partidos
export const datosPartido = z.object({
  // Si no viene, es un partido de jugadores sueltos (como antes de los equipos).
  modo: z.enum(MODOS).default("jugadores_sueltos"),
  deporte: z.enum(["futbol", "padel"]),
  // Obligatoria en jugadores sueltos. Un partido entre equipos es siempre
  // público: en ese modo, lo que venga acá se ignora.
  visibilidad: z.enum(["publico", "privado"]).optional(),
  // Solo para "equipo_vs_equipo": el equipo que publica (soy su capitán).
  equipoLocalId: id.nullish(),
  // Texto sin zona, en hora de Argentina: "2026-10-10T20:00:00".
  fechaHora: horario,
  // Opcional si se elige una cancha: en ese caso se usa el de la cancha.
  cupoMaximo: z.number().int().min(CUPO_MINIMO).max(CUPO_MAXIMO).optional(),
  nivel: z.enum(NIVELES).nullish(),
  // La cancha "tentativa": la que el creador tiene pensada, todavía sin reservar.
  canchaId: id.nullish(),
});

// GET /partidos?deporte=futbol&fecha=2026-10-10  (los dos filtros son opcionales)
export const filtrosPartidos = z.object({
  // Sin "modo" se listan los de jugadores sueltos: es lo que devolvía esta
  // ruta antes de que existieran los equipos, y así nada de lo anterior cambia.
  modo: z.enum(MODOS).default("jugadores_sueltos"),
  deporte: z.enum(["futbol", "padel"]).optional(),
  fecha: z.iso.date({ error: "debe ser una fecha válida con formato AAAA-MM-DD, por ejemplo 2026-10-10" }).optional(),
});

// El :id de la dirección.
export const parametrosPartido = z.object({
  id: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
});

// POST /partidos/:id/reserva
export const datosVincular = z.object({
  reservaId: id,
});

// POST /partidos/:id/desafios   (un equipo mío desafía al que busca rival)
export const datosDesafio = z.object({
  equipoId: id,
});

// Las rutas de un desafío puntual: /partidos/:id/desafios/:desafioId/...
export const parametrosDesafio = z.object({
  id: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
  desafioId: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
});

// POST /partidos/:id/invitaciones
export const datosInvitar = z.object({
  usuarioId: id,
});

// DELETE /partidos/:id/participantes/:usuarioId
export const parametrosParticipante = z.object({
  id: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
  usuarioId: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
});

// POST /partidos/codigo/entrar
// A propósito NO se revisa acá la forma del código: uno mal escrito tiene que
// responder lo mismo que uno que no existe (404), y contar como intento fallido.
export const datosCodigo = z.object({
  codigo: z.string().trim().min(1).max(64),
});

// GET /usuarios/buscar?q=ana
// Mínimo 3 letras: con menos, la búsqueda serviría para listar a todos.
export const consultaBusqueda = z.object({
  q: z.string().trim().min(3).max(50),
});

export type FiltrosPartidos = z.infer<typeof filtrosPartidos>;
