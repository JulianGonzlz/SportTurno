import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';

import { ErrorApi } from '@/api/cliente';
import {
  aceptarInvitacion,
  anotarme,
  bajarme,
  cancelarPartido,
  obtenerCodigo,
  obtenerPartido,
  rechazarInvitacion,
  regenerarCodigo,
  sacarParticipante,
  type Partido,
  type PartidoConParticipantes,
} from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { Dato, Tarjeta, TituloSeccion } from '@/componentes/Panel';
import { PartidoDeEquipos } from '@/componentes/PartidoDeEquipos';
import { nombreNivel, textoCancha, textoLugares } from '@/componentes/TarjetaPartido';
import { useInvitaciones } from '@/contexto/Invitaciones';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { diaDeTurno, diaLargoDeTurno, horaDeTurno } from '@/utilidades/fechas';
import { nombreDeporte } from '@/utilidades/formato';

// Detalle de un partido. Se ve sin cuenta si el partido es público.
export default function PantallaPartido() {
  const { usuario } = useSesion();

  // "key" hace que el detalle se arme de nuevo cuando cambia la sesión (por
  // ejemplo al volver del login). Así se vuelve a pedir el partido, ahora con
  // el token, y la respuesta dice si estoy anotado, invitado o soy el creador.
  return <Detalle key={usuario?.id ?? 'invitado'} />;
}

// Qué acción está en curso (o null). Mientras hay una, ningún botón responde.
type Accion = 'anotarme' | 'bajarme' | 'cancelar' | 'aceptar' | 'rechazar' | 'codigo' | 'sacar' | null;

// El texto que se comparte por WhatsApp (o por donde elija la persona).
function textoParaCompartir(partido: Partido, codigo: string): string {
  return (
    `Te invito a jugar al ${nombreDeporte(partido.deporte).toLowerCase()} el ${diaLargoDeTurno(partido.fechaHora)} ` +
    `a las ${horaDeTurno(partido.fechaHora)} en SportTurno. Entrá con este código: ${codigo}`
  );
}

function Detalle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { usuario } = useSesion();
  const { recargar: recargarInvitaciones } = useInvitaciones();

  const cargar = useCallback(() => obtenerPartido(id), [id]);
  const { datos: partido, cargando, error, reintentar } = useCarga(cargar);
  const [enCurso, setEnCurso] = useState<Accion>(null);

  // Al volver a esta pantalla se pide de nuevo: los lugares pueden haber cambiado.
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;

  // Sin error y sin datos: no existe, o es un partido privado al que no me invitaron.
  if (!partido) {
    return <MensajeVacio texto="Este partido no está disponible. Puede que no exista o que sea privado." />;
  }

  const datos: PartidoConParticipantes = partido;

  // Un partido entre equipos ("busco rival") tiene su propia pantalla: las
  // reglas y los botones son otros.
  if (datos.modo === 'equipo_vs_equipo') {
    return <PartidoDeEquipos partido={datos} recargar={reintentar} />;
  }

  // Hace el pedido, muestra el error si falla y siempre recarga el partido.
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
      // Un 409 es que el partido cambió mientras tanto (por ejemplo, se llenó).
      const sinLugar = e instanceof ErrorApi && e.estado === 409 && (accion === 'anotarme' || accion === 'aceptar');
      Alert.alert(
        sinLugar ? 'No se pudo entrar' : tituloDeError,
        e instanceof Error ? e.message : 'Ocurrió un error inesperado.',
      );
      return false;
    } finally {
      setEnCurso(null);
      reintentar();
    }
  }

  // --- Acciones de quien mira el partido ---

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

  async function aceptar() {
    await ejecutar('aceptar', () => aceptarInvitacion(datos.id), 'No se pudo aceptar');
    // Haya salido bien o mal, la lista de pendientes puede haber cambiado.
    recargarInvitaciones();
  }

  function alTocarRechazar() {
    Alert.alert('¿Rechazar la invitación?', `Le decís a ${datos.creador.nombre} que no vas a jugar.`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, rechazar',
        style: 'destructive',
        onPress: async () => {
          const bien = await ejecutar('rechazar', () => rechazarInvitacion(datos.id), 'No se pudo rechazar');
          recargarInvitaciones();
          // Si el partido era privado, ya no lo puedo ver: se vuelve atrás.
          if (bien && router.canGoBack()) router.back();
        },
      },
    ]);
  }

  // --- Acciones de quien creó el partido ---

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

  // Abre el menú de compartir del teléfono con el texto de la invitación.
  async function compartir(codigo: string) {
    try {
      await Share.share({ message: textoParaCompartir(datos, codigo) });
    } catch {
      // Si el teléfono no puede abrir el menú, al menos se muestra el código.
      Alert.alert('Código del partido', codigo);
    }
  }

  function alTocarInvitar() {
    Alert.alert('Invitar jugadores', 'Con el código entra cualquiera que lo tenga. Buscando por nombre, le llega una invitación a esa persona.', [
      {
        text: 'Compartir código',
        onPress: async () => {
          let codigo = '';
          const bien = await ejecutar('codigo', async () => { codigo = await obtenerCodigo(datos.id); }, 'No se pudo obtener el código');
          if (bien) compartir(codigo);
        },
      },
      {
        text: 'Buscar jugador',
        onPress: () => router.push({ pathname: '/partido/invitar', params: { id: datos.id } }),
      },
      { text: 'Cancelar', style: 'cancel' },
    ]);
  }

  function alTocarRegenerar() {
    Alert.alert(
      '¿Cambiar el código?',
      'El código anterior deja de servir: quien lo tenga y todavía no haya entrado ya no va a poder usarlo. Los que ya están anotados siguen anotados.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, cambiarlo',
          onPress: async () => {
            let codigo = '';
            const bien = await ejecutar('codigo', async () => { codigo = await regenerarCodigo(datos.id); }, 'No se pudo cambiar el código');
            if (bien) {
              Alert.alert('Código nuevo', codigo, [
                { text: 'Compartir', onPress: () => compartir(codigo) },
                { text: 'Listo', style: 'cancel' },
              ]);
            }
          },
        },
      ],
    );
  }

  function alTocarSacar(participante: { nombre: string; usuarioId?: number }) {
    const usuarioId = participante.usuarioId;
    if (usuarioId === undefined) return;
    Alert.alert(
      `¿Sacar a ${participante.nombre}?`,
      'Su lugar queda libre. No va a poder volver a anotarse ni entrar con el código: para que vuelva vas a tener que invitarlo de nuevo.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, sacar',
          style: 'destructive',
          onPress: () => ejecutar('sacar', () => sacarParticipante(datos.id, usuarioId), 'No se pudo sacar'),
        },
      ],
    );
  }

  const cancelado = datos.estado === 'cancelado';
  const terminado = cancelado || datos.empezado;
  const completo = datos.lugaresLibres === 0;
  const ocupado = enCurso !== null;
  const esCreador = datos.yo?.esCreador === true;
  const anotado = datos.yo?.anotado === true;
  const invitado = datos.yo?.invitado === true;
  const invitados = datos.invitados ?? [];

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      {cancelado && (
        <Text style={estilos.aviso}>
          {esCreador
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

      {datos.visibilidad === 'privado' && esCreador && (
        <Text style={estilos.nota}>
          Es un partido privado: no aparece en la lista. Lo ven solo las personas que invites o a las que les pases el
          código.
        </Text>
      )}

      {/* Me invitaron y todavía no respondí. */}
      {!terminado && invitado && (
        <>
          <Text style={estilos.invitacion}>{datos.creador.nombre} te invitó a este partido.</Text>
          {completo ? (
            <Text style={estilos.completo}>Partido completo: ya no queda lugar</Text>
          ) : (
            <BotonPrimario
              texto="Aceptar"
              enviando={enCurso === 'aceptar'}
              onPress={() => {
                if (!ocupado) aceptar();
              }}
            />
          )}
          <BotonSecundario
            texto="Rechazar"
            peligro
            enviando={enCurso === 'rechazar'}
            apagado={ocupado}
            onPress={alTocarRechazar}
          />
        </>
      )}

      {/* Soy quien lo creó. */}
      {!terminado && esCreador && (
        <>
          <BotonPrimario
            texto="Invitar"
            enviando={enCurso === 'codigo'}
            onPress={() => {
              if (!ocupado) alTocarInvitar();
            }}
          />
          {!datos.canchaConfirmada && (
            <BotonSecundario
              texto="Vincular una reserva"
              apagado={ocupado}
              onPress={() => router.push({ pathname: '/partido/vincular', params: { id: datos.id } })}
            />
          )}
          <BotonSecundario texto="Cambiar el código de invitación" apagado={ocupado} onPress={alTocarRegenerar} />
          <BotonSecundario
            texto="Cancelar partido"
            peligro
            enviando={enCurso === 'cancelar'}
            apagado={ocupado}
            onPress={alTocarCancelar}
          />
        </>
      )}

      {/* Estoy anotado (y no soy el creador). */}
      {!terminado && !esCreador && anotado && (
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

      {/* No tengo nada que ver con el partido todavía. */}
      {!terminado && !esCreador && !anotado && !invitado && completo && (
        <Text style={estilos.completo}>Partido completo</Text>
      )}
      {!terminado && !esCreador && !anotado && !invitado && !completo && (
        <BotonPrimario texto="Anotarme" enviando={enCurso === 'anotarme'} onPress={alTocarAnotarme} />
      )}

      <TituloSeccion>Jugadores anotados</TituloSeccion>
      <Tarjeta>
        {datos.participantes.map((participante, posicion) => {
          // El id de cada jugador le llega solo a quien creó el partido. Con
          // él puede sacar a cualquiera menos a sí mismo.
          const sePuedeSacar =
            esCreador && !terminado && participante.usuarioId !== undefined && participante.usuarioId !== usuario?.id;
          return (
            // Para los demás solo llega el nombre, así que la clave es la posición.
            <View key={posicion} style={estilos.jugador}>
              <Text style={estilos.numero}>{posicion + 1}</Text>
              <Text style={estilos.nombre}>{participante.nombre}</Text>
              {sePuedeSacar && (
                <Pressable style={estilos.sacar} disabled={ocupado} onPress={() => alTocarSacar(participante)}>
                  <Text style={[estilos.textoSacar, ocupado && estilos.textoApagado]}>Sacar</Text>
                </Pressable>
              )}
            </View>
          );
        })}
      </Tarjeta>

      {/* Solo quien creó el partido ve a quiénes invitó y todavía no respondieron. */}
      {esCreador && invitados.length > 0 && (
        <>
          <TituloSeccion>Invitados que todavía no respondieron</TituloSeccion>
          <Tarjeta>
            {invitados.map((persona) => (
              <View key={persona.usuarioId} style={estilos.jugador}>
                <Text style={estilos.nombre}>{persona.nombre}</Text>
                <Text style={estilos.pendiente}>Invitado</Text>
              </View>
            ))}
          </Tarjeta>
          <Text style={estilos.nota}>Un invitado no ocupa lugar hasta que acepta.</Text>
        </>
      )}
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
  jugador: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 },
  numero: { width: 22, fontSize: 15, color: colores.textoSuave },
  nombre: { flex: 1, fontSize: 16, color: colores.texto },
  sacar: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: colores.borde },
  textoSacar: { fontSize: 14, fontWeight: '600', color: colores.error },
  textoApagado: { color: colores.ocupado },
  pendiente: { fontSize: 13, fontWeight: '600', color: colores.textoSuave },
});
