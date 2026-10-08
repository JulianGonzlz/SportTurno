import { useCallback } from 'react';

import { listarCanchas } from '@/api/canchas';
import { useFiltros } from '@/contexto/Filtros';

import { useCarga } from './useCarga';
import { useRecargarAlVolver } from './useRecargarAlVolver';

// Trae las canchas que cumplen los filtros elegidos. Lo usan el Listado y el
// Mapa, así las dos pestañas piden exactamente lo mismo.
export function useCanchasFiltradas() {
  const { deporte, jugadores } = useFiltros();

  // useCallback devuelve la misma función mientras no cambien los filtros.
  // useCarga vuelve a pedir cada vez que recibe una función nueva, así que
  // esto es lo que hace que se pida de nuevo solo al cambiar un filtro.
  const cargar = useCallback(() => listarCanchas({ deporte, jugadores }), [deporte, jugadores]);

  const carga = useCarga(cargar);

  // Al volver al Listado o al Mapa se piden las canchas de nuevo: así lo que
  // un dueño acaba de cargar o desactivar se ve sin cerrar la app.
  useRecargarAlVolver(carga.reintentar);

  return carga;
}
