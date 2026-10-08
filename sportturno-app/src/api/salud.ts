import { pedir } from './cliente';

export interface Salud {
  ok: boolean;
  baseDeDatos: string;
}

// GET /salud: confirma que la app llega a la API y la API a la base.
export function obtenerSalud(): Promise<Salud> {
  return pedir<Salud>('/salud');
}
