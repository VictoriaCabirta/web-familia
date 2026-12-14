// Distingue fotos repetidas de fotos que solo se parecen o que son ráfagas del mismo momento.
//
//   repetidas «idénticas»   mismo fichero byte a byte (mismo SHA-256), p. ej. la misma foto
//                           en dos álbumes de una exportación de Takeout.
//   repetidas «misma foto»  otra copia de la misma imagen: reenviada por WhatsApp, reducida,
//                           recomprimida o con un retoque ligero. La huella visual (dHash)
//                           es casi igual. Si las dos tienen hora de cámara (EXIF) y no
//                           coincide, no son copias: son dos disparos (ráfaga con trípode).
//   ráfagas                 fotos distintas hechas con pocos segundos de diferencia.
//   parecidas               huella visual cercana sin llegar a repetida (mismo encuadre,
//                           otro momento). Para parecido de contenido está analizar-fotos.
//
// dHash: la imagen en gris a 9×8 píxeles; cada bit dice si un píxel es más claro que el de
// su derecha. Resiste cambios de tamaño, compresión y brillo; no, recortes ni giros.
// Como a ese tamaño se pierden los detalles finos (una foto y la misma con un dibujo o un
// texto encima dan casi el mismo dHash), los pares candidatos se confirman comparando
// miniaturas en color más grandes (`diferenciaMiniaturas`).

export interface Huella {
  /** SHA-256 del fichero; solo hace falta en los ficheros que comparten tamaño. */
  sha: string | null;
  /** dHash de 64 bits en hexadecimal (16 caracteres), o null si no se pudo calcular. */
  dhash: string | null;
  /** Hora de cámara exacta (EXIF, con fracción de segundo si la hay), en ms. */
  instanteCamara: number | null;
}

/** Distancia de Hamming entre dos dHash: cuántos de los 64 bits cambian. */
export function distancia(a: string, b: string): number {
  let d = 0;
  for (let i = 0; i < 16; i += 8) {
    let x = (parseInt(a.slice(i, i + 8), 16) ^ parseInt(b.slice(i, i + 8), 16)) >>> 0;
    while (x) {
      x &= x - 1;
      d++;
    }
  }
  return d;
}

/** Píxeles en gris de 9×8 (fila a fila) → dHash en hexadecimal. */
export function dhashDeGrises(px: ArrayLike<number>): string {
  let hex = '';
  for (let mitad = 0; mitad < 2; mitad++) {
    let n = 0;
    for (let f = mitad * 4; f < mitad * 4 + 4; f++) {
      for (let c = 0; c < 8; c++) n = ((n << 1) | (px[f * 9 + c] > px[f * 9 + c + 1] ? 1 : 0)) >>> 0;
    }
    hex += n.toString(16).padStart(8, '0');
  }
  return hex;
}

/** Imágenes casi lisas (foto negra, pantalla en blanco) dan dHash sin información. */
function conDetalle(h: string): boolean {
  const bits = distancia(h, '0000000000000000');
  return bits >= 4 && bits <= 60;
}

class Conjuntos {
  private padre: number[];
  constructor(n: number) {
    this.padre = Array.from({ length: n }, (_, i) => i);
  }
  raiz(i: number): number {
    while (this.padre[i] !== i) i = this.padre[i] = this.padre[this.padre[i]];
    return i;
  }
  unir(a: number, b: number): void {
    this.padre[this.raiz(a)] = this.raiz(b);
  }
  grupos(): number[][] {
    const m = new Map<number, number[]>();
    this.padre.forEach((_, i) => {
      const r = this.raiz(i);
      m.set(r, [...(m.get(r) ?? []), i]);
    });
    return [...m.values()].filter((g) => g.length > 1);
  }
}

/**
 * Parte de los píxeles que cambian de verdad entre dos miniaturas RGB del mismo tamaño
 * (diferencia media por canal mayor que `tolerancia`). Recomprimir o reducir una foto
 * cambia poco cada píxel; un dibujo, un texto o un recorte cambian mucho algunos.
 */
export function diferenciaMiniaturas(a: Uint8Array, b: Uint8Array, tolerancia = 40): number {
  if (a.length !== b.length || a.length % 3) return 1;
  let distintos = 0;
  for (let i = 0; i < a.length; i += 3) {
    const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
    if (d > tolerancia) distintos++;
  }
  return distintos / (a.length / 3);
}

/** Pares con dHash casi igual que podrían ser copias (aún sin confirmar con miniaturas). */
export function paresCandidatos(huellas: readonly Huella[], umbral = 4): [number, number][] {
  const pares: [number, number][] = [];
  const conHash = huellas.flatMap((h, i) => (h.dhash && conDetalle(h.dhash) ? [i] : []));
  for (let x = 0; x < conHash.length; x++) {
    for (let y = x + 1; y < conHash.length; y++) {
      const [i, j] = [conHash[x], conHash[y]];
      if (distancia(huellas[i].dhash!, huellas[j].dhash!) > umbral) continue;
      const [ti, tj] = [huellas[i].instanteCamara, huellas[j].instanteCamara];
      if (ti !== null && tj !== null && ti !== tj) continue; // dos disparos, no dos copias
      pares.push([i, j]);
    }
  }
  return pares;
}

export interface GrupoRepetidas {
  /** Índices en la lista de entrada. */
  indices: number[];
  motivo: 'idénticas' | 'misma foto';
}

/**
 * Grupos de fotos repetidas. `umbral`: bits de diferencia de dHash para considerarlas la misma;
 * `confirmar(i, j)`: comprobación más fina de cada par candidato (por defecto, ninguna).
 */
export function agruparRepetidas(
  huellas: readonly Huella[],
  { umbral = 4, confirmar = () => true }: { umbral?: number; confirmar?: (i: number, j: number) => boolean } = {},
): GrupoRepetidas[] {
  const c = new Conjuntos(huellas.length);
  const porSha = new Map<string, number>();
  huellas.forEach((h, i) => {
    if (!h.sha) return;
    const otra = porSha.get(h.sha);
    if (otra === undefined) porSha.set(h.sha, i);
    else c.unir(i, otra);
  });
  for (const [i, j] of paresCandidatos(huellas, umbral)) if (confirmar(i, j)) c.unir(i, j);
  return c.grupos().map((indices) => {
    const sha = huellas[indices[0]].sha;
    return { indices, motivo: sha && indices.every((i) => huellas[i].sha === sha) ? 'idénticas' : 'misma foto' };
  });
}

/**
 * Ráfagas: fotos seguidas con no más de `maxSegundos` entre una y la siguiente.
 * Recibe el instante de cada foto (null si no se sabe la hora) y devuelve grupos de índices.
 */
export function agruparRafagas(instantes: readonly (number | null)[], maxSegundos = 10): number[][] {
  const orden = instantes
    .map((t, i) => ({ t, i }))
    .filter((x): x is { t: number; i: number } => x.t !== null)
    .sort((a, b) => a.t - b.t);
  const grupos: number[][] = [];
  let actual: number[] = [];
  let anterior = -Infinity;
  for (const { t, i } of orden) {
    if (t - anterior > maxSegundos * 1000) {
      if (actual.length > 1) grupos.push(actual);
      actual = [];
    }
    actual.push(i);
    anterior = t;
  }
  if (actual.length > 1) grupos.push(actual);
  return grupos;
}

/**
 * Parecidas por huella visual: dHash a `hasta` bits o menos, salvo los pares que `separar`
 * diga (p. ej. los de una misma ráfaga, que ya van juntos). Se le pasan las fotos sin las
 * copias, así que lo que quede muy cerca es lo que no se confirmó como repetida.
 */
export function agruparParecidasPorHuella(
  dhashes: readonly (string | null)[],
  { hasta = 10, separar = () => false }: { hasta?: number; separar?: (i: number, j: number) => boolean } = {},
): number[][] {
  const c = new Conjuntos(dhashes.length);
  const conHash = dhashes.flatMap((h, i) => (h && conDetalle(h) ? [i] : []));
  for (let x = 0; x < conHash.length; x++) {
    for (let y = x + 1; y < conHash.length; y++) {
      const [i, j] = [conHash[x], conHash[y]];
      const d = distancia(dhashes[i]!, dhashes[j]!);
      if (d <= hasta && !separar(i, j)) c.unir(i, j);
    }
  }
  return c.grupos();
}
