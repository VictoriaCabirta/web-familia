// Escribe dentro de los JPG originales lo decidido en la página del calendario: las descripciones,
// las fechas corregidas y las etiquetas (como palabras clave: XMP dc:subject y las «Etiquetas» de
// Windows). Así viajan con la foto (Google Fotos, Windows, Lightroom…) y ordenar-fotos usa las fechas.
// Solo cambia la cabecera: la imagen no se vuelve a comprimir, y cada fichero se comprueba antes
// de sustituir el original.
//
// Lee la copia que descarga «Exportar» en la página del calendario y deja los ficheros iguales a
// esa copia: escribe lo nuevo o cambiado, y a las fotos que ya no tienen descripción, fecha
// corregida ni etiquetas les devuelve sus metadatos originales. Las palabras clave que ya traía
// una foto se conservan.
//
//   npm run escribir-en-fotos -- --datos "<ruta>/datos-fotos-AAAAMMDD-HHMMSS.json" --probar
//   npm run escribir-en-fotos -- --datos "<ruta>/datos-fotos-AAAAMMDD-HHMMSS.json"
//
// Antes de cambiar una foto guarda sus metadatos originales en privado/cache-fotos/metadatos-originales/,
// así que siempre se puede volver atrás: quitando el cambio en la página y volviendo a ejecutarlo.
// También escribe:
//   - privado/fechas-corregidas.json: todas las fechas corregidas (también las de vídeos y PNG,
//     que no se tocan); ordenar-fotos las usa antes que ninguna otra;
//   - privado/descripciones.json: las de grupos, días y fotos que no son JPG (y sus etiquetas).
import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { fechaCorregida } from '../src/lib/fotos-fecha.ts';
import {
  type Cambios,
  conCambios,
  leerDescripcionExif,
  leerDescripcionXmp,
  leerEtiquetasExif,
  leerEtiquetasXmp,
  leerFechaExif,
  leerMeta,
  ponerMeta,
} from '../src/lib/jpeg-metadatos.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaCopias = join(privado, 'cache-fotos', 'metadatos-originales');
const USO = '  Uso: npm run escribir-en-fotos -- --datos "ruta/datos-fotos-….json" [--probar]';

let opciones;
try {
  opciones = parseArgs({ options: { datos: { type: 'string' }, probar: { type: 'boolean' } }, strict: true }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}
if (!opciones.datos) {
  console.error('✗ Falta --datos: la copia que descarga «Exportar» en la página del calendario.');
  console.error(USO);
  process.exit(1);
}
const probar = Boolean(opciones.probar);

interface Datos {
  tipo: string;
  origen: string;
  exportado?: string;
  descripciones: Record<string, string>;
  descripcionesDias?: Record<string, string>;
  fechas?: Record<string, string>;
  grupos: { nombre: string; descripcion?: string; fotos: string[]; album?: boolean }[];
  /** Etiquetas de cada foto (las copias de antes de las etiquetas no las traen). */
  etiquetas?: Record<string, string[]>;
}
const datos: Datos = await readFile(opciones.datos, 'utf8')
  .then((t) => JSON.parse(t))
  .catch((e) => {
    console.error(`✗ No se puede leer ${opciones.datos}: ${e.message}`);
    process.exit(1);
  });
if (datos.tipo !== 'datos-fotos' || typeof datos.descripciones !== 'object') {
  console.error('✗ Ese fichero no es una copia de «Exportar» de la página del calendario.');
  process.exit(1);
}
const { origen } = JSON.parse(await readFile(join(privado, 'calendario-fotos.json'), 'utf8'));
if (datos.origen !== origen) {
  console.error('✗ La copia es de otra carpeta de fotos que la de calendario-fotos.json; no se toca nada.');
  process.exit(1);
}
const dentro = (r: string) => r.startsWith(origen + sep);
const esJpg = (r: string) => /\.jpe?g$/i.test(r);
const relativa = (r: string) => (dentro(r) ? relative(origen, r).replaceAll('\\', '/') : r);

// ── Qué hay que cambiar en cada foto ─────────────────────────────────────────

const fallos: string[] = [];
const hoy = new Date().toISOString().slice(0, 10);
const cambiosPorRuta = new Map<string, Cambios>();
for (const [ruta, t] of Object.entries(datos.descripciones)) {
  if (typeof t === 'string' && t.trim()) cambiosPorRuta.set(ruta, { descripcion: t.trim() });
}
for (const [ruta, lista] of Object.entries(datos.etiquetas ?? {})) {
  if (!Array.isArray(lista)) continue;
  const etiquetas = [...new Set(lista.filter((e) => typeof e === 'string').map((e) => e.replace(/\s+/g, ' ').trim()).filter(Boolean))];
  if (etiquetas.length) cambiosPorRuta.set(ruta, { ...cambiosPorRuta.get(ruta), etiquetas });
}
const fechasValidas: Record<string, string> = {};
for (const [ruta, f] of Object.entries(datos.fechas ?? {})) {
  // Se comprueba aquí también, aunque la página ya no deja poner fechas imposibles o futuras.
  const valida = fechaCorregida(f);
  if (!valida || valida.dia > hoy) {
    fallos.push(`${relativa(ruta)}: fecha no válida (${f})`);
    continue;
  }
  fechasValidas[ruta] = f;
  cambiosPorRuta.set(ruta, { ...cambiosPorRuta.get(ruta), fecha: f });
}

// ── Copias de los metadatos originales (una por foto) ────────────────────────

interface Copia {
  ruta: string;
  exif: string | null;
  xmp: string | null;
}
const nombreCopia = (ruta: string) => join(carpetaCopias, createHash('sha1').update(ruta).digest('hex') + '.json');
const aBase64 = (b: Uint8Array | null) => (b ? Buffer.from(b).toString('base64') : null);
const deBase64 = (s: string | null) => (s ? new Uint8Array(Buffer.from(s, 'base64')) : null);
async function leerCopia(ruta: string) {
  const c: Copia | null = await readFile(nombreCopia(ruta), 'utf8').then(JSON.parse, () => null);
  return c && { exif: deBase64(c.exif), xmp: deBase64(c.xmp) };
}
await mkdir(carpetaCopias, { recursive: true });

// ── Escribir con cuidado ─────────────────────────────────────────────────────

const iguales = (a: Uint8Array, b: Uint8Array) => a.length === b.length && Buffer.from(a).equals(Buffer.from(b));

/** Comprueba el fichero nuevo y solo entonces sustituye el original (conservando su fecha de modificación). */
async function sustituir(ruta: string, antes: Uint8Array, nuevo: Uint8Array, cambios: Cambios | null) {
  const [p1, p2] = await Promise.all([sharp(antes).raw().toBuffer(), sharp(nuevo).raw().toBuffer()]);
  if (!p1.equals(p2)) throw new Error('la imagen cambiaría');
  if (cambios?.descripcion && (leerDescripcionExif(nuevo) !== cambios.descripcion || leerDescripcionXmp(nuevo) !== cambios.descripcion)) {
    throw new Error('la descripción no se lee bien');
  }
  if (cambios?.fecha && leerFechaExif(nuevo) !== cambios.fecha) throw new Error('la fecha no se lee bien');
  if (cambios?.etiquetas) {
    // Sin distinguir mayúsculas: si la foto ya traía «Viaje», «viaje» no se repite.
    const tiene = (lista: string[]) => (e: string) => lista.some((x) => x.toLocaleLowerCase('es') === e.toLocaleLowerCase('es'));
    const xmp = leerEtiquetasXmp(nuevo), exif = leerEtiquetasExif(nuevo);
    if (!cambios.etiquetas.every(tiene(xmp)) || !cambios.etiquetas.every(tiene(exif))) throw new Error('las etiquetas no se leen bien');
  }
  if (probar) return;
  const s = await stat(ruta);
  const temporal = ruta + '.escribir-tmp';
  await writeFile(temporal, nuevo);
  await utimes(temporal, s.atime, s.mtime);
  await rename(temporal, ruta);
}

const cuenta = { escritas: 0, conDescripcion: 0, conFecha: 0, conEtiquetas: 0, yaEstaban: 0, devueltas: 0, noJpg: 0, fuera: 0, noExisten: 0 };

// 1. Fotos con descripción o fecha nueva o cambiada.
for (const [ruta, cambios] of cambiosPorRuta) {
  if (!dentro(ruta)) { cuenta.fuera++; continue; }
  if (!esJpg(ruta)) { cuenta.noJpg++; continue; }
  const buf = await readFile(ruta).then((b) => new Uint8Array(b), () => null);
  if (!buf) { cuenta.noExisten++; continue; }
  try {
    // Siempre se parte de los metadatos originales: así cambiar algo no deja lo viejo escondido.
    const copia = await leerCopia(ruta);
    const base = copia ?? leerMeta(buf);
    const nuevo = conCambios(buf, cambios, base);
    if (iguales(nuevo, buf)) { cuenta.yaEstaban++; continue; }
    if (!copia && !probar) {
      await writeFile(nombreCopia(ruta), JSON.stringify({ ruta, exif: aBase64(base.exif), xmp: aBase64(base.xmp) } satisfies Copia));
    }
    await sustituir(ruta, buf, nuevo, cambios);
    cuenta.escritas++;
    if (cambios.descripcion) cuenta.conDescripcion++;
    if (cambios.fecha) cuenta.conFecha++;
    if (cambios.etiquetas) cuenta.conEtiquetas++;
  } catch (e) {
    fallos.push(`${relativa(ruta)}: ${(e as Error).message}`);
  }
}

// 2. Fotos a las que se les quitó todo: vuelven a tener sus metadatos originales.
for (const fichero of await readdir(carpetaCopias)) {
  const c: Copia = JSON.parse(await readFile(join(carpetaCopias, fichero), 'utf8'));
  if (cambiosPorRuta.has(c.ruta)) continue;
  const buf = await readFile(c.ruta).then((b) => new Uint8Array(b), () => null);
  try {
    if (buf) {
      await sustituir(c.ruta, buf, ponerMeta(buf, { exif: deBase64(c.exif), xmp: deBase64(c.xmp) }), null);
      cuenta.devueltas++;
    }
    if (!probar) await rm(join(carpetaCopias, fichero));
  } catch (e) {
    fallos.push(`${relativa(c.ruta)}: ${(e as Error).message}`);
  }
}

// 3. Lo que lee ordenar-fotos y lo que no va dentro de los ficheros.
const fechasCorregidas = {
  origen,
  copiaUsada: datos.exportado ?? null,
  fechas: Object.fromEntries(Object.entries(fechasValidas).filter(([r]) => dentro(r)).map(([r, f]) => [relativa(r), f])),
};
const descripciones = {
  origen,
  copiaUsada: datos.exportado ?? null,
  grupos: (datos.grupos ?? []).map((g) => ({ nombre: g.nombre, descripcion: g.descripcion ?? '', fotos: g.fotos.map(relativa), album: g.album || undefined })),
  dias: datos.descripcionesDias ?? {},
  fotosNoJpg: Object.fromEntries(
    [...cambiosPorRuta].filter(([r, c]) => !esJpg(r) && c.descripcion).map(([r, c]) => [relativa(r), c.descripcion]),
  ),
  etiquetasNoJpg: Object.fromEntries(
    [...cambiosPorRuta].filter(([r, c]) => !esJpg(r) && c.etiquetas).map(([r, c]) => [relativa(r), c.etiquetas]),
  ),
};
if (!probar) {
  await writeFile(join(privado, 'fechas-corregidas.json'), JSON.stringify(fechasCorregidas, null, 2));
  await writeFile(join(privado, 'descripciones.json'), JSON.stringify(descripciones, null, 2));
  const ficheroFallos = join(privado, 'escribir-en-fotos-fallos.txt');
  if (fallos.length) await writeFile(ficheroFallos, fallos.join('\n') + '\n');
  else await rm(ficheroFallos, { force: true }); // la lista de una vez anterior ya no vale
}

const nFechas = Object.keys(fechasCorregidas.fechas).length;
console.log(probar ? 'PRUEBA: no se ha cambiado ningún fichero.' : 'Hecho.');
console.log(
  `  ${cuenta.escritas} fotos JPG ${probar ? 'se cambiarían' : 'cambiadas'} (${cuenta.conDescripcion} con descripción, ${cuenta.conFecha} con fecha, ${cuenta.conEtiquetas} con etiquetas); ${cuenta.yaEstaban} ya estaban al día.`,
);
console.log(`  ${cuenta.devueltas} fotos sin cambios ${probar ? 'volverían' : 'han vuelto'} a sus metadatos originales.`);
if (cuenta.noJpg) console.log(`  ${cuenta.noJpg} vídeos, PNG… con cambios: no se tocan; sus fechas, descripciones y etiquetas van a los .json.`);
if (cuenta.noExisten) console.log(`  ${cuenta.noExisten} fotos de la copia ya no existen.`);
if (cuenta.fuera) console.log(`  ${cuenta.fuera} rutas fuera de la carpeta de fotos: no se tocan.`);
console.log(`  ${nFechas} fechas corregidas → ${probar ? 'irían a ' : ''}privado/fechas-corregidas.json`);
console.log(
  `  ${descripciones.grupos.length} grupos y ${Object.keys(descripciones.dias).length} días con descripción → ${probar ? 'irían a ' : ''}privado/descripciones.json`,
);
if (fallos.length) {
  console.log(`⚠ ${fallos.length} fotos no se han tocado porque algo no cuadraba${probar ? '' : ': lista en privado/escribir-en-fotos-fallos.txt'}.`);
}
if (!probar && (nFechas || cuenta.devueltas)) console.log('Para ver las fechas nuevas en el calendario: npm run actualizar-fotos');
