import { db } from "../../db";
import type { DatosComplejo } from "./complejos.esquemas";

// El repositorio es el único lugar del módulo que sabe SQL.
//
// Regla de todo el panel del dueño: cada consulta lleva "dueno_id = <el del
// token>". Así el complejo de otro dueño se comporta igual que uno que no existe.

export interface Complejo {
  id: number;
  nombre: string;
  direccion: string;
  latitud: number;
  longitud: number;
  telefono: string | null;
  creadoEn: string;
  // Cuántas canchas tiene cargadas (activas o no).
  cantidadCanchas: number;
}

const SELECT_COMPLEJOS = `
  SELECT co.id,
         co.nombre,
         co.direccion,
         co.latitud,
         co.longitud,
         co.telefono,
         co.creado_en,
         (SELECT count(*)::int FROM canchas c WHERE c.complejo_id = co.id) AS cantidad_canchas
  FROM complejos co
  WHERE co.dueno_id = $1
`;

function filaAComplejo(fila: any): Complejo {
  return {
    id: fila.id,
    nombre: fila.nombre,
    direccion: fila.direccion,
    latitud: fila.latitud,
    longitud: fila.longitud,
    telefono: fila.telefono,
    creadoEn: fila.creado_en,
    cantidadCanchas: fila.cantidad_canchas,
  };
}

export async function listarComplejosDeDueno(duenoId: number): Promise<Complejo[]> {
  const resultado = await db.query(`${SELECT_COMPLEJOS} ORDER BY co.nombre, co.id`, [duenoId]);
  return resultado.rows.map(filaAComplejo);
}

// Devuelve null si no existe o si es de otro dueño.
export async function buscarComplejoDeDueno(duenoId: number, id: number): Promise<Complejo | null> {
  const resultado = await db.query(`${SELECT_COMPLEJOS} AND co.id = $2`, [duenoId, id]);
  const fila = resultado.rows[0];
  return fila ? filaAComplejo(fila) : null;
}

// Devuelve el id del complejo creado.
export async function crearComplejo(duenoId: number, datos: DatosComplejo): Promise<number> {
  const resultado = await db.query(
    `INSERT INTO complejos (dueno_id, nombre, direccion, latitud, longitud, telefono)
     VALUES ($1, $2, $3, $4, $5, $6)
     RETURNING id`,
    [duenoId, datos.nombre, datos.direccion, datos.latitud, datos.longitud, datos.telefono ?? null],
  );
  return resultado.rows[0].id;
}

// Devuelve false si no existe o si es de otro dueño (no cambia nada).
export async function actualizarComplejo(duenoId: number, id: number, datos: DatosComplejo): Promise<boolean> {
  const resultado = await db.query(
    `UPDATE complejos
     SET nombre = $3, direccion = $4, latitud = $5, longitud = $6, telefono = $7
     WHERE dueno_id = $1 AND id = $2`,
    [duenoId, id, datos.nombre, datos.direccion, datos.latitud, datos.longitud, datos.telefono ?? null],
  );
  return resultado.rowCount === 1;
}
