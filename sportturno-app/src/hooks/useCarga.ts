import { useCallback, useEffect, useState } from 'react';

// Hook para pedir datos a la API. Resuelve lo que toda pantalla necesita:
// saber si está cargando, si hubo un error, los datos, y poder reintentar.
//
// Uso:  const { datos, cargando, error, reintentar } = useCarga(obtenerSalud);
//
// "cargar" es la función que trae los datos. Cada vez que cambia (por ejemplo
// porque cambió un filtro) se vuelve a pedir.
//
// Nota: en React los hooks tienen que llamarse "use...". No es solo costumbre:
// las herramientas de React los reconocen por ese nombre.

interface Resultado<T> {
  // A qué pedido corresponde este resultado.
  cargar: () => Promise<T>;
  intento: number;
  datos: T | null;
  error: string | null;
}

export function useCarga<T>(cargar: () => Promise<T>) {
  // "intento" solo sirve para repetir el pedido: al sumarle 1, el efecto corre de nuevo.
  const [intento, setIntento] = useState(0);
  const [resultado, setResultado] = useState<Resultado<T> | null>(null);

  // useCallback hace que "reintentar" sea siempre la misma función, para que
  // se pueda usar dentro de otros efectos sin dispararlos de más.
  const reintentar = useCallback(() => setIntento((n) => n + 1), []);

  useEffect(() => {
    // Si la pantalla se cierra o llega un pedido más nuevo antes de que este
    // termine, "vigente" pasa a false y su respuesta se descarta.
    let vigente = true;

    cargar()
      .then((datos) => {
        if (vigente) setResultado({ cargar, intento, datos, error: null });
      })
      .catch((e: unknown) => {
        const error = e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
        if (vigente) setResultado({ cargar, intento, datos: null, error });
      });

    return () => {
      vigente = false;
    };
  }, [cargar, intento]);

  // El resultado guardado es el del pedido actual.
  const alDia = resultado !== null && resultado.cargar === cargar && resultado.intento === intento;

  // Se está REPITIENDO el mismo pedido (por "reintentar") y la vez anterior
  // había salido bien. En ese caso se siguen mostrando los datos anteriores
  // hasta que lleguen los nuevos, en vez de tapar la pantalla con "cargando":
  // así una lista que se actualiza al volver a ella no parpadea.
  const repitiendo = resultado !== null && resultado.cargar === cargar && resultado.error === null;

  const hayDatos = resultado !== null && (alDia || repitiendo);

  return {
    cargando: !hayDatos,
    datos: hayDatos ? resultado.datos : null,
    error: alDia ? resultado.error : null,
    reintentar,
  };
}
