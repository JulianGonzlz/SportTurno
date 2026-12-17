import { z } from "zod";
import { ENTERO_MAXIMO } from "../canchas/canchas.esquemas";

// Validan los datos de los pedidos de equipos. Si algo no cumple, zod lanza
// un error que el manejador de errores transforma en un 400.

const id = z.coerce.number().int().positive().max(ENTERO_MAXIMO);

// POST /equipos
export const datosEquipo = z.object({
  nombre: z.string().trim().min(2).max(60),
  // Los mismos valores que acepta la base.
  deporte: z.enum(["futbol", "padel"]),
});

// El :id de la dirección.
export const parametrosEquipo = z.object({ id });

// DELETE /equipos/:id/miembros/:usuarioId
export const parametrosMiembro = z.object({ id, usuarioId: id });

// POST /equipos/:id/invitaciones
export const datosInvitarAEquipo = z.object({
  usuarioId: z.number().int().positive().max(ENTERO_MAXIMO),
});

export type DatosEquipo = z.infer<typeof datosEquipo>;
