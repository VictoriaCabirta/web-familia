export const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Fecha local del dispositivo en formato AAAA-MM-DD. */
export function hoyLocal(ahora: Date = new Date()): string {
  const a = ahora.getFullYear();
  const m = String(ahora.getMonth() + 1).padStart(2, '0');
  const d = String(ahora.getDate()).padStart(2, '0');
  return `${a}-${m}-${d}`;
}

/** «jueves, 11 de diciembre» */
export function fechaLegible(fecha: string): string {
  return new Date(`${fecha}T12:00:00`).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}
