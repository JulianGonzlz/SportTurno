import { createContext, useContext, useState, type ReactNode } from 'react';

import type { Deporte } from '@/api/canchas';

// Filtros de búsqueda de canchas, compartidos por el Listado y el Mapa.
//
// Un "contexto" es un dato que React pone a disposición de todas las pantallas
// que están dentro de su Provider, sin tener que pasarlo de una a otra. Como
// las dos pestañas leen los mismos filtros, lo que se elige en una se ve en la otra.
//
// null significa "sin filtrar" (todos los deportes / cualquier cantidad).

interface Filtros {
  deporte: Deporte | null;
  // Cantidad TOTAL de jugadores (fútbol 5 = 10, pádel = 4).
  jugadores: number | null;
  setDeporte: (deporte: Deporte | null) => void;
  setJugadores: (jugadores: number | null) => void;
}

const ContextoFiltros = createContext<Filtros | null>(null);

// Envuelve a toda la app (ver src/app/_layout.tsx).
export function FiltrosProvider({ children }: { children: ReactNode }) {
  const [deporte, setDeporte] = useState<Deporte | null>(null);
  const [jugadores, setJugadores] = useState<number | null>(null);

  return (
    <ContextoFiltros.Provider value={{ deporte, jugadores, setDeporte, setJugadores }}>
      {children}
    </ContextoFiltros.Provider>
  );
}

// Uso:  const { deporte, jugadores, setDeporte, setJugadores } = useFiltros();
export function useFiltros(): Filtros {
  const filtros = useContext(ContextoFiltros);
  if (!filtros) {
    throw new Error('useFiltros solo se puede usar dentro de <FiltrosProvider>');
  }
  return filtros;
}
