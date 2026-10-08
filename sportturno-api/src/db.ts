import { Pool, types } from "pg";
import { config } from "./config";

// --- Fechas y horas: todo en hora de Argentina, sin conversiones ---
// Por defecto el driver convierte TIMESTAMP y DATE a objetos Date de
// JavaScript usando la zona de la máquina donde corre Node, y al pasarlos a
// JSON los corre a UTC (3 horas de diferencia). Para evitarlo se devuelven
// como texto, tal cual están guardados: "2026-10-10T20:00:00" y "2026-10-10".
types.setTypeParser(types.builtins.TIMESTAMP, (valor) => valor.replace(" ", "T"));
types.setTypeParser(types.builtins.DATE, (valor) => valor);

// Un "pool" mantiene varias conexiones abiertas y las presta a cada consulta.
// Abrir una conexión nueva por pedido sería lento; por eso hay un solo pool
// para toda la API y el resto del código hace db.query(...).
export const db = new Pool({
  connectionString: config.databaseUrl,
  // Cada conexión trabaja en hora de Argentina, así now() y CURRENT_DATE
  // coinciden con lo que ve el usuario.
  options: "-c timezone=America/Argentina/Buenos_Aires",
});

// Si la base se reinicia, las conexiones en espera se cortan y el pool lo
// avisa con un evento "error". Sin este listener, Node cierra toda la API;
// con él solo se registra, y el pool abre conexiones nuevas cuando hagan falta.
db.on("error", (err) => {
  console.error("Se perdió una conexión con la base:", err.message);
});
