import { StyleSheet, Text, View } from 'react-native';
import MapView, { Marker } from 'react-native-maps';

import { colores } from '@/colores';

// Mapa para ELEGIR un punto: se toca el mapa para poner el pin y después se
// lo puede arrastrar. Lo usa el formulario del complejo.
//
// Junto con MapaCanchas, es uno de los DOS únicos archivos de la app que
// importan la librería de mapa (los dos viven en esta carpeta). Para migrar a
// Mapbox o Google Maps alcanza con reescribir estos dos componentes
// manteniendo las mismas props.

export interface Ubicacion {
  latitud: number;
  longitud: number;
}

interface Props {
  // null = todavía no se eligió ningún punto.
  valor: Ubicacion | null;
  onCambiar: (ubicacion: Ubicacion) => void;
}

// Centro de Olavarría. Los "delta" son cuánto mapa se ve (más chico = más zoom).
const OLAVARRIA = { latitude: -36.8927, longitude: -60.3225 };
const ZOOM = { latitudeDelta: 0.04, longitudeDelta: 0.04 };

export function SelectorUbicacion({ valor, onCambiar }: Props) {
  // La librería llama a las coordenadas "latitude" y "longitude"; el resto de
  // la app usa "latitud" y "longitud", como la API. La traducción queda acá.
  function avisar(coordenada: { latitude: number; longitude: number }) {
    onCambiar({ latitud: coordenada.latitude, longitud: coordenada.longitude });
  }

  const pin = valor ? { latitude: valor.latitud, longitude: valor.longitud } : null;

  return (
    <View style={estilos.caja}>
      <MapView
        style={estilos.mapa}
        // Si ya hay un punto (al editar), el mapa arranca centrado ahí.
        initialRegion={{ ...(pin ?? OLAVARRIA), ...ZOOM }}
        onPress={(evento) => avisar(evento.nativeEvent.coordinate)}
      >
        {pin && (
          <Marker
            coordinate={pin}
            pinColor={colores.primario}
            draggable
            onDragEnd={(evento) => avisar(evento.nativeEvent.coordinate)}
          />
        )}
      </MapView>
      <Text style={estilos.ayuda}>
        {pin
          ? 'Para corregir, tocá otro punto o mantené apretado el pin y arrastralo.'
          : 'Tocá el mapa en el lugar donde está el complejo.'}
      </Text>
    </View>
  );
}

const estilos = StyleSheet.create({
  caja: { gap: 6 },
  mapa: { height: 260, borderRadius: 8 },
  ayuda: { fontSize: 13, color: colores.textoSuave },
});
