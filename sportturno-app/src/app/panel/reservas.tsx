import { useCallback, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { listarReservasDeMisCanchas, type ReservaDeDueno } from '@/api/dueno';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { AvisoVacio, SoloDueno, TituloSeccion } from '@/componentes/Panel';
import { SelectorDia } from '@/componentes/SelectorDia';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { horaDeTurno, proximosDias } from '@/utilidades/fechas';
import { formatearPrecio } from '@/utilidades/formato';

const DIAS_DEL_SELECTOR = 14;

// Panel del dueño: las reservas de todas sus canchas, día por día.
export default function PantallaReservasDeDueno() {
  return (
    <SoloDueno>
      <ReservasPorDia />
    </SoloDueno>
  );
}

function ReservasPorDia() {
  // Los 14 días se calculan una sola vez, al abrir la pantalla.
  const [dias] = useState(() => proximosDias(DIAS_DEL_SELECTOR));
  const [fecha, setFecha] = useState(dias[0].fecha);

  // Se vuelve a pedir cada vez que cambia la fecha.
  const cargar = useCallback(() => listarReservasDeMisCanchas(fecha), [fecha]);
  const { datos: reservas, cargando, error, reintentar } = useCarga(cargar);
  useRecargarAlVolver(reintentar);

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <TituloSeccion>Elegí el día</TituloSeccion>
      <SelectorDia dias={dias} fecha={fecha} onElegir={setFecha} />

      <TituloSeccion>Reservas</TituloSeccion>
      <View style={estilos.zonaLista}>
        {cargando && <Cargando />}
        {error && <MensajeError mensaje={error} onReintentar={reintentar} />}

        {reservas && reservas.length === 0 && <AvisoVacio texto="No hay reservas para este día." />}

        {/* La API las manda ordenadas por hora. */}
        {reservas?.map((reserva) => (
          <TarjetaReserva key={reserva.id} reserva={reserva} />
        ))}
      </View>
    </ScrollView>
  );
}

function TarjetaReserva({ reserva }: { reserva: ReservaDeDueno }) {
  const cancelada = reserva.estado === 'cancelada';

  return (
    <View style={[estilos.tarjeta, cancelada && estilos.tarjetaCancelada]}>
      <View style={estilos.encabezado}>
        <Text style={estilos.hora}>
          {horaDeTurno(reserva.inicio)} a {horaDeTurno(reserva.fin)}
        </Text>
        <Text style={[estilos.estado, cancelada ? estilos.estadoCancelada : estilos.estadoConfirmada]}>
          {cancelada ? 'Cancelada' : 'Confirmada'}
        </Text>
      </View>

      <Text style={estilos.cancha}>{reserva.cancha.nombre}</Text>
      <Text style={estilos.detalle}>{reserva.cancha.complejo.nombre}</Text>
      <Text style={estilos.jugador}>{reserva.jugador.nombre}</Text>
      <Text style={estilos.detalle}>
        {reserva.jugador.telefono ? `Tel. ${reserva.jugador.telefono}` : 'No cargó teléfono'}
      </Text>
      <Text style={estilos.detalle}>{formatearPrecio(reserva.precio)}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
  // Altura mínima para que la pantalla no "salte" mientras carga.
  zonaLista: { minHeight: 140, gap: 12 },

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
  hora: { flex: 1, fontSize: 17, fontWeight: '700', color: colores.texto },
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
  jugador: { fontSize: 15, color: colores.texto, marginTop: 6 },
  detalle: { fontSize: 14, color: colores.textoSuave },
});
