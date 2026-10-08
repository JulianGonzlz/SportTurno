import { z } from "zod";

// Los parámetros de una URL siempre llegan como texto. Estos esquemas los
// validan y los convierten al tipo correcto; si algo no cumple, zod lanza un
// error que el manejador de errores transforma en un 400.

// El máximo de un INT de PostgreSQL: un número más grande haría fallar la consulta.
export const ENTERO_MAXIMO = 2147483647;

// GET /canchas?deporte=futbol&jugadores=10  (los dos filtros son opcionales)
export const filtrosCanchas = z.object({
  deporte: z.enum(["futbol", "padel"]).optional(),
  // Cantidad TOTAL de jugadores de la cancha (fútbol 5 = 10, pádel = 4)
  jugadores: z.coerce.number().int().positive().max(ENTERO_MAXIMO).optional(),
});

// GET /canchas/:id
export const parametrosCancha = z.object({
  id: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
});

// GET /canchas/:id/horarios?fecha=2026-10-10  (la fecha es obligatoria)
// z.iso.date() exige el formato AAAA-MM-DD y que sea un día que exista.
export const consultaHorarios = z.object({
  fecha: z.iso.date({ error: "debe ser una fecha válida con formato AAAA-MM-DD, por ejemplo 2026-10-10" }),
});

export type FiltrosCanchas = z.infer<typeof filtrosCanchas>;
