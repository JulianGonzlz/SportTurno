import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { obtenerCancha, obtenerHorarios, type Turno } from '@/api/canchas';
import { ErrorApi } from '@/api/cliente';
import { crearReserva } from '@/api/reservas';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { SelectorDia } from '@/componentes/SelectorDia';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { diaDeTurno, horaDeTurno, proximosDias } from '@/utilidades/fechas';
import { formatearPrecio, nombreDeporte } from '@/utilidades/formato';

const DIAS_DEL_SELECTOR = 14;

// Detalle de una cancha: sus datos y los turnos del día elegido.
// El [id] del nombre del archivo es el id de la cancha: /cancha/3 -> id = "3".
export default function PantallaCancha() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const margenes = useSafeAreaInsets();

  // Los 14 días se calculan una sola vez, al abrir la pantalla.
  const [dias] = useState(() => proximosDias(DIAS_DEL_SELECTOR));
  const [fecha, setFecha] = useState(dias[0].fecha);
  // "inicio" del turno que el usuario tocó (o null si no eligió ninguno).
  const [inicioElegido, setInicioElegido] = useState<string | null>(null);

  // Dos pedidos separados: los datos de la cancha se piden una vez y los
  // horarios se vuelven a pedir cada vez que cambia la fecha.
  const cargarCancha = useCallback(() => obtenerCancha(id), [id]);
  const cargarHorarios = useCallback(() => obtenerHorarios(id, fecha), [id, fecha]);
  const cancha = useCarga(cargarCancha);
  const horarios = useCarga(cargarHorarios);

  const { usuario } = useSesion();
  // true mientras se envía la reserva: el botón muestra que está trabajando y
  // no responde, para no reservar dos veces.
  const [reservando, setReservando] = useState(false);

  // Al volver a esta pantalla (por ejemplo desde el login) se piden los turnos
  // de nuevo, porque mientras tanto otra persona pudo reservar alguno.
  // El día y el turno elegidos NO se pierden: la pantalla sigue abierta debajo
  // del login, con su estado intacto.
  const recargarHorarios = horarios.reintentar;
  useRecargarAlVolver(recargarHorarios);

  if (cancha.cargando) return <Cargando />;
  if (cancha.error) return <MensajeError mensaje={cancha.error} onReintentar={cancha.reintentar} />;

  // Sin error y sin datos: la API respondió 404 (no existe o está desactivada).
  if (!cancha.datos) {
    return (
      <View style={estilos.noDisponible}>
        <Text style={estilos.tituloNoDisponible}>Esta cancha no está disponible</Text>
        <Text style={estilos.textoNoDisponible}>Puede que ya no exista o que el complejo la haya dado de baja.</Text>
        <Pressable style={estilos.boton} onPress={() => router.replace('/')}>
          <Text style={estilos.textoBoton}>Ver otras canchas</Text>
        </Pressable>
      </View>
    );
  }

  const datos = cancha.datos;
  const turnos = horarios.datos?.turnos ?? [];
  // Se busca entre los turnos que se están mostrando: si se cambió de día, el
  // turno elegido antes ya no aparece y la elección queda sin efecto.
  const turnoElegido = turnos.find((t) => t.libre && t.inicio === inicioElegido);
  // El turno que estaba elegido sigue en la lista pero ya no está libre: lo
  // reservó otra persona (pasa, por ejemplo, mientras se iniciaba sesión).
  const elegidoYaOcupado = turnos.some((t) => !t.libre && t.inicio === inicioElegido);

  function alTocarReservar() {
    if (!turnoElegido) return;

    // Sin sesión: se ofrece entrar. Al terminar, el login vuelve a esta misma
    // pantalla con el día y el turno todavía elegidos.
    if (!usuario) {
      Alert.alert(
        'Necesitás una cuenta',
        'Para reservar iniciá sesión o creá una cuenta. Al volver vas a tener este mismo turno elegido.',
        [
          { text: 'Ahora no', style: 'cancel' },
          { text: 'Crear cuenta', onPress: () => router.push('/registro') },
          { text: 'Iniciar sesión', onPress: () => router.push('/login') },
        ],
      );
      return;
    }

    const turno = turnoElegido;
    Alert.alert(
      'Confirmar reserva',
      `${datos.nombre}\n${datos.complejo.nombre}\n` +
        `${diaDeTurno(turno.inicio)} · ${horaDeTurno(turno.inicio)} a ${horaDeTurno(turno.fin)}\n\n` +
        `Precio: ${formatearPrecio(datos.precio)}\n(informativo: la app no cobra)`,
      [
        { text: 'Volver', style: 'cancel' },
        { text: 'Reservar', onPress: () => reservar(turno) },
      ],
    );
  }

  async function reservar(turno: Turno) {
    setReservando(true);
    try {
      await crearReserva(datos.id, turno.inicio);
      setInicioElegido(null);
      Alert.alert(
        '¡Reserva confirmada!',
        `${datos.nombre}\n${diaDeTurno(turno.inicio)} · ${horaDeTurno(turno.inicio)} a ${horaDeTurno(turno.fin)}`,
        [
          { text: 'Ver mis reservas', onPress: () => router.push('/reservas') },
          { text: 'Listo', style: 'cancel' },
        ],
      );
    } catch (e) {
      if (e instanceof ErrorApi && e.estado === 409) {
        // Otra persona reservó ese turno un instante antes.
        setInicioElegido(null);
        Alert.alert('Ese turno ya no está libre', 'Otra persona lo reservó recién. Elegí otro turno.');
      } else {
        Alert.alert('No se pudo reservar', e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      }
    } finally {
      setReservando(false);
      // Haya salido bien o mal, se piden los turnos de nuevo para mostrar el estado real.
      recargarHorarios();
    }
  }

  return (
    <View style={estilos.pantalla}>
      <ScrollView contentContainerStyle={estilos.contenido}>
        <View style={estilos.tarjeta}>
          <Text style={estilos.nombre}>{datos.nombre}</Text>
          <Text style={estilos.precio}>{formatearPrecio(datos.precio)} por turno</Text>
          <Dato titulo="Complejo" valor={datos.complejo.nombre} />
          <Dato titulo="Dirección" valor={datos.complejo.direccion} />
          <Dato titulo="Deporte" valor={nombreDeporte(datos.deporte)} />
          <Dato titulo="Jugadores" valor={`${datos.cantidadJugadores} en total`} />
        </View>

        <Text style={estilos.seccion}>Elegí el día</Text>
        <SelectorDia dias={dias} fecha={fecha} onElegir={setFecha} />

        <Text style={estilos.seccion}>Turnos</Text>
        {elegidoYaOcupado && (
          <Text style={estilos.avisoOcupado}>
            El turno de las {horaDeTurno(inicioElegido ?? '')} que habías elegido ya no está libre. Elegí otro.
          </Text>
        )}
        <View style={estilos.zonaTurnos}>
          {horarios.cargando && <Cargando />}

          {horarios.error && <MensajeError mensaje={horarios.error} onReintentar={horarios.reintentar} />}

          {/* Día sin turnos o fecha pasada: la API responde bien, con la lista vacía. */}
          {horarios.datos && turnos.length === 0 && <MensajeVacio texto="No hay turnos para este día." />}

          {turnos.length > 0 && (
            <View style={estilos.turnos}>
              {turnos.map((turno) => (
                <BotonTurno
                  key={turno.inicio}
                  turno={turno}
                  elegido={turno === turnoElegido}
                  onPress={() => setInicioElegido(turno.inicio)}
                />
              ))}
            </View>
          )}
        </View>
      </ScrollView>

      <View style={[estilos.pie, { paddingBottom: margenes.bottom + 12 }]}>
        <Pressable
          style={[estilos.boton, !turnoElegido && !reservando && estilos.botonApagado]}
          disabled={!turnoElegido || reservando}
          onPress={alTocarReservar}
        >
          {reservando ? (
            <ActivityIndicator color={colores.sobrePrimario} />
          ) : (
            <Text style={estilos.textoBoton}>
              {turnoElegido ? `Reservar ${horaDeTurno(turnoElegido.inicio)}` : 'Elegí un turno'}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

function Dato({ titulo, valor }: { titulo: string; valor: string }) {
  return (
    <View style={estilos.dato}>
      <Text style={estilos.tituloDato}>{titulo}</Text>
      <Text style={estilos.valorDato}>{valor}</Text>
    </View>
  );
}

// Un turno libre se puede tocar; uno ocupado se ve gris, tachado y no responde.
function BotonTurno({ turno, elegido, onPress }: { turno: Turno; elegido: boolean; onPress: () => void }) {
  if (!turno.libre) {
    return (
      <View style={[estilos.turno, estilos.turnoOcupado]}>
        <Text style={[estilos.horaTurno, estilos.horaOcupada]}>{horaDeTurno(turno.inicio)}</Text>
        <Text style={estilos.estadoOcupado}>Ocupado</Text>
      </View>
    );
  }

  return (
    <Pressable style={[estilos.turno, estilos.turnoLibre, elegido && estilos.turnoElegido]} onPress={onPress}>
      <Text style={[estilos.horaTurno, elegido && estilos.textoTurnoElegido]}>{horaDeTurno(turno.inicio)}</Text>
      <Text style={[estilos.estadoLibre, elegido && estilos.textoTurnoElegido]}>Libre</Text>
    </Pressable>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },

  tarjeta: {
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 16,
    gap: 8,
  },
  nombre: { fontSize: 22, fontWeight: 'bold', color: colores.texto },
  precio: { fontSize: 18, fontWeight: '600', color: colores.primario, marginBottom: 4 },
  dato: { flexDirection: 'row', gap: 12 },
  tituloDato: { width: 84, fontSize: 15, color: colores.textoSuave },
  valorDato: { flex: 1, fontSize: 15, color: colores.texto },

  seccion: { fontSize: 17, fontWeight: '600', color: colores.texto, marginTop: 8 },

  avisoOcupado: {
    fontSize: 15,
    color: colores.error,
    backgroundColor: colores.tarjeta,
    borderWidth: 1,
    borderColor: colores.error,
    borderRadius: 10,
    padding: 12,
  },

  // Altura mínima para que la pantalla no "salte" mientras cargan los turnos.
  zonaTurnos: { minHeight: 140 },
  turnos: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  turno: { width: 100, paddingVertical: 10, alignItems: 'center', borderRadius: 10, borderWidth: 1 },
  turnoLibre: { backgroundColor: colores.fondoLibre, borderColor: colores.libre },
  turnoOcupado: { backgroundColor: colores.fondoOcupado, borderColor: colores.fondoOcupado },
  turnoElegido: { backgroundColor: colores.libre },
  horaTurno: { fontSize: 17, fontWeight: '600', color: colores.texto },
  horaOcupada: { color: colores.ocupado, textDecorationLine: 'line-through' },
  estadoLibre: { fontSize: 13, color: colores.libre },
  estadoOcupado: { fontSize: 13, color: colores.ocupado },
  textoTurnoElegido: { color: colores.sobrePrimario },

  pie: {
    paddingTop: 12,
    paddingHorizontal: 16,
    backgroundColor: colores.tarjeta,
    borderTopWidth: 1,
    borderTopColor: colores.borde,
  },
  boton: {
    backgroundColor: colores.primario,
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    // Misma altura con el texto o con el indicador de carga.
    minHeight: 50,
  },
  botonApagado: { backgroundColor: colores.ocupado },
  textoBoton: { color: colores.sobrePrimario, fontSize: 16, fontWeight: '600' },

  noDisponible: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 24,
    backgroundColor: colores.fondo,
  },
  tituloNoDisponible: { fontSize: 20, fontWeight: 'bold', color: colores.texto, textAlign: 'center' },
  textoNoDisponible: { fontSize: 15, color: colores.textoSuave, textAlign: 'center', marginBottom: 8 },
});
