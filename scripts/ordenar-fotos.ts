// Lee las fotos y vídeos de privado/google-fotos/ (por ejemplo, una exportación de Google Takeout),
// averigua la fecha de cada una y las ordena en un calendario, desde la foto más antigua.
// Detecta también las fotos repetidas (que salen una sola vez en el calendario) y las
// separa de las ráfagas y de las que solo se parecen (ver src/lib/repetidas.ts).
// El resultado se guarda en privado/calendario-fotos.json: no se publica nada.
//
//   npm run ordenar-fotos
//   npm run ordenar-fotos -- --zona Europe/Madrid --rafaga 10 --parecidas 10
//   npm run ordenar-fotos -- --años 15   (opcional: solo hasta hace 15 años)
//   npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"   (otra carpeta, relativa al proyecto;
//                                                                     sin --origen, la de la última vez)
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import exifr from 'exifr';
import sharp from 'sharp';
import { hoyLocal } from '../src/lib/fecha.ts';
import {
  agruparPorDia,
  buscarJsonTakeout,
  elegirFecha,
  fechaCorregida,
  fechaDeExif,
  fechaDeInstante,
  fechaDeNombre,
  fechaDeTakeout,
  instanteLocal,
  type FechaFoto,
  type FotoFechada,
} from '../src/lib/fotos-fecha.ts';
import {
  agruparParecidasPorHuella,
  agruparRafagas,
  agruparRepetidas,
  aplicarDecisiones,
  colorDeMiniatura,
  type Decision,
  Decisiones,
  dhashDeGrises,
  diferenciaColor,
  distancia,
  diferenciaMiniaturas,
  paresCandidatos,
  principalDeCopias,
  traducirDecisiones,
  type Huella,
} from '../src/lib/repetidas.ts';
import { camaraDe, type Lugar, lugarDeTakeout, lugarValido } from '../src/lib/senales-fotos.ts';
import { instanteDeVideo } from '../src/lib/video-fecha.ts';

const EXTENSIONES = /\.(jpe?g|png|webp|gif|heic|heif|mp4|mov|m4v|3gp|avi)$/i;
const VIDEOS = /\.(mp4|mov|m4v|3gp|avi)$/i;

// Opciones válidas. Cualquier otra cosa (p. ej. «-origin» en vez de «--origen») es un error:
// si se ignorase, el script trabajaría con la carpeta por defecto sin que nadie se diera cuenta.
const OPCIONES = ['origen', 'años', 'zona', 'rafaga', 'rafaga-bits', 'rafaga-color', 'parecidas', 'color'];
{
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i += 2) {
    const nombre = args[i].startsWith('--') ? args[i].slice(2) : null;
    if (!nombre || !OPCIONES.includes(nombre) || args[i + 1] === undefined || args[i + 1].startsWith('--')) {
      console.error(`✗ Opción no válida: «${args[i]}». Las opciones son: ${OPCIONES.map((o) => `--${o} <valor>`).join(', ')}.`);
      console.error('  Ejemplo: npm run ordenar-fotos -- --origen "privado/fotos/Fotos y videos"');
      process.exit(1);
    }
  }
}

function opcion(nombre: string, porDefecto: string): string {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

const años = opcion('años', '') ? Number(opcion('años', '')) : undefined;
const zona = opcion('zona', 'Europe/Madrid');
const segundosRafaga = Number(opcion('rafaga', '10'));
const bitsParecidas = Number(opcion('parecidas', '10'));
// Calibrado con las fotos de la familia (solo con totales, el 18-dic-2026): dos fotos al azar
// están a unos 32 bits de dHash y 65 de color (mediana), y el 90 % a más de 26 bits y 46 de color.
// Ráfaga: se corta entre dos fotos seguidas que parecen tan distintas como dos al azar.
const bitsRafaga = Number(opcion('rafaga-bits', '26'));
const colorRafaga = Number(opcion('rafaga-color', '40'));
// Parecidas: además del dHash, colores parecidos (antes juntaba escenas con la misma luz y otros colores).
const colorParecidas = Number(opcion('color', '35'));
const raiz = fileURLToPath(new URL('../', import.meta.url));
const destino = join(raiz, 'privado', 'calendario-fotos.json');
// Sin --origen, la carpeta de la última vez (o privado/google-fotos/ la primera).
const anterior: string | undefined = await readFile(destino, 'utf8').then((t) => JSON.parse(t).origen, () => undefined);
const origen = process.argv.includes('--origen') ? join(raiz, opcion('origen', '')) : (anterior ?? join(raiz, 'privado', 'google-fotos'));
const ficheroCache = join(raiz, 'privado', 'cache-fotos', 'huellas.json');

async function listar(carpeta: string): Promise<string[]> {
  const entradas = await readdir(carpeta, { withFileTypes: true, recursive: true }).catch(() => null);
  if (!entradas) {
    console.error(`✗ No existe ${relative(raiz, carpeta)}/. Pon ahí las fotos (o la carpeta de Google Takeout).`);
    process.exit(1);
  }
  return entradas.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

interface DatosExif {
  fecha: FechaFoto | null;
  /** Cámara que hizo la foto (para analizar-fotos). */
  camara: string | null;
  /** Lugar (GPS) de la foto (para analizar-fotos). */
  lugar: Lugar | null;
}

async function leerExif(ruta: string): Promise<DatosExif> {
  try {
    const t = await exifr.parse(ruta, {
      pick: ['DateTimeOriginal', 'CreateDate', 'SubSecTimeOriginal', 'Make', 'Model', 'GPSLatitude', 'GPSLatitudeRef', 'GPSLongitude', 'GPSLongitudeRef'],
      reviveValues: false,
    });
    return {
      fecha: fechaDeExif(t?.DateTimeOriginal, t?.SubSecTimeOriginal) ?? fechaDeExif(t?.CreateDate),
      camara: camaraDe(t?.Make, t?.Model),
      lugar: lugarValido(t?.latitude, t?.longitude),
    };
  } catch {
    return { fecha: null, camara: null, lugar: null }; // imagen sin EXIF o formato que exifr no entiende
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

async function leerTakeout(ruta: string, jsonsDeCarpeta: string[]): Promise<{ fecha: FechaFoto | null; lugar: Lugar | null }> {
  const json = buscarJsonTakeout(basename(ruta), jsonsDeCarpeta);
  if (!json) return { fecha: null, lugar: null };
  try {
    const datos = JSON.parse(await readFile(join(dirname(ruta), json), 'utf8'));
    return { fecha: fechaDeTakeout(datos, zona), lugar: lugarDeTakeout(datos) };
  } catch {
    return { fecha: null, lugar: null };
  }
}

// Fechas corregidas a mano desde la página del calendario (las escribe escribir-en-fotos).
const corregidas: Record<string, string> = await readFile(join(raiz, 'privado', 'fechas-corregidas.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .then((d) => (d.origen === origen ? d.fechas : {}), () => ({}));

const ficheros = await listar(origen);
const jsonsPorCarpeta = new Map<string, string[]>();
for (const f of ficheros) {
  if (!f.endsWith('.json')) continue;
  const lista = jsonsPorCarpeta.get(dirname(f)) ?? [];
  lista.push(basename(f));
  jsonsPorCarpeta.set(dirname(f), lista);
}

// ── Huellas (en caché: decodificar miles de fotos tarda) ─────────────────────

interface EnCache {
  tamaño: number;
  fecha: number;
  dhash: string | null;
  /** Huella de color (8×8 RGB en base64); null si no se pudo leer la imagen. */
  color?: string | null;
  pixeles: number;
  sha?: string;
}
const cache: Record<string, EnCache> = await readFile(ficheroCache, 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => ({}));

async function huellaVisual(ruta: string): Promise<{ dhash: string | null; color: string | null; pixeles: number }> {
  try {
    const imagen = sharp(ruta).rotate();
    const { width = 0, height = 0 } = await imagen.metadata();
    const gris = await imagen.clone().greyscale().resize(9, 8, { fit: 'fill' }).raw().toBuffer();
    const rgb = await imagen.clone().resize(8, 8, { fit: 'fill' }).removeAlpha().toColourspace('srgb').raw().toBuffer();
    return { dhash: dhashDeGrises(gris), color: colorDeMiniatura(rgb), pixeles: width * height };
  } catch {
    return { dhash: null, color: null, pixeles: 0 }; // p. ej. HEIC, que sharp no siempre abre
  }
}

function sha256(ruta: string): Promise<string> {
  return new Promise((resolver, fallar) => {
    const h = createHash('sha256');
    createReadStream(ruta)
      .on('data', (d) => h.update(d))
      .on('end', () => resolver(h.digest('hex')))
      .on('error', fallar);
  });
}

// ── 1. Fecha y huella de cada fichero ────────────────────────────────────────

interface Fichero {
  ruta: string; // relativa a privado/google-fotos/
  video: boolean;
  fecha: FechaFoto | null;
  cache: EnCache;
  camara: string | null;
  lugar: Lugar | null;
}

const imagenes = ficheros.filter((f) => EXTENSIONES.test(f));
const lista: Fichero[] = [];
for (const [n, ruta] of imagenes.entries()) {
  const video = VIDEOS.test(ruta);
  const exif = video ? { fecha: await leerFechaVideo(ruta), camara: null, lugar: null } : await leerExif(ruta);
  const takeout = await leerTakeout(ruta, jsonsPorCarpeta.get(dirname(ruta)) ?? []);
  const fecha = elegirFecha(
    fechaCorregida(corregidas[relative(origen, ruta).replaceAll('\\', '/')]),
    exif.fecha,
    takeout.fecha,
    fechaDeNombre(basename(ruta)),
  );
  const rel = relative(origen, ruta).replaceAll('\\', '/');
  const s = await stat(ruta);
  let c = cache[rel];
  // La huella de color se añadió después: las fotos que no la tienen se vuelven a leer una vez.
  if (!c || c.tamaño !== s.size || c.fecha !== s.mtimeMs || (!video && c.color === undefined)) {
    const visual = video ? { dhash: null, color: null, pixeles: 0 } : await huellaVisual(ruta);
    c = cache[rel] = { tamaño: s.size, fecha: s.mtimeMs, ...visual };
  }
  lista.push({ ruta: rel, video, fecha, cache: c, camara: exif.camara, lugar: exif.lugar ?? takeout.lugar });
  if ((n + 1) % 500 === 0) console.log(`  ${n + 1}/${imagenes.length}...`);
}

// El SHA-256 solo hace falta entre ficheros del mismo tamaño (si no, no pueden ser idénticos).
const porTamaño = new Map<number, Fichero[]>();
for (const f of lista) porTamaño.set(f.cache.tamaño, [...(porTamaño.get(f.cache.tamaño) ?? []), f]);
for (const grupo of porTamaño.values()) {
  if (grupo.length < 2) continue;
  for (const f of grupo) f.cache.sha ??= await sha256(join(origen, f.ruta));
}

await mkdir(dirname(ficheroCache), { recursive: true });
await writeFile(ficheroCache, JSON.stringify(cache));

// ── 2. Repetidas: se queda una por grupo ─────────────────────────────────────

const huellas: Huella[] = lista.map((f) => ({
  sha: f.cache.sha ?? null,
  dhash: f.cache.dhash,
  instanteCamara: f.fecha?.origen === 'exif' ? instanteLocal(f.fecha) : null,
}));
const PRIORIDAD_ORIGEN = { corregida: 0, exif: 0, video: 0, takeout: 1, nombre: 2 } as const;
const prioridad = (f: Fichero) => (f.fecha ? PRIORIDAD_ORIGEN[f.fecha.origen] : 3);

/** La copia que se queda: más resolución, mejor fecha, la editada, la de ruta más corta. */
function mejorCopia(a: Fichero, b: Fichero): number {
  return (
    b.cache.pixeles - a.cache.pixeles ||
    prioridad(a) - prioridad(b) ||
    Number(/-(edited|editado)/i.test(b.ruta)) - Number(/-(edited|editado)/i.test(a.ruta)) ||
    a.ruta.length - b.ruta.length ||
    a.ruta.localeCompare(b.ruta)
  );
}

// Los pares candidatos (pocos) se confirman con miniaturas en color de 64×64, que sí ven
// un dibujo o un texto añadido que el dHash de 9×8 no distingue.
async function miniatura(ruta: string): Promise<Uint8Array | null> {
  try {
    return await sharp(ruta).rotate().resize(64, 64, { fit: 'fill' }).removeAlpha().raw().toBuffer();
  } catch {
    return null;
  }
}
const miniaturas = new Map<number, Uint8Array | null>();
for (const par of paresCandidatos(huellas)) {
  for (const i of par) if (!miniaturas.has(i)) miniaturas.set(i, await miniatura(join(origen, lista[i].ruta)));
}
const mismaImagen = (i: number, j: number) => {
  const [a, b] = [miniaturas.get(i), miniaturas.get(j)];
  // Calibrado: copia de WhatsApp reducida y recomprimida 0,05 %; la misma imagen con
  // unas líneas de colores encima, 4,5 %.
  return !a || !b || diferenciaMiniaturas(a, b) <= 0.01;
};

const repetidas: { principal: string; copias: string[]; motivo: string }[] = [];
const copiasDe = new Map<Fichero, string[]>();
const esCopia = new Set<Fichero>();
for (const g of agruparRepetidas(huellas, { confirmar: mismaImagen })) {
  const miembros = g.indices.map((i) => lista[i]).sort(mejorCopia);
  const [principal, ...copias] = miembros;
  // La fecha más fiable del grupo (la copia de WhatsApp no tiene EXIF; el original, sí).
  principal.fecha = elegirFecha(...miembros.map((m) => m.fecha));
  copias.forEach((c) => esCopia.add(c));
  copiasDe.set(principal, copias.map((c) => c.ruta));
  repetidas.push({ principal: principal.ruta, copias: copias.map((c) => c.ruta), motivo: g.motivo });
}
const unicas = lista.filter((f) => !esCopia.has(f));

// ── 3. Ráfagas y parecidas (entre las que no son copias) ────────────────────

// Decisiones de quien revisa (página revisar-fotos → npm run guardar-decisiones): mandan sobre las reglas.
const decisionesGuardadas: { origen?: string; decisiones?: (Decision & { seccion: string })[] } = await readFile(
  join(raiz, 'privado', 'decisiones-grupos.json'),
  'utf8',
).then((t) => JSON.parse(t), () => ({}));
// Si una foto de una decisión es ahora copia repetida de otra, cuenta su principal (la que se queda).
const traduccion = traducirDecisiones(decisionesGuardadas.origen === origen ? (decisionesGuardadas.decisiones ?? []) : [], principalDeCopias(repetidas));
const deSeccion = (s: string) => new Decisiones(traduccion.decisiones.filter((d) => d.seccion === s));
const decisionesRafagas = deSeccion('rafagas');
const decisionesParecidas = deSeccion('parecidas');
const porRutaUnica = new Map(unicas.map((f) => [f.ruta, f]));

/** ¿Parecen la misma escena? Sin huella (vídeos, HEIC) no se puede saber: se da por buena. */
const mismaEscena = (a: Fichero, b: Fichero) =>
  !a.cache.dhash || !b.cache.dhash || !a.cache.color || !b.cache.color ||
  distancia(a.cache.dhash, b.cache.dhash) <= bitsRafaga || diferenciaColor(a.cache.color, b.cache.color) <= colorRafaga;
// Solo la hora de la cámara sirve para ráfagas: la de Takeout o la del nombre suele ser la de
// subida o recepción, y junta fotos distintas que llegaron a la vez.
const HORA_DE_CAMARA = new Set(['exif', 'video', 'corregida']);

const rafagaDe = new Map<Fichero, number>();
const rafagas = aplicarDecisiones(
  agruparRafagas(
    unicas.map((f) => (f.fecha && HORA_DE_CAMARA.has(f.fecha.origen) ? instanteLocal(f.fecha) : null)),
    segundosRafaga,
    (a, b) => mismaEscena(unicas[a], unicas[b]),
  ).map((indices) => indices.map((i) => unicas[i].ruta)),
  decisionesRafagas,
)
  .map((rutas) =>
    rutas
      .map((r) => porRutaUnica.get(r)!)
      .filter(Boolean)
      .sort((a, b) => (a.fecha ? instanteLocal(a.fecha) ?? 0 : 0) - (b.fecha ? instanteLocal(b.fecha) ?? 0 : 0)),
  )
  .filter((fotos) => fotos.length > 1 && fotos[0].fecha)
  .map((fotos, n) => {
  fotos.forEach((f) => rafagaDe.set(f, n));
  return {
    dia: fotos[0].fecha!.dia,
    desde: fotos[0].fecha!.hora,
    hasta: fotos.at(-1)!.fecha!.hora,
    fotos: fotos.map((f) => f.ruta),
  };
});

const parecidaDe = new Map<Fichero, number>();
// En orden cronológico, para que cada grupo tome como referencia su foto más antigua.
const cronologicas = [...unicas].sort(
  (a, b) => (a.fecha ? instanteLocal(a.fecha) ?? 0 : Infinity) - (b.fecha ? instanteLocal(b.fecha) ?? 0 : Infinity),
);
const parecidas = aplicarDecisiones(
  agruparParecidasPorHuella(
    cronologicas.map((f) => f.cache.dhash),
    {
      hasta: bitsParecidas,
      separar: (i, j) => {
        const [a, b] = [cronologicas[i], cronologicas[j]];
        if (rafagaDe.has(a) && rafagaDe.get(a) === rafagaDe.get(b)) return true; // ya van juntas en su ráfaga
        if (a.cache.color && b.cache.color && diferenciaColor(a.cache.color, b.cache.color) > colorParecidas) return true;
        return decisionesParecidas.separadas(a.ruta, b.ruta);
      },
    },
  ).map((indices) => indices.map((i) => cronologicas[i].ruta)),
  decisionesParecidas,
).map((rutas, n) => {
  const fotos = rutas
    .map((r) => porRutaUnica.get(r)!)
    .filter(Boolean)
    .sort((a, b) => (a.fecha?.dia ?? '~').localeCompare(b.fecha?.dia ?? '~'));
  fotos.forEach((f) => parecidaDe.set(f, n));
  return fotos.map((f) => f.ruta);
});

// ── 4. Calendario ────────────────────────────────────────────────────────────

const fechadas: FotoFechada[] = [];
const sinFecha: string[] = [];
const porRuta = new Map(unicas.map((f) => [f.ruta, f]));
for (const f of unicas) {
  if (f.fecha) fechadas.push({ ruta: f.ruta, video: f.video, ...f.fecha });
  else sinFecha.push(f.ruta);
}

const calendario = agruparPorDia(fechadas, hoyLocal(), años);

await writeFile(
  destino,
  JSON.stringify(
    {
      origen,
      desde: calendario.desde,
      hasta: calendario.hasta,
      dias: Object.fromEntries(
        [...calendario.dias].map(([dia, fotos]) => [
          dia,
          fotos.map(({ ruta, hora, origen, video }) => {
            const f = porRuta.get(ruta)!;
            return {
              ruta,
              hora,
              origen,
              video,
              copias: copiasDe.get(f)?.length || undefined,
              rafaga: rafagaDe.get(f),
              parecidas: parecidaDe.get(f),
              // Para analizar-fotos (no se usan para ordenar):
              camara: f.camara ?? undefined,
              lugar: f.lugar ?? undefined,
            };
          }),
        ]),
      ),
      fueraDeRango: calendario.fueraDeRango,
      sinFecha,
      repetidas,
      rafagas,
      parecidas,
    },
    null,
    2,
  ),
);

// Resumen
const porOrigen = { corregida: 0, exif: 0, video: 0, takeout: 0, nombre: 0 };
for (const f of fechadas) porOrigen[f.origen]++;
const porAño = new Map<string, number>();
for (const [dia, fotos] of calendario.dias) porAño.set(dia.slice(0, 4), (porAño.get(dia.slice(0, 4)) ?? 0) + fotos.length);

const nVideos = imagenes.filter((f) => VIDEOS.test(f)).length;
const nCopias = repetidas.reduce((n, r) => n + r.copias.length, 0);
console.log(`${imagenes.length - nVideos} fotos y ${nVideos} vídeos en ${relative(raiz, origen)}/`);
console.log(`  repetidas: ${nCopias} copias de ${repetidas.length} fotos (no salen en el calendario)`);
console.log(`  ráfagas: ${rafagas.length} · grupos de parecidas: ${parecidas.length}`);
console.log(`  fecha corregida a mano: ${porOrigen.corregida} · por EXIF: ${porOrigen.exif} · por el vídeo: ${porOrigen.video} · por Takeout: ${porOrigen.takeout} · por nombre: ${porOrigen.nombre}`);
console.log(`  sin fecha: ${sinFecha.length} · fuera de rango: ${calendario.fueraDeRango.length}`);
if (traduccion.traducidas || traduccion.descartadas)
  console.log(`  decisiones con fotos que ahora son copias repetidas: ${traduccion.traducidas} pasan a su principal${traduccion.descartadas ? ` · ${traduccion.descartadas} ya no tienen sentido (eran sobre la misma foto) y no se aplican` : ''}`);
console.log(`  con cámara conocida: ${unicas.filter((f) => f.camara).length} · con lugar (GPS): ${unicas.filter((f) => f.lugar).length}`);
console.log(`Calendario del ${calendario.desde} al ${calendario.hasta}: ${calendario.dias.size} días con fotos`);
for (const [año, n] of [...porAño].sort()) console.log(`  ${año}: ${n}`);
console.log(`→ ${relative(raiz, destino)}`);
