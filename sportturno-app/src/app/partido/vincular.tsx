import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { obtenerPartido, vincularReserva, type PartidoConParticipantes } from '@/api/partidos';
import { listarMisReservas, type Reserva } from '@/api/reservas';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario } from '@/componentes/Formulario';
import { TituloSeccion } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { diaDeTurno, horaDeTurno } from '@/utilidades/fechas';
import { nombreDeporte } from '@/utilidades/formato';

// Pantalla "Vincular una reserva" (solo para quien creó el partido).
// Muestra mis reservas que sirven para este partido. Al vincular una, la
// cancha del partido pasa a ser la de la reserva y deja de estar por confirmar.
//
// Los dos pedidos son protegidos: si no hay sesión la API responde 401 y la
// pantalla muestra el error.
export default function PantallaVincular() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const cargarPartido = useCallback(() => obtenerPartido(id), [id]);
  const partido = useCarga(cargarPartido);
  const reservas = useCarga(listarMisReservas);
  // Id de la reserva que se está vinculando (o null): mientras tanto no se puede tocar otra.
  const [vinculandoId, setVinculandoId] = useState<number | null>(null);

  // Al volver de reservar la cancha, la reserva nueva tiene que aparecer.
  useRecargarAlVolver(reservas.reintentar);

  if (partido.cargando || reservas.cargando) return <Cargando />;
  if (partido.error) return <MensajeError mensaje={partido.error} onReintentar={partido.reintentar} />;
  if (reservas.error) return <MensajeError mensaje={reservas.error} onReintentar={reservas.reintentar} />;
  if (!partido.datos || !reservas.datos) {
    return <MensajeVacio texto="Este partido no está disponible." />;
  }

  const datos = partido.datos;
  const candidatas = reservas.datos.filter((reserva) => sirve(reserva, datos));
  const cuando = `${diaDeTurno(datos.fechaHora)} a las ${horaDeTurno(datos.fechaHora)}`;

  function pedirConfirmacion(reserva: Reserva) {
    Alert.alert(
      '¿Vincular esta reserva?',
      `${reserva.cancha.nombre}\n${reserva.cancha.complejo.nombre}\n\nEl partido va a mostrar esta cancha como confirmada.`,
      [
        { text: 'No', style: 'cancel' },
        { text: 'Sí, vincular', onPress: () => vincular(reserva) },
      ],
    );
  }

  async function vincular(reserva: Reserva) {
    setVinculandoId(reserva.id);
    try {
      await vincularReserva(datos.id, reserva.id);
      router.back();
    } catch (e) {
      Alert.alert('No se pudo vincular', e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      setVinculandoId(null);
      reservas.reintentar();
    }
  }

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Text style={estilos.texto}>
        Partido de {nombreDeporte(datos.deporte).toLowerCase()} del {cuando}
        {datos.cancha ? `, en ${datos.cancha.nombre}` : ''}.
      </Text>

      {candidatas.length === 0 ? (
        <>
          <Text style={estilos.aviso}>
            No tenés ninguna reserva para ese día y hora{datos.cancha ? ' en esa cancha' : ''}. Primero reservá la
            cancha (el turno de las {horaDeTurno(datos.fechaHora)} del {diaDeTurno(datos.fechaHora)}) y después volvé
            acá para vincularla.
          </Text>
          {datos.cancha ? (
            <BotonPrimario
              texto="Ir a reservar la cancha"
              onPress={() => router.push({ pathname: '/cancha/[id]', params: { id: datos.cancha!.id } })}
            />
          ) : (
            <BotonPrimario texto="Ver canchas" onPress={() => router.push('/')} />
          )}
        </>
      ) : (
        <>
          <TituloSeccion>Tus reservas para ese horario</TituloSeccion>
          {candidatas.map((reserva) => {
            // El partido no entra en esta cancha: se muestra igual, apagada y
            // con el motivo, para que se entienda por qué no se puede elegir.
            const chica = datos.cupoMaximo > reserva.cancha.cantidadJugadores;
            return (
              <Pressable
                key={reserva.id}
                style={[estilos.reserva, chica && estilos.reservaApagada]}
                disabled={chica || vinculandoId !== null}
                onPress={() => pedirConfirmacion(reserva)}
              >
                <Text style={estilos.cancha}>{reserva.cancha.nombre}</Text>
                <Text style={estilos.detalle}>{reserva.cancha.complejo.nombre}</Text>
                <Text style={estilos.detalle}>{reserva.cancha.complejo.direccion}</Text>
                {chica ? (
                  <Text style={estilos.motivo}>
                    No se puede vincular: esta cancha es para {reserva.cancha.cantidadJugadores} jugadores y tu
                    partido tiene cupo para {datos.cupoMaximo}. El cupo de un partido no se puede cambiar: tendrías
                    que cancelarlo y crear otro con menos jugadores.
                  </Text>
                ) : vinculandoId === reserva.id ? (
                  <ActivityIndicator color={colores.primario} />
                ) : (
                  <Text style={estilos.accion}>Tocá para vincularla</Text>
                )}
              </Pressable>
            );
          })}
        </>
      )}
    </ScrollView>
  );
}

// Una reserva sirve si está confirmada, no empezó, es del mismo deporte y del
// mismo día y hora que el partido; y, si el partido ya tiene una cancha
// pensada, si es de esa misma cancha. La API vuelve a revisar todo esto.
// (Que el cupo entre en la cancha se revisa aparte, al dibujar cada reserva.)
function sirve(reserva: Reserva, partido: PartidoConParticipantes): boolean {
  if (reserva.estado !== 'confirmada' || reserva.empezada) return false;
  if (reserva.cancha.deporte !== partido.deporte) return false;
  if (reserva.inicio !== partido.fechaHora) return false;
  if (partido.cancha && reserva.cancha.id !== partido.cancha.id) return false;
  return true;
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
  texto: { fontSize: 16, color: colores.texto },
  aviso: {
    fontSize: 15,
    color: colores.texto,
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  reserva: {
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    gap: 4,
  },
  cancha: { fontSize: 16, fontWeight: '600', color: colores.texto },
  detalle: { fontSize: 14, color: colores.textoSuave },
  reservaApagada: { backgroundColor: colores.fondoOcupado },
  motivo: { fontSize: 14, color: colores.error, marginTop: 6 },
  accion: { fontSize: 14, fontWeight: '600', color: colores.primario, marginTop: 6 },
});
