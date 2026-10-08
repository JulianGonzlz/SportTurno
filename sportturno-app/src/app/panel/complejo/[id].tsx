import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback } from 'react';
import { ScrollView, StyleSheet } from 'react-native';

import { listarCanchasDeComplejo, obtenerComplejo } from '@/api/dueno';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { AvisoVacio, Dato, Fila, SoloDueno, Tarjeta, TituloSeccion } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { formatearPrecio, nombreDeporte } from '@/utilidades/formato';

// Panel del dueño: un complejo y sus canchas.
export default function PantallaComplejo() {
  return (
    <SoloDueno>
      <DetalleComplejo />
    </SoloDueno>
  );
}

function DetalleComplejo() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();

  const cargarComplejo = useCallback(() => obtenerComplejo(id), [id]);
  const cargarCanchas = useCallback(() => listarCanchasDeComplejo(id), [id]);
  const complejo = useCarga(cargarComplejo);
  const canchas = useCarga(cargarCanchas);

  // Al volver de editar el complejo o de crear una cancha se piden los datos de nuevo.
  const recargarComplejo = complejo.reintentar;
  const recargarCanchas = canchas.reintentar;
  const recargar = useCallback(() => {
    recargarComplejo();
    recargarCanchas();
  }, [recargarComplejo, recargarCanchas]);
  useRecargarAlVolver(recargar);

  if (complejo.cargando) return <Cargando />;
  // Un complejo de otro dueño responde lo mismo que uno que no existe.
  if (complejo.error) return <MensajeError mensaje={complejo.error} onReintentar={recargar} />;
  if (!complejo.datos) return null;

  const datos = complejo.datos;

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <Tarjeta>
        <Dato titulo="Nombre" valor={datos.nombre} />
        <Dato titulo="Dirección" valor={datos.direccion} />
        <Dato titulo="Teléfono" valor={datos.telefono ?? 'Sin cargar'} />
      </Tarjeta>
      <BotonSecundario
        texto="Editar complejo y ubicación"
        onPress={() => router.push({ pathname: '/panel/complejo/form', params: { id: datos.id } })}
      />

      <TituloSeccion>Canchas</TituloSeccion>

      {canchas.cargando && <Cargando />}
      {canchas.error && <MensajeError mensaje={canchas.error} onReintentar={canchas.reintentar} />}

      {canchas.datos && canchas.datos.length === 0 && (
        <AvisoVacio texto="Este complejo todavía no tiene canchas. Mientras no tenga al menos una, no aparece en el listado ni en el mapa." />
      )}

      {canchas.datos?.map((cancha) => (
        <Fila
          key={cancha.id}
          titulo={cancha.nombre}
          detalle={`${nombreDeporte(cancha.deporte)} · ${cancha.cantidadJugadores} jugadores · ${formatearPrecio(cancha.precio)}`}
          etiqueta={cancha.activa ? undefined : 'Desactivada'}
          onPress={() => router.push({ pathname: '/panel/cancha/[id]', params: { id: cancha.id } })}
        />
      ))}

      <BotonPrimario
        texto="Agregar cancha"
        onPress={() => router.push({ pathname: '/panel/cancha/form', params: { complejoId: datos.id } })}
      />
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
});
