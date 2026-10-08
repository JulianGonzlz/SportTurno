import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { cancelarReserva, listarMisReservas, type Reserva } from '@/api/reservas';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { PedirSesion } from '@/componentes/PedirSesion';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { diaDeTurno, horaDeTurno } from '@/utilidades/fechas';
import { formatearPrecio, nombreDeporte } from '@/utilidades/formato';

// Pestaña "Reservas": las reservas del usuario. Solo con sesión.
export default function PantallaReservas() {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;

  if (!usuario) {
    return <PedirSesion titulo="Tus reservas" texto="Iniciá sesión para ver y cancelar tus reservas." />;
  }

  // La lista va en un componente aparte para que el pedido a la API se haga
  // recién cuando hay sesión.
  return <ListaReservas />;
}

function ListaReservas() {
  const { datos: reservas, cargando, error, reintentar } = useCarga(listarMisReservas);
  // Id de la reserva que se está cancelando (o null). Mientras hay una en
  // curso, ningún botón "Cancelar" responde: así no se manda dos veces.
  const [cancelandoId, setCancelandoId] = useState<number | null>(null);

  // Al volver a esta pestaña se pide la lista de nuevo: puede haber una reserva recién hecha.
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!reservas) return null;

  if (reservas.length === 0) {
    return <MensajeVacio texto="Todavía no tenés reservas. Elegí una cancha en el Listado y reservá un turno." />;
  }

  // La API las manda ordenadas de la más próxima a la más lejana.
  const proximas = reservas.filter((reserva) => !reserva.empezada);
  // Las anteriores se muestran al revés: la más reciente arriba.
  const anteriores = reservas.filter((reserva) => reserva.empezada).reverse();

  function pedirConfirmacion(reserva: Reserva) {
    Alert.alert(
      '¿Cancelar la reserva?',
      `${reserva.cancha.nombre}\n${diaDeTurno(reserva.inicio)} · ${horaDeTurno(reserva.inicio)}\n\nEl turno va a quedar libre para otra persona.`,
      [
        { text: 'No', style: 'cancel' },
        { text: 'Sí, cancelar', style: 'destructive', onPress: () => cancelar(reserva) },
      ],
    );
  }

  async function cancelar(reserva: Reserva) {
    setCancelandoId(reserva.id);
    try {
      await cancelarReserva(reserva.id);
    } catch (e) {
      Alert.alert('No se pudo cancelar', e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
    } finally {
      setCancelandoId(null);
      // Haya salido bien o mal, se vuelve a pedir la lista para mostrar el estado real.
      reintentar();
    }
  }

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Text style={estilos.seccion}>Próximas</Text>
      {proximas.length === 0 && <Text style={estilos.sinProximas}>No tenés reservas próximas.</Text>}
      {proximas.map((reserva) => (
        <TarjetaReserva
          key={reserva.id}
          reserva={reserva}
          cancelando={cancelandoId === reserva.id}
          bloqueada={cancelandoId !== null}
          onCancelar={() => pedirConfirmacion(reserva)}
        />
      ))}

      {anteriores.length > 0 && <Text style={estilos.seccion}>Anteriores</Text>}
      {anteriores.map((reserva) => (
        <TarjetaReserva key={reserva.id} reserva={reserva} />
      ))}
    </ScrollView>
  );
}

// "onCancelar" solo se pasa en las próximas: las anteriores no tienen botón.
function TarjetaReserva({
  reserva,
  cancelando = false,
  bloqueada = false,
  onCancelar,
}: {
  reserva: Reserva;
  cancelando?: boolean;
  bloqueada?: boolean;
  onCancelar?: () => void;
}) {
  const cancelada = reserva.estado === 'cancelada';

  return (
    <View style={[estilos.tarjeta, cancelada && estilos.tarjetaCancelada]}>
      <View style={estilos.encabezado}>
        <Text style={estilos.cuando}>
          {diaDeTurno(reserva.inicio)} · {horaDeTurno(reserva.inicio)} a {horaDeTurno(reserva.fin)}
        </Text>
        <Text style={[estilos.estado, cancelada ? estilos.estadoCancelada : estilos.estadoConfirmada]}>
          {cancelada ? 'Cancelada' : 'Confirmada'}
        </Text>
      </View>

      <Text style={estilos.cancha}>{reserva.cancha.nombre}</Text>
      <Text style={estilos.detalle}>{reserva.cancha.complejo.nombre}</Text>
      <Text style={estilos.detalle}>{reserva.cancha.complejo.direccion}</Text>
      <Text style={estilos.detalle}>
        {nombreDeporte(reserva.cancha.deporte)} · {formatearPrecio(reserva.precio)}
      </Text>

      {onCancelar && !cancelada && (
        <Pressable style={estilos.botonCancelar} disabled={bloqueada} onPress={onCancelar}>
          {cancelando ? (
            <ActivityIndicator color={colores.error} />
          ) : (
            <Text style={[estilos.textoCancelar, bloqueada && estilos.textoBloqueado]}>Cancelar reserva</Text>
          )}
        </Pressable>
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
  seccion: { fontSize: 17, fontWeight: '600', color: colores.texto, marginTop: 4 },
  sinProximas: { fontSize: 15, color: colores.textoSuave },

  tarjeta: {
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    gap: 4,
  },
  tarjetaCancelada: { backgroundColor: colores.fondoOcupado },
  encabezado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cuando: { flex: 1, fontSize: 17, fontWeight: '700', color: colores.texto },
  estado: {
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
  estadoConfirmada: { color: colores.libre, backgroundColor: colores.fondoLibre },
  estadoCancelada: { color: colores.textoSuave, backgroundColor: colores.tarjeta },
  cancha: { fontSize: 16, fontWeight: '600', color: colores.texto, marginTop: 4 },
  detalle: { fontSize: 14, color: colores.textoSuave },

  botonCancelar: {
    marginTop: 10,
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colores.borde,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textoCancelar: { color: colores.error, fontSize: 15, fontWeight: '600' },
  textoBloqueado: { color: colores.ocupado },
});
