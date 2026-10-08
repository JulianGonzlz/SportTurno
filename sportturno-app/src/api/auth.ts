import { pedir } from './cliente';

// Tipos y pedidos de cuentas. Las formas son las mismas que devuelve la API
// (sportturno-api/src/modulos/auth).

export type Rol = 'jugador' | 'dueno';

export interface Usuario {
  id: number;
  nombre: string;
  email: string;
  rol: Rol;
  telefono: string | null;
  creadoEn: string;
}

// Lo que responden el registro y el login.
export interface SesionIniciada {
  usuario: Usuario;
  // Se guarda en el teléfono y cliente.ts lo manda en los pedidos protegidos.
  token: string;
}

export interface DatosRegistro {
  nombre: string;
  email: string;
  contrasena: string;
  rol: Rol;
  // Opcional: si no se cargó, no se manda.
  telefono?: string;
}

// POST /auth/registro
export function registrar(datos: DatosRegistro): Promise<SesionIniciada> {
  return pedir<SesionIniciada>('/auth/registro', { metodo: 'POST', cuerpo: datos });
}

// POST /auth/login
export function iniciarSesion(email: string, contrasena: string): Promise<SesionIniciada> {
  return pedir<SesionIniciada>('/auth/login', { metodo: 'POST', cuerpo: { email, contrasena } });
}

// GET /yo (protegida): el usuario de la sesión. Responde 401 si el token venció.
export function obtenerYo(): Promise<Usuario> {
  return pedir<Usuario>('/yo', { protegida: true });
}
