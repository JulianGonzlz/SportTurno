import { useFocusEffect } from 'expo-router';
import { useCallback, useRef } from 'react';

// Vuelve a pedir los datos cada vez que el usuario REGRESA a la pantalla
// (por ejemplo al volver del login, o al cambiar de pestaña).
//
// Hace falta porque las pantallas no se destruyen al salir de ellas: quedan
// guardadas con lo último que mostraron, que puede haber quedado viejo.
//
// Uso:  useRecargarAlVolver(horarios.reintentar);
export function useRecargarAlVolver(recargar: () => void) {
  // La primera vez que se muestra la pantalla no se recarga: useCarga ya pidió los datos.
  const primeraVez = useRef(true);

  useFocusEffect(
    useCallback(() => {
      if (primeraVez.current) {
        primeraVez.current = false;
        return;
      }
      recargar();
    }, [recargar]),
  );
}
