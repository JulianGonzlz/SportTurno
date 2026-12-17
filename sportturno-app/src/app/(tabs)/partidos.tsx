import { useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { Deporte } from '@/api/canchas';
import {
  aceptarInvitacionAEquipo,
  listarMisEquipos,
  rechazarInvitacionAEquipo,
  type Equipo,
} from '@/api/equipos';
import {
  aceptarInvitacion,
  listarMisPartidos,
  listarPartidos,
  rechazarInvitacion,
  type Modo,
  type Partido,
} from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError, MensajeVacio } from '@/componentes/Estados';
import { BotonPrimario, BotonSecundario, Opciones } from '@/componentes/Formulario';
import { Fila } from '@/componentes/Panel';
import { PedirSesion } from '@/componentes/PedirSesion';
import { TarjetaPartido } from '@/componentes/TarjetaPartido';
import { useInvitaciones } from '@/contexto/Invitaciones';
import { useSesion } from '@/contexto/Sesion';
import { useCarga } from '@/hooks/useCarga';
import { useRecargarAlVolver } from '@/hooks/useRecargarAlVolver';
import { nombreDeporte } from '@/utilidades/formato';

type Vista = 'abiertos' | 'mios' | 'equipos' | 'invitaciones';

const MODOS: { texto: string; valor: Modo }[] = [
  { texto: 'Jugadores sueltos', valor: 'jugadores_sueltos' },
  { texto: 'Buscan rival', valor: 'equipo_vs_equipo' },
];

const DEPORTES: { texto: string; valor: Deporte | null }[] = [
  { texto: 'Todos', valor: null },
  { texto: 'Fútbol', valor: 'futbol' },
  { texto: 'Pádel', valor: 'padel' },
];

// Pestaña "Partidos". Tiene cuatro vistas:
// - "Abiertos": partidos públicos a los que sumarse. Se ve sin cuenta.
// - "Mis partidos": los que creé, en los que estoy anotado o juega mi equipo.
// - "Equipos": mis equipos.
// - "Invitaciones": las que me hicieron (a partidos y a equipos) y no respondí.
export default function PantallaPartidos() {
  const [vista, setVista] = useState<Vista>('abiertos');
  const { total } = useInvitaciones();
  // "Invitaciones (2)" cuando hay sin responder.
  const tituloInvitaciones = total > 0 ? `Invitaciones (${total})` : 'Invitaciones';

  return (
    <View style={estilos.pantalla}>
      {/* Son cuatro botones: la fila se puede deslizar hacia el costado. */}
      <View style={estilos.barra}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={estilos.selector}>
          <BotonVista texto="Abiertos" activa={vista === 'abiertos'} onPress={() => setVista('abiertos')} />
          <BotonVista texto="Mis partidos" activa={vista === 'mios'} onPress={() => setVista('mios')} />
          <BotonVista texto="Equipos" activa={vista === 'equipos'} onPress={() => setVista('equipos')} />
          <BotonVista
            texto={tituloInvitaciones}
            activa={vista === 'invitaciones'}
            onPress={() => setVista('invitaciones')}
          />
        </ScrollView>
      </View>

      {vista === 'abiertos' && <Abiertos />}
      {vista === 'mios' && (
        <ConSesion titulo="Tus partidos" texto="Iniciá sesión para ver los partidos que creaste o en los que te anotaste.">
          <ListaMios />
        </ConSesion>
      )}
      {vista === 'equipos' && (
        <ConSesion titulo="Tus equipos" texto="Iniciá sesión para armar un equipo o ver los tuyos.">
          <ListaEquipos />
        </ConSesion>
      )}
      {vista === 'invitaciones' && (
        <ConSesion titulo="Tus invitaciones" texto="Iniciá sesión para ver si te invitaron a un partido o a un equipo.">
          <ListaInvitaciones />
        </ConSesion>
      )}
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

// Muestra su contenido solo si hay sesión; si no, ofrece iniciar sesión.
// El contenido va en un componente aparte, así el pedido a la API se hace
// recién cuando hay sesión.
function ConSesion({ titulo, texto, children }: { titulo: string; texto: string; children: ReactNode }) {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;
  if (!usuario) return <PedirSesion titulo={titulo} texto={texto} />;
  return <>{children}</>;
}

// --- Abiertos ---

function Abiertos() {
  const router = useRouter();
  const [modo, setModo] = useState<Modo>('jugadores_sueltos');
  const [deporte, setDeporte] = useState<Deporte | null>(null);

  // Se vuelve a pedir cada vez que cambia un filtro.
  const cargar = useCallback(() => listarPartidos(deporte, modo), [deporte, modo]);
  const { datos: partidos, cargando, error, reintentar } = useCarga(cargar);
  // Y al volver a la pestaña: los lugares libres cambian seguido.
  useRecargarAlVolver(reintentar);

  const buscanRival = modo === 'equipo_vs_equipo';

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <Opciones titulo="Tipo de partido" opciones={MODOS} valor={modo} onCambiar={setModo} />
      <Opciones titulo="Deporte" opciones={DEPORTES} valor={deporte} onCambiar={setDeporte} />

      {buscanRival ? (
        <Text style={estilos.nota}>
          Son equipos que buscan contra quién jugar. Para publicar el tuyo, o para desafiar a uno, entrá a “Equipos”.
        </Text>
      ) : (
        <>
          {/* Sin sesión, el formulario mismo pide iniciar sesión y después sigue. */}
          <BotonPrimario texto="Crear partido" onPress={() => router.push('/partido/nuevo')} />
          {/* Para entrar a un partido con el código que te pasaron (por ejemplo por WhatsApp). */}
          <BotonSecundario texto="Tengo un código" onPress={() => router.push('/partido/codigo')} />
        </>
      )}

      <View style={estilos.zonaLista}>
        {cargando && <Cargando />}
        {error && <MensajeError mensaje={error} onReintentar={reintentar} />}

        {partidos && partidos.length === 0 && (
          <MensajeVacio
            texto={
              buscanRival
                ? 'Ningún equipo está buscando rival por ahora.'
                : 'No hay partidos abiertos por ahora. ¿Armás uno? Tocá “Crear partido”.'
            }
          />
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

// --- Mis partidos ---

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
      {proximos.length === 0 && <Text style={estilos.nota}>No tenés partidos próximos.</Text>}
      {proximos.map(tarjeta)}

      {pasados.length > 0 && <Text style={estilos.seccion}>Pasados</Text>}
      {pasados.map(tarjeta)}

      {cancelados.length > 0 && (
        <>
          <Text style={estilos.seccion}>Cancelados</Text>
          <Text style={estilos.nota}>Estos partidos no se juegan: quien los organizaba los canceló.</Text>
        </>
      )}
      {cancelados.map(tarjeta)}
    </ScrollView>
  );
}

// "Lo creaste vos · Privado", "Estás anotado · Completo", "Juega tu equipo"...
function etiquetaDe(partido: Partido): string {
  if (partido.estado === 'cancelado') {
    return partido.yo?.esCreador ? 'Lo cancelaste vos' : `Lo canceló ${partido.creador.nombre}`;
  }

  // Entre equipos: aparece si juega uno de mis equipos, me haya anotado o no.
  if (partido.modo === 'equipo_vs_equipo') {
    if (partido.yo?.anotado) return 'Estás anotado con tu equipo';
    return partido.empezado ? 'Jugó tu equipo' : 'Juega tu equipo: todavía no te anotaste';
  }

  const partes = [partido.yo?.esCreador ? 'Lo creaste vos' : 'Estás anotado'];
  if (partido.visibilidad === 'privado') partes.push('Privado');
  if (partido.empezado) partes.push('Ya pasó');
  else if (partido.estado === 'completo') partes.push('Completo');
  else partes.push('Abierto');
  return partes.join(' · ');
}

// --- Equipos ---

function ListaEquipos() {
  const router = useRouter();
  const { datos: equipos, cargando, error, reintentar } = useCarga(listarMisEquipos);
  // Al volver de crear un equipo, tiene que aparecer en la lista.
  useRecargarAlVolver(reintentar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={reintentar} />;
  if (!equipos) return null;

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      <BotonPrimario texto="Crear equipo" onPress={() => router.push('/equipo/nuevo')} />

      {equipos.length === 0 && (
        <Text style={estilos.aviso}>
          Todavía no sos parte de ningún equipo. Creá uno e invitá a tus compañeros: con un equipo podés publicar que
          buscás rival, o desafiar a otro equipo que esté buscando.
        </Text>
      )}

      {equipos.map((equipo) => (
        <Fila
          key={equipo.id}
          titulo={equipo.nombre}
          detalle={`${nombreDeporte(equipo.deporte)} · ${textoJugadores(equipo.cantidadMiembros)}`}
          etiqueta={equipo.yo.esCapitan ? 'Capitán' : undefined}
          onPress={() => router.push({ pathname: '/equipo/[id]', params: { id: equipo.id } })}
        />
      ))}
    </ScrollView>
  );
}

function textoJugadores(cantidad: number): string {
  return cantidad === 1 ? '1 jugador' : `${cantidad} jugadores`;
}

// --- Invitaciones (a partidos y a equipos) ---

// Qué se está respondiendo (o null): mientras tanto ningún botón responde.
type Respuesta = { tipo: 'partido' | 'equipo'; id: number; accion: 'aceptar' | 'rechazar' } | null;

function ListaInvitaciones() {
  const router = useRouter();
  // Las listas viven en el contexto: son las mismas que cuentan el número de la pestaña.
  const { pendientes, deEquipos, total, cargando, error, recargar } = useInvitaciones();
  const [respondiendo, setRespondiendo] = useState<Respuesta>(null);

  useRecargarAlVolver(recargar);

  if (cargando) return <Cargando />;
  if (error) return <MensajeError mensaje={error} onReintentar={recargar} />;

  if (total === 0) {
    return (
      <MensajeVacio texto="No tenés invitaciones pendientes. Cuando alguien te invite a un partido o a un equipo va a aparecer acá. Todavía no hay avisos, así que conviene mirar cada tanto." />
    );
  }

  // Hace el pedido, muestra el error si falla y siempre vuelve a pedir las listas.
  async function responder(respuesta: Exclude<Respuesta, null>, pedido: () => Promise<unknown>) {
    setRespondiendo(respuesta);
    try {
      await pedido();
    } catch (e) {
      // Por ejemplo: el partido se completó antes de que aceptara.
      Alert.alert(
        respuesta.accion === 'aceptar' ? 'No se pudo aceptar' : 'No se pudo rechazar',
        e instanceof Error ? e.message : 'Ocurrió un error inesperado.',
      );
    } finally {
      setRespondiendo(null);
      recargar();
    }
  }

  function confirmarRechazo(quien: string, alRechazar: () => void) {
    Alert.alert('¿Rechazar la invitación?', `Le decís a ${quien} que no.`, [
      { text: 'No', style: 'cancel' },
      { text: 'Sí, rechazar', style: 'destructive', onPress: alRechazar },
    ]);
  }

  const ocupado = respondiendo !== null;
  const esEsta = (tipo: 'partido' | 'equipo', id: number, accion: 'aceptar' | 'rechazar') =>
    respondiendo?.tipo === tipo && respondiendo.id === id && respondiendo.accion === accion;

  return (
    <ScrollView contentContainerStyle={estilos.contenido}>
      {deEquipos.length > 0 && <Text style={estilos.seccion}>A equipos</Text>}
      {deEquipos.map((equipo: Equipo) => (
        <View key={equipo.id} style={estilos.invitacion}>
          <Fila
            titulo={equipo.nombre}
            detalle={`${nombreDeporte(equipo.deporte)} · ${textoJugadores(equipo.cantidadMiembros)} · Te invitó ${equipo.capitan.nombre}`}
            onPress={() => router.push({ pathname: '/equipo/[id]', params: { id: equipo.id } })}
          />
          <BotonPrimario
            texto="Aceptar"
            enviando={esEsta('equipo', equipo.id, 'aceptar')}
            onPress={() => {
              if (!ocupado) {
                responder({ tipo: 'equipo', id: equipo.id, accion: 'aceptar' }, () => aceptarInvitacionAEquipo(equipo.id));
              }
            }}
          />
          <BotonSecundario
            texto="Rechazar"
            peligro
            enviando={esEsta('equipo', equipo.id, 'rechazar')}
            apagado={ocupado}
            onPress={() =>
              confirmarRechazo(equipo.capitan.nombre, () =>
                responder({ tipo: 'equipo', id: equipo.id, accion: 'rechazar' }, () => rechazarInvitacionAEquipo(equipo.id)),
              )
            }
          />
        </View>
      ))}

      {pendientes.length > 0 && <Text style={estilos.seccion}>A partidos</Text>}
      {pendientes.map((partido) => {
        const completo = partido.lugaresLibres === 0;
        return (
          <View key={partido.id} style={estilos.invitacion}>
            <TarjetaPartido
              partido={partido}
              etiqueta={`Te invitó ${partido.creador.nombre}`}
              onPress={() => router.push({ pathname: '/partido/[id]', params: { id: partido.id } })}
            />
            {completo ? (
              <Text style={estilos.nota}>El partido se completó: ya no queda lugar para aceptar.</Text>
            ) : (
              <BotonPrimario
                texto="Aceptar"
                enviando={esEsta('partido', partido.id, 'aceptar')}
                onPress={() => {
                  if (!ocupado) {
                    responder({ tipo: 'partido', id: partido.id, accion: 'aceptar' }, () => aceptarInvitacion(partido.id));
                  }
                }}
              />
            )}
            <BotonSecundario
              texto="Rechazar"
              peligro
              enviando={esEsta('partido', partido.id, 'rechazar')}
              apagado={ocupado}
              onPress={() =>
                confirmarRechazo(partido.creador.nombre, () =>
                  responder({ tipo: 'partido', id: partido.id, accion: 'rechazar' }, () => rechazarInvitacion(partido.id)),
                )
              }
            />
          </View>
        );
      })}
    </ScrollView>
  );
}

const estilos = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  barra: { backgroundColor: colores.tarjeta, borderBottomWidth: 1, borderBottomColor: colores.borde },
  selector: { gap: 8, padding: 12 },
  vista: {
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colores.borde,
    backgroundColor: colores.tarjeta,
  },
  vistaActiva: { backgroundColor: colores.primario, borderColor: colores.primario },
  textoVista: { fontSize: 14, color: colores.texto },
  textoVistaActiva: { color: colores.sobrePrimario, fontWeight: '600' },

  contenido: { padding: 16, gap: 12 },
  // Altura mínima para que la pantalla no "salte" mientras carga.
  zonaLista: { minHeight: 200, gap: 12 },
  seccion: { fontSize: 17, fontWeight: '600', color: colores.texto, marginTop: 4 },
  nota: { fontSize: 15, color: colores.textoSuave },
  aviso: {
    fontSize: 15,
    color: colores.textoSuave,
    backgroundColor: colores.tarjeta,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colores.borde,
    padding: 14,
  },
  // Cada invitación: la tarjeta y, debajo, sus dos botones.
  invitacion: { gap: 8, marginBottom: 8 },
});
