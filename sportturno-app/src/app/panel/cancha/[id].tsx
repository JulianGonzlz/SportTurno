import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet } from 'react-native';

import { cambiarActiva, listarHorarios, obtenerCanchaDeDueno, type CanchaDeDueno, type Horario } from '@/api/dueno';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { AvisoVacio, Dato, Fila, SoloDueno, Tarjeta, TituloSeccion } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { NOMBRES_DIAS } from '@/utilidades/fechas';
import { formatearPrecio, nombreDeporte } from '@/utilidades/formato';

// Panel del dueño: una cancha, su estado (activa o no) y sus horarios.
export default function PantallaCanchaDeDueno() {
  return (
    <SoloDueno>
      <DetalleCancha />
    </SoloDueno>
  );
}

function DetalleCancha() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const cargarCancha = useCallback(() => obtenerCanchaDeDueno(id), [id]);
  const cargarHorarios = useCallback(() => listarHorarios(id), [id]);
  const cancha = useCarga(cargarCancha);
  const horarios = useCarga(cargarHorarios);

  // true mientras se activa o desactiva: el botón muestra que está trabajando
  // y no responde, para no mandar el cambio dos veces.
  const [cambiando, setCambiando] = useState(false);

  const recargarCancha = cancha.reintentar;
  const recargarHorarios = horarios.reintentar;
  const recargar = useCallback(() => {
    recargarCancha();
    recargarHorarios();
  }, [recargarCancha, recargarHorarios]);
  useRecargarAlVolver(recargar);

  if (cancha.cargando) return <Cargando />;
  if (cancha.error) return <MensajeError mensaje={cancha.error} onReintentar={recargar} />;
  if (!cancha.datos) return null;

  const datos = cancha.datos;

  function pedirConfirmacion() {
    if (datos.activa) {
      Alert.alert(
        '¿Desactivar la cancha?',
        `Deja de aparecer en el listado y en el mapa, y nadie puede hacer reservas nuevas.\n\n${avisoReservas(datos)}`,
        [
          { text: 'No', style: 'cancel' },
          { text: 'Sí, desactivar', style: 'destructive', onPress: () => cambiar(false) },
        ],
      );
    } else {
      Alert.alert('¿Activar la cancha?', 'Vuelve a aparecer en el listado y en el mapa, y se puede reservar.', [
        { text: 'No', style: 'cancel' },
        { text: 'Sí, activar', onPress: () => cambiar(true) },
      ]);
    }
  }

  async function cambiar(activa: boolean) {
    setCambiando(true);
    try {
      const actualizada = await cambiarActiva(datos.id, activa);
      if (!activa && actualizada.reservasFuturas > 0) {
        // La API avisa cuántas reservas quedaron en pie.
        Alert.alert('Cancha desactivada', avisoReservas(actualizada));
      }
    } catch (e) {
      Alert.alert('No se pudo cambiar', e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
    } finally {
      setCambiando(false);
      recargarCancha();
    }
  }

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Tarjeta>
        <Dato titulo="Nombre" valor={datos.nombre} />
        <Dato titulo="Deporte" valor={nombreDeporte(datos.deporte)} />
        <Dato titulo="Jugadores" valor={`${datos.cantidadJugadores} en total`} />
        <Dato titulo="Precio" valor={`${formatearPrecio(datos.precio)} por turno`} />
        <Dato titulo="Estado" valor={datos.activa ? 'Activa: se ve y se puede reservar' : 'Desactivada: no se ve'} />
        <Dato titulo="Reservas" valor={`${datos.reservasFuturas} por jugarse`} />
      </Tarjeta>

      <BotonSecundario
        texto="Editar cancha"
        apagado={cambiando}
        onPress={() => router.push({ pathname: '/panel/cancha/form', params: { id: datos.id } })}
      />
      <BotonSecundario
        texto={datos.activa ? 'Desactivar cancha' : 'Activar cancha'}
        peligro={datos.activa}
        enviando={cambiando}
        onPress={pedirConfirmacion}
      />

      <TituloSeccion>Horarios</TituloSeccion>

      {horarios.cargando && <Cargando />}
      {horarios.error && <MensajeError mensaje={horarios.error} onReintentar={horarios.reintentar} />}

      {horarios.datos && horarios.datos.length === 0 && (
        <AvisoVacio texto="Esta cancha todavía no tiene horarios. Sin horarios no hay turnos para reservar: agregá uno por cada día que abre." />
      )}

      {horarios.datos?.map((horario) => (
        <Fila
          key={horario.id}
          titulo={`${NOMBRES_DIAS[horario.diaSemana]} · ${horario.horaInicio} a ${horario.horaFin}`}
          detalle={detalleHorario(horario)}
          onPress={() =>
            router.push({ pathname: '/panel/horario', params: { canchaId: datos.id, id: horario.id } })
          }
        />
      ))}

      <BotonPrimario
        texto="Agregar horario"
        onPress={() => router.push({ pathname: '/panel/horario', params: { canchaId: datos.id } })}
      />
    </ScrollView>
  );
}

function avisoReservas(cancha: CanchaDeDueno): string {
  if (cancha.reservasFuturas === 0) return 'Esta cancha no tiene reservas por jugarse.';
  const cuantas = cancha.reservasFuturas === 1 ? '1 reserva' : `${cancha.reservasFuturas} reservas`;
  return `Tiene ${cuantas} por jugarse que NO se cancelan: esos turnos siguen en pie. Las podés ver en "Reservas de mis canchas".`;
}

// "5 turnos de 60 min" o "2 turnos de 60 min · sobran 30 min"
function detalleHorario(horario: Horario): string {
  const turnos = horario.cantidadTurnos === 1 ? '1 turno' : `${horario.cantidadTurnos} turnos`;
  const sobra = horario.minutosSobrantes > 0 ? ` · sobran ${horario.minutosSobrantes} min` : '';
  return `${turnos} de ${horario.duracionTurnoMin} min${sobra}`;
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
});
