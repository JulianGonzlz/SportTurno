import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Cancha } from '@/api/canchas';
import { colores } from '@/colores';
import { formatearPrecio, nombreDeporte } from '@/utilidades/formato';

// Una fila del listado. Al tocarla avisa con onPress; adónde ir lo decide la pantalla.
export function TarjetaCancha({ cancha, onPress }: { cancha: Cancha; onPress: () => void }) {
  return (
    <Pressable style={estilos.tarjeta} onPress={onPress}>
      <View style={estilos.encabezado}>
        <Text style={estilos.nombre}>{cancha.nombre}</Text>
        <Text style={estilos.precio}>{formatearPrecio(cancha.precio)}</Text>
      </View>
      <Text style={estilos.complejo}>{cancha.complejo.nombre}</Text>
      <Text style={estilos.detalle}>{cancha.complejo.direccion}</Text>
      <Text style={estilos.detalle}>
        {nombreDeporte(cancha.deporte)} · {cancha.cantidadJugadores} jugadores
      </Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  tarjeta: {
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    gap: 4,
  },
  encabezado: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 },
  nombre: { flex: 1, fontSize: 17, fontWeight: '600', color: colores.texto },
  precio: { fontSize: 17, fontWeight: '600', color: colores.primario },
  complejo: { fontSize: 15, color: colores.texto },
  detalle: { fontSize: 14, color: colores.textoSuave },
});
