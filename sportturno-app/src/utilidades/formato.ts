import type { Deporte } from '@/api/canchas';

// Textos para mostrar datos de la API.

// 20000 -> "$ 20.000"
// Se arma a mano (un punto cada tres cifras) para no depender de que el
// celular tenga cargado el formato de números de Argentina.
export function formatearPrecio(precio: number): string {
  const entero = Math.round(precio).toString();
  return `$ ${entero.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}`;
}

export function nombreDeporte(deporte: Deporte): string {
  return deporte === 'futbol' ? 'Fútbol' : 'Pádel';
}
