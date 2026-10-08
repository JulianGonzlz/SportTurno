import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { listarCanchas, obtenerHorarios, type Deporte } from '@/api/canchas';
import { crearPartido, type Nivel, type Visibilidad } from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario, Opciones } from '@/componentes/Formulario';
import { PedirSesion } from '@/componentes/PedirSesion';
import { SelectorDia } from '@/componentes/SelectorDia';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { horaDeTurno, proximosDias } from '@/utilidades/fechas';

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

// Pantalla "Crear partido". Sin sesión pide iniciar sesión; al terminar, el
// login vuelve acá y aparece el formulario.
export default function PantallaNuevoPartido() {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;
  if (!usuario) {
    return <PedirSesion titulo="Crear un partido" texto="Para armar un partido necesitás una cuenta." />;
  }
  return <Formulario />;
}

type Errores = { hora?: string; cupo?: string };

function Formulario() {
  const router = useRouter();

  const [deporte, setDeporte] = useState<Deporte>('futbol');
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
    const cupoNumero = Number(cupo.trim());
    const cupoTope = cancha ? Math.min(cancha.cantidadJugadores, CUPO_MAXIMO) : CUPO_MAXIMO;
    if (cupo.trim() === '') {
      if (!cancha) e.cupo = 'Decí cuántos jugadores son en total.';
    } else if (!Number.isInteger(cupoNumero) || cupoNumero < CUPO_MINIMO || cupoNumero > cupoTope) {
      e.cupo = `Tiene que ser un número entre ${CUPO_MINIMO} y ${cupoTope}.`;
    }

    setErrores(e);
    if (Object.keys(e).length > 0) {
      setErrorGeneral('Revisá los campos marcados.');
      return;
    }

    setEnviando(true);
    setErrorGeneral(null);
    try {
      const creado = await crearPartido({
        deporte,
        visibilidad,
        fechaHora,
        cupoMaximo: cupo.trim() === '' ? undefined : cupoNumero,
        nivel,
        canchaId,
      });
      // replace y no push: así "atrás" vuelve a la lista y no a este formulario.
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
      <Opciones titulo="Deporte" opciones={DEPORTES} valor={deporte} onCambiar={cambiarDeporte} />

      <Opciones titulo="¿Quién lo puede ver?" opciones={VISIBILIDADES} valor={visibilidad} onCambiar={setVisibilidad} />
      <Text style={estilos.nota}>
        {visibilidad === 'publico'
          ? 'Aparece en la lista de partidos y cualquiera con cuenta se puede anotar.'
          : 'No aparece en la lista. Por ahora solo lo vas a ver vos: las invitaciones todavía no existen.'}
      </Text>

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
          cancha
            ? `Jugadores en total, contándote a vos (vacío = ${cancha.cantidadJugadores}, los de la cancha)`
            : 'Jugadores en total, contándote a vos'
        }
        value={cupo}
        onChangeText={setCupo}
        keyboardType="number-pad"
        placeholder={cancha ? String(cancha.cantidadJugadores) : '10'}
        error={errores.cupo}
      />

      <ErrorFormulario mensaje={errorGeneral} />
      <BotonPrimario texto="Crear partido" enviando={enviando} onPress={enviar} />
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  campo: { gap: 6 },
  titulo: { fontSize: 14, color: colores.textoSuave },
  nota: { fontSize: 13, color: colores.textoSuave, marginTop: -8 },
  error: { fontSize: 13, color: colores.error },
});
