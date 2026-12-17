import { createContext, useCallback, useContext, useEffect, type ReactNode } from 'react';
import { AppState } from 'react-native';

import { listarInvitacionesAEquipos, type Equipo } from '@/api/equipos';
import { listarMisInvitaciones, type Partido } from '@/api/partidos';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';

// Invitaciones que todavía no respondí, compartidas por toda la app. Son de
// dos tipos: a PARTIDOS y a EQUIPOS.
//
// Están en un contexto porque se muestran en dos lugares a la vez: el número
// sobre la pestaña "Partidos" y la lista de "Invitaciones". Así los dos ven
// lo mismo y se actualizan juntos.
//
// Límite conocido: todavía no hay notificaciones. La persona se entera de una
// invitación recién cuando abre la app (o vuelve a ella).

interface Invitaciones {
  // Invitaciones a partidos. Vacío si no hay sesión o no hay ninguna.
  pendientes: Partido[];
  // Invitaciones a equipos.
  deEquipos: Equipo[];
  // Cuántas hay en total: es el número que se muestra sobre la pestaña.
  total: number;
  cargando: boolean;
  error: string | null;
  // Vuelve a pedirlas (por ejemplo después de aceptar o rechazar una).
  recargar: () => void;
}

const ContextoInvitaciones = createContext<Invitaciones | null>(null);

const SIN_PARTIDOS: Partido[] = [];
const SIN_EQUIPOS: Equipo[] = [];

// Va dentro de SesionProvider (ver src/app/_layout.tsx): necesita saber quién
// tiene la sesión iniciada.
export function InvitacionesProvider({ children }: { children: ReactNode }) {
  const { usuario } = useSesion();
  const usuarioId = usuario?.id ?? null;

  // Sin sesión no se le pregunta nada a la API. Al iniciar o cerrar sesión
  // cambia "usuarioId", las funciones son otras y useCarga vuelve a pedir.
  const cargarPartidos = useCallback(
    () => (usuarioId === null ? Promise.resolve(SIN_PARTIDOS) : listarMisInvitaciones()),
    [usuarioId],
  );
  const cargarEquipos = useCallback(
    () => (usuarioId === null ? Promise.resolve(SIN_EQUIPOS) : listarInvitacionesAEquipos()),
    [usuarioId],
  );
  const partidos = useCarga(cargarPartidos);
  const equipos = useCarga(cargarEquipos);

  const recargarPartidos = partidos.reintentar;
  const recargarEquipos = equipos.reintentar;
  const recargar = useCallback(() => {
    recargarPartidos();
    recargarEquipos();
  }, [recargarPartidos, recargarEquipos]);

  // Al volver a la app desde otra (o desde el fondo) se piden de nuevo: es el
  // momento en que alguien pudo haberme invitado.
  useEffect(() => {
    const escucha = AppState.addEventListener('change', (estado) => {
      if (estado === 'active') recargar();
    });
    return () => escucha.remove();
  }, [recargar]);

  const pendientes = partidos.datos ?? SIN_PARTIDOS;
  const deEquipos = equipos.datos ?? SIN_EQUIPOS;

  return (
    <ContextoInvitaciones.Provider
      value={{
        pendientes,
        deEquipos,
        total: pendientes.length + deEquipos.length,
        cargando: partidos.cargando || equipos.cargando,
        error: partidos.error ?? equipos.error,
        recargar,
      }}
    >
      {children}
    </ContextoInvitaciones.Provider>
  );
}

// Uso:  const { pendientes, deEquipos, total, recargar } = useInvitaciones();
export function useInvitaciones(): Invitaciones {
  const invitaciones = useContext(ContextoInvitaciones);
  if (!invitaciones) {
    throw new Error('useInvitaciones solo se puede usar dentro de <InvitacionesProvider>');
  }
  return invitaciones;
}
