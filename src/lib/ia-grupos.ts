// Ajuste que aprende, de las decisiones de quien revisa («✂ No es del grupo», «🔗 Unir con…»),
// cuándo dos fotos van en el mismo grupo. Lo usa analizar-fotos (la IA local) para agrupar.
//
// No es la IA: es una regresión logística pequeña (5 pesos) que combina datos de cada par:
//   - el parecido de contenido según CLIP (coseno de sus vectores, lo único que sale de la IA);
//   - la huella en gris (dHash) y la de color, como en ordenar-fotos;
//   - el tiempo entre las dos fotos.
// Parte de unos pesos razonables y los corrige con los ejemplos; con pocos ejemplos apenas se
// mueve de ahí (regularización hacia los pesos de partida). Todo esto se queda en privado/.

/** [sesgo, coseno CLIP, dHash/64, color/255, tiempo] */
export type Pesos = [number, number, number, number, number];

export interface Par {
  /** Coseno de los vectores CLIP (−1..1; en fotos, casi siempre 0,5..1). */
  coseno: number;
  /** Bits distintos de dHash (0..64), o null si alguna no tiene huella. */
  bits: number | null;
  /** Diferencia de color (0..255), o null si alguna no tiene huella. */
  color: number | null;
  /** Horas entre las dos fotos, o null si alguna no tiene fecha. */
  horas: number | null;
}

/**
 * Pesos de partida: con solo el coseno, la frontera (probabilidad 0,5) queda en 0,9, el umbral
 * con el que analizar-fotos agrupaba antes. Huellas muy distintas o mucho tiempo entre las fotos
 * restan un poco.
 */
export const PESOS_INICIALES: Pesos = [-18, 20, -2, -2, -0.5];

/** Valores de un par listos para los pesos; lo que falta se toma como «típico» (no suma ni resta). */
export function caracteristicas(p: Par): Pesos {
  return [
    1,
    p.coseno,
    p.bits === null ? 0 : p.bits / 64 - 0.25,
    p.color === null ? 0 : p.color / 255 - 0.12,
    p.horas === null ? 0 : Math.log10(1 + Math.abs(p.horas)) / 4,
  ];
}

const sigmoide = (z: number) => 1 / (1 + Math.exp(-z));

/** Probabilidad (0..1) de que dos fotos vayan en el mismo grupo. */
export function probabilidad(pesos: Pesos, par: Par): number {
  const x = caracteristicas(par);
  return sigmoide(x.reduce((s, v, k) => s + v * pesos[k], 0));
}

export interface Ejemplo {
  par: Par;
  /** true: van juntas («unir»); false: no («separar»). */
  juntas: boolean;
}

/**
 * Ajusta los pesos a los ejemplos (descenso de gradiente sobre la pérdida logística), con
 * regularización hacia los pesos de partida para no sobreajustar con pocos ejemplos.
 * Los ejemplos de cada clase pesan lo mismo aunque haya muchos más de una que de otra.
 */
export function entrenar(
  ejemplos: readonly Ejemplo[],
  { inicial = PESOS_INICIALES, regularizacion = 1, pasos = 3000, ritmo = 0.5 } = {},
): Pesos {
  const w = [...inicial] as Pesos;
  if (!ejemplos.length) return w;
  const xs = ejemplos.map((e) => caracteristicas(e.par));
  const nJuntas = ejemplos.filter((e) => e.juntas).length;
  const pesoEjemplo = ejemplos.map((e) =>
    e.juntas ? 0.5 / Math.max(1, nJuntas) : 0.5 / Math.max(1, ejemplos.length - nJuntas),
  );
  const lambda = regularizacion / ejemplos.length;
  const paso_ = ritmo / (1 + lambda); // con mucha regularización, pasos más cortos para no desbocarse
  for (let paso = 0; paso < pasos; paso++) {
    const grad = [0, 0, 0, 0, 0];
    xs.forEach((x, i) => {
      const error = sigmoide(x.reduce((s, v, k) => s + v * w[k], 0)) - (ejemplos[i].juntas ? 1 : 0);
      for (let k = 0; k < 5; k++) grad[k] += pesoEjemplo[i] * error * x[k];
    });
    for (let k = 0; k < 5; k++) w[k] -= paso_ * (grad[k] + lambda * (w[k] - inicial[k]));
  }
  return w;
}

/** Acierto (0..1) de unos pesos sobre unos ejemplos, con la frontera en 0,5. */
export function acierto(pesos: Pesos, ejemplos: readonly Ejemplo[]): number {
  if (!ejemplos.length) return 1;
  return ejemplos.filter((e) => probabilidad(pesos, e.par) >= 0.5 === e.juntas).length / ejemplos.length;
}

/**
 * Agrupa n fotos (en orden cronológico) comparando cada una con la primera foto de cada grupo
 * («líder»), como ordenar-fotos, para no encadenar fotos que no se parecen. Se une al grupo con
 * más probabilidad si llega a `umbral` y no hay que mantenerlas separadas.
 */
export function agruparConModelo(
  n: number,
  prob: (i: number, j: number) => number,
  { umbral = 0.5, separadas = () => false }: { umbral?: number; separadas?: (i: number, j: number) => boolean } = {},
): number[][] {
  const lideres: number[] = [];
  const grupos: number[][] = [];
  for (let i = 0; i < n; i++) {
    let mejor = -1;
    let mejorP = umbral;
    for (let g = 0; g < lideres.length; g++) {
      const p = prob(lideres[g], i);
      if (p >= mejorP && !grupos[g].some((j) => separadas(j, i))) {
        mejor = g;
        mejorP = p;
      }
    }
    if (mejor >= 0) grupos[mejor].push(i);
    else {
      lideres.push(i);
      grupos.push([i]);
    }
  }
  return grupos.filter((g) => g.length > 1);
}
