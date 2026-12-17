import { Tabs } from 'expo-router/js-tabs';
import { SymbolView } from 'expo-symbols';

import { colores } from '@/colores';
import { useInvitaciones } from '@/contexto/Invitaciones';
import { useSesion } from '@/contexto/Sesion';

// Pestañas de abajo. Los paréntesis de la carpeta "(tabs)" hacen que no
// aparezca en la dirección: "index" es la pantalla inicial de la app.
export default function LayoutPestanas() {
  const { usuario } = useSesion();
  const esDueno = usuario?.rol === 'dueno';
  const { total: invitaciones } = useInvitaciones();

  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colores.primario }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Listado',
          headerTitle: 'Canchas',
          tabBarIcon: ({ color, size }) => (
            <SymbolView name={{ ios: 'list.bullet', android: 'list', web: 'list' }} tintColor={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="mapa"
        options={{
          title: 'Mapa',
          tabBarIcon: ({ color, size }) => (
            <SymbolView name={{ ios: 'map', android: 'map', web: 'map' }} tintColor={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="partidos"
        options={{
          title: 'Partidos',
          // Un número sobre el ícono cuando hay invitaciones sin responder
          // (a partidos y a equipos).
          tabBarBadge: invitaciones > 0 ? invitaciones : undefined,
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: 'sportscourt', android: 'sports_soccer', web: 'sports_soccer' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="reservas"
        options={{
          title: 'Reservas',
          headerTitle: 'Mis reservas',
          tabBarIcon: ({ color, size }) => (
            <SymbolView name={{ ios: 'calendar', android: 'event', web: 'event' }} tintColor={color} size={size} />
          ),
        }}
      />
      <Tabs.Screen
        name="dueno"
        options={{
          title: 'Mi complejo',
          // Solo las cuentas de dueño ven esta pestaña. "href: null" la saca
          // de la barra; la pantalla igual se protege sola (ver SoloDueno).
          href: esDueno ? undefined : null,
          tabBarIcon: ({ color, size }) => (
            <SymbolView
              name={{ ios: 'building.2', android: 'storefront', web: 'storefront' }}
              tintColor={color}
              size={size}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="cuenta"
        options={{
          title: 'Cuenta',
          tabBarIcon: ({ color, size }) => (
            <SymbolView name={{ ios: 'person', android: 'person', web: 'person' }} tintColor={color} size={size} />
          ),
        }}
      />
    </Tabs>
  );
}
