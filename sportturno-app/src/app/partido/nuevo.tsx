import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { listarCanchas, obtenerHorarios, type Deporte } from '@/api/canchas';
import { obtenerEquipo, type Equipo } from '@/api/equipos';
import { crearPartido, type Nivel, type Visibilidad } from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario, Opciones } from '@/componentes/Formulario';
import { PedirSesion } from '@/componentes/PedirSesion';
import { SelectorDia } from '@/componentes/SelectorDia';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { horaDeTurno, proximosDias } from '@/utilidades/fechas';
import { nombreDeporte } from '@/utilidades/formato';

const DIAS_DEL_SELECTOR = 14;
// Los mismos límites que valida la API (partidos.esquemas.ts).
const CUPO_MINIMO = 2;
const CUPO_MAXIMO = 30;
// "HH:MM" de 00:00 a 23:59.
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

const DEPORTES: { texto: string; valor: Deporte }[] = [
  { texto: 'Fútbol', valor: 'futbol' },
  { texto: 'Pádel', valor: 'padel' },
];
const VISIBILIDADES: { texto: string; valor: Visibilidad }[] = [
  { texto: 'Público', valor: 'publico' },
  { texto: 'Privado', valor: 'privado' },
];
const NIVELES: { texto: string; valor: Nivel | null }[] = [
  { texto: 'Cualquiera', valor: null },
  { texto: 'Principiante', valor: 'principiante' },
  { texto: 'Intermedio', valor: 'intermedio' },
  { texto: 'Avanzado', valor: 'avanzado' },
];

// Esta pantalla sirve para dos cosas, según cómo se abra:
// - /partido/nuevo             -> "Crear partido" de jugadores sueltos
// - /partido/nuevo?equipoId=3  -> "Buscar rival" con el equipo 3 (soy su capitán)
// Sin sesión pide iniciar sesión; al terminar, el login vuelve acá.
export default function PantallaNuevoPartido() {
  const { equipoId } = useLocalSearchParams<{ equipoId?: string }>();
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;
  if (!usuario) {
    return <PedirSesion titulo="Crear un partido" texto="Para armar un partido necesitás una cuenta." />;
  }

  if (equipoId) {
    return (
      <>
        <Stack.Screen options={{ title: 'Buscar rival' }} />
        <ConEquipo equipoId={equipoId} />
      </>
    );
  }
  return <Formulario equipo={null} />;
}

// Para "Buscar rival" primero se pide el equipo: de él salen el deporte y el
// nombre, y hay que confirmar que quien entra es su capitán.
function ConEquipo({ equipoId }: { equipoId: string }) {
  const cargar = useCallback(() => obtenerEquipo(equipoId), [equipoId]);
  const { datos, cargando, error, reintentar } = useCarga(cargar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!datos || !datos.yo.esCapitan) {
    return <MensajeVacio texto="Solo el capitán de un equipo puede publicar que busca rival." />;
  }
  return <Formulario equipo={datos} />;
}

type Errores = { hora?: string; cupo?: string };

// "equipo" es null para un partido de jugadores sueltos; con un equipo, el
// formulario publica un "busco rival" para ese equipo.
function Formulario({ equipo }: { equipo: Equipo | null }) {
  const router = useRouter();
  const entreEquipos = equipo !== null;

  // Entre equipos, el deporte es el del equipo y no se puede cambiar.
  const [deporte, setDeporte] = useState<Deporte>(equipo?.deporte ?? 'futbol');
  const [visibilidad, setVisibilidad] = useState<Visibilidad>('publico');
  const [nivel, setNivel] = useState<Nivel | null>(null);
  // Los 14 días se calculan una sola vez, al abrir la pantalla.
  const [dias] = useState(() => proximosDias(DIAS_DEL_SELECTOR));
  const [fecha, setFecha] = useState(dias[0].fecha);
  // null = sin cancha por ahora.
  const [canchaId, setCanchaId] = useState<number | null>(null);
  // Con cancha, la hora se elige entre sus turnos libres: se guarda el "inicio" del turno.
  const [inicioElegido, setInicioElegido] = useState<string | null>(null);
  // Sin cancha, la hora se escribe a mano.
  const [horaEscrita, setHoraEscrita] = useState('');
  const [cupo, setCupo] = useState('');
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Canchas del deporte elegido (la misma lista pública del Listado).
  const cargarCanchas = useCallback(() => listarCanchas({ deporte, jugadores: null }), [deporte]);
  const canchas = useCarga(cargarCanchas);

  // Turnos de la cancha elegida ese día (lo mismo que usa el detalle de la
  // cancha). Sin cancha no hay nada que pedir.
  const cargarHorarios = useCallback(
    () => (canchaId === null ? Promise.resolve(null) : obtenerHorarios(String(canchaId), fecha)),
    [canchaId, fecha],
  );
  const horarios = useCarga(cargarHorarios);

  const cancha = canchas.datos?.find((c) => c.id === canchaId) ?? null;
  const turnosLibres = (horarios.datos?.turnos ?? []).filter((turno) => turno.libre);
  // Se busca entre los turnos que se están mostrando: si se cambió de día o de
  // cancha, el turno elegido antes ya no aparece y la elección queda sin efecto.
  const turnoElegido = turnosLibres.find((turno) => turno.inicio === inicioElegido) ?? null;

  // El cupo que se va a usar: el escrito o, si está vacío, el de la cancha.
  const cupoEscrito = cupo.trim() === '' ? null : Number(cupo.trim());
  const cupoFinal = cupoEscrito ?? cancha?.cantidadJugadores ?? null;
  // Entre equipos: ayuda del tipo "5 por equipo" mientras se escribe.
  const ayudaPorEquipo =
    entreEquipos && cupoFinal !== null && Number.isInteger(cupoFinal) && cupoFinal >= CUPO_MINIMO && cupoFinal % 2 === 0
      ? `${cupoFinal / 2} por equipo`
      : null;

  function cambiarDeporte(nuevo: Deporte) {
    setDeporte(nuevo);
    // Las canchas son de un solo deporte: la elegida deja de valer.
    setCanchaId(null);
  }

  async function enviar() {
    const e: Errores = {};

    // La fecha y hora, como texto sin zona: "2026-10-10T20:00:00".
    let fechaHora = '';
    if (cancha) {
      if (turnoElegido) fechaHora = turnoElegido.inicio;
      else e.hora = 'Elegí uno de los turnos libres.';
    } else if (HORA.test(horaEscrita.trim())) {
      fechaHora = `${fecha}T${horaEscrita.trim()}:00`;
    } else {
      e.hora = 'Escribila como HH:MM, por ejemplo 20:00.';
    }

    // Con cancha el cupo es opcional (se usa el de la cancha) y no puede superarlo.
    const cupoTope = cancha ? Math.min(cancha.cantidadJugadores, CUPO_MAXIMO) : CUPO_MAXIMO;
    if (cupoFinal === null) {
      e.cupo = 'Decí cuántos jugadores son en total.';
    } else if (!Number.isInteger(cupoFinal) || cupoFinal < CUPO_MINIMO || cupoFinal > cupoTope) {
      e.cupo = `Tiene que ser un número entre ${CUPO_MINIMO} y ${cupoTope}.`;
    } else if (entreEquipos && cupoFinal % 2 !== 0) {
      e.cupo = 'Tiene que ser un número par: cada equipo pone la mitad de los jugadores.';
    }

    setErrores(e);
    if (Object.keys(e).length > 0 || cupoFinal === null) {
      setErrorGeneral('Revisá los campos marcados.');
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);
    try {
      const creado = await crearPartido(
        equipo
          ? // "Busco rival": siempre público, y con el equipo que lo publica.
            { modo: 'equipo_vs_equipo', equipoLocalId: equipo.id, deporte, fechaHora, cupoMaximo: cupoFinal, nivel, canchaId }
          : { deporte, visibilidad, fechaHora, cupoMaximo: cupoFinal, nivel, canchaId },
      );
      // replace y no push: así "atrás" no vuelve a este formulario.
      router.replace({ pathname: '/partido/[id]', params: { id: creado.id } });
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'Ocurrió un error inesperado.');
      setEnviando(false);
    }
  }

  const opcionesDeCancha: { texto: string; valor: number | null }[] = [
    { texto: 'Sin cancha por ahora', valor: null },
    ...(canchas.datos ?? []).map((c) => ({ texto: `${c.nombre} · ${c.complejo.nombre}`, valor: c.id })),
  ];

  return (
    <ContenedorFormulario>
      {equipo ? (
        <Text style={estilos.encabezado}>
          {equipo.nombre} busca rival de {nombreDeporte(equipo.deporte).toLowerCase()}. Otros capitanes van a poder
          desafiarte y vos elegís contra quién jugar.
        </Text>
      ) : (
        <>
          <Opciones titulo="Deporte" opciones={DEPORTES} valor={deporte} onCambiar={cambiarDeporte} />

          <Opciones
            titulo="¿Quién lo puede ver?"
            opciones={VISIBILIDADES}
            valor={visibilidad}
            onCambiar={setVisibilidad}
          />
          <Text style={estilos.nota}>
            {visibilidad === 'publico'
              ? 'Aparece en la lista de partidos y cualquiera con cuenta se puede anotar.'
              : 'No aparece en la lista. Lo ven solo las personas que invites o a las que les pases el código.'}
          </Text>
        </>
      )}

      <Opciones titulo="Nivel" opciones={NIVELES} valor={nivel} onCambiar={setNivel} />

      <View style={estilos.campo}>
        <Text style={estilos.titulo}>Día</Text>
        <SelectorDia dias={dias} fecha={fecha} onElegir={setFecha} />
      </View>

      {canchas.cargando && <Text style={estilos.nota}>Cargando canchas…</Text>}
      {canchas.error && <MensajeError mensaje={canchas.error} onReintentar={canchas.reintentar} />}
      {canchas.datos && (
        <>
          <Opciones titulo="Cancha (opcional)" opciones={opcionesDeCancha} valor={canchaId} onCambiar={setCanchaId} />
          <Text style={estilos.nota}>
            Elegirla acá no la reserva. Después de crear el partido tenés que reservarla y vincular la reserva.
          </Text>
        </>
      )}

      {cancha ? (
        <View style={estilos.campo}>
          {horarios.cargando && <Text style={estilos.nota}>Cargando turnos…</Text>}
          {horarios.error && <MensajeError mensaje={horarios.error} onReintentar={horarios.reintentar} />}
          {horarios.datos && turnosLibres.length === 0 && (
            <Text style={estilos.error}>Esa cancha no tiene turnos libres ese día. Probá otro día u otra cancha.</Text>
          )}
          {turnosLibres.length > 0 && (
            <Opciones
              titulo="Hora (turnos libres de la cancha)"
              opciones={turnosLibres.map((turno) => ({ texto: horaDeTurno(turno.inicio), valor: turno.inicio }))}
              valor={turnoElegido?.inicio ?? null}
              onCambiar={setInicioElegido}
            />
          )}
          {errores.hora ? <Text style={estilos.error}>{errores.hora}</Text> : null}
        </View>
      ) : (
        <Campo
          titulo="Hora"
          value={horaEscrita}
          onChangeText={setHoraEscrita}
          keyboardType="numbers-and-punctuation"
          placeholder="20:00"
          error={errores.hora}
        />
      )}

      <Campo
        titulo={
          (entreEquipos ? 'Jugadores en total, sumando los dos equipos' : 'Jugadores en total, contándote a vos') +
          (cancha ? ` (vacío = ${cancha.cantidadJugadores}, los de la cancha)` : '')
        }
        value={cupo}
        onChangeText={setCupo}
        keyboardType="number-pad"
        placeholder={cancha ? String(cancha.cantidadJugadores) : '10'}
        error={errores.cupo}
      />
      {ayudaPorEquipo ? <Text style={estilos.ayuda}>{ayudaPorEquipo}</Text> : null}
      {entreEquipos && !ayudaPorEquipo ? (
        <Text style={estilos.nota}>Tiene que ser un número par: cada equipo pone la mitad (10 son 5 por equipo).</Text>
      ) : null}

      <ErrorFormulario mensaje={errorGeneral} />
      <BotonPrimario texto={entreEquipos ? 'Publicar que busco rival' : 'Crear partido'} enviando={enviando} onPress={enviar} />
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  campo: { gap: 6 },
  titulo: { fontSize: 14, color: colores.textoSuave },
  encabezado: { fontSize: 15, color: colores.texto },
  nota: { fontSize: 13, color: colores.textoSuave, marginTop: -8 },
  ayuda: { fontSize: 15, fontWeight: '600', color: colores.libre, marginTop: -8 },
  error: { fontSize: 13, color: colores.error },
});
