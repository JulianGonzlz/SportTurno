import type { Deporte } from './canchas';
import { ErrorApi, pedir } from './cliente';

// Tipos y pedidos de partidos. Las formas son las mismas que devuelve la API
// (sportturno-api/src/modulos/partidos/partidos.repositorio.ts).

export type Visibilidad = 'publico' | 'privado';
export type Nivel = 'principiante' | 'intermedio' | 'avanzado';

export interface Partido {
  id: number;
  deporte: Deporte;
  visibilidad: Visibilidad;
  // Hora de Argentina como texto sin zona: "2026-10-10T20:00:00".
  fechaHora: string;
  nivel: Nivel | null;
  estado: 'abierto' | 'completo' | 'cancelado' | 'jugado';
  // true si la fecha del partido ya pasó. Lo calcula el servidor con su reloj.
  empezado: boolean;
  cupoMaximo: number;
  // Jugadores anotados (el creador cuenta) y lugares que quedan.
  anotados: number;
  lugaresLibres: number;
  creador: { nombre: string };
  // null si todavía no se eligió ninguna cancha.
  cancha: { id: number; nombre: string; complejo: { nombre: string; direccion: string } } | null;
  // true si la cancha ya está reservada. Con false está "por confirmar".
  canchaConfirmada: boolean;
  // Mi relación con el partido. null si el pedido se hizo sin sesión.
  yo: { esCreador: boolean; anotado: boolean } | null;
}

// El detalle trae además los participantes: solo sus nombres.
export interface PartidoConParticipantes extends Partido {
  participantes: { nombre: string }[];
}

export interface DatosPartido {
  deporte: Deporte;
  visibilidad: Visibilidad;
  fechaHora: string;
  // Se puede omitir si se elige una cancha: se usa el cupo de la cancha.
  cupoMaximo?: number;
  nivel: Nivel | null;
  // La cancha que se tiene pensada. Elegirla NO la reserva.
  canchaId: number | null;
}

// GET /partidos?deporte=futbol   (pública: no manda token)
// Partidos públicos, abiertos y que todavía no empezaron.
export function listarPartidos(deporte: Deporte | null): Promise<Partido[]> {
  return pedir<Partido[]>(deporte === null ? '/partidos' : `/partidos?deporte=${deporte}`);
}

// GET /partidos/mios: donde soy el creador o estoy anotado.
export function listarMisPartidos(): Promise<Partido[]> {
  return pedir<Partido[]>('/partidos/mios', { protegida: true });
}

// GET /partidos/:id
// La sesión es opcional: se manda el token si hay, y así la respuesta dice si
// soy el creador o estoy anotado. Sin sesión se ve igual (si es público).
// Devuelve null si no existe o si es un partido privado de otra persona (la
// API responde 404 en los dos casos).
export async function obtenerPartido(id: string): Promise<PartidoConParticipantes | null> {
  try {
    return await pedir<PartidoConParticipantes>(`/partidos/${encodeURIComponent(id)}`, { protegida: true });
  } catch (e) {
    if (e instanceof ErrorApi && (e.estado === 404 || e.estado === 400)) return null;
    throw e;
  }
}

// POST /partidos: quien lo crea queda anotado.
export function crearPartido(datos: DatosPartido): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>('/partidos', { metodo: 'POST', cuerpo: datos, protegida: true });
}

// POST /partidos/:id/anotarme. Responde 409 si se llenó justo antes.
export function anotarme(id: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/anotarme`, { metodo: 'POST', protegida: true });
}

// DELETE /partidos/:id/anotarme: me bajo y se libera mi lugar.
export function bajarme(id: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/anotarme`, { metodo: 'DELETE', protegida: true });
}

// PATCH /partidos/:id/cancelar (solo el creador).
export function cancelarPartido(id: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/cancelar`, { metodo: 'PATCH', protegida: true });
}

// POST /partidos/:id/reserva (solo el creador): enlaza una reserva mía. Desde
// ahí la cancha del partido es la de la reserva y deja de estar por confirmar.
export function vincularReserva(id: number, reservaId: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/reserva`, {
    metodo: 'POST',
    cuerpo: { reservaId },
    protegida: true,
  });
}
