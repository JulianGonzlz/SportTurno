import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, StyleSheet, Text } from 'react-native';

import { borrarHorario, crearHorario, editarHorario, listarHorarios, type Horario } from '@/api/dueno';
import { ErrorApi } from '@/api/cliente';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import {
  BotonPrimario,
  BotonSecundario,
  Campo,
  ContenedorFormulario,
  ErrorFormulario,
  Opciones,
} from '@/componentes/Formulario';
import { SoloDueno } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';
import { DIAS_CORTOS } from '@/utilidades/fechas';

// Los días con la misma numeración que la API: 0 = domingo.
const DIAS = DIAS_CORTOS.map((texto, valor) => ({ texto, valor }));

// "HH:MM" de 00:00 a 23:59. La hora de fin acepta además "24:00".
const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

// "18:30" -> 1110 (minutos desde las 00:00)
function aMinutos(hora: string): number {
  return Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3, 5));
}

// Panel del dueño: formulario de un horario de una cancha.
// - /panel/horario?canchaId=8        -> agregar un horario a la cancha 8
// - /panel/horario?canchaId=8&id=31  -> editar (o borrar) el horario 31
export default function PantallaHorario() {
  const { canchaId, id } = useLocalSearchParams<{ canchaId: string; id?: string }>();

  return (
    <SoloDueno>
      <Stack.Screen options={{ title: id ? 'Editar horario' : 'Nuevo horario' }} />
      {id ? <Editar canchaId={canchaId} id={id} /> : <Formulario canchaId={canchaId} horario={null} />}
    </SoloDueno>
  );
}

// La API no tiene un pedido para UN horario: se pide la lista de la cancha y
// se busca el que hay que editar.
function Editar({ canchaId, id }: { canchaId: string; id: string }) {
  const cargar = useCallback(() => listarHorarios(canchaId), [canchaId]);
  const { datos, cargando, error, reintentar } = useCarga(cargar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;

  const horario = datos?.find((h) => String(h.id) === id);
  if (!horario) return <MensajeVacio texto="Este horario ya no existe." />;
  return <Formulario canchaId={canchaId} horario={horario} />;
}

type Errores = { horaInicio?: string; horaFin?: string; duracion?: string };

function Formulario({ canchaId, horario }: { canchaId: string; horario: Horario | null }) {
  const router = useRouter();

  const [diaSemana, setDiaSemana] = useState(horario?.diaSemana ?? 1);
  const [horaInicio, setHoraInicio] = useState(horario?.horaInicio ?? '');
  const [horaFin, setHoraFin] = useState(horario?.horaFin ?? '');
  const [duracion, setDuracion] = useState(horario ? String(horario.duracionTurnoMin) : '60');
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  // Qué se está enviando (o null): mientras tanto ningún botón responde.
  const [enviando, setEnviando] = useState<'guardar' | 'borrar' | null>(null);

  const inicio = horaInicio.trim();
  const fin = horaFin.trim();
  const minutosTurno = Number(duracion.trim());

  const inicioValido = HORA.test(inicio);
  const finValido = HORA.test(fin) || fin === '24:00';
  const duracionValida = duracion.trim() !== '' && Number.isInteger(minutosTurno) && minutosTurno > 0;
  const minutosAbierto = inicioValido && finValido ? aMinutos(fin) - aMinutos(inicio) : 0;

  // Vista previa de cuántos turnos salen, para que el dueño lo vea antes de guardar.
  let vistaPrevia: string | null = null;
  if (duracionValida && minutosAbierto >= minutosTurno) {
    const turnos = Math.floor(minutosAbierto / minutosTurno);
    const sobran = minutosAbierto % minutosTurno;
    vistaPrevia = `Salen ${turnos === 1 ? '1 turno' : `${turnos} turnos`} de ${minutosTurno} minutos.`;
    if (sobran > 0) {
      vistaPrevia += ` Los últimos ${sobran} minutos no alcanzan para otro turno y quedan sin usar.`;
    }
  }

  async function guardar() {
    const e: Errores = {};
    if (!inicioValido) e.horaInicio = 'Escribila como HH:MM, por ejemplo 18:00.';
    if (!finValido) e.horaFin = 'Escribila como HH:MM, por ejemplo 23:00. Para la medianoche, 24:00.';
    if (!duracionValida) e.duracion = 'Tiene que ser un número entero de minutos mayor que cero.';
    if (inicioValido && finValido && minutosAbierto <= 0) {
      e.horaFin = 'Tiene que ser posterior a la hora de inicio. Si cerrás después de la medianoche, cargá hasta las 24:00 y el resto como otro horario del día siguiente.';
    } else if (inicioValido && finValido && duracionValida && minutosAbierto < minutosTurno) {
      e.duracion = 'El horario no alcanza para un turno completo.';
    }
    setErrores(e);
    if (Object.keys(e).length > 0) {
      setErrorGeneral('Revisá los campos marcados.');
      return;
    }

    const datos = { diaSemana, horaInicio: inicio, horaFin: fin, duracionTurnoMin: minutosTurno };

    setEnviando('guardar');
    setErrorGeneral(null);
    try {
      if (horario) await editarHorario(horario.id, datos);
      else await crearHorario(canchaId, datos);
      router.back();
    } catch (err) {
      if (err instanceof ErrorApi && err.estado === 409) {
        setErrorGeneral('Se superpone con otro horario que esta cancha ya tiene ese día. Revisá las horas.');
      } else {
        setErrorGeneral(err instanceof Error ? err.message : 'Ocurrió un error inesperado.');
      }
      setEnviando(null);
    }
  }

  function pedirConfirmacionDeBorrar() {
    if (!horario) return;
    Alert.alert(
      '¿Borrar este horario?',
      'Dejan de ofrecerse esos turnos. Las reservas que ya estén hechas NO se cancelan: siguen en pie.',
      [
        { text: 'No', style: 'cancel' },
        { text: 'Sí, borrar', style: 'destructive', onPress: () => borrar(horario) },
      ],
    );
  }

  async function borrar(aBorrar: Horario) {
    setEnviando('borrar');
    setErrorGeneral(null);
    try {
      await borrarHorario(aBorrar.id);
      router.back();
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'Ocurrió un error inesperado.');
      setEnviando(null);
    }
  }

  return (
    <ContenedorFormulario>
      <Opciones titulo="Día de la semana" opciones={DIAS} valor={diaSemana} onCambiar={setDiaSemana} />
      <Campo
        titulo="Abre a las"
        value={horaInicio}
        onChangeText={setHoraInicio}
        keyboardType="numbers-and-punctuation"
        placeholder="18:00"
        error={errores.horaInicio}
      />
      <Campo
        titulo="Cierra a las"
        value={horaFin}
        onChangeText={setHoraFin}
        keyboardType="numbers-and-punctuation"
        placeholder="23:00"
        error={errores.horaFin}
      />
      <Campo
        titulo="Duración de cada turno, en minutos"
        value={duracion}
        onChangeText={setDuracion}
        keyboardType="number-pad"
        error={errores.duracion}
      />

      {vistaPrevia ? <Text style={estilos.vistaPrevia}>{vistaPrevia}</Text> : null}
      {horario ? (
        <Text style={estilos.nota}>Cambiar un horario no modifica las reservas que ya están hechas.</Text>
      ) : null}

      <ErrorFormulario mensaje={errorGeneral} />
      <BotonPrimario
        texto={horario ? 'Guardar cambios' : 'Agregar horario'}
        enviando={enviando === 'guardar'}
        onPress={() => {
          // Mientras se borra, guardar no responde.
          if (enviando === null) guardar();
        }}
      />
      {horario ? (
        <BotonSecundario
          texto="Borrar horario"
          peligro
          enviando={enviando === 'borrar'}
          apagado={enviando === 'guardar'}
          onPress={pedirConfirmacionDeBorrar}
        />
      ) : null}
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  vistaPrevia: { fontSize: 15, color: colores.texto },
  nota: { fontSize: 13, color: colores.textoSuave },
});
