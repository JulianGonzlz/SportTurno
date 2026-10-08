import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

// Guarda el token de la sesión en el dispositivo, para que al cerrar y volver
// a abrir la app no haya que iniciar sesión otra vez.
//
// En el teléfono se usa SecureStore, que lo guarda cifrado (Keychain en iOS,
// Keystore en Android). SecureStore no existe en el navegador: ahí se usa
// localStorage, que no está cifrado pero alcanza para probar la versión web.

const CLAVE = 'sportturno.token';
const esWeb = Platform.OS === 'web';

export async function leerToken(): Promise<string | null> {
  if (esWeb) return localStorage.getItem(CLAVE);
  return SecureStore.getItemAsync(CLAVE);
}

export async function guardarToken(token: string): Promise<void> {
  if (esWeb) return localStorage.setItem(CLAVE, token);
  await SecureStore.setItemAsync(CLAVE, token);
}

export async function borrarToken(): Promise<void> {
  if (esWeb) return localStorage.removeItem(CLAVE);
  await SecureStore.deleteItemAsync(CLAVE);
}
