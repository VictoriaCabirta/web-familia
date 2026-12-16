// Analiza el contenido de las fotos (y de un fotograma de cada vídeo) con CLIP, en local
// y SIN CONEXIÓN: npm lo ejecuta con scripts/sin-red.ts y aquí se prohíbe descargar modelos.
// CLIP es un modelo de OpenAI de pesos abiertos; se ejecuta en este ordenador, no aprende de
// las fotos y no envía nada a nadie (transformers.js desactiva la telemetría de onnxruntime).
//
// Antes: `npm run descargar-modelo` (una vez, con red, sin tocar ninguna foto)
// y `npm run ordenar-fotos`. Resultado en privado/grupos-fotos.json:
//   - categorias: paisaje, perro, grupo de gente... (src/lib/categorias-fotos.ts)
//   - referencias: una carpeta por cosa concreta en privado/referencias/, p. ej.
//     privado/referencias/toby/ con 5-10 fotos variadas del perro → fotos donde sale Toby
//   - parecidas: grupos automáticos de fotos que se parecen entre sí (mismo sitio, ráfagas...)
//
//   npm run analizar-fotos
//   npm run analizar-fotos -- --umbral-referencia 0.85 --umbral-grupo 0.9
//
// Los vídeos solo se analizan si ffmpeg está instalado (o en la variable FFMPEG).
import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  AutoProcessor,
  AutoTokenizer,
  CLIPTextModelWithProjection,
  CLIPVisionModelWithProjection,
  RawImage,
  env,
} from '@huggingface/transformers';
import sharp from 'sharp';
import { CATEGORIAS } from '../src/lib/categorias-fotos.ts';
import { agruparParecidas, clasificar, media, normalizar, parecidoAReferencias, type Vector } from '../src/lib/similitud.ts';

function opcion(nombre: string, porDefecto: string): string {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

const MODELO = opcion('modelo', 'Xenova/clip-vit-base-patch16');
const UMBRAL_CATEGORIA = Number(opcion('umbral-categoria', '0.2'));
const UMBRAL_REFERENCIA = Number(opcion('umbral-referencia', '0.85'));
const UMBRAL_GRUPO = Number(opcion('umbral-grupo', '0.9'));
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const VIDEOS = /\.(mp4|mov|m4v|3gp)$/i;
const IMAGENES = /\.(jpe?g|png|webp|heic|heif)$/i;

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaFotos = join(privado, 'google-fotos');
const carpetaReferencias = join(privado, 'referencias');
const ficheroCalendario = join(privado, 'calendario-fotos.json');
const ficheroCache = join(privado, 'cache-fotos', 'vectores.json');
const destino = join(privado, 'grupos-fotos.json');

// ── Lista de fotos, en orden cronológico ─────────────────────────────────────

interface Entrada {
  ruta: string;
  dia: string | null;
}

const calendario = await readFile(ficheroCalendario, 'utf8')
  .then((t) => JSON.parse(t) as { dias: Record<string, { ruta: string }[]>; fueraDeRango: { ruta: string; dia: string }[]; sinFecha: string[] })
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run ordenar-fotos`.');
    process.exit(1);
  });

const entradas: Entrada[] = [
  ...Object.entries(calendario.dias).flatMap(([dia, fotos]) => fotos.map((f) => ({ ruta: f.ruta, dia }))),
  ...calendario.sinFecha.map((ruta) => ({ ruta, dia: null })),
];

// ── Imagen → píxeles ─────────────────────────────────────────────────────────

let hayFfmpeg = true;

/** Un fotograma del vídeo (al segundo 1, o el primero si dura menos), en PNG. */
function fotogramaDeVideo(ruta: string): Promise<Buffer | null> {
  const extraer = (segundo: number) =>
    new Promise<Buffer | null>((resolver) => {
      const p = spawn(FFMPEG, ['-v', 'error', '-ss', String(segundo), '-i', ruta, '-frames:v', '1', '-f', 'image2pipe', '-vcodec', 'png', '-']);
      const trozos: Buffer[] = [];
      p.stdout.on('data', (d: Buffer) => trozos.push(d));
      p.on('error', () => {
        hayFfmpeg = false;
        resolver(null);
      });
      p.on('close', (codigo) => resolver(codigo === 0 && trozos.length ? Buffer.concat(trozos) : null));
    });
  return extraer(1).then((b) => b ?? extraer(0));
}

/** Decodifica con sharp (respeta la orientación EXIF) y reduce, que CLIP solo usa 224 px. */
async function aRawImage(entrada: string | Buffer): Promise<RawImage> {
  const { data, info } = await sharp(entrada)
    .rotate()
    .resize(448, 448, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return new RawImage(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height, 3);
}

// ── Modelo ───────────────────────────────────────────────────────────────────

// Sin conexión: el modelo tiene que estar ya descargado (npm run descargar-modelo).
env.allowRemoteModels = false;
console.log(`Cargando ${MODELO} (sin conexión)...`);
const procesador = await AutoProcessor.from_pretrained(MODELO);
const vision = await CLIPVisionModelWithProjection.from_pretrained(MODELO);

async function vectorDeImagen(imagen: RawImage): Promise<Vector> {
  const { image_embeds } = await vision(await procesador(imagen));
  return normalizar(Float32Array.from(image_embeds.data as Float32Array));
}

async function vectoresDeTextos(textos: string[]): Promise<Vector[]> {
  const tokenizador = await AutoTokenizer.from_pretrained(MODELO);
  const modeloTexto = await CLIPTextModelWithProjection.from_pretrained(MODELO);
  const { text_embeds } = await modeloTexto(tokenizador(textos, { padding: true, truncation: true }));
  const [n, dim] = text_embeds.dims as number[];
  const datos = text_embeds.data as Float32Array;
  return Array.from({ length: n }, (_, i) => normalizar(datos.slice(i * dim, (i + 1) * dim)));
}

// ── Caché de vectores (analizar miles de fotos tarda; solo se hace una vez) ─

interface Cache {
  modelo: string;
  vectores: Record<string, { tamaño: number; fecha: number; v: string }>;
}
const cache: Cache = await readFile(ficheroCache, 'utf8')
  .then((t) => JSON.parse(t) as Cache)
  .then((c) => (c.modelo === MODELO ? c : { modelo: MODELO, vectores: {} }))
  .catch(() => ({ modelo: MODELO, vectores: {} }));

const aBase64 = (v: Vector) => Buffer.from(v.buffer, v.byteOffset, v.byteLength).toString('base64');
const deBase64 = (s: string) => {
  const b = Buffer.from(s, 'base64');
  return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
};

async function guardarCache() {
  await mkdir(join(privado, 'cache-fotos'), { recursive: true });
  await writeFile(ficheroCache, JSON.stringify(cache));
}

/** Vector de un fichero, desde la caché si no ha cambiado. null si no se puede leer. */
async function vectorDeFichero(ruta: string, clave: string): Promise<Vector | null> {
  const s = await stat(ruta);
  const enCache = cache.vectores[clave];
  if (enCache && enCache.tamaño === s.size && enCache.fecha === s.mtimeMs) return deBase64(enCache.v);
  let entrada: string | Buffer | null = ruta;
  if (VIDEOS.test(ruta)) entrada = hayFfmpeg ? await fotogramaDeVideo(ruta) : null;
  if (!entrada) return null;
  try {
    const v = await vectorDeImagen(await aRawImage(entrada));
    cache.vectores[clave] = { tamaño: s.size, fecha: s.mtimeMs, v: aBase64(v) };
    return v;
  } catch {
    return null; // p. ej. HEIC, que sharp no siempre sabe abrir
  }
}

// ── Analizar las fotos ───────────────────────────────────────────────────────

const vectores = new Map<string, Vector>();
const sinAnalizar: string[] = [];
const inicio = Date.now();
for (const [i, e] of entradas.entries()) {
  const v = await vectorDeFichero(join(carpetaFotos, e.ruta), `fotos/${e.ruta}`);
  if (v) vectores.set(e.ruta, v);
  else sinAnalizar.push(e.ruta);
  if ((i + 1) % 50 === 0) {
    const porFoto = (Date.now() - inicio) / (i + 1);
    console.log(`  ${i + 1}/${entradas.length} · quedan ~${Math.ceil((porFoto * (entradas.length - i - 1)) / 60000)} min`);
    await guardarCache(); // si se corta, se sigue por donde iba
  }
}
await guardarCache();
if (!hayFfmpeg) console.warn('! ffmpeg no está instalado: los vídeos se ordenan por fecha pero no se analizan.');

// ── Categorías ───────────────────────────────────────────────────────────────

const frases = CATEGORIAS.flatMap((c) => c.frases);
const vectoresFrases = await vectoresDeTextos(frases);
let k = 0;
const categorias = CATEGORIAS.map((c) => ({ nombre: c.nombre, vector: media(vectoresFrases.slice(k, (k += c.frases.length))) }));
const padres = new Map(CATEGORIAS.filter((c) => c.dentroDe).map((c) => [c.nombre, c.dentroDe!]));

// ── Referencias (privado/referencias/<nombre>/) ─────────────────────────────

const referencias = new Map<string, Vector[]>();
const carpetas = await readdir(carpetaReferencias, { withFileTypes: true }).catch(() => []);
for (const c of carpetas.filter((d) => d.isDirectory())) {
  const lista: Vector[] = [];
  for (const f of await readdir(join(carpetaReferencias, c.name))) {
    if (!IMAGENES.test(f)) continue;
    const v = await vectorDeFichero(join(carpetaReferencias, c.name, f), `referencias/${c.name}/${f}`);
    if (v) lista.push(v);
  }
  if (lista.length) referencias.set(c.name, lista);
}
await guardarCache();

// ── Resultado ────────────────────────────────────────────────────────────────

const dia = new Map(entradas.map((e) => [e.ruta, e.dia]));
const porCategoria: Record<string, { ruta: string; dia: string | null; puntuacion: number }[]> = {};
const porReferencia: Record<string, { ruta: string; dia: string | null; parecido: number }[]> = {};
const porFoto: Record<string, { categorias: string[]; referencias: string[] }> = {};
const redondear = (x: number) => Math.round(x * 1000) / 1000;

for (const [ruta, v] of vectores) {
  const etiquetas = clasificar(v, categorias, { umbral: UMBRAL_CATEGORIA });
  const nombres = new Set<string>();
  for (const e of etiquetas) {
    for (const n of [e.nombre, padres.get(e.nombre)]) {
      if (!n || nombres.has(n)) continue;
      nombres.add(n);
      (porCategoria[n] ??= []).push({ ruta, dia: dia.get(ruta) ?? null, puntuacion: redondear(e.puntuacion) });
    }
  }
  const quien: string[] = [];
  for (const [nombre, refs] of referencias) {
    const parecido = parecidoAReferencias(v, refs);
    if (parecido < UMBRAL_REFERENCIA) continue;
    quien.push(nombre);
    (porReferencia[nombre] ??= []).push({ ruta, dia: dia.get(ruta) ?? null, parecido: redondear(parecido) });
  }
  porFoto[ruta] = { categorias: [...nombres], referencias: quien };
}
for (const lista of Object.values(porReferencia)) lista.sort((a, b) => b.parecido - a.parecido);

const parecidas = agruparParecidas(
  [...vectores].map(([id, vector]) => ({ id, vector })),
  UMBRAL_GRUPO,
).map((ids) => ids.map((ruta) => ({ ruta, dia: dia.get(ruta) ?? null })));

await writeFile(
  destino,
  JSON.stringify(
    {
      modelo: MODELO,
      umbrales: { categoria: UMBRAL_CATEGORIA, referencia: UMBRAL_REFERENCIA, grupo: UMBRAL_GRUPO },
      categorias: porCategoria,
      referencias: porReferencia,
      parecidas,
      porFoto,
      sinAnalizar,
    },
    null,
    2,
  ),
);

console.log(`${vectores.size} analizadas, ${sinAnalizar.length} sin analizar.`);
for (const [n, l] of Object.entries(porCategoria).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${n}: ${l.length}`);
for (const [n, l] of Object.entries(porReferencia)) console.log(`  ★ ${n}: ${l.length}`);
if (referencias.size === 0) console.log('  (sin referencias: crea privado/referencias/<nombre>/ con fotos de lo que quieras buscar)');
console.log(`  ${parecidas.length} grupos de fotos parecidas`);
console.log(`→ ${relative(raiz, destino)}`);
