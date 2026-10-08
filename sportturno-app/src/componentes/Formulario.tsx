import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';

import { colores } from '@/colores';

// Piezas que comparten todos los formularios de la app.

// Envuelve un formulario: se puede deslizar y sube cuando aparece el teclado,
// para que no tape los campos.
export function ContenedorFormulario({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={estilos.pantalla} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

// Un campo de texto con su título arriba. Acepta las mismas propiedades que
// TextInput (keyboardType, secureTextEntry, etc.).
// Si recibe "error", el borde se pone rojo y el mensaje aparece debajo.
export function Campo({ titulo, error, ...propiedades }: { titulo: string; error?: string } & TextInputProps) {
  return (
    <View style={estilos.campo}>
      <Text style={estilos.titulo}>{titulo}</Text>
      <TextInput
        style={[estilos.entrada, error ? estilos.entradaConError : null]}
        placeholderTextColor={colores.ocupado}
        autoCapitalize="none"
        autoCorrect={false}
        {...propiedades}
      />
      {error ? <Text style={estilos.errorDeCampo}>{error}</Text> : null}
    </View>
  );
}

// Para elegir UNA opción entre pocas (deporte, día de la semana), como botones.
export function Opciones<T>({
  titulo,
  opciones,
  valor,
  onCambiar,
}: {
  titulo: string;
  opciones: { texto: string; valor: T }[];
  valor: T;
  onCambiar: (valor: T) => void;
}) {
  return (
    <View style={estilos.campo}>
      <Text style={estilos.titulo}>{titulo}</Text>
      <View style={estilos.opciones}>
        {opciones.map((opcion, posicion) => {
          const activa = opcion.valor === valor;
          return (
            <Pressable
              // La posición y no el texto: dos opciones pueden llamarse igual
              // (por ejemplo dos canchas con el mismo nombre).
              key={posicion}
              style={[estilos.opcion, activa && estilos.opcionActiva]}
              onPress={() => onCambiar(opcion.valor)}
            >
              <Text style={[estilos.textoOpcion, activa && estilos.textoOpcionActiva]}>{opcion.texto}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

// Botón principal del formulario. Mientras "enviando" es true muestra un
// indicador y no se puede tocar, para no mandar el formulario dos veces.
export function BotonPrimario({
  texto,
  enviando = false,
  onPress,
}: {
  texto: string;
  enviando?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[estilos.boton, enviando && estilos.botonEnviando]} disabled={enviando} onPress={onPress}>
      {enviando ? (
        <ActivityIndicator color={colores.sobrePrimario} />
      ) : (
        <Text style={estilos.textoBoton}>{texto}</Text>
      )}
    </Pressable>
  );
}

// Botón con borde, para acciones secundarias. "peligro" lo pone en rojo
// (borrar, desactivar). "apagado" lo deja sin responder mientras otra acción
// está en curso.
export function BotonSecundario({
  texto,
  peligro = false,
  enviando = false,
  apagado = false,
  onPress,
}: {
  texto: string;
  peligro?: boolean;
  enviando?: boolean;
  apagado?: boolean;
  onPress: () => void;
}) {
  const color = peligro ? colores.error : colores.primario;
  return (
    <Pressable style={estilos.botonSecundario} disabled={enviando || apagado} onPress={onPress}>
      {enviando ? (
        <ActivityIndicator color={color} />
      ) : (
        <Text style={[estilos.textoBotonSecundario, { color: apagado ? colores.ocupado : color }]}>{texto}</Text>
      )}
    </Pressable>
  );
}

// Error general del formulario (por ejemplo, el que responde la API).
export function ErrorFormulario({ mensaje }: { mensaje: string | null }) {
  if (!mensaje) return null;
  return <Text style={estilos.error}>{mensaje}</Text>;
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 16 },

  campo: { gap: 6 },
  titulo: { fontSize: 14, color: colores.textoSuave },
  entrada: {
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    color: colores.texto,
  },
  entradaConError: { borderColor: colores.error },
  errorDeCampo: { fontSize: 13, color: colores.error },

  opciones: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  opcion: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
  },
  opcionActiva: { backgroundColor: colores.primario, borderColor: colores.primario },
  textoOpcion: { fontSize: 14, color: colores.texto },
  textoOpcionActiva: { color: colores.sobrePrimario, fontWeight: '600' },

  boton: {
    backgroundColor: colores.primario,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 50,
    justifyContent: 'center',
  },
  botonEnviando: { opacity: 0.7 },
  textoBoton: { color: colores.sobrePrimario, fontSize: 16, fontWeight: '600' },
  botonSecundario: {
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    paddingVertical: 14,
    borderRadius: 8,
    alignItems: 'center',
    minHeight: 50,
    justifyContent: 'center',
  },
  textoBotonSecundario: { fontSize: 16, fontWeight: '600' },
  error: { fontSize: 15, color: colores.error },
});
