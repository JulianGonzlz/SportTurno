// Único lugar donde se lee la configuración de la app.
// Expo reemplaza las variables que empiezan con EXPO_PUBLIC_ por su valor del
// archivo .env al armar la app; por eso hay que escribirlas completas, así.
const apiUrl = process.env.EXPO_PUBLIC_API_URL;

if (!apiUrl) {
  throw new Error('Falta EXPO_PUBLIC_API_URL en el archivo .env (mirá .env.example)');
}

export const config = {
  apiUrl,
};
