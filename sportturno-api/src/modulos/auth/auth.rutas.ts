import argon2 from "argon2";
import { Router } from "express";
import { firmarToken, requerirSesion } from "../../middlewares/auth";
import { datosLogin, datosRegistro } from "./auth.esquemas";
import { buscarCredenciales, buscarUsuarioPorId, crearUsuario } from "./auth.repositorio";

// La contraseña nunca se guarda: se guarda su hash (argon2id), que no se puede
// revertir. Para el login se vuelve a calcular y se compara.

// Rutas PÚBLICAS de cuentas: registrarse e iniciar sesión.
export const authRutas = Router();

// POST /auth/registro
authRutas.post("/registro", async (req, res) => {
  const datos = datosRegistro.parse(req.body);
  const passwordHash = await argon2.hash(datos.contrasena);

  const usuario = await crearUsuario({
    nombre: datos.nombre,
    email: datos.email,
    passwordHash,
    rol: datos.rol,
    telefono: datos.telefono,
  });
  if (!usuario) {
    res.status(409).json({ error: "Ya existe una cuenta con ese email" });
    return;
  }

  res.status(201).json({ usuario, token: firmarToken({ usuarioId: usuario.id, rol: usuario.rol }) });
});

// Hash de una contraseña cualquiera. Se usa cuando el email no existe, para
// tardar lo mismo que con un email real y no delatar qué emails tienen cuenta.
const hashSenuelo = argon2.hash("contraseña-de-relleno");

// POST /auth/login
authRutas.post("/login", async (req, res) => {
  const datos = datosLogin.parse(req.body);
  const credenciales = await buscarCredenciales(datos.email);

  // verify lanza un error si lo guardado no es un hash de argon2 (por ejemplo
  // los usuarios del seed, que tienen "hash-de-prueba"): cuenta como incorrecta.
  const coincide = await argon2
    .verify(credenciales?.passwordHash ?? (await hashSenuelo), datos.contrasena)
    .catch(() => false);

  if (!credenciales || !coincide) {
    // Mismo mensaje si falla el email o la contraseña: no se dice cuál.
    res.status(401).json({ error: "Email o contraseña incorrectos" });
    return;
  }

  const { usuario } = credenciales;
  res.json({ usuario, token: firmarToken({ usuarioId: usuario.id, rol: usuario.rol }) });
});

// Ruta PROTEGIDA: pide token. Se monta en /yo (ver app.ts).
export const yoRutas = Router();

// GET /yo
yoRutas.get("/", requerirSesion, async (req, res) => {
  // Se lee de la base y no del token, para devolver los datos actuales.
  const usuario = await buscarUsuarioPorId(req.sesion!.usuarioId);
  if (!usuario) {
    // El token es válido pero la cuenta ya no existe.
    res.status(401).json({ error: "La sesión venció o no es válida. Iniciá sesión de nuevo." });
    return;
  }
  res.json(usuario);
});
