// Límite de intentos fallidos, para frenar a quien prueba valores al azar
// (por ejemplo códigos de invitación).
//
// Es un contador EN MEMORIA: vive mientras la API está encendida y se pierde
// al reiniciarla. Alcanza para una sola API; si algún día hay varias copias
// corriendo a la vez, cada una contaría por separado y habría que guardar los
// contadores en un lugar compartido (la base o Redis).

interface Cuenta {
  fallos: number;
  // Momento (en milisegundos) en que la cuenta vuelve a cero.
  vence: number;
}

// Crea un límite: "maximo" fallos por cada "ventanaMs" milisegundos.
// La "clave" identifica a quién se cuenta: un usuario ("u:12") o una IP.
export function crearLimiteDeIntentos(maximo: number, ventanaMs: number) {
  const cuentas = new Map<string, Cuenta>();

  // Devuelve la cuenta vigente de la clave, o undefined si no tiene o ya venció.
  function vigente(clave: string): Cuenta | undefined {
    const cuenta = cuentas.get(clave);
    if (cuenta && cuenta.vence <= Date.now()) {
      cuentas.delete(clave);
      return undefined;
    }
    return cuenta;
  }

  return {
    // true si ya llegó al máximo: no hay que dejarlo seguir probando.
    bloqueado(clave: string): boolean {
      return (vigente(clave)?.fallos ?? 0) >= maximo;
    },

    registrarFallo(clave: string): void {
      const cuenta = vigente(clave);
      if (cuenta) {
        cuenta.fallos++;
        return;
      }
      // Para que el mapa no crezca sin fin, cada tanto se sacan las vencidas.
      if (cuentas.size > 10000) {
        for (const otra of cuentas.keys()) vigente(otra);
      }
      cuentas.set(clave, { fallos: 1, vence: Date.now() + ventanaMs });
    },
  };
}
