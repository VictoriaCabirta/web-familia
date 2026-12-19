// Motor del reconocimiento de caras (lo usa buscar-personas): ejecuta YuNet y SFace con
// onnxruntime-web, que funciona en WebAssembly. Se usa en vez de onnxruntime-node porque la
// versión de Windows de onnxruntime-node lleva telemetría de Windows (TraceLogging) que la librería
// de Node no deja apagar; el WebAssembly no puede llegar al sistema: solo hace lo que le deja Node,
// que tiene la red bloqueada.
//
// No guarda nada: cada foto se reduce en memoria y sus vectores se devuelven a quien llama.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import sharp from 'sharp';
import { alinearCara, type Cara, carasDeYunet, entradaSface, entradaYunet, escalarCara, LADO_SFACE, LADO_YUNET } from '../src/lib/caras.ts';

/** Lado largo al que se reduce cada foto para alinear las caras. */
const LADO_TRABAJO = 1600;
/**
 * Caras más pequeñas que esto (en la foto reducida a 1600 px) no se comparan: no hay detalle
 * suficiente. Con caras de unos 30 px, SFace aún reconoce bien (comprobado con OpenCV).
 */
export const LADO_MINIMO_CARA = 24;

export interface CaraEncontrada {
  cara: Cara;
  vector: Float32Array;
}

export async function cargarMotor(carpetaModelos: string, umbralDeteccion = 0.9) {
  const ort = createRequire(import.meta.url)('onnxruntime-web') as typeof import('onnxruntime-web');
  ort.env.wasm.numThreads = 1; // sin hilos aparte
  ort.env.logLevel = 'error';
  const opciones = { executionProviders: ['wasm'], logSeverityLevel: 3 as const };
  const yunet = await ort.InferenceSession.create(await readFile(join(carpetaModelos, 'yunet.onnx')), opciones);
  const sface = await ort.InferenceSession.create(await readFile(join(carpetaModelos, 'sface.onnx')), opciones);

  async function vectorDe(rgb: Uint8Array, ancho: number, alto: number, cara: Cara): Promise<Float32Array> {
    const alineada = alinearCara(rgb, ancho, alto, cara.puntos);
    const r = await sface.run({ data: new ort.Tensor('float32', entradaSface(alineada), [1, 3, LADO_SFACE, LADO_SFACE]) });
    return new Float32Array(r.fc1.data as Float32Array);
  }

  /** Caras de una foto (de lado al menos LADO_MINIMO_CARA) con su vector. */
  async function caras(ruta: string): Promise<CaraEncontrada[]> {
    const grande = await sharp(ruta)
      .autoOrient()
      .resize(LADO_TRABAJO, LADO_TRABAJO, { fit: 'inside', withoutEnlargement: true })
      .removeAlpha()
      .toColourspace('srgb')
      .raw()
      .toBuffer({ resolveWithObject: true });
    const pequeña = await sharp(grande.data, { raw: grande.info })
      .resize(LADO_YUNET, LADO_YUNET, { fit: 'inside', withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const salidas = await yunet.run({ input: new ort.Tensor('float32', entradaYunet(new Uint8Array(pequeña.data), pequeña.info.width, pequeña.info.height), [1, 3, LADO_YUNET, LADO_YUNET]) });
    const escala = grande.info.width / pequeña.info.width;
    const rgb = new Uint8Array(grande.data);
    const encontradas: CaraEncontrada[] = [];
    for (const c of carasDeYunet(Object.fromEntries(Object.entries(salidas).map(([k, v]) => [k, v.data as Float32Array])), umbralDeteccion)) {
      const cara = escalarCara(c, escala);
      if (Math.min(cara.ancho, cara.alto) < LADO_MINIMO_CARA) continue;
      encontradas.push({ cara, vector: await vectorDe(rgb, grande.info.width, grande.info.height, cara) });
    }
    return encontradas;
  }

  return { caras };
}
