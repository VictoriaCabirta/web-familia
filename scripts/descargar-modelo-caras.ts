// Descarga los modelos de caras que usa buscar-personas, para que después funcione sin conexión.
// Es el único paso con red y no lee ninguna foto: solo baja los pesos públicos de OpenCV Zoo
// (licencia Apache-2.0) a privado/modelos-caras/ y comprueba que son los esperados.
//
//   npm run descargar-modelo-caras
//
//   - YuNet (face_detection_yunet_2023mar): encuentra las caras y sus ojos, nariz y boca.
//   - SFace (face_recognition_sface_2021dec): convierte cada cara en 128 números para compararla.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MODELOS_CARAS } from '../src/lib/caras.ts';

const carpeta = join(fileURLToPath(new URL('../', import.meta.url)), 'privado', 'modelos-caras');
await mkdir(carpeta, { recursive: true });
const huella = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');
for (const m of MODELOS_CARAS) {
  const destino = join(carpeta, m.fichero);
  const ya = await readFile(destino).catch(() => null);
  if (ya && huella(ya) === m.sha256) {
    console.log(`✓ ${m.fichero}: ya estaba`);
    continue;
  }
  console.log(`Descargando ${m.fichero}...`);
  const r = await fetch(m.url);
  if (!r.ok) {
    console.error(`✗ No se ha podido descargar ${m.fichero} (${r.status}).`);
    process.exit(1);
  }
  const b = new Uint8Array(await r.arrayBuffer());
  if (huella(b) !== m.sha256) {
    console.error(`✗ ${m.fichero} no es el fichero esperado (su huella SHA-256 no coincide): no se guarda.`);
    process.exit(1);
  }
  await writeFile(destino, b);
  console.log(`✓ ${m.fichero} (${(b.length / 1024 / 1024).toFixed(1)} MB)`);
}
console.log('Listo. buscar-personas ya puede funcionar sin conexión (y no ha leído ninguna foto).');
