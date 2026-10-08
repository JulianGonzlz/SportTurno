import { z } from "zod";

// Validan los datos de las canchas y los horarios que carga el dueño.

// Sirve para crear y para editar una cancha.
export const datosCancha = z.object({
  nombre: z.string().trim().min(2).max(100),
  // Los mismos valores que acepta la base.
  deporte: z.enum(["futbol", "padel"]),
  // Cantidad TOTAL de jugadores de la cancha (fútbol 5 = 10, pádel = 4).
  cantidadJugadores: z.number().int().positive().max(100),
  // En pesos. El máximo es el de la columna NUMERIC(10,2).
  precio: z.number().positive().max(99999999),
});

// PATCH /dueno/canchas/:id/activa
export const datosActiva = z.object({
  activa: z.boolean(),
});

// Las horas viajan como texto "HH:MM", en hora de Argentina.
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const formato = { error: "debe tener el formato HH:MM, por ejemplo 18:00" };

// "18:30" -> 1110 (minutos desde las 00:00)
function aMinutos(hora: string): number {
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
}

// Sirve para crear y para editar un horario.
//
// Un horario no cruza la medianoche: para abrir hasta la 1:00 se cargan dos,
// uno hasta las 24:00 y otro desde las 00:00 del día siguiente. Por eso la
// hora de fin acepta además "24:00".
export const datosHorario = z
  .object({
    // 0 = domingo, igual que en /horarios.
    diaSemana: z.number().int().min(0).max(6),
    horaInicio: z.string().regex(HORA, formato),
    horaFin: z.string().regex(HORA, formato).or(z.literal("24:00")),
    duracionTurnoMin: z.number().int().positive().max(1440),
  })
  .refine((h) => aMinutos(h.horaFin) > aMinutos(h.horaInicio), {
    path: ["horaFin"],
    error: "tiene que ser posterior a la hora de inicio",
  })
  .refine((h) => aMinutos(h.horaFin) - aMinutos(h.horaInicio) >= h.duracionTurnoMin, {
    path: ["duracionTurnoMin"],
    error: "el horario no alcanza para un turno completo",
  });

export type DatosCancha = z.infer<typeof datosCancha>;
export type DatosHorario = z.infer<typeof datosHorario>;
