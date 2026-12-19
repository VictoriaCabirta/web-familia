// Descarga el modelo CLIP que usa analizar-fotos, para que después funcione sin conexión.
// Es el único paso con red y no lee ninguna foto: solo baja los pesos públicos del modelo
// desde Hugging Face a node_modules/@huggingface/transformers/.cache/.
//
//   npm run descargar-modelo
//   npm run descargar-modelo -- --modelo Xenova/clip-vit-base-patch16
//
// Primero se carga onnxruntime-web (ver ort-sin-telemetria.ts): onnxruntime-node, con telemetría
// en Windows, no se carga tampoco aquí.
import './ort-sin-telemetria.ts';
import {
  AutoProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
} from '@huggingface/transformers';

const i = process.argv.indexOf('--modelo');
const MODELO = i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : 'Xenova/clip-vit-base-patch16';

console.log(`Descargando ${MODELO}...`);
await AutoProcessor.from_pretrained(MODELO);
await AutoTokenizer.from_pretrained(MODELO);
await CLIPVisionModelWithProjection.from_pretrained(MODELO);
await CLIPTextModelWithProjection.from_pretrained(MODELO);
console.log('Listo. analizar-fotos ya puede funcionar sin conexión.');
