// Único lugar donde se leen las variables de entorno.
// El resto del código importa "config" y no toca process.env directamente.

function leerPuerto(): number {
  const puerto = Number(process.env.PUERTO ?? 3000);
  if (!Number.isInteger(puerto) || puerto <= 0) {
    throw new Error(`PUERTO inválido en el .env: "${process.env.PUERTO}"`);
  }
  return puerto;
}

function leerObligatoria(nombre: string): string {
  const valor = process.env[nombre];
  if (!valor) {
    throw new Error(`Falta la variable ${nombre} en el .env (mirá .env.example)`);
  }
  return valor;
}

// Con el secreto se firman los tokens: quien lo conozca puede fabricar un token
// de cualquier usuario. Por eso se exige uno largo y la API no arranca sin él.
function leerSecretoJwt(): string {
  const secreto = leerObligatoria("JWT_SECRETO");
  if (secreto.length < 32) {
    throw new Error("JWT_SECRETO es muy corto: tiene que tener al menos 32 caracteres (mirá .env.example)");
  }
  return secreto;
}

export const config = {
  puerto: leerPuerto(),
  databaseUrl: leerObligatoria("DATABASE_URL"),
  jwtSecreto: leerSecretoJwt(),
  // Cuánto dura una sesión antes de tener que volver a iniciarla.
  jwtDuracion: "30d",
} as const;
