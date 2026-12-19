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

function bits32(x: number): number {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return Math.imul((x + (x >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24;
}

/**
 * dHash en dos enteros de 32 bits para comparar rápido (con decenas de miles de fotos
 * se hacen miles de millones de comparaciones). Solo las que tienen detalle.
 */
function preparar(dhashes: readonly (string | null)[]): { indices: number[]; alto: Uint32Array; bajo: Uint32Array } {
  const indices = dhashes.flatMap((h, i) => (h && conDetalle(h) ? [i] : []));
  const alto = new Uint32Array(indices.length);
  const bajo = new Uint32Array(indices.length);
  indices.forEach((i, k) => {
    alto[k] = parseInt(dhashes[i]!.slice(0, 8), 16);
    bajo[k] = parseInt(dhashes[i]!.slice(8, 16), 16);
  });
  return { indices, alto, bajo };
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
      const g = m.get(r);
      if (g) g.push(i);
      else m.set(r, [i]);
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
  const { indices, alto, bajo } = preparar(huellas.map((h) => h.dhash));
  for (let x = 0; x < indices.length; x++) {
    const [ax, bx] = [alto[x], bajo[x]];
    for (let y = x + 1; y < indices.length; y++) {
      if (bits32(ax ^ alto[y]) + bits32(bx ^ bajo[y]) > umbral) continue;
      const [i, j] = [indices[x], indices[y]];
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
 * Ráfagas: fotos seguidas con no más de `maxSegundos` entre una y la siguiente y que, además,
 * `compatibles` considere de la misma escena (por defecto, todas).
 * Recibe el instante de cada foto (null si no se sabe la hora) y devuelve grupos de índices.
 */
export function agruparRafagas(
  instantes: readonly (number | null)[],
  maxSegundos = 10,
  compatibles: (anterior: number, siguiente: number) => boolean = () => true,
): number[][] {
  const orden = instantes
    .map((t, i) => ({ t, i }))
    .filter((x): x is { t: number; i: number } => x.t !== null)
    .sort((a, b) => a.t - b.t);
  const grupos: number[][] = [];
  let actual: number[] = [];
  let anterior = -Infinity;
  for (const { t, i } of orden) {
    // Se corta si pasa demasiado tiempo o si la foto no se parece a la anterior (otra escena,
    // o la misma hora de otro día en una cámara que perdió la fecha).
    if (t - anterior > maxSegundos * 1000 || (actual.length && !compatibles(actual[actual.length - 1], i))) {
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
 * Parecidas por huella visual: dHash a `hasta` bits o menos de la primera foto del grupo
 * (su «líder»), salvo los pares que `separar` diga (p. ej. los de una misma ráfaga, que ya
 * van juntos). Comparar con el líder, y no con cualquier miembro, evita cadenas (A se parece
 * a B, B a C...) que con miles de fotos acabarían juntando cosas que no se parecen.
 * Conviene pasarlas en orden cronológico. Se le pasan las fotos sin las copias, así que lo
 * que quede muy cerca es lo que no se confirmó como repetida.
 */
export function agruparParecidasPorHuella(
  dhashes: readonly (string | null)[],
  { hasta = 10, separar = () => false }: { hasta?: number; separar?: (i: number, j: number) => boolean } = {},
): number[][] {
  const { indices, alto, bajo } = preparar(dhashes);
  const lideres: number[] = []; // posiciones en `indices`
  const grupos: number[][] = [];
  for (let x = 0; x < indices.length; x++) {
    let mejor = -1;
    let mejorD = hasta + 1;
    for (let g = 0; g < lideres.length; g++) {
      const l = lideres[g];
      const d = bits32(alto[x] ^ alto[l]) + bits32(bajo[x] ^ bajo[l]);
      if (d < mejorD && !separar(indices[l], indices[x])) {
        mejor = g;
        mejorD = d;
      }
    }
    if (mejor >= 0) grupos[mejor].push(indices[x]);
    else {
      lideres.push(x);
      grupos.push([indices[x]]);
    }
  }
  return grupos.filter((g) => g.length > 1);
}

// ── Huella de color ──────────────────────────────────────────────────────────
// El dHash solo mira dónde hay más o menos luz, en gris: un cielo azul sobre arena y un techo
// blanco sobre una alfombra dan casi la misma huella. La huella de color (la foto reducida a 8×8
// en RGB) separa esos casos.

/** Huella de color: los 8×8 píxeles RGB (192 bytes) de la foto reducida, en base64. */
export function colorDeMiniatura(rgb: ArrayLike<number>): string {
  if (rgb.length !== 192) throw new Error('la huella de color necesita 8×8 píxeles RGB');
  return Buffer.from(Uint8Array.from(rgb)).toString('base64');
}

/** Diferencia media por canal entre dos huellas de color (0 = iguales, 255 = opuestas). */
export function diferenciaColor(a: string, b: string): number {
  const x = Buffer.from(a, 'base64');
  const y = Buffer.from(b, 'base64');
  let suma = 0;
  for (let k = 0; k < x.length; k++) suma += Math.abs(x[k] - y[k]);
  return suma / x.length;
}

/**
 * Decisiones de quien revisa: pares que van juntos («unir») o separados («separar»).
 * Se aplican en orden: la última decisión sobre un par es la que vale.
 */
export interface Decision {
  tipo: 'unir' | 'separar';
  /** Con «separar»: la foto que se saca. Con «unir»: no se usa. */
  foto?: string;
  /** Con «separar»: las fotos de las que se separa. Con «unir»: todas las que van juntas. */
  fotos: string[];
}
const clavePar = (a: string, b: string) => (a < b ? a + '\n' + b : b + '\n' + a);

export class Decisiones {
  private pares = new Map<string, 'unir' | 'separar'>();
  constructor(decisiones: readonly Decision[] = []) {
    for (const d of decisiones) {
      if (d.tipo === 'separar' && d.foto) for (const o of d.fotos) if (o !== d.foto) this.pares.set(clavePar(d.foto, o), 'separar');
      if (d.tipo === 'unir') {
        for (let i = 0; i < d.fotos.length; i++)
          for (let j = i + 1; j < d.fotos.length; j++) this.pares.set(clavePar(d.fotos[i], d.fotos[j]), 'unir');
      }
    }
  }
  separadas(a: string, b: string) {
    return this.pares.get(clavePar(a, b)) === 'separar';
  }
  get tamaño() {
    return this.pares.size;
  }
  /** Pares que van juntos. */
  *uniones(): Generator<[string, string]> {
    for (const [k, v] of this.pares) if (v === 'unir') yield k.split('\n') as [string, string];
  }
}

/** Copia → principal, de los grupos de repetidas (la principal es la que se queda). */
export function principalDeCopias(repetidas: readonly { principal: string; copias: readonly string[] }[]): Map<string, string> {
  const m = new Map<string, string>();
  for (const r of repetidas) for (const c of r.copias) m.set(c, r.principal);
  return m;
}

/**
 * Las decisiones nombran fotos; si una de esas fotos pasa después a ser copia repetida de otra,
 * ya no sale en el calendario y la decisión dejaría de contar sin avisar. Aquí cada copia se
 * cambia por su principal (la misma foto, la que se queda). Lo que deja de tener sentido se
 * descarta: separar una foto de sí misma, o unir menos de dos fotos distintas.
 * Las decisiones guardadas no se tocan: se traducen cada vez que se aplican.
 */
export function traducirDecisiones<D extends Decision>(
  decisiones: readonly D[],
  principalDe: ReadonlyMap<string, string>,
): { decisiones: D[]; traducidas: number; descartadas: number } {
  const t = (r: string) => principalDe.get(r) ?? r;
  const salida: D[] = [];
  let traducidas = 0;
  let descartadas = 0;
  for (const d of decisiones) {
    const cambia = [d.foto, ...d.fotos].some((r) => r !== undefined && principalDe.has(r));
    if (d.tipo === 'separar') {
      if (!d.foto) continue;
      const foto = t(d.foto);
      const fotos = [...new Set(d.fotos.map(t))].filter((r) => r !== foto);
      if (!fotos.length) {
        descartadas++;
        continue;
      }
      salida.push(cambia ? { ...d, foto, fotos } : d);
    } else {
      const fotos = [...new Set(d.fotos.map(t))];
      if (fotos.length < 2) {
        descartadas++;
        continue;
      }
      salida.push(cambia ? { ...d, fotos } : d);
    }
    if (cambia) traducidas++;
  }
  return { decisiones: salida, traducidas, descartadas };
}

/**
 * Aplica las decisiones a unos grupos (de rutas): une los grupos que tienen fotos que van juntas
 * (y añade las fotos unidas que no estaban en ninguno) y saca de cada grupo las fotos separadas
 * de otras del mismo grupo. Devuelve los grupos de 2 o más.
 */
export function aplicarDecisiones(grupos: readonly string[][], decisiones: Decisiones): string[][] {
  const padre = new Map<string, string>();
  const raiz = (x: string): string => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r)!;
    padre.set(x, r);
    return r;
  };
  const unir = (a: string, b: string) => {
    for (const x of [a, b]) if (!padre.has(x)) padre.set(x, x);
    const ra = raiz(a);
    const rb = raiz(b);
    if (ra !== rb) padre.set(rb, ra);
  };
  for (const g of grupos) {
    if (!padre.has(g[0])) padre.set(g[0], g[0]);
    for (const x of g.slice(1)) unir(g[0], x);
  }
  for (const [a, b] of decisiones.uniones()) unir(a, b);
  const componentes = new Map<string, string[]>();
  for (const x of padre.keys()) {
    const r = raiz(x);
    if (!componentes.has(r)) componentes.set(r, []);
    componentes.get(r)!.push(x);
  }
  const resultado: string[][] = [];
  for (const c of componentes.values()) {
    // Mientras haya un par separado dentro, sale la foto con más conflictos.
    const miembros = [...c];
    for (;;) {
      const conflictos = miembros.map((x) => miembros.filter((y) => y !== x && decisiones.separadas(x, y)).length);
      const max = Math.max(0, ...conflictos);
      if (!max) break;
      miembros.splice(conflictos.indexOf(max), 1);
    }
    if (miembros.length > 1) resultado.push(miembros);
  }
  return resultado;
}
