import { ErrorApi, pedir } from './cliente';

// Tipos y pedidos de canchas. Las formas son las mismas que devuelve la API
// (sportturno-api/src/modulos/canchas/canchas.repositorio.ts).

export type Deporte = 'futbol' | 'padel';

export interface Cancha {
  id: number;
  nombre: string;
  deporte: Deporte;
  // Cantidad TOTAL de jugadores (fútbol 5 = 10, pádel = 4).
  cantidadJugadores: number;
  precio: number;
  complejo: {
    id: number;
    nombre: string;
    direccion: string;
    telefono: string | null;
    latitud: number;
    longitud: number;
  };
}

export interface Turno {
  // Hora de Argentina como texto sin zona: "2026-10-10T20:00:00".
  // No se convierte a Date: para mostrarla se recorta el texto (ver utilidades/fechas.ts).
  inicio: string;
  fin: string;
  libre: boolean;
}

export interface Horarios {
  canchaId: number;
  fecha: string;
  precio: number;
  turnos: Turno[];
}

export interface FiltrosCanchas {
  deporte: Deporte | null;
  jugadores: number | null;
}

// GET /canchas?deporte=futbol&jugadores=10  (los filtros que no están elegidos no se mandan)
export function listarCanchas(filtros: FiltrosCanchas): Promise<Cancha[]> {
  const partes: string[] = [];
  if (filtros.deporte !== null) partes.push(`deporte=${filtros.deporte}`);
  if (filtros.jugadores !== null) partes.push(`jugadores=${filtros.jugadores}`);

  const consulta = partes.length > 0 ? `?${partes.join('&')}` : '';
  return pedir<Cancha[]>(`/canchas${consulta}`);
}

// GET /canchas/:id
// Devuelve null si la cancha no existe o está desactivada (la API responde 404
// en los dos casos) o si el id de la dirección no es un número válido (400).
// Así la pantalla puede mostrar "cancha no disponible" en vez de un error genérico.
export async function obtenerCancha(id: string): Promise<Cancha | null> {
  try {
    return await pedir<Cancha>(`/canchas/${encodeURIComponent(id)}`);
  } catch (e) {
    if (e instanceof ErrorApi && (e.estado === 404 || e.estado === 400)) return null;
    throw e;
  }
}

// GET /canchas/:id/horarios?fecha=2026-10-10
// Un día sin turnos (o una fecha pasada) llega como lista vacía, no como error.
export function obtenerHorarios(id: string, fecha: string): Promise<Horarios> {
  return pedir<Horarios>(`/canchas/${encodeURIComponent(id)}/horarios?fecha=${fecha}`);
}
