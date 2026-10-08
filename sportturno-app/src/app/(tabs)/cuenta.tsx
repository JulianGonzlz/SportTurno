import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { PedirSesion } from '@/componentes/PedirSesion';
import { useSesion } from '@/contexto/Sesion';

// Pestaña "Cuenta": si hay sesión muestra los datos del usuario; si no,
// ofrece iniciar sesión o crear una cuenta.
export default function PantallaCuenta() {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar, cerrarSesion } = useSesion();

  if (restaurando) return <Cargando />;

  // Había una sesión guardada pero no se pudo consultar a la API.
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;

  if (!usuario) {
    return (
      <PedirSesion
        titulo="Entrá a tu cuenta"
        texto="Para reservar una cancha o sumarte a un partido necesitás una cuenta."
      />
    );
  }

  return (
    <View style={estilos.pantalla}>
      <View style={estilos.tarjeta}>
        <Text style={estilos.nombre}>{usuario.nombre}</Text>
        <Dato titulo="Email" valor={usuario.email} />
        <Dato titulo="Teléfono" valor={usuario.telefono ?? 'Sin cargar'} />
        <Dato titulo="Tipo de cuenta" valor={usuario.rol === 'dueno' ? 'Dueño de complejo' : 'Jugador'} />
      </View>

      <Pressable style={estilos.botonSecundario} onPress={cerrarSesion}>
        <Text style={estilos.textoCerrar}>Cerrar sesión</Text>
      </Pressable>
    </View>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <View style={estilos.dato}>
      <Text style={estilos.tituloDato}>{titulo}</Text>
      <Text style={estilos.valorDato}>{valor}</Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo, padding: 16, gap: 16 },
  tarjeta: {
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    gap: 12,
  },
  nombre: { fontSize: 20, fontWeight: '700', color: colores.texto },
  dato: { gap: 2 },
  tituloDato: { fontSize: 13, color: colores.textoSuave },
  valorDato: { fontSize: 16, color: colores.texto },
  botonSecundario: {
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
  },
  textoCerrar: { color: colores.error, fontSize: 16, fontWeight: '600' },
});
