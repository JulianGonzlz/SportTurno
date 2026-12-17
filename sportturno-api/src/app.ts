import express from "express";
import { z } from "zod";
import { db } from "./db";
import { requerirRol, requerirSesion } from "./middlewares/auth";
import { manejarErrores, rutaNoEncontrada } from "./middlewares/errores";
import { authRutas, yoRutas } from "./modulos/auth/auth.rutas";
import { canchasDeDuenoRutas } from "./modulos/canchas-dueno/canchas-dueno.rutas";
import { canchasRutas } from "./modulos/canchas/canchas.rutas";
import { complejosRutas } from "./modulos/complejos/complejos.rutas";
import { equiposRutas } from "./modulos/equipos/equipos.rutas";
import { invitacionesRutas, partidosRutas, usuariosRutas } from "./modulos/partidos/partidos.rutas";
import { reservasDeDuenoRutas, reservasRutas } from "./modulos/reservas/reservas.rutas";

// Mensajes de validación en español.
z.config(z.locales.es());

// app.ts arma la aplicación pero no la pone a escuchar: eso lo hace index.ts.
// Separarlos permite más adelante probar la API sin abrir un puerto.
export const app = express();

app.use(express.json());

// --- Rutas públicas (sin token) ---

// Verifica que la API esté viva y que llegue a la base.
app.get("/salud", async (_req, res) => {
  try {
    await db.query("SELECT 1");
    res.json({ ok: true, baseDeDatos: "conectada" });
  } catch (err) {
    console.error(err);
    res.status(503).json({ ok: false, baseDeDatos: "sin conexión" });
  }
});

app.use("/canchas", canchasRutas);
app.use("/auth", authRutas);

// --- Rutas protegidas (con token) ---
// Cada ruta protegida lleva el middleware requerirSesion (middlewares/auth.ts).
app.use("/yo", yoRutas);
app.use("/reservas", reservasRutas);

// --- Partidos: rutas públicas y protegidas mezcladas ---
// Cada ruta lleva su propio middleware (ver partidos.rutas.ts).
app.use("/partidos", partidosRutas);
// Invitaciones a partidos: mis invitaciones y la búsqueda de a quién invitar.
app.use("/invitaciones", invitacionesRutas);
app.use("/usuarios", usuariosRutas);

// Equipos: todas sus rutas piden token (ver equipos.rutas.ts).
app.use("/equipos", equiposRutas);

// --- Panel del dueño (con token Y rol dueño) ---
// Todo lo que empieza con /dueno pasa primero por estos dos chequeos, así
// ninguna ruta del panel puede quedar sin proteger por olvido:
// sin token → 401; con token de jugador → 403.
const panelDelDueno = express.Router();
panelDelDueno.use(requerirSesion, requerirRol("dueno"));
panelDelDueno.use("/complejos", complejosRutas);
panelDelDueno.use("/reservas", reservasDeDuenoRutas);
panelDelDueno.use(canchasDeDuenoRutas);
app.use("/dueno", panelDelDueno);

// Siempre al final: primero el 404, después el manejador de errores.
app.use(rutaNoEncontrada);
app.use(manejarErrores);
