import { useRouter } from 'expo-router';
import { ActivityIndicator, Alert, StyleSheet, Text, View } from 'react-native';

import type { Cancha } from '@/api/canchas';
import { colores } from '@/colores';
import { BarraFiltros } from '@/componentes/BarraFiltros';
import { MensajeError } from '@/componentes/Estados';
import { MapaCanchas } from '@/componentes/mapa/MapaCanchas';
import { useCanchasFiltradas } from '@/hooks/useCanchasFiltradas';

// Pestaña "Mapa": las mismas canchas que el Listado, como puntos.
// Esta pantalla no sabe qué librería de mapa se usa: eso es cosa de MapaCanchas.
export default function PantallaMapa() {
  const router = useRouter();
  const { datos, cargando, error, reintentar } = useCanchasFiltradas();
  const canchas = datos ?? [];

  function abrirDetalle(cancha: Cancha) {
    router.push({ pathname: '/cancha/[id]', params: { id: cancha.id } });
  }

  // Las canchas de un mismo complejo comparten el punto y quedan una encima
  // de la otra, así que solo se puede tocar la de arriba. Si en ese complejo
  // hay más de una, se pregunta cuál abrir.
  function alTocarPunto(cancha: Cancha) {
    const delComplejo = canchas.filter((c) => c.complejo.id === cancha.complejo.id);

    if (delComplejo.length === 1) {
      abrirDetalle(cancha);
      return;
    }

    Alert.alert(cancha.complejo.nombre, 'Elegí una cancha', [
      ...delComplejo.map((c) => ({ text: c.nombre, onPress: () => abrirDetalle(c) })),
      { text: 'Cancelar', style: 'cancel' as const },
    ]);
  }

  return (
    <View style={estilos.pantalla}>
      <BarraFiltros />

      <View style={estilos.zonaMapa}>
        {/* El mapa queda siempre montado: así no se reinicia al cambiar un filtro. */}
        <MapaCanchas canchas={canchas} onElegirCancha={alTocarPunto} />

        {cargando && (
          <View style={estilos.aviso}>
            <ActivityIndicator color={colores.primario} />
            <Text style={estilos.textoAviso}>Cargando canchas…</Text>
          </View>
        )}

        {datos && datos.length === 0 && (
          <View style={estilos.aviso}>
            <Text style={estilos.textoAviso}>No hay canchas con esos filtros.</Text>
          </View>
        )}

        {error && (
          <View style={estilos.tapa}>
            <MensajeError mensaje={error} onReintentar={reintentar} />
          </View>
        )}
      </View>
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  zonaMapa: { flex: 1 },
  // Cartelito flotante arriba del mapa.
  aviso: {
    position: 'absolute',
    top: 12,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
  },
  textoAviso: { fontSize: 14, color: colores.texto },
  // Tapa todo el mapa cuando hay un error.
  tapa: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: colores.fondo },
});
