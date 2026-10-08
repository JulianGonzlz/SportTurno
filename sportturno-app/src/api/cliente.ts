import { config } from '@/config';

// Único lugar de la app que hace fetch. Las pantallas no llaman a fetch
// directamente: usan las funciones de esta carpeta.

// Si el servidor no contesta en este tiempo, se corta el pedido. Sin esto,
// con la IP mal puesta la pantalla quedaría "cargando" más de un minuto.
const TIEMPO_MAXIMO_MS = 8000;

// Error que respondió la API (por ejemplo un 404). Guarda el código HTTP en
// "estado" para que quien llama pueda tratar distinto un caso puntual.
export class ErrorApi extends Error {
  estado: number;

  constructor(mensaje: string, estado: number) {
    super(mensaje);
    this.estado = estado;
  }
}

// --- Sesión ---
// El token de la sesión vive acá, en memoria, para que las pantallas no tengan
// que pasarlo en cada pedido. Lo carga y lo borra contexto/Sesion.tsx.
let token: string | null = null;
let alVencerSesion: (() => void) | null = null;

// null = sin sesión (invitado).
export function usarToken(nuevo: string | null) {
  token = nuevo;
}

// Registra qué hacer cuando la API rechaza el token (401) en un pedido protegido.
export function alVencerLaSesion(avisar: (() => void) | null) {
  alVencerSesion = avisar;
}

interface Opciones {
  // Sin "metodo" es un GET.
  metodo?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  // Datos que se envían como JSON (para los POST).
  cuerpo?: unknown;
  // true para las rutas que piden sesión: se manda el token (si hay) y un 401
  // cierra la sesión. Las rutas públicas no mandan el token.
  protegida?: boolean;
}

// Pide una ruta de la API (por ejemplo "/canchas") y devuelve el JSON.
// Si algo falla lanza un Error con un mensaje listo para mostrar al usuario.
export async function pedir<T>(ruta: string, opciones: Opciones = {}): Promise<T> {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), TIEMPO_MAXIMO_MS);

  const encabezados: Record<string, string> = {};
  if (opciones.cuerpo !== undefined) encabezados['Content-Type'] = 'application/json';
  const tokenEnviado = opciones.protegida ? token : null;
  if (tokenEnviado) encabezados.Authorization = `Bearer ${tokenEnviado}`;

  let respuesta: Response;
  try {
    respuesta = await fetch(`${config.apiUrl}${ruta}`, {
      method: opciones.metodo ?? 'GET',
      headers: encabezados,
      body: opciones.cuerpo !== undefined ? JSON.stringify(opciones.cuerpo) : undefined,
      signal: control.signal,
    });
  } catch {
    // fetch solo falla así cuando no llegó al servidor (sin red, IP incorrecta,
    // API apagada o tiempo agotado).
    throw new Error('No se pudo conectar con el servidor. Revisá tu conexión e intentá de nuevo.');
  } finally {
    clearTimeout(reloj);
  }

  const cuerpo = await respuesta.json().catch(() => null);

  if (!respuesta.ok) {
    // El token venció o dejó de servir: se cierra la sesión. Se compara con el
    // token actual para ignorar la respuesta tardía de una sesión anterior.
    if (respuesta.status === 401 && opciones.protegida && tokenEnviado === token) {
      alVencerSesion?.();
    }

    // La API siempre responde los errores como { "error": "mensaje" }.
    throw new ErrorApi(
      cuerpo?.error ?? `El servidor respondió con un error (${respuesta.status}).`,
      respuesta.status,
    );
  }
  return cuerpo as T;
}
