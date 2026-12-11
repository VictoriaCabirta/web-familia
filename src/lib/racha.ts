export interface EstadoDia {
  intentos: number;
  pistas: number;
  /** Día (AAAA-MM-DD) en que se resolvió. Solo cuenta para la racha si coincide con el del reto. */
  resueltoEl?: string;
}

export type Registro = Record<string, EstadoDia>;

/**
 * La racha recorre solo los días que tienen reto: un día sin reto no la rompe.
 * El reto de hoy sin resolver tampoco la rompe todavía.
 */
export function calcularRacha(
  fechasConReto: readonly string[],
  registro: Registro,
  hoy: string,
): { actual: number; mejor: number } {
  const fechas = fechasConReto.filter((f) => f <= hoy).sort();
  const cuenta = (f: string) => registro[f]?.resueltoEl === f;

  let mejor = 0;
  let seguidos = 0;
  for (const f of fechas) {
    seguidos = cuenta(f) ? seguidos + 1 : 0;
    mejor = Math.max(mejor, seguidos);
  }

  let actual = 0;
  for (let i = fechas.length - 1; i >= 0; i--) {
    const f = fechas[i];
    if (cuenta(f)) actual++;
    else if (f === hoy) continue;
    else break;
  }

  return { actual, mejor };
}
