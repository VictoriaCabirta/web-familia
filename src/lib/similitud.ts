// Agrupa fotos por parecido a partir de sus vectores de CLIP (embeddings).
//
// CLIP convierte imágenes y textos en vectores del mismo espacio: si una foto y una frase
// («a photo of a dog») se parecen, sus vectores apuntan en la misma dirección. Con eso:
//   - clasificar: se compara la foto con las frases de cada categoría;
//   - referencias: se compara con fotos de algo concreto (el perro de la familia);
//   - grupos automáticos: se juntan las fotos que se parecen entre sí.

export type Vector = Float32Array;

export function normalizar(v: Vector): Vector {
  let suma = 0;
  for (const x of v) suma += x * x;
  const n = Math.sqrt(suma) || 1;
  return v.map((x) => x / n);
}

/** Similitud del coseno entre vectores ya normalizados: 1 iguales, 0 nada que ver. */
export function coseno(a: Vector, b: Vector): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** Vector medio, normalizado. */
export function media(vectores: readonly Vector[]): Vector {
  const m = new Float32Array(vectores[0].length);
  for (const v of vectores) for (let i = 0; i < m.length; i++) m[i] += v[i];
  return normalizar(m);
}

export interface Etiqueta {
  nombre: string;
  /** Probabilidad entre 0 y 1, relativa al resto de categorías. */
  puntuacion: number;
}

/** Escala que usa CLIP para pasar de coseno a probabilidades. */
const ESCALA_CLIP = 100;

/**
 * Clasificación «zero-shot»: reparte la probabilidad entre las categorías (softmax)
 * y devuelve las que pasan del umbral, de más a menos probable. Una foto puede tener
 * varias (un perro en la playa) o ninguna. Las secundarias tienen que llegar además a
 * `relativo` veces la puntuación de la principal, para no colar etiquetas flojas.
 */
export function clasificar(
  imagen: Vector,
  categorias: readonly { nombre: string; vector: Vector }[],
  { umbral = 0.2, relativo = 0.5, maximo = 3 } = {},
): Etiqueta[] {
  const logits = categorias.map((c) => ESCALA_CLIP * coseno(imagen, c.vector));
  const max = Math.max(...logits);
  const exps = logits.map((l) => Math.exp(l - max));
  const total = exps.reduce((a, b) => a + b, 0);
  const ordenadas = categorias
    .map((c, i) => ({ nombre: c.nombre, puntuacion: exps[i] / total }))
    .sort((a, b) => b.puntuacion - a.puntuacion);
  const minimo = Math.max(umbral, (ordenadas[0]?.puntuacion ?? 0) * relativo);
  return ordenadas.filter((e) => e.puntuacion >= minimo).slice(0, maximo);
}

/** Cuánto se parece una foto a las de referencia: el máximo con cualquiera de ellas. */
export function parecidoAReferencias(imagen: Vector, referencias: readonly Vector[]): number {
  let mejor = -1;
  for (const r of referencias) mejor = Math.max(mejor, coseno(imagen, r));
  return mejor;
}

/**
 * Grupos automáticos de fotos parecidas (algoritmo «líder»): cada foto entra en el grupo
 * cuyo centro se le parece más, si pasa del umbral; si no, abre un grupo nuevo.
 * Conviene pasarlas en orden cronológico. Devuelve solo los grupos de 2 o más.
 */
export function agruparParecidas<T>(
  elementos: readonly { id: T; vector: Vector }[],
  umbral: number,
): T[][] {
  const grupos: { ids: T[]; suma: Float32Array; centro: Vector }[] = [];
  for (const { id, vector } of elementos) {
    let mejor: (typeof grupos)[number] | null = null;
    let mejorSim = umbral;
    for (const g of grupos) {
      const s = coseno(vector, g.centro);
      if (s >= mejorSim) {
        mejor = g;
        mejorSim = s;
      }
    }
    if (mejor) {
      mejor.ids.push(id);
      for (let i = 0; i < vector.length; i++) mejor.suma[i] += vector[i];
      mejor.centro = normalizar(mejor.suma);
    } else {
      grupos.push({ ids: [id], suma: Float32Array.from(vector), centro: vector });
    }
  }
  return grupos.filter((g) => g.ids.length > 1).map((g) => g.ids);
}
