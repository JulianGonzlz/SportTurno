import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { colores } from '@/colores';

// Los tres estados que comparten todas las pantallas que piden datos:
// cargando, error (con "Reintentar") y sin resultados.

export function Cargando() {
  return (
    <View style={estilos.centro}>
      <ActivityIndicator size="large" color={colores.primario} />
    </View>
  );
}

export function MensajeError({ mensaje, onReintentar }: { mensaje: string; onReintentar: () => void }) {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.error}>{mensaje}</Text>
      <Pressable style={estilos.boton} onPress={onReintentar}>
        <Text style={estilos.textoBoton}>Reintentar</Text>
      </Pressable>
    </View>
  );
}

export function MensajeVacio({ texto }: { texto: string }) {
  return (
    <View style={estilos.centro}>
      <Text style={estilos.vacio}>{texto}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 16,
    padding: 24,
  },
  error: { fontSize: 16, color: colores.error, textAlign: 'center' },
  vacio: { fontSize: 16, color: colores.textoSuave, textAlign: 'center' },
  boton: {
    backgroundColor: colores.primario,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
  },
  textoBoton: { color: colores.sobrePrimario, fontSize: 16, fontWeight: '600' },
});
