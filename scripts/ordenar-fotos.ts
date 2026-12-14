// Lee las fotos y vídeos de privado/google-fotos/ (por ejemplo, una exportación de Google Takeout),
// averigua la fecha de cada una y las ordena en un calendario de hasta 15 años atrás.
// El resultado se guarda en privado/calendario-fotos.json: no se publica nada.
//
//   npm run ordenar-fotos
//   npm run ordenar-fotos -- --años 10 --zona Europe/Madrid
import { open, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import { hoyLocal } from '../src/lib/fecha.ts';
import {
  agruparPorDia,
  buscarJsonTakeout,
  elegirFecha,
  fechaDeExif,
  fechaDeInstante,
  fechaDeNombre,
  fechaDeTakeout,
  type FechaFoto,
  type FotoFechada,
} from '../src/lib/fotos-fecha.ts';
import { instanteDeVideo } from '../src/lib/video-fecha.ts';

const EXTENSIONES = /\.(jpe?g|png|webp|heic|heif|mp4|mov|m4v|3gp)$/i;
const VIDEOS = /\.(mp4|mov|m4v|3gp)$/i;

function opcion(nombre: string, porDefecto: string): string {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

const años = Number(opcion('años', '15'));
const zona = opcion('zona', 'Europe/Madrid');
const raiz = fileURLToPath(new URL('../', import.meta.url));
const origen = join(raiz, 'privado', 'google-fotos');
const destino = join(raiz, 'privado', 'calendario-fotos.json');

async function listar(carpeta: string): Promise<string[]> {
  const entradas = await readdir(carpeta, { withFileTypes: true, recursive: true }).catch(() => null);
  if (!entradas) {
    console.error(`✗ No existe ${relative(raiz, carpeta)}/. Pon ahí las fotos (o la carpeta de Google Takeout).`);
    process.exit(1);
  }
  return entradas.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

async function leerExif(ruta: string): Promise<FechaFoto | null> {
  try {
    const t = await exifr.parse(ruta, { pick: ['DateTimeOriginal', 'CreateDate'], reviveValues: false });
    return fechaDeExif(t?.DateTimeOriginal) ?? fechaDeExif(t?.CreateDate);
  } catch {
    return null; // imagen sin EXIF o formato que exifr no entiende
  }
}

async function leerFechaVideo(ruta: string): Promise<FechaFoto | null> {
  const f = await open(ruta, 'r');
  try {
    const { size } = await f.stat();
    const ms = await instanteDeVideo(async (posicion, longitud) => {
      const b = Buffer.alloc(longitud);
      const { bytesRead } = await f.read(b, 0, longitud, posicion);
      return b.subarray(0, bytesRead);
    }, size);
    return ms === null ? null : fechaDeInstante(ms, zona, 'video');
  } catch {
    return null;
  } finally {
    await f.close();
  }
}

async function leerTakeout(ruta: string, jsonsDeCarpeta: string[]): Promise<FechaFoto | null> {
  const json = buscarJsonTakeout(basename(ruta), jsonsDeCarpeta);
  if (!json) return null;
  try {
    return fechaDeTakeout(JSON.parse(await readFile(join(dirname(ruta), json), 'utf8')), zona);
  } catch {
    return null;
  }
}

const ficheros = await listar(origen);
const jsonsPorCarpeta = new Map<string, string[]>();
for (const f of ficheros) {
  if (!f.endsWith('.json')) continue;
  const lista = jsonsPorCarpeta.get(dirname(f)) ?? [];
  lista.push(basename(f));
  jsonsPorCarpeta.set(dirname(f), lista);
}

const fechadas: FotoFechada[] = [];
const sinFecha: string[] = [];
const imagenes = ficheros.filter((f) => EXTENSIONES.test(f));
for (const ruta of imagenes) {
  const fecha = elegirFecha(
    VIDEOS.test(ruta) ? await leerFechaVideo(ruta) : await leerExif(ruta),
    await leerTakeout(ruta, jsonsPorCarpeta.get(dirname(ruta)) ?? []),
    fechaDeNombre(basename(ruta)),
  );
  const rel = relative(origen, ruta).replaceAll('\\', '/');
  if (fecha) fechadas.push({ ruta: rel, video: VIDEOS.test(ruta), ...fecha });
  else sinFecha.push(rel);
}

const calendario = agruparPorDia(fechadas, hoyLocal(), años);

await writeFile(
  destino,
  JSON.stringify(
    {
      desde: calendario.desde,
      hasta: calendario.hasta,
      dias: Object.fromEntries(
        [...calendario.dias].map(([dia, fotos]) => [dia, fotos.map(({ ruta, hora, origen, video }) => ({ ruta, hora, origen, video }))]),
      ),
      fueraDeRango: calendario.fueraDeRango,
      sinFecha,
    },
    null,
    2,
  ),
);

// Resumen
const porOrigen = { exif: 0, video: 0, takeout: 0, nombre: 0 };
for (const f of fechadas) porOrigen[f.origen]++;
const porAño = new Map<string, number>();
for (const [dia, fotos] of calendario.dias) porAño.set(dia.slice(0, 4), (porAño.get(dia.slice(0, 4)) ?? 0) + fotos.length);

const nVideos = imagenes.filter((f) => VIDEOS.test(f)).length;
console.log(`${imagenes.length - nVideos} fotos y ${nVideos} vídeos en ${relative(raiz, origen)}/`);
console.log(`  fecha por EXIF: ${porOrigen.exif} · por el vídeo: ${porOrigen.video} · por Takeout: ${porOrigen.takeout} · por nombre: ${porOrigen.nombre}`);
console.log(`  sin fecha: ${sinFecha.length} · fuera de rango: ${calendario.fueraDeRango.length}`);
console.log(`Calendario del ${calendario.desde} al ${calendario.hasta}: ${calendario.dias.size} días con fotos`);
for (const [año, n] of [...porAño].sort()) console.log(`  ${año}: ${n}`);
console.log(`→ ${relative(raiz, destino)}`);
