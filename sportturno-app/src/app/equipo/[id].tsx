import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import {
  aceptarInvitacionAEquipo,
  obtenerEquipo,
  rechazarInvitacionAEquipo,
  sacarMiembro,
  salirDelEquipo,
  type EquipoConMiembros,
} from '@/api/equipos';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { Dato, Tarjeta, TituloSeccion } from '@/componentes/Panel';
import { useInvitaciones } from '@/contexto/Invitaciones';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { nombreDeporte } from '@/utilidades/formato';

// Qué acción está en curso (o null). Mientras hay una, ningún botón responde.
type Accion = 'aceptar' | 'rechazar' | 'sacar' | 'salir' | null;

// Detalle de un equipo. Lo ven sus miembros y quienes tienen una invitación
// pendiente; para cualquier otro la API responde que no existe.
export default function PantallaEquipo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { recargar: recargarInvitaciones } = useInvitaciones();

  const cargar = useCallback(() => obtenerEquipo(id), [id]);
  const { datos: equipo, cargando, error, reintentar } = useCarga(cargar);
  const [enCurso, setEnCurso] = useState<Accion>(null);

  // Al volver de invitar a alguien, la lista de invitados cambió.
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!equipo) {
    return <MensajeVacio texto="Este equipo no está disponible. Puede que no exista o que no seas parte de él." />;
  }

  const datos: EquipoConMiembros = equipo;

  // Hace el pedido, muestra el error si falla y siempre recarga el equipo.
  // Devuelve true si salió bien.
  async function ejecutar(
    accion: Exclude<Accion, null>,
    pedido: () => Promise<unknown>,
    tituloDeError: string,
  ): Promise<boolean> {
    setEnCurso(accion);
    try {
      await pedido();
      return true;
    } catch (e) {
      Alert.alert(tituloDeError, e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      return false;
    } finally {
      setEnCurso(null);
      reintentar();
    }
  }

  async function aceptar() {
    await ejecutar('aceptar', () => aceptarInvitacionAEquipo(datos.id), 'No se pudo aceptar');
    recargarInvitaciones();
  }

  function alTocarRechazar() {
    Alert.alert('¿Rechazar la invitación?', `Le decís a ${datos.capitan.nombre} que no te sumás a ${datos.nombre}.`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, rechazar',
        style: 'destructive',
        onPress: async () => {
          const bien = await ejecutar('rechazar', () => rechazarInvitacionAEquipo(datos.id), 'No se pudo rechazar');
          recargarInvitaciones();
          // Ya no puedo ver el equipo: se vuelve atrás.
          if (bien && router.canGoBack()) router.back();
        },
      },
    ]);
  }

  function alTocarSacar(miembro: { nombre: string; usuarioId?: number }) {
    const usuarioId = miembro.usuarioId;
    if (usuarioId === undefined) return;
    Alert.alert(
      `¿Sacar a ${miembro.nombre}?`,
      'Deja de ser parte del equipo y se lo baja de los partidos por jugarse en los que estaba anotado con el equipo. Para que vuelva vas a tener que invitarlo de nuevo.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, sacar',
          style: 'destructive',
          onPress: () => ejecutar('sacar', () => sacarMiembro(datos.id, usuarioId), 'No se pudo sacar'),
        },
      ],
    );
  }

  function alTocarSalir() {
    Alert.alert(
      '¿Salir del equipo?',
      'Dejás de ser parte del equipo y te bajás de los partidos por jugarse en los que estabas anotado con él. Para volver te tienen que invitar de nuevo.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, salir',
          style: 'destructive',
          onPress: async () => {
            const bien = await ejecutar('salir', () => salirDelEquipo(datos.id), 'No se pudo salir');
            if (bien && router.canGoBack()) router.back();
          },
        },
      ],
    );
  }

  const esCapitan = datos.yo.esCapitan;
  const soyMiembro = datos.yo.estado === 'aceptado';
  const ocupado = enCurso !== null;
  const invitados = datos.invitados ?? [];

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Tarjeta>
        <Text style={estilos.titulo}>{datos.nombre}</Text>
        <Dato titulo="Deporte" valor={nombreDeporte(datos.deporte)} />
        <Dato titulo="Capitán" valor={datos.capitan.nombre} />
        <Dato titulo="Jugadores" valor={String(datos.cantidadMiembros)} />
      </Tarjeta>

      {/* Me invitaron y todavía no respondí. */}
      {!soyMiembro && (
        <>
          <Text style={estilos.invitacion}>{datos.capitan.nombre} te invitó a sumarte a este equipo.</Text>
          <BotonPrimario
            texto="Aceptar"
            enviando={enCurso === 'aceptar'}
            onPress={() => {
              if (!ocupado) aceptar();
            }}
          />
          <BotonSecundario
            texto="Rechazar"
            peligro
            enviando={enCurso === 'rechazar'}
            apagado={ocupado}
            onPress={alTocarRechazar}
          />
        </>
      )}

      {esCapitan && (
        <>
          <BotonPrimario
            texto="Buscar rival"
            onPress={() => {
              if (!ocupado) router.push({ pathname: '/partido/nuevo', params: { equipoId: datos.id } });
            }}
          />
          <BotonSecundario
            texto="Invitar jugador"
            apagado={ocupado}
            onPress={() => router.push({ pathname: '/equipo/invitar', params: { id: datos.id } })}
          />
        </>
      )}

      <TituloSeccion>Jugadores</TituloSeccion>
      <Tarjeta>
        {datos.miembros.map((miembro, posicion) => (
          // A quien no es capitán solo le llega el nombre, así que la clave es la posición.
          <View key={posicion} style={estilos.jugador}>
            <Text style={estilos.nombre}>{miembro.nombre}</Text>
            {miembro.esCapitan && <Text style={estilos.etiqueta}>Capitán</Text>}
            {esCapitan && !miembro.esCapitan && (
              <Pressable style={estilos.sacar} disabled={ocupado} onPress={() => alTocarSacar(miembro)}>
                <Text style={[estilos.textoSacar, ocupado && estilos.textoApagado]}>Sacar</Text>
              </Pressable>
            )}
          </View>
        ))}
      </Tarjeta>

      {/* Solo el capitán ve a quiénes invitó y todavía no respondieron. */}
      {esCapitan && invitados.length > 0 && (
        <>
          <TituloSeccion>Invitados que todavía no respondieron</TituloSeccion>
          <Tarjeta>
            {invitados.map((persona) => (
              <View key={persona.usuarioId} style={estilos.jugador}>
                <Text style={estilos.nombre}>{persona.nombre}</Text>
                <Text style={estilos.etiqueta}>Invitado</Text>
              </View>
            ))}
          </Tarjeta>
        </>
      )}

      {esCapitan && datos.miembros.length === 1 && invitados.length === 0 && (
        <Text style={estilos.nota}>Por ahora estás solo en el equipo. Invitá jugadores para armarlo.</Text>
      )}

      {soyMiembro && !esCapitan && (
        <BotonSecundario
          texto="Salir del equipo"
          peligro
          enviando={enCurso === 'salir'}
          apagado={ocupado}
          onPress={alTocarSalir}
        />
      )}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 22, fontWeight: 'bold', color: colores.texto, marginBottom: 4 },
  invitacion: {
    fontSize: 16,
    fontWeight: '600',
    color: colores.texto,
    backgroundColor: colores.fondoLibre,
    borderRadius: 10,
    padding: 12,
    overflow: 'hidden',
  },
  nota: { fontSize: 14, color: colores.textoSuave },
  jugador: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  nombre: { flex: 1, fontSize: 16, color: colores.texto },
  etiqueta: { fontSize: 13, fontWeight: '600', color: colores.textoSuave },
  sacar: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: colores.borde },
  textoSacar: { fontSize: 14, fontWeight: '600', color: colores.error },
  textoApagado: { color: colores.ocupado },
});
