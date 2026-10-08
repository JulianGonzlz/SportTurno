import { useRouter } from 'expo-router';
import { ScrollView, StyleSheet } from 'react-native';

import { listarMisComplejos } from '@/api/dueno';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario } from '@/componentes/Formulario';
import { AvisoVacio, Fila, SoloDueno, TituloSeccion } from '@/componentes/Panel';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';

// Pestaña "Mi complejo": la entrada al panel del dueño. La pestaña solo se
// muestra a las cuentas de dueño (ver (tabs)/_layout.tsx); SoloDueno cubre el
// caso de que alguien llegue igual, por ejemplo por un enlace.
export default function PantallaDueno() {
  return (
    <SoloDueno>
      <MisComplejos />
    </SoloDueno>
  );
}

function MisComplejos() {
  const router = useRouter();
  const { datos: complejos, cargando, error, reintentar } = useCarga(listarMisComplejos);

  // Al volver de crear o editar un complejo se pide la lista de nuevo.
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!complejos) return null;

  return (
    <ScrollView style={estilos.pantalla} contentContainerStyle={estilos.contenido}>
      <TituloSeccion>Mis complejos</TituloSeccion>

      {complejos.length === 0 && (
        <AvisoVacio texto="Todavía no cargaste ningún complejo. Empezá por crear uno: después vas a poder sumarle canchas y horarios, y van a aparecer en el listado y en el mapa." />
      )}

      {complejos.map((complejo) => (
        <Fila
          key={complejo.id}
          titulo={complejo.nombre}
          detalle={`${complejo.direccion} · ${textoCanchas(complejo.cantidadCanchas)}`}
          onPress={() => router.push({ pathname: '/panel/complejo/[id]', params: { id: complejo.id } })}
        />
      ))}

      <BotonPrimario texto="Nuevo complejo" onPress={() => router.push('/panel/complejo/form')} />

      {complejos.length > 0 && (
        <BotonSecundario texto="Reservas de mis canchas" onPress={() => router.push('/panel/reservas')} />
      )}
    </ScrollView>
  );
}

function textoCanchas(cantidad: number): string {
  if (cantidad === 0) return 'sin canchas';
  return cantidad === 1 ? '1 cancha' : `${cantidad} canchas`;
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 16, gap: 12 },
});
