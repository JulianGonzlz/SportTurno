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

// POST /partidos
export const datosPartido = z.object({
  deporte: z.enum(["futbol", "padel"]),
  visibilidad: z.enum(["publico", "privado"]),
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

export type FiltrosPartidos = z.infer<typeof filtrosPartidos>;
