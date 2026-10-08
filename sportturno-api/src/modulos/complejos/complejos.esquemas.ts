import { z } from "zod";
import { ENTERO_MAXIMO } from "../canchas/canchas.esquemas";

// Validan los datos de los complejos. Si algo no cumple, zod lanza un error
// que el manejador de errores transforma en un 400.

// Sirve para crear y para editar: al editar se mandan todos los campos de nuevo.
//
// z.object descarta los campos que no están en la lista. Por eso un "dueno_id"
// que mande la app no llega a ningún lado: el dueño sale siempre del token.
export const datosComplejo = z.object({
  nombre: z.string().trim().min(2).max(100),
  direccion: z.string().trim().min(3).max(200),
  latitud: z.number().min(-90).max(90),
  longitud: z.number().min(-180).max(180),
  // Opcional: puede no venir o venir como null.
  telefono: z.string().trim().min(6).max(30).nullish(),
});

// El :id de la dirección. Lo usan todas las rutas del panel del dueño.
export const parametrosId = z.object({
  id: z.coerce.number().int().positive().max(ENTERO_MAXIMO),
});

export type DatosComplejo = z.infer<typeof datosComplejo>;
