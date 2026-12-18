// Miniaturas de las fotos, compartidas por revisar-fotos y ver-calendario.
// Se guardan en privado/cache-fotos/miniaturas/ con un nombre sacado de la ruta, así que
// cada foto se reduce una sola vez aunque la usen las dos páginas.
import { createHash } from 'node:crypto';
import { access, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import sharp from 'sharp';

export const VIDEOS = /\.(mp4|mov|m4v|3gp|avi)$/i;

export const existe = (p: string) => access(p).then(() => true, () => false);

export const nombreMiniatura = (ruta: string) => `${createHash('sha1').update(ruta).digest('hex').slice(0, 20)}.jpg`;

/** Hace las miniaturas que falten. Devuelve cuántas se hicieron y qué rutas no tienen (vídeos o fotos que no se pudieron leer). */
export async function hacerMiniaturas(origen: string, carpeta: string, rutas: Iterable<string>) {
  await mkdir(carpeta, { recursive: true });
  let hechas = 0;
  const sinMiniatura = new Set<string>();
  for (const ruta of rutas) {
    if (VIDEOS.test(ruta)) {
      sinMiniatura.add(ruta);
      continue;
    }
    const salida = join(carpeta, nombreMiniatura(ruta));
    if (await existe(salida)) continue;
    try {
      await sharp(join(origen, ruta))
        .rotate()
        .resize(240, 240, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 70 })
        .toFile(salida);
    } catch {
      sinMiniatura.add(ruta);
    }
    if (++hechas % 500 === 0) console.log(`  ${hechas} miniaturas...`);
  }
  return { hechas, sinMiniatura };
}
