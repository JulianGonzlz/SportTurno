import { db } from "../../db";
import type { Rol } from "../../middlewares/auth";

// El repositorio es el único lugar del módulo que sabe SQL.

// Forma en que la API devuelve un usuario. No tiene el hash de la contraseña:
// las consultas de abajo nunca lo incluyen, salvo la del login.
export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  rol: Rol;
  telefono: string | null;
  // Hora de Argentina como texto sin zona: "2026-10-07T15:30:00.123456".
  creadoEn: string;
}

const COLUMNAS_USUARIO = `id, nombre, email, rol, telefono, creado_en`;

function filaAUsuario(fila: any): Usuario {
  return {
    id: fila.id,
    nombre: fila.nombre,
    email: fila.email,
    rol: fila.rol,
    telefono: fila.telefono,
    creadoEn: fila.creado_en,
  };
}

// Código de PostgreSQL para "se violó una restricción UNIQUE".
const VIOLACION_UNIQUE = "23505";

interface UsuarioNuevo {
  nombre: string;
  email: string;
  passwordHash: string;
  rol: Rol;
  telefono?: string;
}

// Devuelve null si ya existe una cuenta con ese email.
// No se consulta antes "¿existe el email?": se intenta insertar y se deja que
// decida la restricción UNIQUE de la tabla. Así dos registros simultáneos con
// el mismo email no pueden pasar los dos.
export async function crearUsuario(nuevo: UsuarioNuevo): Promise<Usuario | null> {
  try {
    const resultado = await db.query(
      `INSERT INTO usuarios (nombre, email, password_hash, rol, telefono)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING ${COLUMNAS_USUARIO}`,
      [nuevo.nombre, nuevo.email, nuevo.passwordHash, nuevo.rol, nuevo.telefono ?? null],
    );
    return filaAUsuario(resultado.rows[0]);
  } catch (err) {
    if ((err as { code?: string }).code === VIOLACION_UNIQUE) return null;
    throw err;
  }
}

// Solo para el login: es la única consulta que trae el hash, y lo devuelve
// separado del usuario para que no pueda terminar en una respuesta por descuido.
export async function buscarCredenciales(
  email: string,
): Promise<{ usuario: Usuario; passwordHash: string } | null> {
  const resultado = await db.query(
    `SELECT ${COLUMNAS_USUARIO}, password_hash FROM usuarios WHERE email = $1`,
    [email],
  );
  const fila = resultado.rows[0];
  return fila ? { usuario: filaAUsuario(fila), passwordHash: fila.password_hash } : null;
}

export async function buscarUsuarioPorId(id: number): Promise<Usuario | null> {
  const resultado = await db.query(`SELECT ${COLUMNAS_USUARIO} FROM usuarios WHERE id = $1`, [id]);
  const fila = resultado.rows[0];
  return fila ? filaAUsuario(fila) : null;
}
