import type { Deporte } from './canchas';
import { ErrorApi, pedir } from './cliente';

// Tipos y pedidos de equipos. Todas las rutas piden sesión.
// Las formas son las mismas que devuelve la API
// (sportturno-api/src/modulos/equipos/equipos.repositorio.ts).
//
// El CAPITÁN de un equipo es quien lo creó. Solo él invita, saca jugadores y
// publica "busco rival".

export interface Equipo {
  id: number;
  nombre: string;
  deporte: Deporte;
  capitan: { nombre: string };
  // Jugadores que ya son parte del equipo (el capitán cuenta).
  cantidadMiembros: number;
  // Mi relación con el equipo: si soy el capitán, y si ya soy parte
  // ("aceptado") o me invitaron y todavía no respondí ("invitado").
  yo: { esCapitan: boolean; estado: 'aceptado' | 'invitado' };
}

// El detalle trae los miembros: solo sus nombres. Al capitán le llegan además
// el id de cada uno (lo necesita para sacarlo) y los invitados sin responder.
export interface EquipoConMiembros extends Equipo {
  miembros: { nombre: string; esCapitan: boolean; usuarioId?: number }[];
  invitados?: { usuarioId: number; nombre: string }[];
}

// GET /equipos/mios: los equipos de los que soy parte.
export function listarMisEquipos(): Promise<Equipo[]> {
  return pedir<Equipo[]>('/equipos/mios', { protegida: true });
}

// GET /equipos/invitaciones/mias: equipos a los que me invitaron y no respondí.
export function listarInvitacionesAEquipos(): Promise<Equipo[]> {
  return pedir<Equipo[]>('/equipos/invitaciones/mias', { protegida: true });
}

// GET /equipos/:id
// Devuelve null si no existe o si no soy miembro ni invitado (la API responde
// 404 en los dos casos).
export async function obtenerEquipo(id: string): Promise<EquipoConMiembros | null> {
  try {
    return await pedir<EquipoConMiembros>(`/equipos/${encodeURIComponent(id)}`, { protegida: true });
  } catch (e) {
    if (e instanceof ErrorApi && (e.estado === 404 || e.estado === 400)) return null;
    throw e;
  }
}

// POST /equipos: quien lo crea queda como capitán.
export function crearEquipo(nombre: string, deporte: Deporte): Promise<EquipoConMiembros> {
  return pedir<EquipoConMiembros>('/equipos', { metodo: 'POST', cuerpo: { nombre, deporte }, protegida: true });
}

// POST /equipos/:id/invitaciones (solo el capitán).
export function invitarAEquipo(id: number, usuarioId: number): Promise<EquipoConMiembros> {
  return pedir<EquipoConMiembros>(`/equipos/${id}/invitaciones`, {
    metodo: 'POST',
    cuerpo: { usuarioId },
    protegida: true,
  });
}

// POST /equipos/:id/invitaciones/aceptar
export function aceptarInvitacionAEquipo(id: number): Promise<EquipoConMiembros> {
  return pedir<EquipoConMiembros>(`/equipos/${id}/invitaciones/aceptar`, { metodo: 'POST', protegida: true });
}

// POST /equipos/:id/invitaciones/rechazar: dejo de ver el equipo.
export function rechazarInvitacionAEquipo(id: number): Promise<{ rechazada: boolean }> {
  return pedir<{ rechazada: boolean }>(`/equipos/${id}/invitaciones/rechazar`, { metodo: 'POST', protegida: true });
}

// DELETE /equipos/:id/miembros/:usuarioId (solo el capitán): saca a un jugador.
// También lo baja de los partidos por jugarse en los que estaba con el equipo.
export function sacarMiembro(id: number, usuarioId: number): Promise<EquipoConMiembros> {
  return pedir<EquipoConMiembros>(`/equipos/${id}/miembros/${usuarioId}`, { metodo: 'DELETE', protegida: true });
}

// DELETE /equipos/:id/yo: me voy del equipo (el capitán no puede).
export function salirDelEquipo(id: number): Promise<{ saliste: boolean }> {
  return pedir<{ saliste: boolean }>(`/equipos/${id}/yo`, { metodo: 'DELETE', protegida: true });
}
