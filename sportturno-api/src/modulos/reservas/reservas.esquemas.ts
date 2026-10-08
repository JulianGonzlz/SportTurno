import { z } from "zod";
import { ENTERO_MAXIMO } from "../canchas/canchas.esquemas";

// Validan los datos de los pedidos de reservas. Si algo no cumple, zod lanza
// un error que el manejador de errores transforma en un 400.

// Horario como texto sin zona, en hora de Argentina: "2026-10-10T20:00:00".
// Se revisa la forma y que la fecha exista (no vale "2026-02-31"). Que además
// sea un turno real de la cancha lo decide la ruta, mirando la grilla.
// La hora también se revisa (no vale "25:00"). Lo usan también los partidos.
export const horario = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/, {
    error: "debe tener el formato AAAA-MM-DDTHH:MM:SS, por ejemplo 2026-10-10T20:00:00",
  })
  .refine((texto) => z.iso.date().safeParse(texto.slice(0, 10)).success, {
    error: "la fecha no existe",
  });

// POST /reservas
// No se recibe "fin": lo calcula el servidor con la duración del turno.
export const datosReserva = z.object({
  canchaId: z.number().int().positive().max(ENTERO_MAXIMO),
  inicio: horario,
});

// GET /dueno/reservas?canchaId=3&fecha=2026-10-10  (los dos filtros son opcionales)
export const filtrosReservasDeDueno = z.object({
  canchaId: z.coerce.number().int().positive().max(ENTERO_MAXIMO).optional(),
  fecha: z.iso.date({ error: "debe ser una fecha válida con formato AAAA-MM-DD, por ejemplo 2026-10-10" }).optional(),
});

// PATCH /reservas/:id/cancelar
export const parametrosReserva = z.object({
  id: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
});
