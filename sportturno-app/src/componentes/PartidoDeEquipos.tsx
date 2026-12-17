import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { listarMisEquipos, type Equipo } from '@/api/equipos';
import {
  aceptarDesafio,
  anotarme,
  bajarme,
  cancelarPartido,
  desafiar,
  listarDesafios,
  rechazarDesafio,
  retirarDesafio,
  retirarRival,
  type Desafio,
  type EquipoDelPartido,
  type PartidoConParticipantes,
} from '@/api/partidos';
import { colores } from '@/colores';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { Dato, Tarjeta, TituloSeccion } from '@/componentes/Panel';
import { nombreNivel, textoCancha } from '@/componentes/TarjetaPartido';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { diaDeTurno, horaDeTurno } from '@/utilidades/fechas';
import { nombreDeporte } from '@/utilidades/formato';

// Detalle de un partido ENTRE EQUIPOS ("busco rival"). Lo usa la pantalla
// partido/[id] cuando el partido es de este modo.
//
// Quién puede hacer qué:
// - Capitán local (quien lo publicó): ve los desafíos, acepta o rechaza,
//   vincula una reserva y cancela el partido.
// - Capitán de otro equipo del mismo deporte: desafía, y retira su desafío.
// - Capitán del rival ya aceptado: retira a su equipo.
// - Jugador de cualquiera de los dos equipos: se anota con su equipo o se baja.
//
// En este modo no hay código de invitación ni invitaciones por usuario: al
// partido se entra con el equipo.

// Qué acción está en curso (o null). Mientras hay una, ningún botón responde.
type Accion = 'anotarme' | 'bajarme' | 'cancelar' | 'desafiar' | 'retirar' | 'responder' | null;

const SIN_EQUIPOS: Equipo[] = [];
const SIN_DESAFIOS: Desafio[] = [];

export function PartidoDeEquipos({
  partido,
  recargar,
}: {
  partido: PartidoConParticipantes;
  // Vuelve a pedir el partido (lo hace la pantalla que usa este componente).
  recargar: () => void;
}) {
  const router = useRouter();
  const { usuario } = useSesion();
  const usuarioId = usuario?.id ?? null;
  const [enCurso, setEnCurso] = useState<Accion>(null);

  const esCapitanLocal = partido.yo?.esCreador === true;

  // Mis equipos: hacen falta para saber con cuál puedo desafiar.
  const cargarEquipos = useCallback(
    () => (usuarioId === null ? Promise.resolve(SIN_EQUIPOS) : listarMisEquipos()),
    [usuarioId],
  );
  const misEquipos = useCarga(cargarEquipos);

  // Los desafíos recibidos: solo los puede pedir el capitán local.
  const partidoId = partido.id;
  const cargarDesafios = useCallback(
    () => (esCapitanLocal ? listarDesafios(partidoId) : Promise.resolve(SIN_DESAFIOS)),
    [esCapitanLocal, partidoId],
  );
  const desafios = useCarga(cargarDesafios);

  // Un partido de este modo siempre tiene equipo local.
  const local = partido.equipoLocal;
  if (!local) return null;
  const rival = partido.equipoRival;
  const cupo = partido.cupoPorEquipo ?? 0;

  // Hace el pedido, muestra el error si falla y siempre recarga todo.
  async function ejecutar(accion: Exclude<Accion, null>, pedido: () => Promise<unknown>, tituloDeError: string) {
    setEnCurso(accion);
    try {
      await pedido();
    } catch (e) {
      // Un 409 suele ser que algo cambió mientras tanto: se llenó la mitad del
      // equipo, otro capitán fue aceptado antes, etc. La API lo explica.
      Alert.alert(tituloDeError, e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
    } finally {
      setEnCurso(null);
      recargar();
      desafios.reintentar();
    }
  }

  // --- Jugador de uno de los dos equipos ---

  // El equipo del partido con el que puedo jugar (o null si no soy de ninguno).
  const miEquipoId = partido.yo?.equipoId ?? null;
  const miEquipo: EquipoDelPartido | null =
    miEquipoId === local.id ? local : rival && miEquipoId === rival.id ? rival : null;
  const anotado = partido.yo?.anotado === true;
  const miMitadCompleta = miEquipo !== null && miEquipo.anotados >= cupo;

  function alTocarAnotarmeSinSesion() {
    // Al terminar, el login vuelve a este partido.
    Alert.alert('Necesitás una cuenta', 'Para anotarte iniciá sesión o creá una cuenta. Después volvés a este partido.', [
      { text: 'Ahora no', style: 'cancel' },
      { text: 'Crear cuenta', onPress: () => router.push('/registro') },
      { text: 'Iniciar sesión', onPress: () => router.push('/login') },
    ]);
  }

  function alTocarBajarme() {
    Alert.alert('¿Bajarte del partido?', 'Tu lugar queda libre para otro jugador de tu equipo.', [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, bajarme',
        style: 'destructive',
        onPress: () => ejecutar('bajarme', () => bajarme(partido.id), 'No se pudo'),
      },
    ]);
  }

  // --- Capitán de otro equipo: desafiar ---

  const misDesafios = partido.misDesafios ?? [];
  // Equipos con los que puedo desafiar: soy su capitán, son del mismo deporte,
  // no son el que publicó y todavía no desafiaron a este partido.
  const equiposParaDesafiar = (misEquipos.datos ?? []).filter(
    (equipo) =>
      equipo.yo.esCapitan &&
      equipo.deporte === partido.deporte &&
      equipo.id !== local.id &&
      !misDesafios.some((desafio) => desafio.equipo.id === equipo.id),
  );

  function confirmarDesafio(equipo: Equipo) {
    Alert.alert(
      `¿Desafiar con ${equipo.nombre}?`,
      `Le proponés a ${local?.nombre} jugar el ${diaDeTurno(partido.fechaHora)} a las ${horaDeTurno(partido.fechaHora)}. Si acepta, tu equipo queda como rival.`,
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, desafiar',
          onPress: () => ejecutar('desafiar', () => desafiar(partido.id, equipo.id), 'No se pudo desafiar'),
        },
      ],
    );
  }

  function alTocarDesafiar() {
    // Con un solo equipo se pregunta directo; con varios, primero se elige cuál.
    if (equiposParaDesafiar.length === 1) {
      confirmarDesafio(equiposParaDesafiar[0]);
      return;
    }
    Alert.alert('¿Con qué equipo?', 'Elegí el equipo con el que querés desafiar.', [
      ...equiposParaDesafiar.map((equipo) => ({ text: equipo.nombre, onPress: () => confirmarDesafio(equipo) })),
      { text: 'Cancelar', style: 'cancel' as const },
    ]);
  }

  // --- Capitán del rival: retirar a su equipo ---

  function alTocarRetirarEquipo() {
    Alert.alert(
      '¿Retirar a tu equipo?',
      'El partido vuelve a quedar buscando rival y se saca a los jugadores de tu equipo que ya estaban anotados.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, retirarlo',
          style: 'destructive',
          onPress: () => ejecutar('retirar', () => retirarRival(partido.id), 'No se pudo retirar'),
        },
      ],
    );
  }

  // --- Capitán local: responder desafíos y cancelar ---

  function alTocarAceptar(desafio: Desafio) {
    Alert.alert(
      `¿Jugar contra ${desafio.equipo.nombre}?`,
      'Ese equipo queda como rival y los demás desafíos se rechazan.',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Sí, aceptar',
          onPress: () => ejecutar('responder', () => aceptarDesafio(partido.id, desafio.id), 'No se pudo aceptar'),
        },
      ],
    );
  }

  function alTocarCancelar() {
    const aviso =
      partido.anotados > 0
        ? `Hay ${partido.anotados === 1 ? '1 jugador anotado' : `${partido.anotados} jugadores anotados`}. `
        : '';
    const reserva = partido.canchaConfirmada ? ' La reserva de la cancha NO se cancela: sigue a tu nombre en “Mis reservas”.' : '';
    Alert.alert('¿Cancelar el partido?', `${aviso}No se puede deshacer.${reserva}`, [
      { text: 'No', style: 'cancel' },
      {
        text: 'Sí, cancelar',
        style: 'destructive',
        onPress: () => ejecutar('cancelar', () => cancelarPartido(partido.id), 'No se pudo cancelar'),
      },
    ]);
  }

  const cancelado = partido.estado === 'cancelado';
  const terminado = cancelado || partido.empezado;
  const ocupado = enCurso !== null;
  const pendientes = (desafios.datos ?? []).filter((desafio) => desafio.estado === 'pendiente');

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      {cancelado && (
        <Text style={estilos.aviso}>
          {esCapitanLocal
            ? 'Cancelaste este partido. No se juega.'
            : `Este partido fue cancelado por ${partido.creador.nombre}, que lo organizaba. No se juega.`}
        </Text>
      )}
      {!cancelado && partido.empezado && <Text style={estilos.aviso}>Este partido ya empezó.</Text>}

      <Tarjeta>
        <Text style={estilos.titulo}>
          {diaDeTurno(partido.fechaHora)} · {horaDeTurno(partido.fechaHora)}
        </Text>
        <Text style={estilos.versus}>
          {local.nombre} vs {rival ? rival.nombre : '¿?'}
        </Text>
        <Dato titulo="Deporte" valor={nombreDeporte(partido.deporte)} />
        <Dato titulo="Jugadores" valor={`${cupo} por equipo`} />
        <Dato titulo="Nivel" valor={nombreNivel(partido.nivel)} />
        <Dato titulo="Cancha" valor={textoCancha(partido)} />
        {partido.cancha ? <Dato titulo="Dirección" valor={partido.cancha.complejo.direccion} /> : null}
        <Dato titulo="Publicó" valor={partido.creador.nombre} />
      </Tarjeta>

      {/* Lo que puedo hacer como jugador de uno de los dos equipos. */}
      {!terminado && !usuario && (
        <>
          <BotonPrimario texto="Anotarme" onPress={alTocarAnotarmeSinSesion} />
          <Text style={estilos.nota}>Se anotan los jugadores de los dos equipos, cada uno con el suyo.</Text>
        </>
      )}
      {!terminado && usuario && miEquipo && !anotado && !miMitadCompleta && (
        <BotonPrimario
          texto={`Anotarme con ${miEquipo.nombre}`}
          enviando={enCurso === 'anotarme'}
          onPress={() => {
            if (!ocupado) ejecutar('anotarme', () => anotarme(partido.id), 'No se pudo anotar');
          }}
        />
      )}
      {!terminado && usuario && miEquipo && !anotado && miMitadCompleta && (
        <Text style={estilos.completo}>Tu equipo ya está completo</Text>
      )}
      {!terminado && anotado && (
        <>
          <Text style={estilos.nota}>Estás anotado{miEquipo ? ` con ${miEquipo.nombre}` : ''}.</Text>
          {/* Quien publicó el partido no puede bajarse: si no juega, lo cancela. */}
          {!esCapitanLocal && (
            <BotonSecundario
              texto="Bajarme"
              peligro
              enviando={enCurso === 'bajarme'}
              apagado={ocupado}
              onPress={alTocarBajarme}
            />
          )}
        </>
      )}
      {!terminado && usuario && !miEquipo && (
        <Text style={estilos.nota}>
          {rival
            ? 'No te podés anotar: este partido lo juegan solo los jugadores de estos dos equipos.'
            : `No te podés anotar: por ahora solo se anotan los jugadores de ${local.nombre}. Si sos capitán de otro equipo, podés desafiarlo.`}
        </Text>
      )}

      {/* Capitán de otro equipo: desafiar, o retirar el desafío que ya hizo. */}
      {!terminado && !rival && equiposParaDesafiar.length > 0 && (
        <BotonPrimario
          texto="Desafiar con mi equipo"
          enviando={enCurso === 'desafiar'}
          onPress={() => {
            if (!ocupado) alTocarDesafiar();
          }}
        />
      )}
      {!terminado &&
        misDesafios.map((desafio) => (
          <View key={desafio.id} style={estilos.bloque}>
            <Text style={estilos.destacado}>
              {desafio.equipo.nombre} desafió a este partido. Falta que {partido.creador.nombre} responda.
            </Text>
            <BotonSecundario
              texto="Retirar desafío"
              peligro
              enviando={enCurso === 'retirar'}
              apagado={ocupado}
              onPress={() =>
                ejecutar('retirar', () => retirarDesafio(partido.id, desafio.id), 'No se pudo retirar el desafío')
              }
            />
          </View>
        ))}

      {/* Capitán del rival ya aceptado. */}
      {!terminado && partido.yo?.esCapitanRival && (
        <BotonSecundario
          texto="Retirar a mi equipo"
          peligro
          enviando={enCurso === 'retirar'}
          apagado={ocupado}
          onPress={alTocarRetirarEquipo}
        />
      )}

      {/* Capitán local: los desafíos que recibió. */}
      {!terminado && esCapitanLocal && !rival && (
        <>
          <TituloSeccion>Desafíos recibidos</TituloSeccion>
          {desafios.cargando && <Text style={estilos.nota}>Cargando desafíos…</Text>}
          {desafios.error && <Text style={estilos.aviso}>{desafios.error}</Text>}
          {desafios.datos && pendientes.length === 0 && (
            <Text style={estilos.vacio}>
              Todavía nadie te desafió. Cuando un capitán desafíe con su equipo va a aparecer acá para que elijas.
            </Text>
          )}
          {pendientes.map((desafio) => (
            <Tarjeta key={desafio.id}>
              <Text style={estilos.nombreEquipo}>{desafio.equipo.nombre}</Text>
              <Text style={estilos.nota}>
                Capitán: {desafio.capitan.nombre} · {desafio.equipo.cantidadMiembros}{' '}
                {desafio.equipo.cantidadMiembros === 1 ? 'jugador' : 'jugadores'} en el equipo
              </Text>
              <BotonPrimario
                texto="Aceptar"
                enviando={enCurso === 'responder'}
                onPress={() => {
                  if (!ocupado) alTocarAceptar(desafio);
                }}
              />
              <BotonSecundario
                texto="Rechazar"
                peligro
                apagado={ocupado}
                onPress={() =>
                  ejecutar('responder', () => rechazarDesafio(partido.id, desafio.id), 'No se pudo rechazar')
                }
              />
            </Tarjeta>
          ))}
        </>
      )}

      {!terminado && esCapitanLocal && (
        <>
          {!partido.canchaConfirmada && (
            <BotonSecundario
              texto="Vincular una reserva"
              apagado={ocupado}
              onPress={() => router.push({ pathname: '/partido/vincular', params: { id: partido.id } })}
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

      {/* Los dos equipos, con sus jugadores anotados. */}
      <JugadoresDelEquipo equipo={local} cupo={cupo} partido={partido} />
      {rival ? (
        <JugadoresDelEquipo equipo={rival} cupo={cupo} partido={partido} />
      ) : (
        <>
          <TituloSeccion>Rival</TituloSeccion>
          <Text style={estilos.vacio}>Buscando rival.</Text>
        </>
      )}
    </ScrollView>
  );
}

// Un equipo del partido: cuántos lleva anotados y quiénes son (solo nombres).
function JugadoresDelEquipo({
  equipo,
  cupo,
  partido,
}: {
  equipo: EquipoDelPartido;
  cupo: number;
  partido: PartidoConParticipantes;
}) {
  const jugadores = partido.participantes.filter((jugador) => jugador.equipoId === equipo.id);
  const libres = Math.max(cupo - equipo.anotados, 0);

  return (
    <>
      <TituloSeccion>
        {equipo.nombre} · {equipo.anotados} de {cupo}
      </TituloSeccion>
      <Tarjeta>
        {jugadores.length === 0 && <Text style={estilos.nota}>Todavía no se anotó nadie de este equipo.</Text>}
        {jugadores.map((jugador, posicion) => (
          // De los jugadores solo llega el nombre, así que la clave es la posición.
          <View key={posicion} style={estilos.jugador}>
            <Text style={estilos.numero}>{posicion + 1}</Text>
            <Text style={estilos.nombre}>{jugador.nombre}</Text>
          </View>
        ))}
        <Text style={estilos.nota}>
          {libres === 0 ? 'Equipo completo.' : libres === 1 ? 'Falta 1 jugador.' : `Faltan ${libres} jugadores.`}
        </Text>
      </Tarjeta>
    </>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
  titulo: { fontSize: 22, fontWeight: 'bold', color: colores.texto },
  versus: { fontSize: 18, fontWeight: '600', color: colores.primario, marginBottom: 4 },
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
  vacio: {
    fontSize: 15,
    color: colores.textoSuave,
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  destacado: {
    fontSize: 15,
    fontWeight: '600',
    color: colores.texto,
    backgroundColor: colores.fondoLibre,
    borderRadius: 10,
    padding: 12,
    overflow: 'hidden',
  },
  bloque: { gap: 8 },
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
  nombreEquipo: { fontSize: 17, fontWeight: '700', color: colores.texto },
  jugador: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 28 },
  numero: { width: 22, fontSize: 15, color: colores.textoSuave },
  nombre: { flex: 1, fontSize: 16, color: colores.texto },
});
