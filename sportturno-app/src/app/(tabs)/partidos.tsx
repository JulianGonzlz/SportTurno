import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Deporte } from '@/api/canchas';
import { listarMisPartidos, listarPartidos, type Partido } from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario, Opciones } from '@/componentes/Formulario';
import { PedirSesion } from '@/componentes/PedirSesion';
import { TarjetaPartido } from '@/componentes/TarjetaPartido';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';

type Vista = 'abiertos' | 'mios';

const DEPORTES: { texto: string; valor: Deporte | null }[] = [
  { texto: 'Todos', valor: null },
  { texto: 'Fútbol', valor: 'futbol' },
  { texto: 'Pádel', valor: 'padel' },
];

// Pestaña "Partidos". Tiene dos vistas:
// - "Abiertos": partidos públicos a los que cualquiera se puede sumar. Se ve sin cuenta.
// - "Mis partidos": los que creé o en los que estoy anotado. Pide sesión.
export default function PantallaPartidos() {
  const [vista, setVista] = useState<Vista>('abiertos');

  return (
    <View style={estilos.pantalla}>
      <View style={estilos.selector}>
        <BotonVista texto="Abiertos" activa={vista === 'abiertos'} onPress={() => setVista('abiertos')} />
        <BotonVista texto="Mis partidos" activa={vista === 'mios'} onPress={() => setVista('mios')} />
      </View>

      {vista === 'abiertos' ? <Abiertos /> : <Mios />}
    </View>
  );
}

function BotonVista({ texto, activa, onPress }: { texto: string; activa: boolean; onPress: () => void }) {
  return (
    <Pressable style={[estilos.vista, activa && estilos.vistaActiva]} onPress={onPress}>
      <Text style={[estilos.textoVista, activa && estilos.textoVistaActiva]}>{texto}</Text>
    </Pressable>
  );
}

function Abiertos() {
  const router = useRouter();
  const [deporte, setDeporte] = useState<Deporte | null>(null);

  // Se vuelve a pedir cada vez que cambia el filtro.
  const cargar = useCallback(() => listarPartidos(deporte), [deporte]);
  const { datos: partidos, cargando, error, reintentar } = useCarga(cargar);
  // Y al volver a la pestaña: los lugares libres cambian seguido.
  useRecargarAlVolver(reintentar);

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      {/* Sin sesión, el formulario mismo pide iniciar sesión y después sigue. */}
      <BotonPrimario texto="Crear partido" onPress={() => router.push('/partido/nuevo')} />
      <Opciones titulo="Deporte" opciones={DEPORTES} valor={deporte} onCambiar={setDeporte} />

      <View style={estilos.zonaLista}>
        {cargando && <Cargando />}
        {error && <MensajeError mensaje={error} onReintentar={reintentar} />}

        {partidos && partidos.length === 0 && (
          <MensajeVacio texto="No hay partidos abiertos por ahora. ¿Armás uno? Tocá “Crear partido”." />
        )}

        {partidos?.map((partido) => (
          <TarjetaPartido
            key={partido.id}
            partido={partido}
            onPress={() => router.push({ pathname: '/partido/[id]', params: { id: partido.id } })}
          />
        ))}
      </View>
    </ScrollView>
  );
}

function Mios() {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;
  if (!usuario) {
    return <PedirSesion titulo="Tus partidos" texto="Iniciá sesión para ver los partidos que creaste o en los que te anotaste." />;
  }

  // La lista va en un componente aparte para que el pedido a la API se haga
  // recién cuando hay sesión.
  return <ListaMios />;
}

function ListaMios() {
  const router = useRouter();
  const { datos: partidos, cargando, error, reintentar } = useCarga(listarMisPartidos);
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!partidos) return null;

  if (partidos.length === 0) {
    return <MensajeVacio texto="Todavía no tenés partidos. Creá uno o anotate a alguno de los abiertos." />;
  }

  // La API los manda ordenados por fecha, del más próximo al más lejano.
  // Los cancelados van aparte, en su propia sección, sean de la fecha que sean.
  const vigentes = partidos.filter((partido) => partido.estado !== 'cancelado');
  const proximos = vigentes.filter((partido) => !partido.empezado);
  // Los pasados y los cancelados se muestran al revés: el más reciente arriba.
  const pasados = vigentes.filter((partido) => partido.empezado).reverse();
  const cancelados = partidos.filter((partido) => partido.estado === 'cancelado').reverse();

  function tarjeta(partido: Partido) {
    return (
      <TarjetaPartido
        key={partido.id}
        partido={partido}
        etiqueta={etiquetaDe(partido)}
        onPress={() => router.push({ pathname: '/partido/[id]', params: { id: partido.id } })}
      />
    );
  }

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <Text style={estilos.seccion}>Próximos</Text>
      {proximos.length === 0 && <Text style={estilos.sinProximos}>No tenés partidos próximos.</Text>}
      {proximos.map(tarjeta)}

      {pasados.length > 0 && <Text style={estilos.seccion}>Pasados</Text>}
      {pasados.map(tarjeta)}

      {cancelados.length > 0 && (
        <>
          <Text style={estilos.seccion}>Cancelados</Text>
          <Text style={estilos.sinProximos}>Estos partidos no se juegan: quien los organizaba los canceló.</Text>
        </>
      )}
      {cancelados.map(tarjeta)}
    </ScrollView>
  );
}

// "Lo creaste vos · Privado", "Estás anotado · Completo"...
function etiquetaDe(partido: Partido): string {
  if (partido.estado === 'cancelado') {
    return partido.yo?.esCreador ? 'Lo cancelaste vos' : `Estabas anotado · Lo canceló ${partido.creador.nombre}`;
  }

  const partes = [partido.yo?.esCreador ? 'Lo creaste vos' : 'Estás anotado'];
  if (partido.visibilidad === 'privado') partes.push('Privado');
  if (partido.empezado) partes.push('Ya pasó');
  else if (partido.estado === 'completo') partes.push('Completo');
  else partes.push('Abierto');
  return partes.join(' · ');
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  selector: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    backgroundColor: colores.tarjeta,
    borderBottomWidth: 1,
    borderBottomColor: colores.borde,
  },
  vista: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
  },
  vistaActiva: { backgroundColor: colores.primario, borderColor: colores.primario },
  textoVista: { fontSize: 15, color: colores.texto },
  textoVistaActiva: { color: colores.sobrePrimario, fontWeight: '600' },

  contenido: { padding: 16, gap: 12 },
  // Altura mínima para que la pantalla no "salte" mientras carga.
  zonaLista: { minHeight: 200, gap: 12 },
  seccion: { fontSize: 17, fontWeight: '600', color: colores.texto, marginTop: 4 },
  sinProximos: { fontSize: 15, color: colores.textoSuave },
});
