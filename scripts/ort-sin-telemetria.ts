// Hace que transformers.js use onnxruntime-web (WebAssembly) en vez de onnxruntime-node.
// Se importa ANTES que @huggingface/transformers (analizar-fotos y descargar-modelo).
//
// Por qué: la versión de Windows de onnxruntime-node lleva telemetría de Windows (TraceLogging,
// «Microsoft.ML.ONNXRuntime») y la librería de Node no deja apagarla; la variable
// ORT_DISABLE_TELEMETRY no la lee (comprobado el 19-dic-2026). El WebAssembly no puede llegar al
// sistema: solo hace lo que le deja Node.
//
// Cómo: transformers.js hace require('onnxruntime-node') al importarse. Un gancho de módulos de
// Node lo redirige a ESTE onnxruntime-web (el del proyecto, con la ruta exacta: transformers.js
// trae otra copia suya), así que la DLL no llega a cargarse. onnxruntime-web acepta el mismo
// «cpu» que transformers.js pide en Node. Los ficheros .wasm se leen de node_modules (si no,
// transformers.js los pediría a un CDN, y con la red bloqueada fallaría).
// sinOnnxruntimeNode() comprueba, con el informe del propio proceso, que la DLL no está cargada.
import { createRequire, registerHooks } from 'node:module';
import { dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const requerir = createRequire(import.meta.url);
const rutaOrtWeb = requerir.resolve('onnxruntime-web');
registerHooks({
  resolve(especificador, contexto, siguiente) {
    return siguiente(especificador === 'onnxruntime-node' ? rutaOrtWeb : especificador, contexto); // require() quiere una ruta, no una URL
  },
});

const ort = requerir(rutaOrtWeb) as typeof import('onnxruntime-web');
ort.env.wasm.wasmPaths = pathToFileURL(dirname(rutaOrtWeb) + '/').href;

/** Nombre del motor, para guardarlo con lo calculado (no mezclar vectores de motores distintos). */
export const MOTOR_ONNX = `onnxruntime-web ${ort.env.versions?.web ?? '?'}`;

/** true si este proceso no ha cargado la DLL de onnxruntime-node (ni su enlace con Node). */
export function sinOnnxruntimeNode(): boolean {
  const informe = process.report.getReport() as { sharedObjects?: string[] };
  return !(informe.sharedObjects ?? []).some((f) => /[\\/](onnxruntime\.dll|onnxruntime_binding\.node|libonnxruntime[^\\/]*)$/i.test(f));
}
