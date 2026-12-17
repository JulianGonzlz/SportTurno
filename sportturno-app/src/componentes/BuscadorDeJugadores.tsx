import { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { buscarUsuarios, type UsuarioEncontrado } from '@/api/partidos';
import { colores } from '@/colores';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario } from '@/componentes/Formulario';

// El mismo mínimo que exige la API: con menos letras la búsqueda serviría
// para listar a todos los usuarios.
const LARGO_MINIMO = 3;

// Buscador de jugadores por nombre, con un botón "Invitar" en cada resultado.
// Lo usan dos pantallas: invitar a un partido e invitar a un equipo. Este
// componente no sabe a qué se invita: eso lo decide quien lo usa.
export function BuscadorDeJugadores({
  yaAdentro,
  yaInvitados,
  textoYaAdentro,
  textoSinResultados,
  onInvitar,
}: {
  // Ids de los que ya son parte (anotados en el partido / miembros del equipo).
  yaAdentro: (number | undefined)[];
  // Ids de los que ya tienen una invitación sin responder.
  yaInvitados: number[];
  // Cómo se le dice a alguien que ya es parte: "Ya está anotado", "Ya es del equipo".
  textoYaAdentro: string;
  textoSinResultados: string;
  // Hace la invitación. Si falla tiene que lanzar el error (se muestra acá).
  onInvitar: (persona: UsuarioEncontrado) => Promise<unknown>;
}) {
  const [texto, setTexto] = useState('');
  const [buscando, setBuscando] = useState(false);
  const [errorDeBusqueda, setErrorDeBusqueda] = useState<string | null>(null);
  // null = todavía no se buscó nada.
  const [resultados, setResultados] = useState<UsuarioEncontrado[] | null>(null);
  // Id del jugador que se está invitando (o null): mientras tanto no se puede tocar otro.
  const [invitandoId, setInvitandoId] = useState<number | null>(null);
  // Los que se invitaron recién, para marcarlos sin esperar a recargar nada.
  const [recienInvitados, setRecienInvitados] = useState<number[]>([]);

  async function buscar() {
    const consulta = texto.trim();
    if (consulta.length < LARGO_MINIMO) {
      setErrorDeBusqueda(`Escribí al menos ${LARGO_MINIMO} letras del nombre.`);
      return;
    }
    setBuscando(true);
    setErrorDeBusqueda(null);
    try {
      setResultados(await buscarUsuarios(consulta));
    } catch (e) {
      setErrorDeBusqueda(e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
    } finally {
      setBuscando(false);
    }
  }

  async function invitar(persona: UsuarioEncontrado) {
    setInvitandoId(persona.id);
    try {
      await onInvitar(persona);
      setRecienInvitados((lista) => [...lista, persona.id]);
    } catch (e) {
      // Por ejemplo: se llegó al máximo de invitaciones.
      Alert.alert('No se pudo invitar', e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
    } finally {
      setInvitandoId(null);
    }
  }

  return (
    <ContenedorFormulario>
      <Campo
        titulo="Nombre del jugador"
        value={texto}
        onChangeText={setTexto}
        autoCapitalize="words"
        placeholder="Por ejemplo: Juan"
        returnKeyType="search"
        onSubmitEditing={buscar}
      />
      <ErrorFormulario mensaje={errorDeBusqueda} />
      <BotonPrimario texto="Buscar" enviando={buscando} onPress={buscar} />

      {resultados !== null && resultados.length === 0 && <Text style={estilos.nota}>{textoSinResultados}</Text>}

      {resultados?.map((persona) => {
        const adentro = yaAdentro.includes(persona.id);
        const invitado = yaInvitados.includes(persona.id) || recienInvitados.includes(persona.id);
        return (
          <View key={persona.id} style={estilos.fila}>
            <Text style={estilos.nombre}>{persona.nombre}</Text>
            {adentro ? (
              <Text style={estilos.estado}>{textoYaAdentro}</Text>
            ) : invitado ? (
              <Text style={estilos.estado}>Invitado</Text>
            ) : (
              <Pressable style={estilos.boton} disabled={invitandoId !== null} onPress={() => invitar(persona)}>
                {invitandoId === persona.id ? (
                  <ActivityIndicator color={colores.sobrePrimario} />
                ) : (
                  <Text style={estilos.textoBoton}>Invitar</Text>
                )}
              </Pressable>
            )}
          </View>
        );
      })}

      {resultados !== null && resultados.length > 0 && (
        <Text style={estilos.nota}>
          Se muestran hasta 10 resultados. Si no aparece, escribí más letras del nombre.
        </Text>
      )}
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  nota: { fontSize: 14, color: colores.textoSuave },
  fila: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
    minHeight: 64,
  },
  nombre: { flex: 1, fontSize: 16, color: colores.texto },
  estado: { fontSize: 13, fontWeight: '600', color: colores.textoSuave },
  boton: {
    backgroundColor: colores.primario,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 8,
    minWidth: 84,
    alignItems: 'center',
  },
  textoBoton: { color: colores.sobrePrimario, fontSize: 15, fontWeight: '600' },
});
