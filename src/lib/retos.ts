import type { Reto } from './tipos.ts';

// Cada reto se carga por separado, solo cuando se pide su día.
const modulos = import.meta.glob<Reto>('/retos/*.json', { import: 'default' });

const cargadores = new Map<string, () => Promise<Reto>>();
for (const [ruta, cargar] of Object.entries(modulos)) {
  const fecha = ruta.slice(ruta.lastIndexOf('/') + 1, -'.json'.length);
  cargadores.set(fecha, cargar);
}

/** Fechas con reto hasta hoy incluido, en orden. */
export function fechasConReto(hoy: string): string[] {
  return [...cargadores.keys()].filter((f) => f <= hoy).sort();
}

export async function cargarReto(fecha: string): Promise<Reto | null> {
  const cargar = cargadores.get(fecha);
  return cargar ? cargar() : null;
}
