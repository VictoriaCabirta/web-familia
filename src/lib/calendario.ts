// Lógica del calendario: meses, estado de cada día y posición de los puntos en el camino.

const dosCifras = (n: number) => String(n).padStart(2, '0');

function partes(mes: string): [number, number] {
  const [a, m] = mes.split('-').map(Number);
  return [a, m];
}

/** Todas las fechas AAAA-MM-DD de un mes AAAA-MM. */
export function diasDelMes(mes: string): string[] {
  const [a, m] = partes(mes);
  const total = new Date(a, m, 0).getDate();
  return Array.from({ length: total }, (_, i) => `${mes}-${dosCifras(i + 1)}`);
}

export function sumarMeses(mes: string, n: number): string {
  const [a, m] = partes(mes);
  const fecha = new Date(a, m - 1 + n, 1);
  return `${fecha.getFullYear()}-${dosCifras(fecha.getMonth() + 1)}`;
}

/** Meses AAAA-MM entre dos dados, ambos incluidos. */
export function mesesEntre(desde: string, hasta: string): string[] {
  const meses: string[] = [];
  for (let mes = desde; mes <= hasta; mes = sumarMeses(mes, 1)) meses.push(mes);
  return meses;
}

/** «Diciembre 2026» */
export function nombreMes(mes: string): string {
  const [a, m] = partes(mes);
  const nombre = new Date(a, m - 1, 1).toLocaleDateString('es-ES', { month: 'long' });
  return `${nombre[0].toUpperCase()}${nombre.slice(1)} ${a}`;
}

export type EstadoPunto = 'hecho' | 'hoy' | 'pendiente' | 'futuro' | 'sin-reto';

export const TEXTO_ESTADO: Record<EstadoPunto, string> = {
  hecho: 'completado',
  hoy: 'reto de hoy, sin hacer',
  pendiente: 'pendiente',
  futuro: 'todavía cerrado',
  'sin-reto': 'sin reto',
};

export function estadoDia(fecha: string, hoy: string, hayReto: boolean, resuelto: boolean): EstadoPunto {
  if (!hayReto) return 'sin-reto';
  if (resuelto) return 'hecho';
  if (fecha === hoy) return 'hoy';
  return fecha < hoy ? 'pendiente' : 'futuro';
}

/**
 * Los meses alternan: diciembre de 2026 empieza arriba, enero abajo, febrero arriba…
 * Así el último día de un mes queda a la altura del primero del siguiente y el camino sigue recto.
 */
export function empiezaArriba(mes: string): boolean {
  const [a, m] = partes(mes);
  const distancia = a * 12 + m - (2026 * 12 + 12);
  return distancia % 2 === 0;
}

/** Distancia del centro de la primera y la última fila al borde. Igual en todos los meses. */
export function margenVertical(alto: number): number {
  return Math.round(Math.max(26, Math.min(56, alto * 0.07)));
}

export interface Punto {
  x: number;
  y: number;
}

export interface Disposicion {
  puntos: Punto[];
  /** Radio de los puntos. */
  radio: number;
  /** Atributo «d» de cada tramo del camino: tramos[i] une el día i con el i + 1 (desde 0). */
  tramos: string[];
  /** Días de cada fila, en el orden del camino. */
  filas: number[];
}

/**
 * Coloca n puntos en un rectángulo de ancho × alto, en filas que se recorren en zigzag
 * unidas por curvas en los extremos:
 * - Número impar de filas: el primer día queda a la izquierda y el último a la derecha.
 * - Los días se reparten a partes iguales (las filas se diferencian como mucho en uno), así que la
 *   última fila nunca se queda con unos pocos días sueltos. Las filas largas se intercalan entre
 *   las cortas. Cada fila ocupa todo el ancho.
 * - Se elige el número de filas que deja los puntos más grandes.
 */
export function disponer(ancho: number, alto: number, n: number, arriba = true): Disposicion {
  const my = margenVertical(alto);
  let mejor: { filas: number; sy: number; mx: number } | null = null;
  let mejorTamano = -Infinity;

  for (let filas = 3; Math.floor(n / filas) >= 2; filas += 2) {
    const largas = Math.ceil(n / filas);
    const cortas = Math.floor(n / filas);
    const sy = (alto - 2 * my) / (filas - 1);
    // La curva que une dos filas tiene radio sy/2 y sobresale ese tanto del extremo de la fila.
    const mx = sy / 2 + 4;
    const util = ancho - 2 * mx;
    if (util <= 0) continue;
    const sx = util / (largas - 1);
    const sxCortas = cortas > 1 ? util / (cortas - 1) : util;
    // Puntos grandes, sin filas mucho más separadas que las columnas (curvas enormes)
    // y sin mucha diferencia de separación entre filas largas y cortas.
    const tamano = Math.min(sx, sy) - Math.max(0, sy / sx - 1.6) * 20 - (sxCortas / sx - 1) * 25;
    if (tamano > mejorTamano) {
      mejorTamano = tamano;
      mejor = { filas, sy, mx };
    }
  }

  const { filas: numFilas, sy, mx } = mejor ?? { filas: 3, sy: (alto - 2 * my) / 2, mx: 4 };
  const filas = repartir(n, numFilas);

  const puntos: Punto[] = [];
  filas.forEach((cuantos, fila) => {
    const y = arriba ? my + fila * sy : alto - my - fila * sy;
    const paso = cuantos > 1 ? (ancho - 2 * mx) / (cuantos - 1) : 0;
    for (let k = 0; k < cuantos; k++) {
      const columna = fila % 2 === 0 ? k : cuantos - 1 - k;
      puntos.push({ x: redondear(mx + columna * paso), y: redondear(y) });
    }
  });

  // Un tramo por cada par de días seguidos, para poder darle a cada uno su propio color.
  const tramos: string[] = [];
  for (let i = 1; i < puntos.length; i++) {
    const previo = puntos[i - 1];
    const p = puntos[i];
    if (p.y === previo.y) {
      tramos.push(`M${previo.x} ${previo.y} L${p.x} ${p.y}`);
    } else {
      // Media vuelta hacia fuera: por la derecha en el borde derecho, por la izquierda en el izquierdo.
      const r = redondear(Math.abs(p.y - previo.y) / 2);
      const derecha = p.x > ancho / 2;
      const baja = p.y > previo.y;
      tramos.push(`M${previo.x} ${previo.y} A${r} ${r} 0 0 ${derecha === baja ? 1 : 0} ${p.x} ${p.y}`);
    }
  }

  const pasoMinimo = (ancho - 2 * mx) / (Math.max(...filas) - 1);
  const radio = redondear(Math.max(9, Math.min(30, my - 4, Math.min(pasoMinimo, sy) * 0.3)));
  return { puntos, radio, tramos, filas };
}

/**
 * Reparte n días en un número de filas que se diferencian como mucho en uno, intercalando las
 * largas entre las cortas lo más uniformemente posible: 4,3,4,3… o 6,6,7,6,6.
 */
export function repartir(n: number, numFilas: number): number[] {
  const base = Math.floor(n / numFilas);
  const largas = n % numFilas;
  const acumuladas = (i: number) => Math.floor((i * largas) / numFilas + 0.5);
  return Array.from({ length: numFilas }, (_, i) => base + acumuladas(i + 1) - acumuladas(i));
}

/**
 * Color con el que empieza el camino de cada mes, en OKLCH: [luminosidad, croma, tono].
 * El camino pasa poco a poco del color de su mes al del mes siguiente.
 */
export const COLORES_MESES: readonly (readonly [number, number, number])[] = [
  [0.7, 0.17, 25], // Enero: rojo coral
  [0.75, 0.16, 60], // Febrero: naranja claro
  [0.8, 0.15, 85], // Marzo: ámbar
  [0.85, 0.17, 135], // Abril: verde claro
  [0.5, 0.13, 150], // Mayo: verde oscuro
  [0.6, 0.1, 190], // Junio: azul verdoso
  [0.8, 0.12, 205], // Julio: turquesa
  [0.72, 0.14, 235], // Agosto: azul cielo
  [0.55, 0.19, 265], // Septiembre: azul
  [0.7, 0.19, 50], // Octubre: naranja
  [0.48, 0.08, 55], // Noviembre: marrón
  [0.72, 0.16, 355], // Diciembre: rosa
];

/**
 * Color del camino en un punto del mes: t va de 0 (inicio del mes, su color) a 1 (inicio del mes
 * siguiente, el color de ese mes). El tono gira por el camino más corto del círculo cromático.
 */
export function colorCamino(mes: string, t: number): string {
  const [, m] = partes(mes);
  const [l1, c1, h1] = COLORES_MESES[m - 1];
  const [l2, c2, h2] = COLORES_MESES[m % 12];
  const giro = ((h2 - h1 + 540) % 360) - 180;
  const l = l1 + (l2 - l1) * t;
  const c = c1 + (c2 - c1) * t;
  const h = (h1 + giro * t + 360) % 360;
  return `oklch(${redondear3(l)} ${redondear3(c)} ${redondear(h)})`;
}

function redondear3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function redondear(n: number): number {
  return Math.round(n * 10) / 10;
}
