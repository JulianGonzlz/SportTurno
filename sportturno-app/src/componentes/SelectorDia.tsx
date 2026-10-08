import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { colores } from '@/colores';
import type { DiaSelector } from '@/utilidades/fechas';

// Tira de días para elegir una fecha ("Hoy", "Mañana", "Sáb 10"...). La usan
// el detalle de la cancha y las reservas del dueño.
// "dias" se arma con proximosDias() de utilidades/fechas.ts.
export function SelectorDia({
  dias,
  fecha,
  onElegir,
}: {
  dias: DiaSelector[];
  // La fecha elegida, como "2026-10-10".
  fecha: string;
  onElegir: (fecha: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.dias}>
      {dias.map((dia) => {
        const elegido = dia.fecha === fecha;
        return (
          <Pressable
            key={dia.fecha}
            style={[estilos.dia, elegido && estilos.diaElegido]}
            onPress={() => onElegir(dia.fecha)}
          >
            <Text style={[estilos.nombreDia, elegido && estilos.textoDiaElegido]}>{dia.nombre}</Text>
            <Text style={[estilos.numeroDia, elegido && estilos.textoDiaElegido]}>{dia.numero}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  dias: { gap: 8 },
  dia: {
    width: 68,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
  },
  diaElegido: { backgroundColor: colores.primario, borderColor: colores.primario },
  nombreDia: { fontSize: 13, color: colores.textoSuave },
  numeroDia: { fontSize: 18, fontWeight: '600', color: colores.texto },
  textoDiaElegido: { color: colores.sobrePrimario },
});
