import type { Deporte } from './canchas';
import { ErrorApi, pedir } from './cliente';

// Tipos y pedidos de partidos. Las formas son las mismas que devuelve la API
// (sportturno-api/src/modulos/partidos/partidos.repositorio.ts).

export type Visibilidad = 'publico' | 'privado';
export type Nivel = 'principiante' | 'intermedio' | 'avanzado';

// "jugadores_sueltos": cada uno se anota por su cuenta.
// "equipo_vs_equipo": un equipo publicó "busco rival" y juega contra otro.
export type Modo = 'jugadores_sueltos' | 'equipo_vs_equipo';

// Un equipo dentro de un partido, con cuántos de sus jugadores están anotados.
export interface EquipoDelPartido {
  id: number;
  nombre: string;
  anotados: number;
}

export interface Partido {
  id: number;
  modo: Modo;
  // Los tres que siguen valen solo para "equipo_vs_equipo" (en el otro modo, null).
  equipoLocal: EquipoDelPartido | null;
  // null = todavía "buscando rival".
  equipoRival: EquipoDelPartido | null;
  // La mitad del cupo: lo máximo que puede anotar cada equipo.
  cupoPorEquipo: number | null;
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
  // "invitado" es que me invitaron y todavía no respondí.
  // En un partido entre equipos: "esCreador" es ser el capitán del equipo
  // local (quien lo publicó), "esCapitanRival" es ser el capitán del rival y
  // "equipoId" es el equipo del partido con el que me puedo anotar (null si
  // no soy de ninguno de los dos).
  yo: {
    esCreador: boolean;
    anotado: boolean;
    invitado: boolean;
    esCapitanRival: boolean;
    equipoId: number | null;
  } | null;
}

// El detalle trae además los participantes confirmados: solo sus nombres.
// A quien CREÓ el partido le llegan dos cosas más: el id de cada participante
// (lo necesita para poder sacarlo) y los invitados que todavía no respondieron.
// En un partido entre equipos, cada participante trae el equipo con el que se
// anotó, y "misDesafios" son los desafíos pendientes que hice a ese partido
// con equipos de los que soy capitán.
export interface PartidoConParticipantes extends Partido {
  participantes: { nombre: string; usuarioId?: number; equipoId?: number }[];
  invitados?: { usuarioId: number; nombre: string; estado: 'invitado' }[];
  misDesafios?: { id: number; equipo: { id: number; nombre: string } }[];
}

// Un desafío, como lo ve el capitán del equipo local.
export interface Desafio {
  id: number;
  estado: 'pendiente' | 'aceptado' | 'rechazado' | 'retirado';
  equipo: { id: number; nombre: string; cantidadMiembros: number };
  capitan: { nombre: string };
}

// Un resultado de la búsqueda de jugadores: la API solo devuelve esto.
export interface UsuarioEncontrado {
  id: number;
  nombre: string;
}

export interface DatosPartido {
  // Sin "modo" es un partido de jugadores sueltos.
  modo?: Modo;
  // Solo para "equipo_vs_equipo": el equipo que publica (soy su capitán).
  equipoLocalId?: number;
  deporte: Deporte;
  // Obligatoria en jugadores sueltos. Entre equipos el partido es siempre público.
  visibilidad?: Visibilidad;
  fechaHora: string;
  // Se puede omitir si se elige una cancha: se usa el cupo de la cancha.
  cupoMaximo?: number;
  nivel: Nivel | null;
  // La cancha que se tiene pensada. Elegirla NO la reserva.
  canchaId: number | null;
}

// GET /partidos?deporte=futbol   (pública: no manda token)
// Partidos públicos, abiertos y que todavía no empezaron.
// "modo" elige entre los de jugadores sueltos y los "busco rival".
export function listarPartidos(deporte: Deporte | null, modo: Modo): Promise<Partido[]> {
  const filtroDeporte = deporte === null ? '' : `&deporte=${deporte}`;
  return pedir<Partido[]>(`/partidos?modo=${modo}${filtroDeporte}`);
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

// --- Invitaciones (todas piden sesión) ---

// GET /invitaciones/mias: partidos a los que me invitaron y todavía no respondí.
export function listarMisInvitaciones(): Promise<Partido[]> {
  return pedir<Partido[]>('/invitaciones/mias', { protegida: true });
}

// GET /usuarios/buscar?q=ana: jugadores cuyo nombre contiene ese texto
// (mínimo 3 letras, máximo 10 resultados, nunca yo mismo).
export function buscarUsuarios(texto: string): Promise<UsuarioEncontrado[]> {
  return pedir<UsuarioEncontrado[]>(`/usuarios/buscar?q=${encodeURIComponent(texto)}`, { protegida: true });
}

// POST /partidos/:id/invitaciones (solo el creador): invita a un jugador.
export function invitarUsuario(id: number, usuarioId: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/invitaciones`, {
    metodo: 'POST',
    cuerpo: { usuarioId },
    protegida: true,
  });
}

// POST /partidos/:id/invitaciones/aceptar. Responde 409 si se llenó mientras tanto.
export function aceptarInvitacion(id: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/invitaciones/aceptar`, { metodo: 'POST', protegida: true });
}

// POST /partidos/:id/invitaciones/rechazar. Si el partido es privado, dejo de verlo.
export function rechazarInvitacion(id: number): Promise<{ rechazada: boolean }> {
  return pedir<{ rechazada: boolean }>(`/partidos/${id}/invitaciones/rechazar`, {
    metodo: 'POST',
    protegida: true,
  });
}

// GET /partidos/:id/codigo (solo el creador): el código para compartir.
export async function obtenerCodigo(id: number): Promise<string> {
  const respuesta = await pedir<{ codigo: string }>(`/partidos/${id}/codigo`, { protegida: true });
  return respuesta.codigo;
}

// POST /partidos/:id/codigo/regenerar (solo el creador): devuelve el código
// nuevo. El anterior deja de funcionar.
export async function regenerarCodigo(id: number): Promise<string> {
  const respuesta = await pedir<{ codigo: string }>(`/partidos/${id}/codigo/regenerar`, {
    metodo: 'POST',
    protegida: true,
  });
  return respuesta.codigo;
}

// POST /partidos/codigo/entrar: entra al partido de ese código, como anotado.
// 404 si el código no sirve, 409 si el partido está completo, cancelado o ya
// empezó, 429 si hubo demasiados intentos con códigos que no eran válidos.
export function entrarConCodigo(codigo: string): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>('/partidos/codigo/entrar', {
    metodo: 'POST',
    cuerpo: { codigo },
    protegida: true,
  });
}

// DELETE /partidos/:id/participantes/:usuarioId (solo el creador): saca a un
// jugador anotado. Para que vuelva hay que invitarlo de nuevo.
export function sacarParticipante(id: number, usuarioId: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/participantes/${usuarioId}`, {
    metodo: 'DELETE',
    protegida: true,
  });
}

// --- Partidos entre equipos: desafíos (todas piden sesión) ---

// POST /partidos/:id/desafios: desafío con un equipo del que soy capitán a un
// partido que busca rival.
export function desafiar(id: number, equipoId: number): Promise<{ id: number }> {
  return pedir<{ id: number }>(`/partidos/${id}/desafios`, { metodo: 'POST', cuerpo: { equipoId }, protegida: true });
}

// GET /partidos/:id/desafios (solo el capitán local): los desafíos recibidos.
export function listarDesafios(id: number): Promise<Desafio[]> {
  return pedir<Desafio[]>(`/partidos/${id}/desafios`, { protegida: true });
}

// POST .../desafios/:desafioId/aceptar (solo el capitán local): ese equipo
// pasa a ser el rival y los demás desafíos quedan rechazados.
export function aceptarDesafio(id: number, desafioId: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/desafios/${desafioId}/aceptar`, {
    metodo: 'POST',
    protegida: true,
  });
}

// POST .../desafios/:desafioId/rechazar (solo el capitán local).
export function rechazarDesafio(id: number, desafioId: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/desafios/${desafioId}/rechazar`, {
    metodo: 'POST',
    protegida: true,
  });
}

// DELETE .../desafios/:desafioId: el capitán que desafió lo retira, mientras
// siga pendiente.
export function retirarDesafio(id: number, desafioId: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/desafios/${desafioId}`, {
    metodo: 'DELETE',
    protegida: true,
  });
}

// POST /partidos/:id/rival/retirarse (solo el capitán del rival): el partido
// vuelve a "buscando rival" y se sacan los jugadores de ese equipo.
export function retirarRival(id: number): Promise<PartidoConParticipantes> {
  return pedir<PartidoConParticipantes>(`/partidos/${id}/rival/retirarse`, { metodo: 'POST', protegida: true });
}
