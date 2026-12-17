import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Nivel, Partido } from '@/api/partidos';
import { colores } from '@/colores';
import { diaDeTurno, horaDeTurno } from '@/utilidades/fechas';
import { nombreDeporte } from '@/utilidades/formato';

// Textos de un partido. Los usan la tarjeta y la pantalla de detalle.

export function nombreNivel(nivel: Nivel | null): string {
  if (nivel === 'principiante') return 'Principiante';
  if (nivel === 'intermedio') return 'Intermedio';
  if (nivel === 'avanzado') return 'Avanzado';
  return 'Cualquier nivel';
}

// "Faltan 3", "Falta 1", "Completo" o "Cancelado".
export function textoLugares(partido: Partido): string {
  if (partido.estado === 'cancelado') return 'Cancelado';
  if (partido.lugaresLibres === 0) return 'Completo';
  return partido.lugaresLibres === 1 ? 'Falta 1' : `Faltan ${partido.lugaresLibres}`;
}

// La cancha confirmada (ya reservada), la que está pensada, o ninguna.
export function textoCancha(partido: Partido): string {
  if (!partido.cancha) return 'Cancha por confirmar';
  const cancha = `${partido.cancha.nombre} · ${partido.cancha.complejo.nombre}`;
  return partido.canchaConfirmada ? cancha : `${cancha} (por confirmar)`;
}

// Una tarjeta de la lista de partidos. Solo muestra datos: quien la usa
// decide qué pasa al tocarla. "etiqueta" es un cartelito opcional (por
// ejemplo "Lo creaste vos").
export function TarjetaPartido({
  partido,
  etiqueta,
  onPress,
}: {
  partido: Partido;
  etiqueta?: string;
  onPress: () => void;
}) {
  const cancelado = partido.estado === 'cancelado';
  // Sin lugares para ofrecer: el cartelito va en gris en vez de verde.
  const completo = cancelado || partido.lugaresLibres === 0;

  // Partido entre equipos ("busco rival"): se muestra quién juega contra quién.
  if (partido.modo === 'equipo_vs_equipo' && partido.equipoLocal) {
    const conRival = partido.equipoRival !== null;
    return (
      <Pressable style={[estilos.tarjeta, cancelado && estilos.tarjetaCancelada]} onPress={onPress}>
        <View style={estilos.encabezado}>
          <Text style={estilos.cuando}>
            {diaDeTurno(partido.fechaHora)} · {horaDeTurno(partido.fechaHora)}
          </Text>
          <Text style={[estilos.lugares, cancelado || conRival ? estilos.lugaresCompleto : estilos.lugaresLibres]}>
            {cancelado ? 'Cancelado' : conRival ? 'Con rival' : 'Busca rival'}
          </Text>
        </View>

        <Text style={estilos.deporte}>
          {partido.equipoLocal.nombre} vs {partido.equipoRival ? partido.equipoRival.nombre : '¿?'}
        </Text>
        <Text style={estilos.detalle}>
          {nombreDeporte(partido.deporte)} · {partido.cupoPorEquipo} por equipo · {nombreNivel(partido.nivel)}
        </Text>
        <Text style={estilos.detalle}>{textoCancha(partido)}</Text>
        {etiqueta ? <Text style={estilos.etiqueta}>{etiqueta}</Text> : null}
      </Pressable>
    );
  }

  return (
    <Pressable style={[estilos.tarjeta, cancelado && estilos.tarjetaCancelada]} onPress={onPress}>
      <View style={estilos.encabezado}>
        <Text style={estilos.cuando}>
          {diaDeTurno(partido.fechaHora)} · {horaDeTurno(partido.fechaHora)}
        </Text>
        <Text style={[estilos.lugares, completo ? estilos.lugaresCompleto : estilos.lugaresLibres]}>
          {textoLugares(partido)}
        </Text>
      </View>

      <Text style={estilos.deporte}>
        {nombreDeporte(partido.deporte)} · {partido.anotados} de {partido.cupoMaximo} jugadores
      </Text>
      <Text style={estilos.detalle}>{nombreNivel(partido.nivel)}</Text>
      <Text style={estilos.detalle}>{textoCancha(partido)}</Text>
      {etiqueta ? <Text style={estilos.etiqueta}>{etiqueta}</Text> : null}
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
  tarjetaCancelada: { backgroundColor: colores.fondoOcupado },
  encabezado: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cuando: { flex: 1, fontSize: 17, fontWeight: '700', color: colores.texto },
  lugares: {
    fontSize: 13,
    fontWeight: '600',
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
  lugaresLibres: { color: colores.libre, backgroundColor: colores.fondoLibre },
  lugaresCompleto: { color: colores.textoSuave, backgroundColor: colores.fondoOcupado },
  deporte: { fontSize: 15, fontWeight: '600', color: colores.texto, marginTop: 4 },
  detalle: { fontSize: 14, color: colores.textoSuave },
  etiqueta: { fontSize: 13, fontWeight: '600', color: colores.primario, marginTop: 4 },
});
