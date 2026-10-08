import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";

// Un token (JWT) es un texto firmado con el secreto del .env. Adentro lleva el
// id y el rol del usuario y una fecha de vencimiento. Cualquiera puede leerlo,
// pero solo la API puede fabricarlo: si alguien lo modifica, la firma no coincide.

export type Rol = "jugador" | "dueno";

// Lo que el middleware deja disponible en req.sesion para las rutas protegidas.
export interface Sesion {
  usuarioId: number;
  rol: Rol;
}

// Le avisa a TypeScript que los pedidos pueden traer "sesion".
declare global {
  namespace Express {
    interface Request {
      sesion?: Sesion;
    }
  }
}

export function firmarToken(sesion: Sesion): string {
  return jwt.sign({ rol: sesion.rol }, config.jwtSecreto, {
    subject: String(sesion.usuarioId),
    expiresIn: config.jwtDuracion,
    algorithm: "HS256",
  });
}

// Middleware de las rutas protegidas. Espera el encabezado
//   Authorization: Bearer <token>
// Si el token falta, está vencido o fue alterado responde 401 y la ruta no se ejecuta.
export function requerirSesion(req: Request, res: Response, next: NextFunction) {
  const [tipo, token] = (req.headers.authorization ?? "").split(" ");
  if (tipo !== "Bearer" || !token) {
    res.status(401).json({ error: "Tenés que iniciar sesión" });
    return;
  }

  try {
    // "algorithms" fija el único algoritmo aceptado, para que nadie pueda
    // presentar un token firmado de otra manera.
    const datos = jwt.verify(token, config.jwtSecreto, { algorithms: ["HS256"] });
    const usuarioId = typeof datos === "object" ? Number(datos.sub) : NaN;
    if (!Number.isInteger(usuarioId)) throw new Error("token sin usuario");

    req.sesion = { usuarioId, rol: (datos as jwt.JwtPayload).rol };
    next();
  } catch {
    res.status(401).json({ error: "La sesión venció o no es válida. Iniciá sesión de nuevo." });
  }
}

// Sesión OPCIONAL: para rutas que funcionan con o sin cuenta, pero muestran
// algo más si hay sesión (por ejemplo el detalle de un partido).
// Con un token válido deja req.sesion cargado; sin token, o con uno vencido o
// alterado, sigue como invitado. Nunca responde 401.
export function sesionOpcional(req: Request, _res: Response, next: NextFunction) {
  const [tipo, token] = (req.headers.authorization ?? "").split(" ");
  if (tipo === "Bearer" && token) {
    try {
      const datos = jwt.verify(token, config.jwtSecreto, { algorithms: ["HS256"] });
      const usuarioId = typeof datos === "object" ? Number(datos.sub) : NaN;
      if (Number.isInteger(usuarioId)) {
        req.sesion = { usuarioId, rol: (datos as jwt.JwtPayload).rol };
      }
    } catch {
      // Token que no sirve: se lo ignora y el pedido sigue como invitado.
    }
  }
  next();
}

// Para las rutas que además exigen un rol. Va DESPUÉS de requerirSesion:
//   rutas.post("/", requerirSesion, requerirRol("dueno"), ...)
// 401 es "no sé quién sos"; 403 es "sé quién sos, pero no podés hacer esto".
export function requerirRol(...roles: Rol[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.sesion || !roles.includes(req.sesion.rol)) {
      res.status(403).json({ error: "Tu cuenta no tiene permiso para hacer esto" });
      return;
    }
    next();
  };
}
