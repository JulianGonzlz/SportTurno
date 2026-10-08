import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colores } from '@/colores';

// Lo que muestran las pantallas que necesitan una cuenta cuando no hay sesión:
// un texto y los botones para iniciar sesión o crear una cuenta.
// Al terminar, el login vuelve solo a la pantalla desde donde se abrió.
export function PedirSesion({ titulo, texto }: { titulo: string; texto: string }) {
  const router = useRouter();

  return (
    <View style={estilos.pantalla}>
      <Text style={estilos.titulo}>{titulo}</Text>
      <Text style={estilos.texto}>{texto}</Text>
      <Pressable style={estilos.boton} onPress={() => router.push('/login')}>
        <Text style={estilos.textoBoton}>Iniciar sesión</Text>
      </Pressable>
      <Pressable style={estilos.botonSecundario} onPress={() => router.push('/registro')}>
        <Text style={estilos.textoBotonSecundario}>Crear cuenta</Text>
      </Pressable>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: {
    flex: 1,
    backgroundColor: colores.fondo,
    justifyContent: 'center',
    padding: 24,
    gap: 12,
  },
  titulo: { fontSize: 22, fontWeight: '700', color: colores.texto, textAlign: 'center' },
  texto: { fontSize: 16, color: colores.textoSuave, textAlign: 'center', marginBottom: 12 },
  boton: {
    backgroundColor: colores.primario,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  textoBoton: { color: colores.sobrePrimario, fontSize: 16, fontWeight: '600' },
  botonSecundario: {
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  textoBotonSecundario: { color: colores.primario, fontSize: 16, fontWeight: '600' },
});
