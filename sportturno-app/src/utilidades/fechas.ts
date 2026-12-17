// Fechas y horas de la app. Todo es hora de Argentina (ver DECISIONES.md).
//
// Regla: los horarios que manda la API ("2026-10-10T20:00:00") NUNCA se
// convierten a Date. Un Date los interpretaría con la zona del celular y
// podría correrlos. Para mostrarlos se recorta el texto.

// Argentina está siempre 3 horas detrás de UTC (no tiene horario de verano).
const DESFASE_ARGENTINA_MS = 3 * 60 * 60 * 1000;

// La posición es el número de día que usa la API: 0 = domingo.
export const DIAS_CORTOS = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const NOMBRES_DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];

export interface DiaSelector {
  // Lo que se manda a la API: "2026-10-10".
  fecha: string;
  // Lo que se muestra: "Hoy", "Mañana" o "Sáb".
  nombre: string;
  // Número del día en el mes: 10.
  numero: number;
}

// "2026-10-10T20:00:00" -> "20:00"
export function horaDeTurno(textoApi: string): string {
  return textoApi.slice(11, 16);
}

// "2026-10-10T20:00:00" -> "Sáb 10/10"
export function diaDeTurno(textoApi: string): string {
  const anio = Number(textoApi.slice(0, 4));
  const mes = Number(textoApi.slice(5, 7));
  const dia = Number(textoApi.slice(8, 10));
  // Date.UTC se usa solo para saber qué día de la semana es esa fecha. Al
  // armarla y leerla en UTC, la zona del celular no interviene.
  const diaSemana = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
  return `${DIAS_CORTOS[diaSemana]} ${dia}/${mes}`;
}

// "2026-10-10T20:00:00" -> "sábado 10/10" (para armar frases)
export function diaLargoDeTurno(textoApi: string): string {
  const anio = Number(textoApi.slice(0, 4));
  const mes = Number(textoApi.slice(5, 7));
  const dia = Number(textoApi.slice(8, 10));
  const diaSemana = new Date(Date.UTC(anio, mes - 1, dia)).getUTCDay();
  return `${NOMBRES_DIAS[diaSemana].toLowerCase()} ${dia}/${mes}`;
}

function dosCifras(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

// Arma los días del selector, empezando por HOY EN ARGENTINA.
//
// El truco: al instante actual se le restan 3 horas y después se leen sus
// partes con los métodos "UTC". Así se obtiene el día y la hora de Argentina
// sin depender de la zona que tenga configurada el celular. (Con getDate()
// a secas, un celular en otra zona podría dar el día anterior o el siguiente.)
export function proximosDias(cantidad: number): DiaSelector[] {
  const ahoraArgentina = new Date(Date.now() - DESFASE_ARGENTINA_MS);
  const anio = ahoraArgentina.getUTCFullYear();
  const mes = ahoraArgentina.getUTCMonth();
  const hoy = ahoraArgentina.getUTCDate();

  const dias: DiaSelector[] = [];
  for (let i = 0; i < cantidad; i++) {
    // Date.UTC acomoda solo los desbordes: el día 32 de octubre es el 1 de noviembre.
    const dia = new Date(Date.UTC(anio, mes, hoy + i));

    let nombre = DIAS_CORTOS[dia.getUTCDay()];
    if (i === 0) nombre = 'Hoy';
    if (i === 1) nombre = 'Mañana';

    dias.push({
      fecha: `${dia.getUTCFullYear()}-${dosCifras(dia.getUTCMonth() + 1)}-${dosCifras(dia.getUTCDate())}`,
      nombre,
      numero: dia.getUTCDate(),
    });
  }
  return dias;
}
