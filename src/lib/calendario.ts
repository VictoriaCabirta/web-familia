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

export interface Punto {
  x: number;
  y: number;
}

export interface Disposicion {
  puntos: Punto[];
  /** Radio de los puntos. */
  radio: number;
  /** Atributo «d» del camino SVG que une los puntos. */
  camino: string;
  columnas: number;
}

/**
 * Coloca n puntos en un rectángulo de ancho × alto, en filas que se recorren en zigzag
 * (izquierda a derecha, luego derecha a izquierda…) unidas por curvas en los extremos.
 * Elige el número de columnas que deja los puntos más grandes.
 */
export function disponer(ancho: number, alto: number, n: number): Disposicion {
  let mejor: { columnas: number; sx: number; sy: number; mx: number } | null = null;
  let mejorTamano = -Infinity;

  for (let columnas = 3; columnas <= 10; columnas++) {
    const filas = Math.ceil(n / columnas);
    const sy = alto / filas;
    // La curva que une dos filas tiene radio sy/2 y sobresale ese tanto del último punto.
    const mx = sy / 2 + 4;
    const sx = (ancho - 2 * mx) / (columnas - 1);
    if (sx <= 0) continue;
    // Puntos grandes, pero sin filas mucho más separadas que las columnas (curvas enormes).
    const tamano = Math.min(sx, sy) - Math.max(0, sy / sx - 1.6) * 20;
    if (tamano > mejorTamano) {
      mejorTamano = tamano;
      mejor = { columnas, sx, sy, mx };
    }
  }

  const { columnas, sx, sy, mx } = mejor ?? { columnas: 3, sx: ancho / 3, sy: alto / Math.ceil(n / 3), mx: 0 };
  const puntos: Punto[] = [];
  for (let i = 0; i < n; i++) {
    const fila = Math.floor(i / columnas);
    const posicion = i % columnas;
    const columna = fila % 2 === 0 ? posicion : columnas - 1 - posicion;
    puntos.push({ x: redondear(mx + columna * sx), y: redondear((fila + 0.5) * sy) });
  }

  let camino = '';
  puntos.forEach((p, i) => {
    if (i === 0) {
      camino = `M${p.x} ${p.y}`;
      return;
    }
    const previo = puntos[i - 1];
    if (p.y === previo.y) {
      camino += ` L${p.x} ${p.y}`;
    } else {
      // Media vuelta hacia fuera: por la derecha en el borde derecho, por la izquierda en el izquierdo.
      const r = redondear((p.y - previo.y) / 2);
      camino += ` A${r} ${r} 0 0 ${p.x > ancho / 2 ? 1 : 0} ${p.x} ${p.y}`;
    }
  });

  const radio = redondear(Math.max(9, Math.min(30, Math.min(sx, sy) * 0.3)));
  return { puntos, radio, camino, columnas };
}

function redondear(n: number): number {
  return Math.round(n * 10) / 10;
}
