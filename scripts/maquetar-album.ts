// Hace los ficheros para imprimir un álbum en la tienda de fotos: una imagen JPG por página y un
// PDF con todas, al tamaño del producto con su sangrado, a 300 ppp y en sRGB. Lee el álbum que
// descarga «Exportar» en el editor (privado/album.html).
//
//   npm run maquetar-album -- --proyecto "<Descargas>\album-….json" --probar   (solo comprueba)
//   npm run maquetar-album -- --proyecto "<Descargas>\album-….json"
//
// Deja en privado/albumes/<álbum>/: portada.jpg, pagina-001.jpg…, <álbum>.pdf y
// datos-de-impresion.txt (medidas para enseñar en la tienda). Las imágenes no llevan metadatos de
// las fotos (ni fechas ni GPS). Sin IA y sin conexión.
import { access, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import sharp, { type OverlayOptions } from 'sharp';
import { ALINEACION_PANGO, dentroDelLienzo, letraDe, marcadoTexto, recorteFoto } from '../src/lib/album-impresion.ts';
import { avisosElemento, type Elemento, type Proyecto, PRODUCTOS } from '../src/lib/album-maqueta.ts';
import { pdfDeImagenes, type PaginaPdf } from '../src/lib/pdf-imagenes.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const USO = '  Uso: npm run maquetar-album -- --proyecto "ruta/album-….json" [--probar]';

let opciones;
try {
  opciones = parseArgs({ options: { proyecto: { type: 'string' }, probar: { type: 'boolean' }, calidad: { type: 'string', default: '92' } }, strict: true }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}
if (!opciones.proyecto) {
  console.error('✗ Falta --proyecto: el fichero que descarga «Exportar» en el editor del álbum.');
  console.error(USO);
  process.exit(1);
}
const calidad = Math.min(100, Math.max(60, Number(opciones.calidad) || 92));

const proyecto: Proyecto = await readFile(opciones.proyecto, 'utf8')
  .then((t) => JSON.parse(t))
  .catch((e) => {
    console.error(`✗ No se puede leer ${opciones.proyecto}: ${e.message}`);
    process.exit(1);
  });
if (proyecto?.tipo !== 'proyecto-album' || !Array.isArray(proyecto.paginas)) {
  console.error('✗ Ese fichero no es un álbum exportado desde el editor.');
  process.exit(1);
}
// El nombre de la carpeta sale del álbum: solo letras, números y guiones.
if (!/^[\w-]+$/.test(proyecto.albumId)) {
  console.error('✗ El álbum tiene un identificador raro; vuelve a exportarlo desde el editor.');
  process.exit(1);
}
const encontrado = PRODUCTOS.find((p) => p.id === proyecto.producto);
if (!encontrado) {
  console.error(`✗ El álbum usa un tamaño que no existe (${proyecto.producto}).`);
  process.exit(1);
}
const producto = encontrado;
const { origen } = proyecto;

// ── Comprobaciones ───────────────────────────────────────────────────────────

const ppmm = producto.ppp / 25.4;
const b = producto.sangradoMm;
const lienzo = { ancho: Math.round((producto.anchoMm + 2 * b) * ppmm), alto: Math.round((producto.altoMm + 2 * b) * ppmm) };
const nombrePagina = (i: number) => (i === 0 ? 'portada' : `página ${i}`);

// Ancho y alto de cada foto ya girada (la caché de npm run album, si está al día).
const cache: Record<string, { tamaño: number; fecha: number; ancho: number; alto: number }> = await readFile(join(privado, 'cache-fotos', 'dimensiones.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => ({}));
const dimensiones = new Map<string, { ancho: number; alto: number }>();
const faltan: string[] = [];
for (const [i, pg] of proyecto.paginas.entries()) {
  for (const e of pg.elementos) {
    if (e.tipo !== 'foto' || dimensiones.has(e.ruta)) continue;
    const completa = join(origen, e.ruta);
    const s = await stat(completa).catch(() => null);
    if (!s) {
      faltan.push(nombrePagina(i));
      continue;
    }
    const c = cache[e.ruta];
    if (c && c.tamaño === s.size && c.fecha === s.mtimeMs) dimensiones.set(e.ruta, { ancho: c.ancho, alto: c.alto });
    else {
      const { width = 0, height = 0, orientation = 1 } = await sharp(completa).metadata();
      dimensiones.set(e.ruta, orientation >= 5 ? { ancho: height, alto: width } : { ancho: width, alto: height });
    }
  }
}

const avisos = { rojo: new Map<string, Set<string>>(), ámbar: new Map<string, Set<string>>() };
for (const [i, pg] of proyecto.paginas.entries()) {
  for (const e of pg.elementos) {
    for (const a of avisosElemento(e, producto, e.tipo === 'foto' ? dimensiones.get(e.ruta) : undefined)) {
      const tipo = a.texto.split(':')[0].replace(/ a este tamaño.*/, '');
      const m = avisos[a.nivel];
      m.set(tipo, (m.get(tipo) ?? new Set()).add(nombrePagina(i)));
    }
  }
}

// Letras: las de Windows. Si falta alguna (otro ordenador), Pango usa una parecida.
const carpetaLetras = join(process.env.WINDIR ?? 'C:\\Windows', 'Fonts');
const letrasQueFaltan = new Set<string>();
const existe = (p: string) => access(p).then(() => true, () => false);
for (const pg of proyecto.paginas) for (const e of pg.elementos) {
  if (e.tipo === 'texto' && !(await existe(join(carpetaLetras, letraDe(e).fichero)))) letrasQueFaltan.add(letraDe(e).fichero);
}

const interiores = proyecto.paginas.length - 1;
console.log(`Álbum: portada y ${interiores} páginas · ${producto.nombre} · ${lienzo.ancho} × ${lienzo.alto} px por página (con ${b} mm de sangrado)`);
if (interiores < producto.paginasMin || interiores > producto.paginasMax) console.log(`⚠ El producto admite de ${producto.paginasMin} a ${producto.paginasMax} páginas.`);
if (interiores % 2) console.log('⚠ Número impar de páginas: muchas tiendas piden un número par (la última quedaría en blanco).');
for (const nivel of ['rojo', 'ámbar'] as const) {
  for (const [tipo, paginas] of avisos[nivel]) console.log(`${nivel === 'rojo' ? '🔴' : '🟠'} ${tipo}: ${[...paginas].join(', ')}`);
}
if (letrasQueFaltan.size) console.log(`⚠ No están estas letras en ${carpetaLetras}: ${[...letrasQueFaltan].join(', ')} (se usará otra parecida).`);
if (faltan.length) {
  console.error(`✗ Faltan ${faltan.length} fotos (${[...new Set(faltan)].join(', ')}): se borraron o se movieron. Cámbialas en el editor y vuelve a exportar.`);
  process.exit(1);
}
if (opciones.probar) {
  console.log('PRUEBA: no se ha escrito nada. Si todo está bien, quita --probar.');
  process.exit(0);
}

// ── Dibujar cada página ──────────────────────────────────────────────────────

async function capa(e: Elemento): Promise<OverlayOptions | null> {
  if (e.tipo === 'foto') {
    const r = recorteFoto(e, dimensiones.get(e.ruta)!, ppmm, b, lienzo);
    if (!r) return null;
    const input = await sharp(join(origen, e.ruta))
      .autoOrient()
      .extract(r.fuente)
      .resize(r.tamaño.width, r.tamaño.height, { fit: 'fill', kernel: 'lanczos3' })
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return { input: input.data, raw: input.info, ...r.destino };
  }
  if (!e.texto.trim()) return null;
  const letra = letraDe(e);
  const fichero = join(carpetaLetras, letra.fichero);
  const { data, info } = await sharp({
    text: {
      text: marcadoTexto(e),
      font: letra.descripcion,
      ...(letrasQueFaltan.has(letra.fichero) ? {} : { fontfile: fichero }),
      width: Math.max(1, Math.round(e.ancho * ppmm)),
      dpi: producto.ppp,
      align: ALINEACION_PANGO[e.alineacion],
      spacing: Math.round(e.tamaño * 1.2), // interlineado como en el editor (1,2)
      wrap: 'word-char',
      rgba: true,
    },
  })
    .png()
    .toBuffer({ resolveWithObject: true });
  // Pango ajusta el ancho al texto: se coloca dentro de la caja según la alineación.
  const cajaPx = Math.round(e.ancho * ppmm);
  const desplazamiento = e.alineacion === 'center' ? (cajaPx - info.width) / 2 : e.alineacion === 'right' ? cajaPx - info.width : 0;
  const left = Math.round((e.x + b) * ppmm + desplazamiento);
  const top = Math.round((e.y + b) * ppmm);
  const parte = dentroDelLienzo(info, left, top, lienzo);
  if (!parte) return null;
  const input = parte.extraer.width === info.width && parte.extraer.height === info.height ? data : await sharp(data).extract(parte.extraer).png().toBuffer();
  return { input, ...parte.destino };
}

const carpeta = join(privado, 'albumes', proyecto.albumId);
await mkdir(carpeta, { recursive: true });
// Se quitan las imágenes de una vez anterior (si ahora hay menos páginas, sobrarían).
for (const f of await readdir(carpeta)) if (/^(portada|pagina-\d{3})\.jpg$/.test(f) || f.endsWith('.pdf')) await rm(join(carpeta, f));

const paginasPdf: PaginaPdf[] = [];
for (const [i, pg] of proyecto.paginas.entries()) {
  const capas: OverlayOptions[] = [];
  for (const e of pg.elementos) {
    const c = await capa(e);
    if (c) capas.push(c);
  }
  const jpg = await sharp({ create: { width: lienzo.ancho, height: lienzo.alto, channels: 3, background: '#ffffff' } })
    .composite(capas)
    .jpeg({ quality: calidad, chromaSubsampling: '4:4:4' })
    .withIccProfile('srgb')
    .withMetadata({ density: producto.ppp })
    .toBuffer();
  await writeFile(join(carpeta, i === 0 ? 'portada.jpg' : `pagina-${String(i).padStart(3, '0')}.jpg`), jpg);
  paginasPdf.push({ jpg, anchoPx: lienzo.ancho, altoPx: lienzo.alto, anchoMm: producto.anchoMm + 2 * b, altoMm: producto.altoMm + 2 * b, sangradoMm: b });
  if ((i + 1) % 10 === 0) console.log(`  ${i + 1}/${proyecto.paginas.length} páginas...`);
}

const pdf = pdfDeImagenes(paginasPdf);
await writeFile(join(carpeta, `${proyecto.albumId}.pdf`), pdf);
const cm = (mm: number) => String(Math.round(mm) / 10).replace('.', ',');
await writeFile(
  join(carpeta, 'datos-de-impresion.txt'),
  [
    'Datos para la tienda de fotos',
    '',
    `Producto: ${producto.nombre}`,
    `Tamaño final de cada página (tras cortar): ${cm(producto.anchoMm)} × ${cm(producto.altoMm)} cm`,
    `Tamaño de los ficheros (con ${b} mm de sangrado por cada lado): ${cm(producto.anchoMm + 2 * b)} × ${cm(producto.altoMm + 2 * b)} cm`,
    `Resolución: ${producto.ppp} ppp (${lienzo.ancho} × ${lienzo.alto} píxeles por página)`,
    'Color: sRGB',
    `Margen de seguridad: ${producto.margenMm} mm (los textos van dentro)`,
    `Páginas: portada y ${interiores} páginas interiores`,
    '',
    'Ficheros:',
    '- portada.jpg y pagina-001.jpg, pagina-002.jpg…: una imagen por página.',
    `- ${proyecto.albumId}.pdf: todas las páginas en un PDF (la primera es la portada). Cada página lleva`,
    '  su tamaño final (TrimBox) y el del sangrado (BleedBox).',
    '',
  ].join('\r\n'),
);

const mb = (n: number) => (n / 1024 / 1024).toFixed(1).replace('.', ',');
console.log(`Hecho: ${proyecto.paginas.length} imágenes y un PDF de ${mb(pdf.length)} MB`);
console.log(`→ privado/albumes/${proyecto.albumId}/ (cópiala entera en el USB para la tienda)`);
