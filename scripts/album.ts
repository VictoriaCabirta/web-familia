// Genera privado/album.html: el editor de los álbumes que propuso proponer-albumes.
// Cada álbum empieza con una maqueta automática (src/lib/album-maqueta.ts) que se puede cambiar:
// mover y cambiar el tamaño de fotos y textos, encuadrar, cambiar una foto por otra de su grupo,
// quitar fotos, añadir textos y páginas. Los pies de foto son las descripciones de las fotos.
// Lo editado se guarda en el navegador; «Exportar» lo descarga para maquetar el PDF.
//
// Todo es local: la página no carga nada de internet (lo impide su política de seguridad) y
// muestra las fotos originales desde el disco. Sin IA y sin conexión.
//
//   npm run proponer-albumes
//   npm run album
//   npm run album -- --producto a4-vertical   (tamaño de partida de los álbumes que aún no se han editado)
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { type AlbumPropuesto, maquetarInicial, PRODUCTOS } from '../src/lib/album-maqueta.ts';
import { paginaAlbum } from './album-pagina.ts';
import { hacerMiniaturas, nombreMiniatura } from './miniaturas-fotos.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');

let opciones;
try {
  opciones = parseArgs({ options: { producto: { type: 'string', default: PRODUCTOS[0].id } }, strict: true }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(`  Uso: npm run album -- [--producto ${PRODUCTOS.map((p) => p.id).join(' | ')}]`);
  process.exit(1);
}
const producto = PRODUCTOS.find((p) => p.id === opciones.producto);
if (!producto) {
  console.error(`✗ No hay ningún producto «${opciones.producto}». Los que hay: ${PRODUCTOS.map((p) => p.id).join(', ')}.`);
  process.exit(1);
}

interface Propuestas {
  tipo: string;
  origen: string;
  albumes: (AlbumPropuesto & { tipo: string; fotos: { ruta: string; dia: string; pie?: string; favorita?: boolean }[]; reserva: { ruta: string; dia: string; pie?: string; favorita?: boolean }[] })[];
  alternativas: Record<string, string[]>;
}
const propuestas: Propuestas = await readFile(join(privado, 'albumes', 'propuestas.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/albumes/propuestas.json: ejecuta antes `npm run proponer-albumes`.');
    process.exit(1);
  });
if (propuestas.tipo !== 'propuestas-albumes') {
  console.error('✗ privado/albumes/propuestas.json no es de proponer-albumes.');
  process.exit(1);
}
const { origen } = propuestas;

// ── Fotos: las de los álbumes, su reserva y las de su mismo grupo ────────────

interface InfoFoto {
  dia?: string;
  pie?: string;
  favorita?: boolean;
  alt: Set<string>;
}
const info = new Map<string, InfoFoto>();
const de = (ruta: string) => info.get(ruta) ?? (info.set(ruta, { alt: new Set() }), info.get(ruta)!);
for (const a of propuestas.albumes) {
  for (const f of [...a.fotos, ...a.reserva]) Object.assign(de(f.ruta), { dia: f.dia, pie: f.pie, favorita: f.favorita });
}
// Las alternativas valen en los dos sentidos: si se cambia una foto por otra de su grupo, se puede volver.
for (const [ruta, alternativas] of Object.entries(propuestas.alternativas ?? {})) {
  if (!info.has(ruta)) continue;
  const grupo = [ruta, ...alternativas];
  for (const r of grupo) for (const otra of grupo) if (otra !== r) de(r).alt.add(otra);
}

// Ancho y alto de cada foto (ya girada), en caché: leer la cabecera de miles de fotos tarda.
const ficheroCache = join(privado, 'cache-fotos', 'dimensiones.json');
const cache: Record<string, { tamaño: number; fecha: number; ancho: number; alto: number }> = await readFile(ficheroCache, 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => ({}));
let nuevas = 0;
let noExisten = 0;
let sinMedidas = 0;
const dimensiones = new Map<string, { ancho: number; alto: number }>();
for (const ruta of info.keys()) {
  const completa = join(origen, ruta);
  const s = await stat(completa).catch(() => null);
  if (!s) {
    noExisten++;
    continue;
  }
  let c = cache[ruta];
  if (!c || c.tamaño !== s.size || c.fecha !== s.mtimeMs) {
    try {
      const { width = 0, height = 0, orientation = 1 } = await sharp(completa).metadata();
      const girada = orientation >= 5; // 5 a 8: la foto se ve girada 90°
      c = cache[ruta] = { tamaño: s.size, fecha: s.mtimeMs, ancho: girada ? height : width, alto: girada ? width : height };
      nuevas++;
    } catch {
      sinMedidas++;
      continue;
    }
  }
  if (c.ancho && c.alto) dimensiones.set(ruta, { ancho: c.ancho, alto: c.alto });
}
await writeFile(ficheroCache, JSON.stringify(cache));

const { sinMiniatura } = await hacerMiniaturas(origen, join(privado, 'cache-fotos', 'miniaturas'), info.keys());

const fotos = Object.fromEntries(
  [...info].map(([ruta, f]) => {
    const d = dimensiones.get(ruta);
    return [
      ruta,
      {
        u: pathToFileURL(join(origen, ruta)).href,
        // Ruta completa: la clave de las etiquetas y los grupos (las mismas que en el calendario).
        k: join(origen, ruta),
        m: sinMiniatura.has(ruta) ? '' : nombreMiniatura(ruta),
        w: d?.ancho ?? 0,
        h: d?.alto ?? 0,
        dia: f.dia,
        pie: f.pie,
        fav: f.favorita || undefined,
        alt: f.alt.size ? [...f.alt] : undefined,
      },
    ];
  }),
);

const albumes = propuestas.albumes.map((a) => ({ id: a.id, titulo: a.titulo, tipo: a.tipo, n: a.fotos.length, inicial: maquetarInicial(a, producto, origen) }));

const html = await paginaAlbum({ origen, productos: PRODUCTOS, albumes, fotos });
await writeFile(join(privado, 'album.html'), html);

const nPaginas = albumes.reduce((n, a) => n + a.inicial.paginas.length, 0);
console.log(`${albumes.length} álbumes · ${info.size} fotos (con reserva y alternativas) · ${nuevas} medidas nuevas${sinMedidas ? ` · ${sinMedidas} que no se pueden leer` : ''}`);
if (noExisten) console.log(`⚠ ${noExisten} fotos de las propuestas ya no existen (se borraron después de ordenar): en el editor salen como «No se encuentra la foto». Para quitarlas: npm run actualizar-fotos, npm run proponer-albumes y npm run album.`);
console.log(`  maqueta de partida: ${producto.nombre}, ${nPaginas} páginas en total`);
console.log('→ privado/album.html (ábrela con doble clic; mejor en Chrome o Edge)');
