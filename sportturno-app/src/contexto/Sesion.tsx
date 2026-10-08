import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

import * as apiAuth from '@/api/auth';
import type { DatosRegistro, SesionIniciada, Usuario } from '@/api/auth';
import { alVencerLaSesion, ErrorApi, usarToken } from '@/api/cliente';
import { borrarToken, guardarToken, leerToken } from '@/utilidades/almacenToken';

// Sesión del usuario, compartida por toda la app.
//
// - "usuario" es null si no hay nadie con la sesión iniciada (invitado). Las
//   pantallas públicas (listado, mapa, detalle) funcionan igual sin sesión.
// - El token se guarda en el dispositivo. Al abrir la app se lee y se le
//   pregunta a la API de quién es (GET /yo): así se recupera la sesión.
// - Las pantallas no manejan el token: se lo pasa este archivo a cliente.ts,
//   que lo manda en los pedidos protegidos.

interface Sesion {
  usuario: Usuario | null;
  // true mientras se recupera la sesión guardada, al abrir la app.
  restaurando: boolean;
  // Mensaje si no se pudo recuperar por un problema de conexión (o null).
  errorAlRestaurar: string | null;
  reintentarRestaurar: () => void;
  // Las dos lanzan un Error con un mensaje para mostrar si la API rechaza los datos.
  iniciarSesion: (email: string, contrasena: string) => Promise<void>;
  registrarse: (datos: DatosRegistro) => Promise<void>;
  cerrarSesion: () => Promise<void>;
}

const ContextoSesion = createContext<Sesion | null>(null);

interface Estado {
  restaurando: boolean;
  usuario: Usuario | null;
  errorAlRestaurar: string | null;
}

const SIN_SESION: Estado = { restaurando: false, usuario: null, errorAlRestaurar: null };

// Envuelve a toda la app (ver src/app/_layout.tsx).
export function SesionProvider({ children }: { children: ReactNode }) {
  const [estado, setEstado] = useState<Estado>({ ...SIN_SESION, restaurando: true });
  // Solo sirve para repetir la recuperación: al sumarle 1, el efecto corre de nuevo.
  const [intento, setIntento] = useState(0);

  // Si la API rechaza el token en cualquier pedido protegido (401), cliente.ts
  // avisa acá: se borra el token y la app sigue como invitado.
  useEffect(() => {
    alVencerLaSesion(() => {
      usarToken(null);
      borrarToken().catch(() => {});
      setEstado(SIN_SESION);
    });
    return () => alVencerLaSesion(null);
  }, []);

  useEffect(() => {
    let vigente = true;

    async function restaurar(): Promise<Estado> {
      const token = await leerToken();
      if (!token) return SIN_SESION;

      usarToken(token);
      try {
        const usuario = await apiAuth.obtenerYo();
        return { restaurando: false, usuario, errorAlRestaurar: null };
      } catch (e) {
        // 401: el token venció o la cuenta ya no existe. El aviso de arriba ya lo borró.
        if (e instanceof ErrorApi && e.estado === 401) return SIN_SESION;

        // Sin conexión u otro problema pasajero: el token se conserva en el
        // teléfono para poder reintentar, sin obligar a iniciar sesión de nuevo.
        usarToken(null);
        const mensaje = e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
        return { ...SIN_SESION, errorAlRestaurar: mensaje };
      }
    }

    restaurar()
      .catch(() => SIN_SESION)
      .then((nuevo) => {
        // Si mientras tanto el usuario inició sesión a mano, eso tiene prioridad.
        if (vigente) setEstado((actual) => (actual.usuario ? actual : nuevo));
      });

    return () => {
      vigente = false;
    };
  }, [intento]);

  async function abrir(sesion: SesionIniciada) {
    await guardarToken(sesion.token);
    usarToken(sesion.token);
    setEstado({ restaurando: false, usuario: sesion.usuario, errorAlRestaurar: null });
  }

  const valor: Sesion = {
    usuario: estado.usuario,
    restaurando: estado.restaurando,
    errorAlRestaurar: estado.errorAlRestaurar,
    reintentarRestaurar: () => {
      setEstado((actual) => ({ ...actual, restaurando: true, errorAlRestaurar: null }));
      setIntento((n) => n + 1);
    },
    iniciarSesion: async (email, contrasena) => abrir(await apiAuth.iniciarSesion(email, contrasena)),
    registrarse: async (datos) => abrir(await apiAuth.registrar(datos)),
    cerrarSesion: async () => {
      // Cerrar sesión es olvidar el token: la API no guarda sesiones.
      usarToken(null);
      await borrarToken();
      setEstado(SIN_SESION);
    },
  };

  return <ContextoSesion.Provider value={valor}>{children}</ContextoSesion.Provider>;
}

// Uso:  const { usuario, iniciarSesion, registrarse, cerrarSesion } = useSesion();
export function useSesion(): Sesion {
  const sesion = useContext(ContextoSesion);
  if (!sesion) {
    throw new Error('useSesion solo se puede usar dentro de <SesionProvider>');
  }
  return sesion;
}
