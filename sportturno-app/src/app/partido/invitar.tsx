import { useLocalSearchParams } from 'expo-router';
import { useCallback } from 'react';

import { invitarUsuario, obtenerPartido } from '@/api/partidos';
import { BuscadorDeJugadores } from '@/componentes/BuscadorDeJugadores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { useCarga } from '@/hooks/useCarga';

// Pantalla "Buscar jugador" de un partido (solo para quien lo creó): se busca
// por nombre y se invita. A la otra persona le aparece en "Invitaciones".
// La búsqueda en sí es el componente BuscadorDeJugadores, que también usa la
// pantalla de invitar a un equipo.
export default function PantallaInvitarAPartido() {
  const { id } = useLocalSearchParams<{ id: string }>();

  // El partido se pide para saber quién ya está anotado o invitado.
  const cargar = useCallback(() => obtenerPartido(id), [id]);
  const partido = useCarga(cargar);

  if (partido.cargando) return <Cargando />;
  if (partido.error) return <MensajeError mensaje={partido.error} onReintentar={partido.reintentar} />;
  // Solo quien creó el partido puede invitar (la API responde lo mismo).
  if (!partido.datos || !partido.datos.yo?.esCreador) {
    return <MensajeVacio texto="Solo quien organiza el partido puede invitar jugadores." />;
  }

  const datos = partido.datos;

  return (
    <BuscadorDeJugadores
      yaAdentro={datos.participantes.map((p) => p.usuarioId)}
      yaInvitados={(datos.invitados ?? []).map((p) => p.usuarioId)}
      textoYaAdentro="Ya está anotado"
      textoSinResultados="No hay ningún jugador con ese nombre. Si todavía no tiene cuenta, pasale el código del partido para que entre cuando se registre."
      onInvitar={(persona) => invitarUsuario(datos.id, persona.id)}
    />
  );
}
