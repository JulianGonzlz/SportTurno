import { Stack } from 'expo-router';

import { FiltrosProvider } from '@/contexto/Filtros';
import { SesionProvider } from '@/contexto/Sesion';

// Navegación general de la app. Un "Stack" apila pantallas: al abrir una
// nueva aparece encima y con "atrás" se vuelve a la anterior.
//
// - "(tabs)" son las pestañas Listado, Mapa, Partidos, Reservas, Mi complejo (solo
//   dueños) y Cuenta (carpeta src/app/(tabs)).
// - "cancha/[id]" es el detalle: se abre por encima de las pestañas.
// - "login" y "registro" se abren desde cualquier pantalla que pida una
//   cuenta. Al terminar hacen "atrás": se vuelve a la pantalla que los abrió,
//   tal como estaba.
//
// SesionProvider envuelve todo para que cualquier pantalla sepa si hay un
// usuario con la sesión iniciada. FiltrosProvider, para que las pestañas
// compartan los filtros.
export default function LayoutRaiz() {
  return (
    <SesionProvider>
      <FiltrosProvider>
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="cancha/[id]" options={{ title: 'Cancha', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="login" options={{ title: 'Iniciar sesión', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="registro" options={{ title: 'Crear cuenta', headerBackTitle: 'Volver' }} />

          {/* Partidos (carpeta src/app/partido). */}
          <Stack.Screen name="partido/[id]" options={{ title: 'Partido', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="partido/nuevo" options={{ title: 'Crear partido', headerBackTitle: 'Volver' }} />
          <Stack.Screen
            name="partido/vincular"
            options={{ title: 'Vincular una reserva', headerBackTitle: 'Volver' }}
          />

          {/* Panel del dueño (carpeta src/app/panel). Cada pantalla se protege
              sola con SoloDueno. Los formularios ponen su propio título
              ("Nuevo..." o "Editar...") según el caso. */}
          <Stack.Screen name="panel/complejo/[id]" options={{ title: 'Complejo', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="panel/complejo/form" options={{ title: 'Complejo', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="panel/cancha/[id]" options={{ title: 'Cancha', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="panel/cancha/form" options={{ title: 'Cancha', headerBackTitle: 'Volver' }} />
          <Stack.Screen name="panel/horario" options={{ title: 'Horario', headerBackTitle: 'Volver' }} />
          <Stack.Screen
            name="panel/reservas"
            options={{ title: 'Reservas de mis canchas', headerBackTitle: 'Volver' }}
          />
        </Stack>
      </FiltrosProvider>
    </SesionProvider>
  );
}
