import type { Deporte } from './canchas';
import { pedir } from './cliente';

// Tipos y pedidos del PANEL DEL DUEÑO. Todas las rutas empiezan con /dueno y
// son protegidas: la API exige sesión y rol dueño (401 sin sesión, 403 con
// una cuenta de jugador). Lo de otro dueño responde 404, como si no existiera.
// Las formas son las mismas que devuelve la API (sportturno-api/src/modulos).

// --- Complejos ---

export interface Complejo {
  id: number;
  nombre: string;
  direccion: string;
  latitud: number;
  longitud: number;
  telefono: string | null;
  creadoEn: string;
  cantidadCanchas: number;
}

// Lo que se manda al crear o editar. No lleva dueño: sale del token.
export interface DatosComplejo {
  nombre: string;
  direccion: string;
  latitud: number;
  longitud: number;
  telefono: string | null;
}

export function listarMisComplejos(): Promise<Complejo[]> {
  return pedir<Complejo[]>('/dueno/complejos', { protegida: true });
}

export function obtenerComplejo(id: string): Promise<Complejo> {
  return pedir<Complejo>(`/dueno/complejos/${encodeURIComponent(id)}`, { protegida: true });
}

export function crearComplejo(datos: DatosComplejo): Promise<Complejo> {
  return pedir<Complejo>('/dueno/complejos', { metodo: 'POST', cuerpo: datos, protegida: true });
}

export function editarComplejo(id: number, datos: DatosComplejo): Promise<Complejo> {
  return pedir<Complejo>(`/dueno/complejos/${id}`, { metodo: 'PUT', cuerpo: datos, protegida: true });
}

// --- Canchas ---

// Una cancha vista por su dueño: incluye las desactivadas.
export interface CanchaDeDueno {
  id: number;
  complejoId: number;
  nombre: string;
  deporte: Deporte;
  // Cantidad TOTAL de jugadores (fútbol 5 = 10, pádel = 4).
  cantidadJugadores: number;
  precio: number;
  activa: boolean;
  // Reservas confirmadas que todavía no empezaron.
  reservasFuturas: number;
}

export interface DatosCancha {
  nombre: string;
  deporte: Deporte;
  cantidadJugadores: number;
  precio: number;
}

export function listarCanchasDeComplejo(complejoId: string): Promise<CanchaDeDueno[]> {
  return pedir<CanchaDeDueno[]>(`/dueno/complejos/${encodeURIComponent(complejoId)}/canchas`, { protegida: true });
}

export function obtenerCanchaDeDueno(id: string): Promise<CanchaDeDueno> {
  return pedir<CanchaDeDueno>(`/dueno/canchas/${encodeURIComponent(id)}`, { protegida: true });
}

export function crearCancha(complejoId: string, datos: DatosCancha): Promise<CanchaDeDueno> {
  return pedir<CanchaDeDueno>(`/dueno/complejos/${encodeURIComponent(complejoId)}/canchas`, {
    metodo: 'POST',
    cuerpo: datos,
    protegida: true,
  });
}

export function editarCancha(id: number, datos: DatosCancha): Promise<CanchaDeDueno> {
  return pedir<CanchaDeDueno>(`/dueno/canchas/${id}`, { metodo: 'PUT', cuerpo: datos, protegida: true });
}

// Activar o desactivar. Desactivar la saca de las pantallas públicas pero NO
// cancela sus reservas: la respuesta trae cuántas siguen en pie.
export function cambiarActiva(id: number, activa: boolean): Promise<CanchaDeDueno> {
  return pedir<CanchaDeDueno>(`/dueno/canchas/${id}/activa`, {
    metodo: 'PATCH',
    cuerpo: { activa },
    protegida: true,
  });
}

// --- Horarios ---

export interface Horario {
  id: number;
  canchaId: number;
  // 0 = domingo.
  diaSemana: number;
  // "HH:MM" en hora de Argentina. La de fin puede ser "24:00".
  horaInicio: string;
  horaFin: string;
  duracionTurnoMin: number;
  // Turnos completos que salen del horario y minutos que sobran al final.
  cantidadTurnos: number;
  minutosSobrantes: number;
}

export interface DatosHorario {
  diaSemana: number;
  horaInicio: string;
  horaFin: string;
  duracionTurnoMin: number;
}

export function listarHorarios(canchaId: string): Promise<Horario[]> {
  return pedir<Horario[]>(`/dueno/canchas/${encodeURIComponent(canchaId)}/horarios`, { protegida: true });
}

// Responde 409 si se superpone con otro horario de la cancha ese mismo día.
export function crearHorario(canchaId: string, datos: DatosHorario): Promise<Horario> {
  return pedir<Horario>(`/dueno/canchas/${encodeURIComponent(canchaId)}/horarios`, {
    metodo: 'POST',
    cuerpo: datos,
    protegida: true,
  });
}

export function editarHorario(id: number, datos: DatosHorario): Promise<Horario> {
  return pedir<Horario>(`/dueno/horarios/${id}`, { metodo: 'PUT', cuerpo: datos, protegida: true });
}

export function borrarHorario(id: number): Promise<null> {
  return pedir<null>(`/dueno/horarios/${id}`, { metodo: 'DELETE', protegida: true });
}

// --- Reservas de mis canchas ---

export interface ReservaDeDueno {
  id: number;
  // Hora de Argentina como texto sin zona: "2026-10-10T20:00:00".
  inicio: string;
  fin: string;
  estado: 'confirmada' | 'cancelada';
  // Lo que valía el turno al reservar.
  precio: number;
  empezada: boolean;
  cancha: { id: number; nombre: string; complejo: { id: number; nombre: string } };
  // Del jugador solo llegan el nombre y el teléfono (si lo cargó).
  jugador: { nombre: string; telefono: string | null };
}

// GET /dueno/reservas?fecha=2026-10-10: las reservas de todas mis canchas ese día.
export function listarReservasDeMisCanchas(fecha: string): Promise<ReservaDeDueno[]> {
  return pedir<ReservaDeDueno[]>(`/dueno/reservas?fecha=${fecha}`, { protegida: true });
}
