import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text } from 'react-native';

import { colores } from '@/colores';
import { BotonPrimario, Campo, ErrorFormulario } from '@/componentes/Formulario';
import { useSesion } from '@/contexto/Sesion';

// Pantalla "Iniciar sesión". Se abre desde la pestaña Cuenta.
export default function PantallaLogin() {
  const router = useRouter();
  const { iniciarSesion } = useSesion();

  const [email, setEmail] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function enviar() {
    if (!email.trim() || !contrasena) {
      setError('Completá el email y la contraseña.');
      return;
    }

    setEnviando(true);
    setError(null);
    try {
      await iniciarSesion(email.trim(), contrasena);
      // Con la sesión iniciada se vuelve a la pantalla desde donde se abrió.
      if (router.canGoBack()) router.back();
      else router.replace('/cuenta');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      setEnviando(false);
    }
  }

  return (
    // Sube el contenido cuando aparece el teclado, para que no tape los campos.
    <KeyboardAvoidingView style={estilos.pantalla} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <Campo
          titulo="Email"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoComplete="email"
          textContentType="emailAddress"
          placeholder="tu@email.com"
        />
        <Campo
          titulo="Contraseña"
          value={contrasena}
          onChangeText={setContrasena}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          onSubmitEditing={enviar}
        />

        <ErrorFormulario mensaje={error} />
        <BotonPrimario texto="Iniciar sesión" enviando={enviando} onPress={enviar} />

        {/* replace y no push: así "atrás" vuelve a Cuenta y no a esta pantalla. */}
        <Pressable style={estilos.enlace} onPress={() => router.replace('/registro')}>
          <Text style={estilos.textoEnlace}>¿No tenés cuenta? Crear una</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 16 },
  enlace: { alignItems: 'center', paddingVertical: 8 },
  textoEnlace: { fontSize: 15, color: colores.primario, fontWeight: '600' },
});
