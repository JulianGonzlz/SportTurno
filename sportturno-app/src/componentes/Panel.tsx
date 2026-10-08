import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { PedirSesion } from '@/componentes/PedirSesion';
import { useSesion } from '@/contexto/Sesion';

// Piezas que comparten las pantallas del panel del dueño.

// Envuelve cada pantalla del panel: solo muestra su contenido si hay una
// sesión de DUEÑO. A un invitado le ofrece iniciar sesión y a un jugador le
// explica que no es para su cuenta (por ejemplo si llegó por un enlace).
// La API hace el mismo chequeo por su lado: aunque esto fallara, respondería 403.
export function SoloDueno({ children }: { children: ReactNode }) {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;

  if (!usuario) {
    return <PedirSesion titulo="Panel del dueño" texto="Iniciá sesión con tu cuenta de dueño de complejo." />;
  }
  if (usuario.rol !== 'dueno') {
    return (
      <MensajeVacio texto="Esta sección es solo para dueños de complejos. Tu cuenta es de jugador: para publicar canchas necesitás registrarte como dueño." />
    );
  }

  return <>{children}</>;
}

export function TituloSeccion({ children }: { children: ReactNode }) {
  return <Text style={estilos.seccion}>{children}</Text>;
}

// Tarjeta con datos (título a la izquierda, valor a la derecha en cada renglón).
export function Tarjeta({ children }: { children: ReactNode }) {
  return <View style={estilos.tarjeta}>{children}</View>;
}

export function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <View style={estilos.dato}>
      <Text style={estilos.tituloDato}>{titulo}</Text>
      <Text style={estilos.valorDato}>{valor}</Text>
    </View>
  );
}

// Un renglón de una lista que se puede tocar para entrar. "etiqueta" es un
// cartelito opcional a la derecha (por ejemplo "Desactivada").
export function Fila({
  titulo,
  detalle,
  etiqueta,
  onPress,
}: {
  titulo: string;
  detalle: string;
  etiqueta?: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={estilos.fila} onPress={onPress}>
      <View style={estilos.textosFila}>
        <Text style={estilos.tituloFila}>{titulo}</Text>
        <Text style={estilos.detalleFila}>{detalle}</Text>
      </View>
      {etiqueta ? <Text style={estilos.etiqueta}>{etiqueta}</Text> : null}
      <Text style={estilos.flecha}>›</Text>
    </Pressable>
  );
}

// Texto para cuando una lista del panel está vacía (va dentro de la pantalla,
// no la ocupa entera como MensajeVacio).
export function AvisoVacio({ texto }: { texto: string }) {
  return <Text style={estilos.avisoVacio}>{texto}</Text>;
}

const estilos = StyleSheet.create({
  seccion: { fontSize: 17, fontWeight: '600', color: colores.texto, marginTop: 8 },

  tarjeta: {
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    gap: 8,
  },
  dato: { flexDirection: 'row', gap: 12 },
  tituloDato: { width: 96, fontSize: 15, color: colores.textoSuave },
  valorDato: { flex: 1, fontSize: 15, color: colores.texto },

  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  textosFila: { flex: 1, gap: 2 },
  tituloFila: { fontSize: 16, fontWeight: '600', color: colores.texto },
  detalleFila: { fontSize: 14, color: colores.textoSuave },
  etiqueta: {
    fontSize: 12,
    fontWeight: '600',
    color: colores.textoSuave,
    backgroundColor: colores.fondoOcupado,
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 10,
    overflow: 'hidden',
  },
  flecha: { fontSize: 24, color: colores.ocupado },

  avisoVacio: {
    fontSize: 15,
    color: colores.textoSuave,
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
});
