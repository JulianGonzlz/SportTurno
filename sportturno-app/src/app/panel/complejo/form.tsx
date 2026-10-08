import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { crearComplejo, editarComplejo, obtenerComplejo, type Complejo } from '@/api/dueno';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario } from '@/componentes/Formulario';
import { SelectorUbicacion, type Ubicacion } from '@/componentes/mapa/SelectorUbicacion';
import { SoloDueno } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';

// Panel del dueño: formulario de complejo. Sirve para crear y para editar:
// - /panel/complejo/form        -> crear
// - /panel/complejo/form?id=3   -> editar el complejo 3
export default function PantallaFormularioComplejo() {
  const { id } = useLocalSearchParams<{ id?: string }>();

  return (
    <SoloDueno>
      <Stack.Screen options={{ title: id ? 'Editar complejo' : 'Nuevo complejo' }} />
      {id ? <Editar id={id} /> : <Formulario complejo={null} />}
    </SoloDueno>
  );
}

// Para editar, primero se piden los datos actuales y recién después se
// muestra el formulario, ya completo.
function Editar({ id }: { id: string }) {
  const cargar = useCallback(() => obtenerComplejo(id), [id]);
  const { datos, cargando, error, reintentar } = useCarga(cargar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!datos) return null;
  return <Formulario complejo={datos} />;
}

// Mensajes de error de cada campo. Un campo sin problema no está en el objeto.
type Errores = { nombre?: string; direccion?: string; telefono?: string; ubicacion?: string };

function Formulario({ complejo }: { complejo: Complejo | null }) {
  const router = useRouter();

  const [nombre, setNombre] = useState(complejo?.nombre ?? '');
  const [direccion, setDireccion] = useState(complejo?.direccion ?? '');
  const [telefono, setTelefono] = useState(complejo?.telefono ?? '');
  const [ubicacion, setUbicacion] = useState<Ubicacion | null>(
    complejo ? { latitud: complejo.latitud, longitud: complejo.longitud } : null,
  );
  const [errores, setErrores] = useState<Errores>({});
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  // Revisa lo básico antes de molestar a la API (que valida todo de nuevo).
  function validar(): Errores {
    const e: Errores = {};
    if (nombre.trim().length < 2) e.nombre = 'Escribí el nombre del complejo.';
    if (direccion.trim().length < 3) e.direccion = 'Escribí la dirección.';
    if (telefono.trim() && telefono.trim().length < 6) e.telefono = 'El teléfono es muy corto.';
    if (!ubicacion) e.ubicacion = 'Tocá el mapa para marcar dónde está el complejo.';
    return e;
  }

  async function enviar() {
    const encontrados = validar();
    setErrores(encontrados);
    if (Object.keys(encontrados).length > 0 || !ubicacion) {
      setErrorGeneral('Revisá los campos marcados.');
      return;
    }

    const datos = {
      nombre: nombre.trim(),
      direccion: direccion.trim(),
      latitud: ubicacion.latitud,
      longitud: ubicacion.longitud,
      // El teléfono es opcional: vacío se manda como null.
      telefono: telefono.trim() || null,
    };

    setEnviando(true);
    setErrorGeneral(null);
    try {
      if (complejo) {
        await editarComplejo(complejo.id, datos);
        router.back();
      } else {
        // Recién creado: se abre el complejo para seguir cargando sus canchas.
        // replace y no push: así "atrás" vuelve a la lista y no a este formulario.
        const creado = await crearComplejo(datos);
        router.replace({ pathname: '/panel/complejo/[id]', params: { id: creado.id } });
      }
    } catch (e) {
      setErrorGeneral(e instanceof Error ? e.message : 'Ocurrió un error inesperado.');
      setEnviando(false);
    }
  }

  return (
    <ContenedorFormulario>
      <Campo titulo="Nombre" value={nombre} onChangeText={setNombre} autoCapitalize="words" error={errores.nombre} />
      <Campo
        titulo="Dirección"
        value={direccion}
        onChangeText={setDireccion}
        autoCapitalize="words"
        placeholder="Calle y número"
        error={errores.direccion}
      />
      <Campo
        titulo="Teléfono (opcional)"
        value={telefono}
        onChangeText={setTelefono}
        keyboardType="phone-pad"
        error={errores.telefono}
      />

      <View style={estilos.campo}>
        <Text style={estilos.titulo}>Ubicación en el mapa</Text>
        <SelectorUbicacion valor={ubicacion} onCambiar={setUbicacion} />
        {errores.ubicacion ? <Text style={estilos.error}>{errores.ubicacion}</Text> : null}
      </View>

      <ErrorFormulario mensaje={errorGeneral} />
      <BotonPrimario texto={complejo ? 'Guardar cambios' : 'Crear complejo'} enviando={enviando} onPress={enviar} />
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  campo: { gap: 6 },
  titulo: { fontSize: 14, color: colores.textoSuave },
  error: { fontSize: 13, color: colores.error },
});
