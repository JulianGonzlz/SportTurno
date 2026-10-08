import { useRouter } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Rol } from '@/api/auth';
import { colores } from '@/colores';
import { BotonPrimario, Campo, ErrorFormulario } from '@/componentes/Formulario';
import { useSesion } from '@/contexto/Sesion';

// Mismo mínimo que exige la API (sportturno-api/src/modulos/auth/auth.esquemas.ts).
const LARGO_MINIMO_CONTRASENA = 8;

const ROLES: { valor: Rol; texto: string; detalle: string }[] = [
  { valor: 'jugador', texto: 'Quiero jugar', detalle: 'Reservar canchas y armar partidos' },
  { valor: 'dueno', texto: 'Tengo un complejo', detalle: 'Publicar mis canchas y recibir reservas' },
];

// Pantalla "Crear cuenta". Al terminar, la sesión queda iniciada.
export default function PantallaRegistro() {
  const router = useRouter();
  const { registrarse } = useSesion();

  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [telefono, setTelefono] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [rol, setRol] = useState<Rol>('jugador');
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Revisa lo básico antes de molestar a la API. Devuelve el mensaje o null.
  // La API valida todo de nuevo: esto es solo para avisar más rápido y más claro.
  function validar(): string | null {
    if (nombre.trim().length < 2) return 'Escribí tu nombre.';
    if (!email.includes('@')) return 'Escribí un email válido.';
    if (contrasena.length < LARGO_MINIMO_CONTRASENA) {
      return `La contraseña tiene que tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres.`;
    }
    if (telefono.trim() && telefono.trim().length < 6) return 'El teléfono es muy corto.';
    return null;
  }

  async function enviar() {
    const problema = validar();
    if (problema) {
      setError(problema);
      return;
    }

    setEnviando(true);
    setError(null);
    try {
      await registrarse({
        nombre: nombre.trim(),
        email: email.trim(),
        contrasena,
        rol,
        // El teléfono es opcional: vacío no se manda.
        telefono: telefono.trim() || undefined,
      });
      if (router.canGoBack()) router.back();
      else router.replace('/cuenta');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      setEnviando(false);
    }
  }

  return (
    <KeyboardAvoidingView style={estilos.pantalla} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={estilos.contenido} keyboardShouldPersistTaps="handled">
        <View style={estilos.roles}>
          {ROLES.map((opcion) => {
            const activa = opcion.valor === rol;
            return (
              <Pressable
                key={opcion.valor}
                style={[estilos.rol, activa && estilos.rolActivo]}
                onPress={() => setRol(opcion.valor)}>
                <Text style={[estilos.textoRol, activa && estilos.textoRolActivo]}>{opcion.texto}</Text>
                <Text style={estilos.detalleRol}>{opcion.detalle}</Text>
              </Pressable>
            );
          })}
        </View>

        <Campo
          titulo="Nombre"
          value={nombre}
          onChangeText={setNombre}
          autoCapitalize="words"
          autoComplete="name"
          textContentType="name"
        />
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
          titulo="Teléfono (opcional)"
          value={telefono}
          onChangeText={setTelefono}
          keyboardType="phone-pad"
          autoComplete="tel"
          textContentType="telephoneNumber"
        />
        <Campo
          titulo={`Contraseña (mínimo ${LARGO_MINIMO_CONTRASENA} caracteres)`}
          value={contrasena}
          onChangeText={setContrasena}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />

        <ErrorFormulario mensaje={error} />
        <BotonPrimario texto="Crear cuenta" enviando={enviando} onPress={enviar} />

        <Pressable style={estilos.enlace} onPress={() => router.replace('/login')}>
          <Text style={estilos.textoEnlace}>¿Ya tenés cuenta? Iniciar sesión</Text>
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 16 },
  roles: { flexDirection: 'row', gap: 12 },
  rol: {
    flex: 1,
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 8,
    padding: 12,
    gap: 4,
  },
  rolActivo: { borderColor: colores.primario, borderWidth: 2, padding: 11 },
  textoRol: { fontSize: 15, fontWeight: '600', color: colores.texto },
  textoRolActivo: { color: colores.primario },
  detalleRol: { fontSize: 13, color: colores.textoSuave },
  enlace: { alignItems: 'center', paddingVertical: 8 },
  textoEnlace: { fontSize: 15, color: colores.primario, fontWeight: '600' },
});
