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

export function esCorrecta(tipo: TipoReto, respuestas: readonly string[], valor: string): boolean {
  const dada = normalizar(tipo, valor);
  return dada !== '' && respuestas.some((r) => normalizar(tipo, r) === dada);
}
