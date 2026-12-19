// Calidad de una foto para imprimirla en un álbum, sin IA: resolución, nitidez y exposición.
// Las medidas salen de la foto reducida a gris (proponer-albumes) y se guardan en caché.
// Los umbrales por defecto son prudentes: solo descartan lo que claramente no sirve. Se
// calibran mirando los totales que imprime proponer-albumes, nunca las fotos.

export interface MedidasCalidad {
  /** Píxeles de la foto original (ancho × alto). */
  pixeles: number;
  /** Varianza del laplaciano en la foto reducida a 512 px: baja en las movidas o desenfocadas. */
  nitidez: number;
  /** Brillo medio, de 0 a 255. */
  media: number;
  /** Parte de los píxeles casi negros (0 a 1). */
  oscuros: number;
  /** Parte de los píxeles casi blancos, quemados (0 a 1). */
  quemados: number;
}

export interface Umbrales {
  /** Resolución mínima. 0,8 MP llega para un cuarto de página A4 a unos 250 ppp. */
  megapixeles: number;
  /** Nitidez mínima (varianza del laplaciano a 512 px). */
  nitidez: number;
}

export const UMBRALES_POR_DEFECTO: Umbrales = { megapixeles: 0.8, nitidez: 10 };

/** Tamaño de la foto reducida en la que se mide (lado largo). */
export const LADO_MEDIDA = 512;

const NEGRO = 20;
const BLANCO = 245;

/** Nitidez y exposición de una imagen en gris (un byte por píxel, fila a fila). */
export function medirGrises(g: Uint8Array, ancho: number, alto: number): Omit<MedidasCalidad, 'pixeles'> {
  let suma = 0;
  let oscuros = 0;
  let quemados = 0;
  for (const v of g) {
    suma += v;
    if (v <= NEGRO) oscuros++;
    else if (v >= BLANCO) quemados++;
  }
  const n = g.length || 1;

  // Laplaciano 3×3 (4 vecinos) en el interior: los bordes nítidos dan valores grandes.
  let s = 0;
  let s2 = 0;
  let k = 0;
  for (let y = 1; y < alto - 1; y++) {
    for (let x = 1; x < ancho - 1; x++) {
      const i = y * ancho + x;
      const l = g[i - ancho] + g[i + ancho] + g[i - 1] + g[i + 1] - 4 * g[i];
      s += l;
      s2 += l * l;
      k++;
    }
  }
  const nitidez = k ? s2 / k - (s / k) ** 2 : 0;
  const r = (x: number, d = 1000) => Math.round(x * d) / d;
  return { nitidez: r(nitidez, 10), media: r(suma / n, 10), oscuros: r(oscuros / n), quemados: r(quemados / n) };
}

/** Capturas de pantalla, por el nombre que les ponen los móviles y Windows. */
const CAPTURA = /^(screenshot|screen[ _-]?shot|captura|scr_|recorte)/i;

export type Motivo = 'vídeo' | 'captura de pantalla' | 'no se puede leer' | 'poca resolución' | 'movida o desenfocada' | 'muy oscura' | 'quemada';

/** Por qué una foto no sirve para imprimir, o null si sirve. */
export function motivoDescarte(nombre: string, video: boolean, m: MedidasCalidad | null, u: Umbrales = UMBRALES_POR_DEFECTO): Motivo | null {
  if (video) return 'vídeo';
  if (CAPTURA.test(nombre) || /\.gif$/i.test(nombre)) return 'captura de pantalla';
  if (!m || !m.pixeles) return 'no se puede leer';
  if (m.pixeles < u.megapixeles * 1e6) return 'poca resolución';
  if (m.nitidez < u.nitidez) return 'movida o desenfocada';
  // Las fotos de noche son oscuras y están bien: solo se descartan las casi enteras en negro o en blanco.
  if (m.oscuros > 0.85) return 'muy oscura';
  if (m.quemados > 0.7) return 'quemada';
  return null;
}

/** Puntuación de 0 a 1 para elegir entre fotos útiles: resolución, nitidez y exposición. */
export function puntuacion(m: MedidasCalidad, u: Umbrales = UMBRALES_POR_DEFECTO): number {
  const resolucion = Math.min(1, Math.log2(1 + m.pixeles / 1e6) / Math.log2(13)); // 12 MP = 1
  const nitidez = Math.min(1, m.nitidez / (u.nitidez * 20));
  const exposicion = 1 - Math.max(m.oscuros, m.quemados);
  return Math.round((0.35 * resolucion + 0.45 * nitidez + 0.2 * exposicion) * 1000) / 1000;
}
