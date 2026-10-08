import { StyleSheet } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import type { Cancha } from '@/api/canchas';
import { colores } from '@/colores';

// Uno de los DOS únicos archivos de la app que importan la librería de mapa
// (el otro es SelectorUbicacion, en esta misma carpeta).
// Recibe las canchas ya filtradas y avisa cuál se tocó; no pide datos ni
// navega. Para migrar a Mapbox o Google Maps alcanza con reescribir estos dos
// componentes manteniendo las mismas props.

interface Props {
  canchas: Cancha[];
  onElegirCancha: (cancha: Cancha) => void;
}

// Centro de Olavarría. Los "delta" son cuánto mapa se ve (más chico = más zoom).
const REGION_INICIAL = {
  latitude: -36.8927,
  longitude: -60.3225,
  latitudeDelta: 0.06,
  longitudeDelta: 0.06,
};

export function MapaCanchas({ canchas, onElegirCancha }: Props) {
  return (
    <MapView style={estilos.mapa} initialRegion={REGION_INICIAL}>
      {canchas.map((cancha) => (
        <Marker
          key={cancha.id}
          // La ubicación es la del complejo: las canchas de un mismo complejo
          // quedan en el mismo punto, una encima de la otra.
          coordinate={{ latitude: cancha.complejo.latitud, longitude: cancha.complejo.longitud }}
          pinColor={cancha.deporte === 'futbol' ? colores.futbol : colores.padel}
          onPress={() => onElegirCancha(cancha)}
        />
      ))}
    </MapView>
  );
}

const estilos = StyleSheet.create({
  mapa: { flex: 1 },
});
