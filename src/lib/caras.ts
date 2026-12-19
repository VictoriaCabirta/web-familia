// Reconocimiento de caras en local para los álbumes por personas (lo usa buscar-personas).
// Sin dependencias: la IA (los modelos YuNet y SFace) la ejecuta el script; aquí solo se
// preparan las entradas, se interpretan las salidas y se comparan las caras. Sigue lo que hace
// OpenCV (FaceDetectorYN y FaceRecognizerSF), con el que se ha comprobado.
//
// Nada de esto aprende ni guarda nada: los vectores de las caras viven en memoria mientras dura
// la ejecución.

export interface Cara {
  /** Caja de la cara, en píxeles de la imagen en la que se buscó. */
  x: number;
  y: number;
  ancho: number;
  alto: number;
  /** Ojo derecho, ojo izquierdo, nariz, comisura derecha, comisura izquierda (de la persona). */
  puntos: [number, number][];
  puntuacion: number;
}

/** Modelos de OpenCV Zoo (Apache-2.0) y su huella SHA-256: los descarga descargar-modelo-caras a privado/modelos-caras/. */
export const MODELOS_CARAS = [
  {
    fichero: 'yunet.onnx',
    url: 'https://github.com/opencv/opencv_zoo/raw/main/models/face_detection_yunet/face_detection_yunet_2023mar.onnx',
    sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  },
  {
    fichero: 'sface.onnx',
    url: 'https://github.com/opencv/opencv_zoo/raw/main/models/face_recognition_sface/face_recognition_sface_2021dec.onnx',
    sha256: '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79',
  },
];

/** Tamaño de entrada de YuNet (2023mar). */
export const LADO_YUNET = 640;
/** Tamaño de la cara alineada que recibe SFace. */
export const LADO_SFACE = 112;
/** Coseno a partir del cual dos caras son de la misma persona (el que recomienda OpenCV para SFace). */
export const UMBRAL_MISMA_PERSONA = 0.363;

/**
 * Entrada de YuNet: la imagen (RGB, ya reducida para caber en 640×640) arriba a la izquierda de
 * un lienzo negro de 640×640, en BGR, valores 0-255, canales separados (1×3×640×640).
 */
export function entradaYunet(rgb: Uint8Array, ancho: number, alto: number): Float32Array {
  const L = LADO_YUNET;
  if (ancho > L || alto > L) throw new Error('La imagen tiene que caber en 640×640.');
  const t = new Float32Array(3 * L * L);
  for (let y = 0; y < alto; y++) {
    for (let x = 0; x < ancho; x++) {
      const i = (y * ancho + x) * 3;
      const j = y * L + x;
      t[j] = rgb[i + 2]; // B
      t[L * L + j] = rgb[i + 1]; // G
      t[2 * L * L + j] = rgb[i]; // R
    }
  }
  return t;
}

/** Proporción de solape entre dos cajas (intersección entre unión). */
export function solape(a: Cara, b: Cara): number {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.ancho, b.x + b.ancho);
  const y1 = Math.min(a.y + a.alto, b.y + b.alto);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  const union = a.ancho * a.alto + b.ancho * b.alto - inter;
  return union > 0 ? inter / union : 0;
}

/**
 * Caras a partir de las salidas de YuNet (cls_8…, obj_8…, bbox_8…, kps_8…), en píxeles del lienzo
 * de 640×640. Las que se solapan mucho con otra mejor se quitan (NMS).
 */
export function carasDeYunet(salidas: Record<string, Float32Array>, umbral = 0.9, umbralSolape = 0.3): Cara[] {
  const candidatas: Cara[] = [];
  for (const paso of [8, 16, 32]) {
    const columnas = LADO_YUNET / paso;
    const [cls, obj, caja, kps] = ['cls', 'obj', 'bbox', 'kps'].map((n) => salidas[`${n}_${paso}`]);
    for (let i = 0; i < cls.length; i++) {
      const puntuacion = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (puntuacion < umbral) continue;
      const c = i % columnas;
      const f = Math.floor(i / columnas);
      const cx = (c + caja[i * 4]) * paso;
      const cy = (f + caja[i * 4 + 1]) * paso;
      const w = Math.exp(caja[i * 4 + 2]) * paso;
      const h = Math.exp(caja[i * 4 + 3]) * paso;
      const puntos = Array.from({ length: 5 }, (_, k) => [(kps[i * 10 + 2 * k] + c) * paso, (kps[i * 10 + 2 * k + 1] + f) * paso] as [number, number]);
      candidatas.push({ x: cx - w / 2, y: cy - h / 2, ancho: w, alto: h, puntos, puntuacion });
    }
  }
  candidatas.sort((a, b) => b.puntuacion - a.puntuacion);
  const caras: Cara[] = [];
  for (const c of candidatas) if (caras.every((d) => solape(c, d) <= umbralSolape)) caras.push(c);
  return caras;
}

/** La misma cara con sus coordenadas multiplicadas por `escala` (para pasar de una imagen a otra). */
export const escalarCara = (c: Cara, escala: number): Cara => ({
  ...c,
  x: c.x * escala,
  y: c.y * escala,
  ancho: c.ancho * escala,
  alto: c.alto * escala,
  puntos: c.puntos.map(([x, y]) => [x * escala, y * escala] as [number, number]),
});

/** Dónde quedan los 5 puntos en la cara alineada de 112×112 (los de ArcFace, que usa SFace). */
const PUNTOS_ALINEADOS: [number, number][] = [
  [38.2946, 51.6963],
  [73.5318, 51.5014],
  [56.0252, 71.7366],
  [41.5493, 92.3655],
  [70.7299, 92.2041],
];

/**
 * Transformación de semejanza (giro, escala y desplazamiento) que lleva `de` a `a` con el menor
 * error (método de Umeyama). Devuelve [a, b, tx, c, d, ty]: x' = a·x + b·y + tx, y' = c·x + d·y + ty.
 */
export function semejanza(de: [number, number][], a: [number, number][]): number[] {
  const n = de.length;
  const media = (ps: [number, number][]) => ps.reduce(([sx, sy], [x, y]) => [sx + x / n, sy + y / n], [0, 0]);
  const [mx, my] = media(de);
  const [ax, ay] = media(a);
  let sxx = 0; // varianza de los puntos de origen
  let p = 0; // Σ (u·x' + v·y')
  let q = 0; // Σ (u·y' − v·x')
  for (let i = 0; i < n; i++) {
    const u = de[i][0] - mx;
    const v = de[i][1] - my;
    const x = a[i][0] - ax;
    const y = a[i][1] - ay;
    sxx += u * u + v * v;
    p += u * x + v * y;
    q += u * y - v * x;
  }
  const ca = p / sxx; // escala·cos
  const sa = q / sxx; // escala·sen
  return [ca, -sa, ax - (ca * mx - sa * my), sa, ca, ay - (sa * mx + ca * my)];
}

/**
 * Cara alineada de 112×112 (RGB) a partir de la imagen (RGB) y los 5 puntos de la cara en esa
 * imagen: como cv2.warpAffine con interpolación bilineal y borde negro.
 */
export function alinearCara(rgb: Uint8Array, ancho: number, alto: number, puntos: [number, number][]): Uint8Array {
  const [a, b, tx, c, d, ty] = semejanza(puntos, PUNTOS_ALINEADOS);
  // Inversa: de cada píxel de la cara alineada al punto de la imagen original.
  const det = a * d - b * c;
  const [ia, ib, ic, id] = [d / det, -b / det, -c / det, a / det];
  const L = LADO_SFACE;
  const salida = new Uint8Array(L * L * 3);
  const valor = (x: number, y: number, k: number) => (x < 0 || y < 0 || x >= ancho || y >= alto ? 0 : rgb[(y * ancho + x) * 3 + k]);
  for (let v = 0; v < L; v++) {
    for (let u = 0; u < L; u++) {
      const xu = u - tx;
      const yv = v - ty;
      const x = ia * xu + ib * yv;
      const y = ic * xu + id * yv;
      const x0 = Math.floor(x);
      const y0 = Math.floor(y);
      const fx = x - x0;
      const fy = y - y0;
      for (let k = 0; k < 3; k++) {
        const v00 = valor(x0, y0, k);
        const v10 = valor(x0 + 1, y0, k);
        const v01 = valor(x0, y0 + 1, k);
        const v11 = valor(x0 + 1, y0 + 1, k);
        salida[(v * L + u) * 3 + k] = Math.round(v00 * (1 - fx) * (1 - fy) + v10 * fx * (1 - fy) + v01 * (1 - fx) * fy + v11 * fx * fy);
      }
    }
  }
  return salida;
}

/** Entrada de SFace: la cara alineada en RGB, valores 0-255, canales separados (1×3×112×112). */
export function entradaSface(cara: Uint8Array): Float32Array {
  const L = LADO_SFACE;
  const t = new Float32Array(3 * L * L);
  for (let i = 0; i < L * L; i++) for (let k = 0; k < 3; k++) t[k * L * L + i] = cara[i * 3 + k];
  return t;
}

/** Coseno entre dos vectores (1: la misma dirección). */
export function coseno(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i] * b[i];
    aa += a[i] * a[i];
    bb += b[i] * b[i];
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0;
}

/**
 * Persona de una cara: la de la foto de referencia más parecida, si llega al umbral; si dos
 * personas quedan casi igual de cerca (menos de `margen`), no se decide.
 */
export function quienEs(vector: ArrayLike<number>, referencias: Map<string, ArrayLike<number>[]>, umbral = UMBRAL_MISMA_PERSONA, margen = 0.05): string | null {
  const parecidos = [...referencias].map(([nombre, vs]) => ({ nombre, parecido: Math.max(...vs.map((v) => coseno(vector, v))) })).sort((a, b) => b.parecido - a.parecido);
  const [primero, segundo] = parecidos;
  if (!primero || primero.parecido < umbral) return null;
  if (segundo && primero.parecido - segundo.parecido < margen && segundo.parecido >= umbral) return null;
  return primero.nombre;
}
