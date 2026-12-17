import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, Text } from 'react-native';

import { ErrorApi } from '@/api/cliente';
import { entrarConCodigo } from '@/api/partidos';
import { colores } from '@/colores';
import { Cargando, MensajeError } from '@/componentes/Estados';
import { BotonPrimario, Campo, ContenedorFormulario, ErrorFormulario } from '@/componentes/Formulario';
import { PedirSesion } from '@/componentes/PedirSesion';
import { useSesion } from '@/contexto/Sesion';

// Pantalla "Tengo un código": para entrar a un partido con el código que te
// pasó quien lo organiza. Sin sesión pide iniciar sesión; al terminar, el
// login vuelve acá.
//
// Por ahora el código se pega a mano. Abrir la app directamente desde un
// enlace de WhatsApp queda para más adelante (ver DECISIONES.md).
export default function PantallaCodigo() {
  const { usuario, restaurando, errorAlRestaurar, reintentarRestaurar } = useSesion();

  if (restaurando) return <Cargando />;
  if (errorAlRestaurar) return <MensajeError mensaje={errorAlRestaurar} onReintentar={reintentarRestaurar} />;
  if (!usuario) {
    return <PedirSesion titulo="Entrar con un código" texto="Para sumarte a un partido necesitás una cuenta." />;
  }
  return <Formulario />;
}

// Traduce la respuesta de la API a un mensaje para quien escribe el código.
function mensajeDeError(e: unknown): string {
  if (e instanceof ErrorApi) {
    if (e.estado === 404) {
      return 'El código no es válido. Revisá que esté bien escrito. Si quien organiza lo cambió, pedile el nuevo.';
    }
    // 409: el código era bueno, pero el partido está completo, cancelado o ya
    // empezó. 429: demasiados intentos. En los dos casos la API ya lo explica.
    return e.message;
  }
  return e instanceof Error ? e.message : 'Ocurrió un error inesperado.';
}

function Formulario() {
  const router = useRouter();
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  async function enviar() {
    // Al pegar un mensaje entero pueden colarse espacios: se sacan.
    const limpio = codigo.trim();
    if (!limpio) {
      setError('Escribí o pegá el código.');
      return;
    }

    setEnviando(true);
    setError(null);
    try {
      const partido = await entrarConCodigo(limpio);
      // replace y no push: así "atrás" no vuelve a esta pantalla.
      router.replace({ pathname: '/partido/[id]', params: { id: partido.id } });
    } catch (e) {
      setError(mensajeDeError(e));
      setEnviando(false);
    }
  }

  return (
    <ContenedorFormulario>
      <Text style={estilos.texto}>
        Pegá el código que te pasaron. Al entrar quedás anotado en el partido, si todavía hay lugar.
      </Text>
      <Campo
        titulo="Código"
        value={codigo}
        onChangeText={setCodigo}
        placeholder="Por ejemplo: a1b2c3d4e5"
        autoComplete="off"
        onSubmitEditing={enviar}
      />
      <ErrorFormulario mensaje={error} />
      <BotonPrimario texto="Entrar al partido" enviando={enviando} onPress={enviar} />
    </ContenedorFormulario>
  );
}

const estilos = StyleSheet.create({
  texto: { fontSize: 15, color: colores.textoSuave },
});
