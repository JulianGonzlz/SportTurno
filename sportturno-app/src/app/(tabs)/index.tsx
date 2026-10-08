import { useRouter } from 'expo-router';
import { FlatList, StyleSheet, View } from 'react-native';

import { colores } from '@/colores';
import { BarraFiltros } from '@/componentes/BarraFiltros';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { TarjetaCancha } from '@/componentes/TarjetaCancha';
import { useCanchasFiltradas } from '@/hooks/useCanchasFiltradas';

// Pestaña "Listado": canchas que cumplen los filtros elegidos.
export default function PantallaListado() {
  const router = useRouter();
  const { datos: canchas, cargando, error, reintentar } = useCanchasFiltradas();

  return (
    <View style={estilos.pantalla}>
      <BarraFiltros />

      {cargando && <Cargando />}

      {error && <MensajeError mensaje={error} onReintentar={reintentar} />}

      {canchas && canchas.length === 0 && <MensajeVacio texto="No hay canchas con esos filtros." />}

      {canchas && canchas.length > 0 && (
        <FlatList
          data={canchas}
          keyExtractor={(cancha) => String(cancha.id)}
          contentContainerStyle={estilos.lista}
          renderItem={({ item }) => (
            <TarjetaCancha
              cancha={item}
              onPress={() => router.push({ pathname: '/cancha/[id]', params: { id: item.id } })}
            />
          )}
        />
      )}
    </View>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  lista: { padding: 16, gap: 12 },
});
