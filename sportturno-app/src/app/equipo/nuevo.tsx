import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import type { Deporte } from '@/api/canchas';
import { crearEquipo } from '@/api/equipos';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario, Opciones } from '@/componentes/Formulario';
import { PedirSesion } from '@/componentes/PedirSesion';
import { useSesion } from '@/contexto/Sesion';

const DEPORTES: { texto: string; valor: Deporte }[] = [
  { texto: 'Fútbol', valor: 'futbol' },
  { texto: 'Pádel', valor: 'padel' },
];

// Pantalla "Crear equipo". Sin sesión pide iniciar sesión; al terminar, el
// login vuelve acá y aparece el formulario.
export default function PantallaNuevoEquipo() {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;
  if (!usuario) {
    return <PedirSesion titulo="Crear un equipo" texto="Para armar un equipo necesitás una cuenta." />;
  }
  return <Formulario />;
}

function Formulario() {
  const router = useRouter();
  const [nombre, setNombre] = useState('');
  const [deporte, setDeporte] = useState<Deporte>('futbol');
  const [errorDeNombre, setErrorDeNombre] = useState<string | undefined>(undefined);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    if (nombre.trim().length < 2) {
      setErrorDeNombre('Escribí el nombre del equipo.');
      return;
    }

    setEnviando(true);
    setErrorDeNombre(undefined);
    setErrorGeneral(null);
    try {
      const creado = await crearEquipo(nombre.trim(), deporte);
      // Recién creado: se abre el equipo para invitar jugadores.
      // replace y no push: así "atrás" vuelve a la lista y no a este formulario.
      router.replace({ pathname: '/equipo/[id]', params: { id: creado.id } });
    } catch (e) {
      setErrorGeneral(e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      setEnviando(false);
    }
  }

  return (
    <ContenedorFormulario>
      <Campo
        titulo="Nombre del equipo"
        value={nombre}
        onChangeText={setNombre}
        autoCapitalize="words"
        placeholder="Los Pibes del Barrio"
        error={errorDeNombre}
      />
      <Opciones titulo="Deporte" opciones={DEPORTES} valor={deporte} onCambiar={setDeporte} />
      <Text style={estilos.nota}>
        Vas a ser el capitán: solo vos invitás jugadores y publicás que el equipo busca rival. El deporte no se puede
        cambiar después.
      </Text>

      <ErrorFormulario mensaje={errorGeneral} />
      <BotonPrimario texto="Crear equipo" enviando={enviando} onPress={enviar} />
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  nota: { fontSize: 13, color: colores.textoSuave, marginTop: -8 },
});
