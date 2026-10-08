import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';

import type { Deporte } from '@/api/canchas';
import { crearCancha, editarCancha, obtenerCanchaDeDueno, type CanchaDeDueno } from '@/api/dueno';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario, Opciones } from '@/componentes/Formulario';
import { SoloDueno } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';

const DEPORTES: { texto: string; valor: Deporte }[] = [
  { texto: 'Fútbol', valor: 'futbol' },
  { texto: 'Pádel', valor: 'padel' },
];

// Panel del dueño: formulario de cancha. Sirve para crear y para editar:
// - /panel/cancha/form?complejoId=3  -> crear una cancha en el complejo 3
// - /panel/cancha/form?id=8          -> editar la cancha 8
export default function PantallaFormularioCancha() {
  const { id, complejoId } = useLocalSearchParams<{ id?: string; complejoId?: string }>();

  return (
    <SoloDueno>
      <Stack.Screen options={{ title: id ? 'Editar cancha' : 'Nueva cancha' }} />
      {id ? <Editar id={id} /> : <Formulario cancha={null} complejoId={complejoId ?? ''} />}
    </SoloDueno>
  );
}

function Editar({ id }: { id: string }) {
  const cargar = useCallback(() => obtenerCanchaDeDueno(id), [id]);
  const { datos, cargando, error, reintentar } = useCarga(cargar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!datos) return null;
  return <Formulario cancha={datos} complejoId={String(datos.complejoId)} />;
}

type Errores = { nombre?: string; jugadores?: string; precio?: string };

function Formulario({ cancha, complejoId }: { cancha: CanchaDeDueno | null; complejoId: string }) {
  const router = useRouter();

  const [nombre, setNombre] = useState(cancha?.nombre ?? '');
  const [deporte, setDeporte] = useState<Deporte>(cancha?.deporte ?? 'futbol');
  // Los números se escriben como texto y se convierten recién al enviar.
  const [jugadores, setJugadores] = useState(cancha ? String(cancha.cantidadJugadores) : '');
  const [precio, setPrecio] = useState(cancha ? String(cancha.precio) : '');
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    const cantidadJugadores = Number(jugadores.trim());
    // Se acepta la coma como separador de decimales: "15000,50".
    const precioNumero = Number(precio.trim().replace(',', '.'));

    const e: Errores = {};
    if (nombre.trim().length < 2) e.nombre = 'Escribí el nombre de la cancha.';
    if (!jugadores.trim() || !Number.isInteger(cantidadJugadores) || cantidadJugadores <= 0) {
      e.jugadores = 'Tiene que ser un número entero mayor que cero.';
    }
    if (!precio.trim() || !Number.isFinite(precioNumero) || precioNumero <= 0) {
      e.precio = 'Tiene que ser un número mayor que cero, sin puntos de miles.';
    }
    setErrores(e);
    if (Object.keys(e).length > 0) {
      setErrorGeneral('Revisá los campos marcados.');
      return;
    }

    const datos = { nombre: nombre.trim(), deporte, cantidadJugadores, precio: precioNumero };

    setEnviando(true);
    setErrorGeneral(null);
    try {
      if (cancha) {
        await editarCancha(cancha.id, datos);
        router.back();
      } else {
        // Recién creada: se abre la cancha para cargarle los horarios.
        const creada = await crearCancha(complejoId, datos);
        router.replace({ pathname: '/panel/cancha/[id]', params: { id: creada.id } });
      }
    } catch (err) {
      setErrorGeneral(err instanceof Error ? err.message : 'Ocurrió un error inesperado.');
      setEnviando(false);
    }
  }

  return (
    <ContenedorFormulario>
      <Campo
        titulo="Nombre"
        value={nombre}
        onChangeText={setNombre}
        autoCapitalize="sentences"
        placeholder="Cancha 1 - Fútbol 5"
        error={errores.nombre}
      />
      <Opciones titulo="Deporte" opciones={DEPORTES} valor={deporte} onCambiar={setDeporte} />
      <Campo
        titulo="Jugadores en total (fútbol 5 = 10, pádel = 4)"
        value={jugadores}
        onChangeText={setJugadores}
        keyboardType="number-pad"
        error={errores.jugadores}
      />
      <Campo
        titulo="Precio por turno, en pesos"
        value={precio}
        onChangeText={setPrecio}
        keyboardType="decimal-pad"
        placeholder="20000"
        error={errores.precio}
      />

      <ErrorFormulario mensaje={errorGeneral} />
      <BotonPrimario texto={cancha ? 'Guardar cambios' : 'Crear cancha'} enviando={enviando} onPress={enviar} />
    </ContenedorFormulario>
  );
}
