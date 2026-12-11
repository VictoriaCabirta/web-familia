export type TipoReto = 'texto' | 'numero' | 'opciones';

const ARTICULO_INICIAL = /^(el|la|los|las|lo|un|una|unos|unas)\s+/;

/** Minúsculas, sin tildes ni signos, sin artículo inicial: «¡Un Agujero!» → «agujero». */
export function normalizarTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(ARTICULO_INICIAL, '');
}

/** Primer número que aparezca: «2,5 kg» → «2.5», «05» → «5». */
export function normalizarNumero(valor: string): string {
  const encontrado = valor.replace(/(\d),(\d)/g, '$1.$2').match(/-?\d+(?:\.\d+)?/);
  return encontrado ? String(Number(encontrado[0])) : '';
}

export function normalizar(tipo: TipoReto, valor: string): string {
  return tipo === 'numero' ? normalizarNumero(valor) : normalizarTexto(valor);
}

/**
 * Huella SHA-256 de una respuesta. Lleva la fecha del reto delante para que la misma
 * respuesta tenga una huella distinta cada día. Devuelve null si la respuesta queda vacía.
 */
export async function huella(fecha: string, tipo: TipoReto, valor: string): Promise<string | null> {
  const normalizada = normalizar(tipo, valor);
  if (!normalizada) return null;
  const datos = new TextEncoder().encode(`${fecha}|${normalizada}`);
  const resumen = await crypto.subtle.digest('SHA-256', datos);
  return Array.from(new Uint8Array(resumen), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function esCorrecta(
  fecha: string,
  tipo: TipoReto,
  respuestas: readonly string[],
  valor: string,
): Promise<boolean> {
  const h = await huella(fecha, tipo, valor);
  return h !== null && respuestas.includes(h);
}
