import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";

// Todas las respuestas de error de la API tienen la misma forma:
// { "error": "mensaje para mostrar" }

// Se ejecuta cuando ninguna ruta coincidió con el pedido.
export function rutaNoEncontrada(req: Request, res: Response) {
  res.status(404).json({ error: `No existe ${req.method} ${req.path}` });
}

// Express reconoce un manejador de errores porque recibe 4 parámetros.
// Acá cae cualquier error lanzado dentro de una ruta.
export function manejarErrores(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  // Datos inválidos enviados por el cliente (un filtro o un id mal formado): 400.
  if (err instanceof ZodError) {
    // Si falta el cuerpo entero no hay campo que nombrar: va solo el mensaje.
    const detalle = err.issues
      .map((i) => (i.path.length > 0 ? `${i.path.join(".")}: ${i.message}` : i.message))
      .join("; ");
    res.status(400).json({ error: detalle });
    return;
  }

  // El cuerpo del pedido no es un JSON bien escrito (lo detecta express.json()).
  if ((err as { type?: string }).type === "entity.parse.failed") {
    res.status(400).json({ error: "El cuerpo del pedido no es un JSON válido" });
    return;
  }

  // Cualquier otro error es nuestro: se registra en consola y al cliente
  // se le responde un 500 genérico, sin detalles internos.
  console.error(err);
  res.status(500).json({ error: "Error interno del servidor" });
}
