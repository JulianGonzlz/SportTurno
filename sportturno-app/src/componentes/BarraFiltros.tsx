import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Deporte } from '@/api/canchas';
import { colores } from '@/colores';
import { useFiltros } from '@/contexto/Filtros';

// Filtros de deporte y cantidad de jugadores. Se usa igual en el Listado y en
// el Mapa. No guarda nada propio: lee y cambia los filtros del contexto.

const DEPORTES: { texto: string; valor: Deporte | null }[] = [
  { texto: 'Todos', valor: null },
  { texto: 'Fútbol', valor: 'futbol' },
  { texto: 'Pádel', valor: 'padel' },
];

// El valor es el TOTAL de jugadores, que es lo que espera la API.
const JUGADORES: { texto: string; valor: number | null }[] = [
  { texto: 'Todos', valor: null },
  { texto: '4', valor: 4 },
  { texto: '10', valor: 10 },
  { texto: '14', valor: 14 },
  { texto: '22', valor: 22 },
];

export function BarraFiltros() {
  const { deporte, jugadores, setDeporte, setJugadores } = useFiltros();

  return (
    <View style={estilos.barra}>
      <View style={estilos.fila}>
        <Text style={estilos.titulo}>Deporte</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.opciones}>
          {DEPORTES.map((opcion) => (
            <Opcion
              key={opcion.texto}
              texto={opcion.texto}
              activa={opcion.valor === deporte}
              onPress={() => setDeporte(opcion.valor)}
            />
          ))}
        </ScrollView>
      </View>

      <View style={estilos.fila}>
        <Text style={estilos.titulo}>Jugadores</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.opciones}>
          {JUGADORES.map((opcion) => (
            <Opcion
              key={opcion.texto}
              texto={opcion.texto}
              activa={opcion.valor === jugadores}
              onPress={() => setJugadores(opcion.valor)}
            />
          ))}
        </ScrollView>
      </View>
    </View>
  );
}

function Opcion({ texto, activa, onPress }: { texto: string; activa: boolean; onPress: () => void }) {
  return (
    <Pressable style={[estilos.opcion, activa && estilos.opcionActiva]} onPress={onPress}>
      <Text style={[estilos.textoOpcion, activa && estilos.textoOpcionActiva]}>{texto}</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  barra: {
    backgroundColor: colores.tarjeta,
    paddingVertical: 10,
    gap: 8,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  fila: { flexDirection: 'row', alignItems: 'center', paddingLeft: 16 },
  titulo: { width: 82, fontSize: 14, color: colores.textoSuave },
  opciones: { gap: 8, paddingRight: 16 },
  opcion: {
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
  },
  opcionActiva: { backgroundColor: colores.primario, borderColor: colores.primario },
  textoOpcion: { fontSize: 14, color: colores.texto },
  textoOpcionActiva: { color: colores.sobrePrimario, fontWeight: '600' },
});
