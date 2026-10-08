import type { Deporte } from './canchas';
import { pedir } from './cliente';

// Tipos y pedidos de reservas. Todas las rutas son protegidas: cliente.ts
// manda el token, y si la API responde 401 cierra la sesión.
// Las formas son las mismas que devuelve la API
// (sportturno-api/src/modulos/reservas/reservas.repositorio.ts).

export interface Reserva {
  id: number;
  // Hora de Argentina como texto sin zona: "2026-10-10T20:00:00".
  inicio: string;
  fin: string;
  estado: 'confirmada' | 'cancelada';
  // Cuánto valía el turno al reservar. No cambia aunque después cambie el
  // precio de la cancha.
  precio: number;
  // true si el turno ya empezó. Lo calcula el servidor con su reloj, así la
  // app no tiene que comparar horas.
  empezada: boolean;
  creadoEn: string;
  cancha: {
    id: number;
    nombre: string;
    deporte: Deporte;
    // Cantidad TOTAL de jugadores de la cancha (fútbol 5 = 10, pádel = 4).
    cantidadJugadores: number;
    complejo: {
      id: number;
      nombre: string;
      direccion: string;
    };
  };
}

// POST /reservas
// Solo se manda la cancha y el inicio del turno: el fin lo calcula el servidor.
// Responde 409 si otra persona reservó ese turno antes.
export function crearReserva(canchaId: number, inicio: string): Promise<Reserva> {
  return pedir<Reserva>('/reservas', {
    metodo: 'POST',
    cuerpo: { canchaId, inicio },
    protegida: true,
  });
}

// GET /reservas/mias: las reservas del usuario, de la más próxima a la más lejana.
export function listarMisReservas(): Promise<Reserva[]> {
  return pedir<Reserva[]>('/reservas/mias', { protegida: true });
}

// PATCH /reservas/:id/cancelar
export function cancelarReserva(id: number): Promise<Reserva> {
  return pedir<Reserva>(`/reservas/${id}/cancelar`, { metodo: 'PATCH', protegida: true });
}
