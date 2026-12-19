// La única parte del proyecto que usa INTELIGENCIA ARTIFICIAL con las fotos: CLIP, en local y
// sin conexión. Cumple la norma de los proyectos privados: antes de tocar ninguna imagen avisa,
// explica dónde se ejecuta, cómo trabaja y qué va a hacer con las fotos, y pide permiso.
// Todo lo demás (ordenar, revisar, calendario) funciona sin IA.
//
// CLIP es un modelo de OpenAI de pesos abiertos; se ejecuta en este ordenador con la red
// bloqueada (scripts/sin-red.ts) y con onnxruntime-web en WebAssembly, sin telemetría
// (scripts/ort-sin-telemetria.ts: onnxruntime-node no se carga). Aprende de las decisiones de la página de
// revisar (separar, unir) un ajuste pequeño (src/lib/ia-grupos.ts) que se queda en privado/.
//
// Antes: `npm run descargar-modelo` (una vez, con red, sin tocar ninguna foto)
// y `npm run ordenar-fotos`. Resultado en privado/grupos-fotos.json:
//   - categorias: paisaje, perro, grupo de gente... (src/lib/categorias-fotos.ts)
//   - referencias: una carpeta por cosa concreta en privado/referencias/, p. ej.
//     privado/referencias/toby/ con 5-10 fotos variadas del perro → fotos donde sale Toby
//   - parecidas: grupos de fotos del mismo «grupo» según la IA y lo que ha aprendido;
//     la página revisar-fotos los enseña como «Parecidas (IA)».
//
//   npm run analizar-fotos
//   npm run analizar-fotos -- --umbral-referencia 0.85 --umbral-grupo 0.5
//
// Los vídeos solo se analizan si ffmpeg está instalado (o en la variable FFMPEG).
import { spawn, spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { CATEGORIAS } from '../src/lib/categorias-fotos.ts';
import {
  acierto,
  aciertoValidado,
  agruparConModelo,
  entrenar,
  type Ejemplo,
  type Par,
  PESOS_INICIALES,
  probabilidad,
  SEÑALES,
  SEÑALES_BASICAS,
} from '../src/lib/ia-grupos.ts';
import { albumDe, distanciaKm, type Lugar } from '../src/lib/senales-fotos.ts';
import { aplicarDecisiones, type Decision, Decisiones, diferenciaColor, distancia, principalDeCopias, traducirDecisiones } from '../src/lib/repetidas.ts';
import { clasificar, coseno, media, normalizar, parecidoAReferencias, type Vector } from '../src/lib/similitud.ts';

function opcion(nombre: string, porDefecto: string): string {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : porDefecto;
}

const MODELO = opcion('modelo', 'Xenova/clip-vit-base-patch16');
const UMBRAL_CATEGORIA = Number(opcion('umbral-categoria', '0.2'));
const UMBRAL_REFERENCIA = Number(opcion('umbral-referencia', '0.85'));
const UMBRAL_GRUPO = Number(opcion('umbral-grupo', '0.5')); // probabilidad de ir juntas
const FFMPEG = process.env.FFMPEG ?? 'ffmpeg';
const VIDEOS = /\.(mp4|mov|m4v|3gp|avi)$/i;
const IMAGENES = /\.(jpe?g|png|webp|heic|heif)$/i;

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaReferencias = join(privado, 'referencias');
const ficheroCalendario = join(privado, 'calendario-fotos.json');
const ficheroCache = join(privado, 'cache-fotos', 'vectores.json');
const ficheroAjuste = join(privado, 'ia', 'ajuste-grupos.json');
const destino = join(privado, 'grupos-fotos.json');

// ── 1. Aviso, comprobaciones y permiso: antes de tocar ninguna imagen ────────

console.log(`
══════════ AVISO: este comando usa INTELIGENCIA ARTIFICIAL con tus fotos ══════════

DÓNDE SE EJECUTA
  En este ordenador. La red está bloqueada para este proceso (se comprueba abajo):
  no puede enviar nada a internet, ni a quien hizo el modelo ni a nadie.

QUÉ IA
  CLIP (${MODELO}), un modelo de pesos abiertos de OpenAI, descargado antes con
  «npm run descargar-modelo» (ese paso no toca ninguna foto). Funciona con transformers.js
  y onnxruntime-web en WebAssembly, que no tiene telemetría ni puede llegar al sistema
  (onnxruntime-node, que sí la tiene en Windows, no se carga). El modelo no cambia: no se reentrena.

CÓMO TRABAJA
  Lee cada foto (y un fotograma de cada vídeo, si hay ffmpeg), la reduce en memoria a 448 px
  y la convierte en un «vector»: 512 números que describen lo que sale en ella. La imagen
  no se copia ni se guarda en ningún sitio.

QUÉ HACE CON LAS FOTOS
  - Guarda los vectores en privado/cache-fotos/vectores.json, para no repetir el trabajo.
  - Clasifica las fotos (paisaje, perro, grupo de gente…) y busca lo que pongas en
    privado/referencias/<nombre>/.
  - Agrupa las fotos que son del mismo «grupo», combinando el vector con las huellas de
    luz y color, la fecha, la cámara, el lugar (GPS) y el álbum. Estos datos los leyó
    antes ordenar-fotos, sin IA.
  - APRENDE de tus decisiones en la página de revisar («No es del grupo», «Unir con…»):
    ajusta 9 pesos que guarda en privado/ia/ajuste-grupos.json.
  - Resultado: privado/grupos-fotos.json; la página de revisar lo enseña como «Parecidas (IA)».

LO APRENDIDO ES SOLO PARA ESTA IA LOCAL
  Vectores y ajuste se quedan en privado/ (ignorada por git): no se suben a ningún sitio,
  no se envían a quien hizo el modelo y no sirven para enseñar a otros agentes o IA.
  Para borrarlo todo: borra privado/cache-fotos/vectores.json, privado/ia/ y privado/grupos-fotos.json.
`);

const fallos: string[] = [];
// Red: sin-red.ts sustituye fetch por una función que falla al momento (sin llegar a conectar).
const redBloqueada = (() => {
  try {
    fetch('about:invalid').catch(() => {});
    return false;
  } catch (e) {
    return /Red bloqueada/.test(String(e));
  }
})();
console.log(`  ${redBloqueada ? '✓' : '✗'} Red bloqueada para este proceso`);
if (!redBloqueada) fallos.push('la red no está bloqueada: ejecútalo con «npm run analizar-fotos», que carga scripts/sin-red.ts');
const ignorada = spawnSync('git', ['check-ignore', '-q', ficheroCache], { cwd: raiz }).status === 0;
console.log(`  ${ignorada ? '✓' : '✗'} privado/ está ignorada por git (lo aprendido no se sube)`);
if (!ignorada) fallos.push('privado/cache-fotos/vectores.json no está ignorado por git');
const modeloLocal = await stat(join(raiz, 'node_modules', '@huggingface', 'transformers', '.cache', ...MODELO.split('/'), 'onnx', 'vision_model.onnx'))
  .then(() => true, () => false);
console.log(`  ${modeloLocal ? '✓' : '✗'} El modelo ya está descargado en este ordenador`);
if (!modeloLocal) fallos.push('falta el modelo: ejecuta antes «npm run descargar-modelo»');
if (fallos.length) {
  for (const f of fallos) console.error(`✗ No se puede seguir: ${f}.`);
  console.error('No se ha tocado ninguna imagen.');
  process.exit(1);
}

/** Pregunta y espera la respuesta; si se cierra la entrada sin responder, cuenta como «no». */
function preguntar(texto: string): Promise<string> {
  return new Promise((resolver) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    let respondida = false;
    rl.question(texto, (r) => {
      respondida = true;
      rl.close();
      resolver(r);
    });
    rl.on('close', () => {
      if (!respondida) resolver('');
    });
  });
}
const respuesta = (await preguntar('\n¿Seguir? Escribe «sí» para seguir (cualquier otra cosa cancela): ')).trim().toLowerCase();
if (respuesta !== 'sí' && respuesta !== 'si') {
  console.log('Cancelado: no se ha tocado ninguna imagen.');
  process.exit(0);
}

// La librería de IA no se carga hasta tener permiso. Sin conexión y sin telemetría: antes que
// transformers.js se carga onnxruntime-web, y onnxruntime-node queda redirigido (no se carga).
const { MOTOR_ONNX, sinOnnxruntimeNode } = await import('./ort-sin-telemetria.ts');
const { AutoProcessor, AutoTokenizer, CLIPTextModelWithProjection, CLIPVisionModelWithProjection, RawImage, env } = await import(
  '@huggingface/transformers'
);
env.allowRemoteModels = false;

// ── 2. Lista de fotos, en orden cronológico ──────────────────────────────────

interface Calendario {
  origen: string;
  dias: Record<string, { ruta: string; hora: string | null; origen?: string; camara?: string; lugar?: Lugar }[]>;
  sinFecha: string[];
  repetidas?: { principal: string; copias: string[] }[];
}
const calendario: Calendario = await readFile(ficheroCalendario, 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run ordenar-fotos`.');
    process.exit(1);
  });
const origen = calendario.origen;
const entradas = [
  ...Object.keys(calendario.dias)
    .sort()
    .flatMap((dia) =>
      [...calendario.dias[dia]]
        .sort((a, b) => (a.hora ?? '').localeCompare(b.hora ?? ''))
        .map((f) => ({ ruta: f.ruta, dia: dia as string | null, hora: f.hora, origen: f.origen, camara: f.camara, lugar: f.lugar })),
    ),
  ...calendario.sinFecha.map((ruta) => ({ ruta, dia: null as string | null, hora: null as string | null, origen: undefined, camara: undefined, lugar: undefined })),
];

// ── 3. Imagen → vector ───────────────────────────────────────────────────────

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
async function aRawImage(entrada: string | Buffer) {
  const { data, info } = await sharp(entrada)
    .rotate()
    .resize(448, 448, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  return new RawImage(new Uint8ClampedArray(data.buffer, data.byteOffset, data.length), info.width, info.height, 3);
}

console.log(`Cargando ${MODELO} (sin conexión)...`);
const procesador = await AutoProcessor.from_pretrained(MODELO);
const vision = await CLIPVisionModelWithProjection.from_pretrained(MODELO);
// Antes de mirar ninguna foto: la DLL de onnxruntime-node (con telemetría) no puede estar cargada.
if (!sinOnnxruntimeNode()) {
  console.error('✗ Se ha cargado onnxruntime-node, que en Windows lleva telemetría: no se sigue. No se ha tocado ninguna imagen.');
  process.exit(1);
}
console.log(`  ✓ IA cargada con ${MOTOR_ONNX} (sin onnxruntime-node ni telemetría)`);

async function vectorDeImagen(imagen: Awaited<ReturnType<typeof aRawImage>>): Promise<Vector> {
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
  /** Motor con el que se calcularon: con otro, los vectores pueden cambiar un poco y no se mezclan. */
  motor?: string;
  vectores: Record<string, { tamaño: number; fecha: number; v: string }>;
}
const cacheVacia = (): Cache => ({ modelo: MODELO, motor: MOTOR_ONNX, vectores: {} });
const cache: Cache = await readFile(ficheroCache, 'utf8')
  .then((t) => JSON.parse(t) as Cache)
  .then((c) => (c.modelo === MODELO && c.motor === MOTOR_ONNX ? c : cacheVacia()))
  .catch(cacheVacia);
if (!Object.keys(cache.vectores).length) console.log(`  (vectores nuevos con ${MOTOR_ONNX}: la primera vez tarda)`);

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
  const s = await stat(ruta).catch(() => null);
  if (!s) return null;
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

const vectores = new Map<string, Vector>();
const sinAnalizar: string[] = [];
const inicio = Date.now();
for (const [i, e] of entradas.entries()) {
  const v = await vectorDeFichero(join(origen, e.ruta), `fotos/${e.ruta}`);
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

// ── 4. Categorías ────────────────────────────────────────────────────────────

const frases = CATEGORIAS.flatMap((c) => c.frases);
const vectoresFrases = await vectoresDeTextos(frases);
let k = 0;
const categorias = CATEGORIAS.map((c) => ({ nombre: c.nombre, vector: media(vectoresFrases.slice(k, (k += c.frases.length))) }));
const padres = new Map(CATEGORIAS.filter((c) => c.dentroDe).map((c) => [c.nombre, c.dentroDe!]));

// ── 5. Referencias (privado/referencias/<nombre>/) ───────────────────────────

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

// ── 6. Aprender de las decisiones y agrupar ──────────────────────────────────

const huellas: Record<string, { dhash: string | null; color?: string | null }> = await readFile(
  join(privado, 'cache-fotos', 'huellas.json'),
  'utf8',
).then(JSON.parse, () => ({}));
// Solo la hora de la cámara dice cuánto tiempo pasó entre dos fotos: la de Takeout o la del
// nombre suele ser la de subida. Con esas, solo se mira si son del mismo día.
const HORA_DE_CAMARA = new Set(['exif', 'video', 'corregida']);
const instante = new Map(
  entradas
    .filter((e) => e.dia && e.hora && HORA_DE_CAMARA.has(e.origen ?? ''))
    .map((e) => [e.ruta, Date.parse(`${e.dia}T${e.hora}Z`)]),
);
const datosFoto = new Map(entradas.map((e) => [e.ruta, { dia: e.dia, camara: e.camara ?? null, lugar: e.lugar ?? null, album: albumDe(e.ruta) }]));
function datosPar(a: string, b: string): Par {
  const ha = huellas[a];
  const hb = huellas[b];
  const ta = instante.get(a);
  const tb = instante.get(b);
  const da = datosFoto.get(a);
  const db = datosFoto.get(b);
  return {
    coseno: coseno(vectores.get(a)!, vectores.get(b)!),
    bits: ha?.dhash && hb?.dhash ? distancia(ha.dhash, hb.dhash) : null,
    color: ha?.color && hb?.color ? diferenciaColor(ha.color, hb.color) : null,
    horas: ta !== undefined && tb !== undefined ? (tb - ta) / 3_600_000 : null,
    mismaCamara: da?.camara && db?.camara ? da.camara === db.camara : null,
    km: da?.lugar && db?.lugar ? distanciaKm(da.lugar, db.lugar) : null,
    mismoAlbum: da?.album && db?.album ? da.album === db.album : null,
    mismoDia: da?.dia && db?.dia ? da.dia === db.dia : null,
  };
}

const decisionesLeidas: (Decision & { seccion: string })[] = await readFile(join(privado, 'decisiones-grupos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .then((d) => (d.origen === origen ? d.decisiones : []), () => []);
// Si una foto de una decisión es ahora copia repetida de otra, no tiene vector: cuenta su principal.
const traduccion = traducirDecisiones(decisionesLeidas, principalDeCopias(calendario.repetidas ?? []));
const todasDecisiones = traduccion.decisiones;
if (traduccion.traducidas || traduccion.descartadas)
  console.log(`  Decisiones con fotos que ahora son copias repetidas: ${traduccion.traducidas} pasan a su principal${traduccion.descartadas ? `, ${traduccion.descartadas} ya no tienen sentido y no cuentan` : ''}.`);
const ejemplos: Ejemplo[] = [];
const decisionDe: number[] = []; // de qué decisión sale cada ejemplo (para la validación cruzada)
for (const [n, d] of todasDecisiones.entries()) {
  const conVector = d.fotos.filter((r) => vectores.has(r));
  const añadir = (a: string, b: string, juntas: boolean) => {
    ejemplos.push({ par: datosPar(a, b), juntas });
    decisionDe.push(n);
  };
  if (d.tipo === 'separar' && d.foto && vectores.has(d.foto)) {
    for (const o of conVector) if (o !== d.foto) añadir(d.foto, o, false);
  }
  if (d.tipo === 'unir') {
    for (let i = 0; i < conVector.length; i++) for (let j = i + 1; j < conVector.length; j++) añadir(conVector[i], conVector[j], true);
  }
}
// Con pocos ejemplos, el ajuste apenas se mueve de los pesos de partida.
const REGULARIZACION = 5;
const pesos = entrenar(ejemplos, { regularizacion: REGULARIZACION });
// La prueba de verdad: cuánto acierta con decisiones que no ha visto, solo con las señales de
// antes (contenido, huellas, tiempo) y con todas (además cámara, lugar, álbum y día).
const validado = {
  basicas: aciertoValidado(ejemplos, decisionDe, { regularizacion: REGULARIZACION, activas: SEÑALES_BASICAS }),
  todas: aciertoValidado(ejemplos, decisionDe, { regularizacion: REGULARIZACION }),
};
const conDato = (k: keyof Par) => ejemplos.filter((e) => e.par[k] != null).length;
const ajuste = {
  modelo: MODELO,
  actualizado: new Date().toISOString(),
  decisiones: new Set(decisionDe).size,
  ejemplos: ejemplos.length,
  juntas: ejemplos.filter((e) => e.juntas).length,
  aciertoAntes: acierto(PESOS_INICIALES, ejemplos),
  aciertoDespues: acierto(pesos, ejemplos),
  aciertoValidado: validado,
  paresConDato: { horaDeCamara: conDato('horas'), camara: conDato('mismaCamara'), lugar: conDato('km'), album: conDato('mismoAlbum'), dia: conDato('mismoDia') },
  señales: SEÑALES,
  pesosIniciales: PESOS_INICIALES,
  pesos,
};
await mkdir(join(privado, 'ia'), { recursive: true });
await writeFile(ficheroAjuste, JSON.stringify(ajuste, null, 2));

const conVector = entradas.map((e) => e.ruta).filter((r) => vectores.has(r));
const separacion = new Decisiones(todasDecisiones);
const grupos = aplicarDecisiones(
  agruparConModelo(conVector.length, (i, j) => probabilidad(pesos, datosPar(conVector[i], conVector[j])), {
    umbral: UMBRAL_GRUPO,
    separadas: (i, j) => separacion.separadas(conVector[i], conVector[j]),
  }).map((g) => g.map((i) => conVector[i])),
  // Lo que decidiste en cualquier sección vale aquí también: si dos fotos van juntas, van juntas.
  separacion,
);

// ── 7. Resultado ─────────────────────────────────────────────────────────────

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

await writeFile(
  destino,
  JSON.stringify(
    {
      origen,
      modelo: MODELO,
      umbrales: { categoria: UMBRAL_CATEGORIA, referencia: UMBRAL_REFERENCIA, grupo: UMBRAL_GRUPO },
      ajuste: {
        ejemplos: ajuste.ejemplos,
        aciertoAntes: ajuste.aciertoAntes,
        aciertoDespues: ajuste.aciertoDespues,
        aciertoValidado: ajuste.aciertoValidado,
      },
      categorias: porCategoria,
      referencias: porReferencia,
      parecidas: grupos.map((g) => g.map((ruta) => ({ ruta, dia: dia.get(ruta) ?? null }))),
      porFoto,
      sinAnalizar,
    },
    null,
    2,
  ),
);

const pct = (x: number) => `${Math.round(x * 100)} %`;
console.log(`${vectores.size} analizadas, ${sinAnalizar.length} sin analizar.`);
for (const [n, l] of Object.entries(porCategoria).sort((a, b) => b[1].length - a[1].length)) console.log(`  ${n}: ${l.length}`);
for (const [n, l] of Object.entries(porReferencia)) console.log(`  ★ ${n}: ${l.length}`);
if (referencias.size === 0) console.log('  (sin referencias: crea privado/referencias/<nombre>/ con fotos de lo que quieras buscar)');
console.log(
  ejemplos.length >= 10
    ? `  Aprendido de ${ejemplos.length} pares de tus decisiones: acierto ${pct(ajuste.aciertoAntes)} → ${pct(ajuste.aciertoDespues)} (en privado/ia/ajuste-grupos.json)`
    : ejemplos.length
      ? `  Aún hay pocos ejemplos para aprender (${ejemplos.length} pares): el ajuste apenas cambia. Sigue usando «No es del grupo» y «Unir con…».`
      : '  Aún no hay decisiones de las que aprender: usa «No es del grupo» y «Unir con…» en la página de revisar.',
);
if (ejemplos.length >= 10) {
  const v = (x: number | null) => (x === null ? '—' : pct(x));
  console.log(`  Acierto con decisiones que no ha visto (la prueba que cuenta): solo señales de antes ${v(validado.basicas)} · con cámara, lugar, álbum y día ${v(validado.todas)}`);
  const p = ajuste.paresConDato;
  console.log(`  Pares con el dato: hora de cámara ${p.horaDeCamara} · cámara ${p.camara} · lugar ${p.lugar} · álbum ${p.album} · día ${p.dia} (de ${ejemplos.length})`);
  console.log('  Lo que pesa cada señal (de partida → aprendido):');
  for (const [k, nombre] of SEÑALES.entries()) if (k > 0) console.log(`    ${nombre}: ${PESOS_INICIALES[k]} → ${Math.round(pesos[k] * 100) / 100}`);
}
console.log(`  ${grupos.length} grupos de parecidas según la IA → ${relative(raiz, destino)}`);
console.log('Para verlos: npm run revisar-fotos (sección «Parecidas (IA)») y recarga la página con F5.');
