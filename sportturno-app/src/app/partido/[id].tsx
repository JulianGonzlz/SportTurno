import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { ErrorApi } from '@/api/cliente';
import {
  anotarme,
  bajarme,
  cancelarPartido,
  obtenerPartido,
  type PartidoConParticipantes,
} from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { Dato, Tarjeta, TituloSeccion } from '@/componentes/Panel';
import { nombreNivel, textoCancha, textoLugares } from '@/componentes/TarjetaPartido';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { diaDeTurno, horaDeTurno } from '@/utilidades/fechas';
import { nombreDeporte } from '@/utilidades/formato';

// Detalle de un partido. Se ve sin cuenta si el partido es público.
export default function PantallaPartido() {
  const { usuario } = useSesion();

  // "key" hace que el detalle se arme de nuevo cuando cambia la sesión (por
  // ejemplo al volver del login). Así se vuelve a pedir el partido, ahora con
  // el token, y la respuesta dice si estoy anotado o soy el creador.
  return <Detalle key={usuario?.id ?? 'invitado'} />;
}

// Qué acción está en curso (o null). Mientras hay una, ningún botón responde.
type Accion = 'anotarme' | 'bajarme' | 'cancelar' | null;

function Detalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { usuario } = useSesion();

  const cargar = useCallback(() => obtenerPartido(id), [id]);
  const { datos: partido, cargando, error, reintentar } = useCarga(cargar);
  const [enCurso, setEnCurso] = useState<Accion>(null);

  // Al volver a esta pantalla se pide de nuevo: los lugares pueden haber cambiado.
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;

  // Sin error y sin datos: no existe, o es un partido privado de otra persona.
  if (!partido) {
    return <MensajeVacio texto="Este partido no está disponible. Puede que no exista o que sea privado." />;
  }

  const datos: PartidoConParticipantes = partido;

  // Hace el pedido, muestra el error si falla y siempre recarga el partido.
  async function ejecutar(accion: Exclude<Accion, null>, pedido: () => Promise<unknown>, tituloDeError: string) {
    setEnCurso(accion);
    try {
      await pedido();
    } catch (e) {
      // Un 409 es que el partido cambió mientras tanto (por ejemplo, se llenó).
      const cambio = e instanceof ErrorApi && e.estado === 409;
      Alert.alert(
        cambio && accion === 'anotarme' ? 'No quedó lugar' : tituloDeError,
        e instanceof Error ? e.message : 'Ocurrió un error inesperado.',
      );
    } finally {
      setEnCurso(null);
      reintentar();
    }
  }

  function alTocarAnotarme() {
    // Sin sesión: se ofrece entrar. Al terminar, el login vuelve a este partido.
    if (!usuario) {
      Alert.alert('Necesitás una cuenta', 'Para anotarte iniciá sesión o creá una cuenta. Después volvés a este partido.', [
        { text: 'Ahora no', style: 'cancel' },
        { text: 'Crear cuenta', onPress: () => router.push('/registro') },
        { text: 'Iniciar sesión', onPress: () => router.push('/login') },
      ]);
      return;
    }
    ejecutar('anotarme', () => anotarme(datos.id), 'No se pudo anotar');
  }

  function alTocarBajarme() {
    Alert.alert('¿Bajarte del partido?', 'Tu lugar queda libre para otra persona.', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, bajarme',
        style: 'destructive',
        onPress: () => ejecutar('bajarme', () => bajarme(datos.id), 'No se pudo'),
      },
    ]);
  }

  function alTocarCancelar() {
    const otros = datos.anotados - 1;
    const aviso = otros > 0 ? `Hay ${otros === 1 ? '1 persona anotada' : `${otros} personas anotadas`} además de vos. ` : '';
    const reserva = datos.canchaConfirmada ? ' La reserva de la cancha NO se cancela: sigue a tu nombre en “Mis reservas”.' : '';
    Alert.alert('¿Cancelar el partido?', `${aviso}No se puede deshacer.${reserva}`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, cancelar',
        style: 'destructive',
        onPress: () => ejecutar('cancelar', () => cancelarPartido(datos.id), 'No se pudo cancelar'),
      },
    ]);
  }

  const cancelado = datos.estado === 'cancelado';
  const terminado = cancelado || datos.empezado;
  const completo = datos.lugaresLibres === 0;
  const ocupado = enCurso !== null;

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      {cancelado && (
        <Text style={estilos.aviso}>
          {datos.yo?.esCreador
            ? 'Cancelaste este partido. No se juega.'
            : `Este partido fue cancelado por ${datos.creador.nombre}, que lo organizaba. No se juega.`}
        </Text>
      )}
      {!cancelado && datos.empezado && <Text style={estilos.aviso}>Este partido ya empezó.</Text>}

      <Tarjeta>
        <Text style={estilos.titulo}>
          {diaDeTurno(datos.fechaHora)} · {horaDeTurno(datos.fechaHora)}
        </Text>
        <Dato titulo="Deporte" valor={nombreDeporte(datos.deporte)} />
        <Dato titulo="Nivel" valor={nombreNivel(datos.nivel)} />
        <Dato titulo="Cancha" valor={textoCancha(datos)} />
        {datos.cancha ? <Dato titulo="Dirección" valor={datos.cancha.complejo.direccion} /> : null}
        <Dato titulo="Organiza" valor={datos.creador.nombre} />
        <Dato titulo="Tipo" valor={datos.visibilidad === 'publico' ? 'Público' : 'Privado'} />
        <Dato titulo="Lugares" valor={`${datos.anotados} de ${datos.cupoMaximo} · ${textoLugares(datos)}`} />
      </Tarjeta>

      {datos.visibilidad === 'privado' && datos.yo?.esCreador && (
        <Text style={estilos.nota}>
          Es un partido privado: por ahora solo lo ves vos. Cuando existan las invitaciones vas a poder sumar gente.
        </Text>
      )}

      {/* Botones según quién mira y cómo está el partido. */}
      {!terminado && datos.yo?.esCreador && (
        <>
          {!datos.canchaConfirmada && (
            <BotonPrimario
              texto="Vincular una reserva"
              onPress={() => {
                if (!ocupado) router.push({ pathname: '/partido/vincular', params: { id: datos.id } });
              }}
            />
          )}
          <BotonSecundario
            texto="Cancelar partido"
            peligro
            enviando={enCurso === 'cancelar'}
            apagado={ocupado}
            onPress={alTocarCancelar}
          />
        </>
      )}

      {!terminado && !datos.yo?.esCreador && datos.yo?.anotado && (
        <>
          <Text style={estilos.nota}>Estás anotado en este partido.</Text>
          <BotonSecundario
            texto="Bajarme"
            peligro
            enviando={enCurso === 'bajarme'}
            apagado={ocupado}
            onPress={alTocarBajarme}
          />
        </>
      )}

      {!terminado && !datos.yo?.esCreador && !datos.yo?.anotado && completo && (
        <Text style={estilos.completo}>Partido completo</Text>
      )}

      {!terminado && !datos.yo?.esCreador && !datos.yo?.anotado && !completo && (
        <BotonPrimario texto="Anotarme" enviando={enCurso === 'anotarme'} onPress={alTocarAnotarme} />
      )}

      <TituloSeccion>Jugadores anotados</TituloSeccion>
      <Tarjeta>
        {datos.participantes.map((participante, posicion) => (
          // De los jugadores solo llega el nombre, así que la clave es la posición.
          <View key={posicion} style={estilos.jugador}>
            <Text style={estilos.numero}>{posicion + 1}</Text>
            <Text style={estilos.nombre}>{participante.nombre}</Text>
          </View>
        ))}
      </Tarjeta>
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 22, fontWeight: 'bold', color: colores.texto, marginBottom: 4 },
  aviso: {
    fontSize: 15,
    color: colores.error,
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.error,
    borderRadius: 10,
    padding: 12,
  },
  nota: { fontSize: 14, color: colores.textoSuave },
  completo: {
    fontSize: 16,
    fontWeight: '600',
    color: colores.textoSuave,
    backgroundColor: colores.fondoOcupado,
    borderRadius: 8,
    paddingVertical: 14,
    textAlign: 'center',
    overflow: 'hidden',
  },
  jugador: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  numero: { width: 22, fontSize: 15, color: colores.textoSuave },
  nombre: { flex: 1, fontSize: 16, color: colores.texto },
});
