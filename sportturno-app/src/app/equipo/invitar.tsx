import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { invitarAEquipo, obtenerEquipo } from '@/api/equipos';
import { BuscadorDeJugadores } from '@/componentes/BuscadorDeJugadores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { useCarga } from '@/hooks/useCarga';

// Pantalla "Invitar jugador" de un equipo (solo para el capitán). Usa el
// mismo buscador que la invitación a un partido.
export default function PantallaInvitarAEquipo() {
  const { id } = useLocalSearchParams<{ id: string }>();

  // El equipo se pide para saber quién ya es miembro o está invitado.
  const cargar = useCallback(() => obtenerEquipo(id), [id]);
  const equipo = useCarga(cargar);

  if (equipo.cargando) return <Cargando />;
  if (equipo.error) return <MensajeError mensaje={equipo.error} onReintentar={equipo.reintentar} />;
  // Solo el capitán invita (la API responde lo mismo).
  if (!equipo.datos || !equipo.datos.yo.esCapitan) {
    return <MensajeVacio texto="Solo el capitán puede invitar jugadores al equipo." />;
  }

  const datos = equipo.datos;

  return (
    <BuscadorDeJugadores
      yaAdentro={datos.miembros.map((m) => m.usuarioId)}
      yaInvitados={(datos.invitados ?? []).map((p) => p.usuarioId)}
      textoYaAdentro="Ya es del equipo"
      textoSinResultados="No hay ningún jugador con ese nombre. Para sumarlo al equipo tiene que tener una cuenta en SportTurno."
      onInvitar={(persona) => invitarAEquipo(datos.id, persona.id)}
    />
  );
}
