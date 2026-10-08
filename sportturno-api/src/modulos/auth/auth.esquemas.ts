import { z } from "zod";

// Validan el cuerpo (JSON) de los pedidos de cuentas. Si algo no cumple, zod
// lanza un error que el manejador de errores transforma en un 400.

// El email se guarda siempre en minúsculas y sin espacios alrededor, para que
// "Ana@Mail.com" y "ana@mail.com" sean la misma cuenta.
const email = z.string().trim().toLowerCase().pipe(z.email().max(254));

// POST /auth/registro
export const datosRegistro = z.object({
  nombre: z.string().trim().min(2).max(80),
  email,
  // Mínimo 8 caracteres. El máximo evita que alguien mande un texto enorme
  // para hacer trabajar de más al servidor al calcular el hash.
  contrasena: z.string().min(8).max(200),
  rol: z.enum(["jugador", "dueno"]),
  telefono: z.string().trim().min(6).max(30).optional(),
});

// POST /auth/login
// Acá no se exige el mínimo de 8: una contraseña incorrecta tiene que responder
// "email o contraseña incorrectos", no un error de validación.
export const datosLogin = z.object({
  email,
  contrasena: z.string().min(1).max(200),
});

export type DatosRegistro = z.infer<typeof datosRegistro>;
