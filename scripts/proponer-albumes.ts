// Propone álbumes para imprimir con las fotos que ordenó ordenar-fotos (ver src/lib/albumes.ts):
// días especiales, años, estaciones, meses, años juntos y grupos propios, solo con fotos útiles
// (src/lib/calidad-fotos.ts). Las descripciones de las fotos van como pie de foto, y las de los
// días como título. Sin IA y sin conexión: todo se queda en privado/.
//
//   npm run proponer-albumes
//   npm run proponer-albumes -- --datos "<Descargas>\datos-fotos-….json"   (favoritas, marcas de borrar,
//                                  descripciones y grupos de la página del calendario, aunque no se hayan escrito)
//   npm run proponer-albumes -- --min 40 --max 150 --megapixeles 0.8 --nitidez 10
//
// Genera privado/albumes/propuestas.json y privado/albumes-propuestas.html (para verlas).
// Por la consola solo salen totales: ni nombres de fichero, ni títulos, ni descripciones.
import { mkdir, open, readFile, stat, writeFile } from 'node:fs/promises';
import { basename, join, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import sharp from 'sharp';
import { type Album, elegirRepresentantes, fechaLarga, type FotoAlbum, proponerAlbumes } from '../src/lib/albumes.ts';
import { LADO_MEDIDA, type MedidasCalidad, medirGrises, type Motivo, motivoDescarte, puntuacion, UMBRALES_POR_DEFECTO } from '../src/lib/calidad-fotos.ts';
import { leerDescripcionExif, leerDescripcionXmp } from '../src/lib/jpeg-metadatos.ts';
import { albumDe, type Lugar } from '../src/lib/senales-fotos.ts';
import { hacerMiniaturas, nombreMiniatura, VIDEOS } from './miniaturas-fotos.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const USO = '  Uso: npm run proponer-albumes -- [--datos "ruta/datos-fotos-….json"] [--min 40] [--max 150] [--megapixeles 0.8] [--nitidez 10]';

let opciones;
try {
  opciones = parseArgs({
    options: {
      datos: { type: 'string' },
      min: { type: 'string', default: '40' },
      max: { type: 'string', default: '150' },
      megapixeles: { type: 'string', default: String(UMBRALES_POR_DEFECTO.megapixeles) },
      nitidez: { type: 'string', default: String(UMBRALES_POR_DEFECTO.nitidez) },
      'km-fuera': { type: 'string', default: '30' },
    },
    strict: true,
  }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}
const numero = (nombre: string, v: string) => {
  const x = Number(v.replace(',', '.'));
  if (!Number.isFinite(x) || x < 0) {
    console.error(`✗ --${nombre} tiene que ser un número (es «${v}»).`);
    process.exit(1);
  }
  return x;
};
const min = Math.round(numero('min', opciones.min));
const max = Math.round(numero('max', opciones.max));
const umbrales = { megapixeles: numero('megapixeles', opciones.megapixeles), nitidez: numero('nitidez', opciones.nitidez) };
if (!(min > 0 && max >= min)) {
  console.error(`✗ Hace falta que --min sea mayor que 0 y no pase de --max (son ${min} y ${max}).`);
  process.exit(1);
}

// ── Lo que ya se sabe de las fotos ───────────────────────────────────────────

interface EnCalendario {
  ruta: string;
  hora: string | null;
  video?: boolean;
  rafaga?: number;
  parecidas?: number;
  lugar?: Lugar;
}
const calendario: {
  origen: string;
  dias: Record<string, EnCalendario[]>;
  sinFecha: string[];
  fueraDeRango: unknown[];
  repetidas?: { principal: string; copias: string[] }[];
} = await readFile(
  join(privado, 'calendario-fotos.json'),
  'utf8',
)
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run ordenar-fotos`.');
    process.exit(1);
  });
const { origen } = calendario;
const completa = (ruta: string) => join(origen, ruta);
// Álbumes de Google Fotos de cada foto: la carpeta de la foto y las de sus copias (Takeout pone una
// copia en cada álbum, y ordenar-fotos se queda con una sola, que puede ser la de la carpeta del año).
const albumesDe = new Map<string, string[]>();
{
  const copiasDe = new Map((calendario.repetidas ?? []).map((r) => [r.principal, r.copias]));
  for (const fotos of Object.values(calendario.dias)) {
    for (const f of fotos) {
      const nombres = [...new Set([f.ruta, ...(copiasDe.get(f.ruta) ?? [])].map(albumDe).filter((a): a is string => Boolean(a)))];
      if (nombres.length) albumesDe.set(f.ruta, nombres);
    }
  }
}
const relativa = (r: string) => (r.startsWith(origen + sep) ? relative(origen, r).replaceAll('\\', '/') : null);

// Lo decidido en la página del calendario («Exportar»): manda sobre lo que hay en los ficheros.
interface Datos {
  tipo: string;
  origen: string;
  favoritas: string[];
  borrar: string[];
  descripciones: Record<string, string>;
  descripcionesDias?: Record<string, string>;
  grupos: { nombre: string; descripcion?: string; fotos: string[]; album?: boolean }[];
}
let datos: Datos | null = null;
if (opciones.datos) {
  datos = await readFile(opciones.datos, 'utf8')
    .then((t) => JSON.parse(t))
    .catch((e) => {
      console.error(`✗ No se puede leer ${opciones.datos}: ${e.message}`);
      process.exit(1);
    });
  if (datos!.tipo !== 'datos-fotos' || !Array.isArray(datos!.favoritas) || !Array.isArray(datos!.grupos)) {
    console.error('✗ Ese fichero no es una copia de «Exportar» de la página del calendario.');
    process.exit(1);
  }
  if (datos!.origen !== origen) {
    console.error('✗ La copia es de otra carpeta de fotos que la de calendario-fotos.json.');
    process.exit(1);
  }
}
// Lo que escribió escribir-en-fotos y no va dentro de los JPG (días, grupos, fotos que no son JPG).
const guardadas: { origen?: string; dias?: Record<string, string>; grupos?: { nombre: string; descripcion?: string; fotos: string[]; album?: boolean }[]; fotosNoJpg?: Record<string, string> } =
  await readFile(join(privado, 'descripciones.json'), 'utf8').then((t) => JSON.parse(t)).then((d) => (d.origen === origen ? d : {}), () => ({}));

const favoritas = new Set(datos?.favoritas ?? []);
const borrar = new Set(datos?.borrar ?? []);
const titulosDias: Record<string, string> = { ...(guardadas.dias ?? {}), ...(datos?.descripcionesDias ?? {}) };
const todosLosGrupos = datos
  ? datos.grupos.map((g) => ({ nombre: g.nombre, descripcion: g.descripcion ?? '', fotos: g.fotos.map(relativa).filter((r): r is string => Boolean(r)), album: Boolean(g.album) }))
  : (guardadas.grupos ?? []).map((g) => ({ nombre: g.nombre, descripcion: g.descripcion ?? '', fotos: g.fotos, album: Boolean(g.album) }));
// Los grupos marcados como álbum en el calendario («📖 Crear álbum…») son álbumes hechos a mano.
const grupos = todosLosGrupos.filter((g) => !g.album);
const propiosDef = todosLosGrupos.filter((g) => g.album);
const enPropios = new Set(propiosDef.flatMap((g) => g.fotos));
// Fotos de los álbumes hechos a mano: entran aunque no lleguen a los umbrales (si se pueden leer).
const paraPropios = new Map<string, FotoAlbum & { bajaCalidad?: boolean }>();
const fueraDePropios = new Map<string, string>();

// Textos que ponen las cámaras por defecto en la descripción: no son pies de foto.
const SIN_TEXTO = /^(olympus digital camera|sony dsc|digital camera|dcim|default|untitled|image|picture|samsung|lg|huawei|\s*)$/i;
const limpia = (t: string | null | undefined) => {
  const s = (t ?? '').replace(/\0/g, '').trim();
  return s && !SIN_TEXTO.test(s) ? s : null;
};

/** Descripción guardada dentro del JPG (XMP o EXIF). Basta con el principio del fichero; si la cabecera es más larga, se lee entero. */
async function descripcionDelJpg(ruta: string): Promise<string | null> {
  const leer = (buf: Uint8Array) => limpia(leerDescripcionXmp(buf)) ?? limpia(leerDescripcionExif(buf));
  const f = await open(ruta, 'r');
  try {
    const buf = new Uint8Array(256 * 1024);
    const { bytesRead } = await f.read(buf, 0, buf.length, 0);
    try {
      return leer(buf.subarray(0, bytesRead));
    } catch {
      return leer(new Uint8Array(await readFile(ruta)));
    }
  } catch {
    return null;
  } finally {
    await f.close();
  }
}

function descripcion(ruta: string): Promise<string | null> | string | null {
  const c = completa(ruta);
  if (datos && c in datos.descripciones) return limpia(datos.descripciones[c]); // también si se quitó en la página
  if (guardadas.fotosNoJpg?.[ruta]) return limpia(guardadas.fotosNoJpg[ruta]);
  return /\.jpe?g$/i.test(ruta) ? descripcionDelJpg(c) : null;
}

// ── Calidad de cada foto (en caché: decodificar miles de fotos tarda) ────────

const ficheroCache = join(privado, 'cache-fotos', 'calidad.json');
const cache: Record<string, { tamaño: number; fecha: number; medidas: MedidasCalidad | null }> = await readFile(ficheroCache, 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => ({}));

async function medir(ruta: string): Promise<MedidasCalidad | null> {
  try {
    const { width = 0, height = 0 } = await sharp(ruta).metadata();
    const { data, info } = await sharp(ruta)
      .rotate()
      .removeAlpha()
      .greyscale()
      .resize(LADO_MEDIDA, LADO_MEDIDA, { fit: 'inside', withoutEnlargement: true })
      .raw()
      .toBuffer({ resolveWithObject: true });
    const gris = info.channels === 1 ? data : data.filter((_, i) => i % info.channels === 0);
    return { pixeles: width * height, ...medirGrises(gris, info.width, info.height) };
  } catch {
    return null; // p. ej. HEIC, que sharp no siempre abre
  }
}

// Las descartadas por cómo es la imagen salen en la página, para comprobar los umbrales.
const POR_IMAGEN: Motivo[] = ['movida o desenfocada', 'muy oscura', 'quemada'];
const descartadasPorImagen: { ruta: string; motivo: Motivo; nitidez: number }[] = [];
const descartes = new Map<Motivo | 'marcada para borrar' | 'ya no existe', number>();
const descartar = (m: Motivo | 'marcada para borrar' | 'ya no existe') => descartes.set(m, (descartes.get(m) ?? 0) + 1);
const medidas: MedidasCalidad[] = [];
const utiles: FotoAlbum[] = [];
const dias = Object.keys(calendario.dias).sort();
const total = dias.reduce((n, d) => n + calendario.dias[d].length, 0);
let vistas = 0;
let medidasNuevas = 0;

for (const dia of dias) {
  for (const f of calendario.dias[dia]) {
    if (++vistas % 500 === 0) console.log(`  ${vistas}/${total}...`);
    const video = Boolean(f.video) || VIDEOS.test(f.ruta);
    if (video) {
      descartar('vídeo');
      if (enPropios.has(f.ruta)) fueraDePropios.set(f.ruta, 'vídeo');
      continue;
    }
    if (borrar.has(completa(f.ruta)) && !favoritas.has(completa(f.ruta))) {
      descartar('marcada para borrar');
      if (enPropios.has(f.ruta)) fueraDePropios.set(f.ruta, 'marcada para borrar');
      continue;
    }
    const s = await stat(completa(f.ruta)).catch(() => null);
    if (!s) {
      descartar('ya no existe');
      if (enPropios.has(f.ruta)) fueraDePropios.set(f.ruta, 'ya no existe');
      continue;
    }
    let c = cache[f.ruta];
    if (!c || c.tamaño !== s.size || c.fecha !== s.mtimeMs) {
      c = cache[f.ruta] = { tamaño: s.size, fecha: s.mtimeMs, medidas: await medir(completa(f.ruta)) };
      medidasNuevas++;
    }
    if (c.medidas) medidas.push(c.medidas);
    const favorita = favoritas.has(completa(f.ruta));
    const motivo = motivoDescarte(basename(f.ruta), false, c.medidas, umbrales);
    const medidasFoto = c.medidas;
    const datosFoto = async (): Promise<FotoAlbum> => ({
      ruta: f.ruta,
      dia,
      hora: f.hora,
      puntuacion: puntuacion(medidasFoto!, umbrales),
      favorita,
      descripcion: await descripcion(f.ruta),
      rafaga: f.rafaga,
      parecidas: f.parecidas,
      lugar: f.lugar,
      albumes: albumesDe.get(f.ruta),
    });
    let foto: FotoAlbum | null = null;
    if (enPropios.has(f.ruta)) {
      if (medidasFoto?.pixeles) {
        foto = await datosFoto();
        paraPropios.set(f.ruta, motivo ? { ...foto, bajaCalidad: true } : foto);
      } else fueraDePropios.set(f.ruta, 'no se puede leer');
    }
    // Una favorita se queda aunque no llegue a los umbrales (si se puede leer): la ha elegido alguien.
    if (motivo && !(favorita && c.medidas?.pixeles)) {
      descartar(motivo);
      if (POR_IMAGEN.includes(motivo)) descartadasPorImagen.push({ ruta: f.ruta, motivo, nitidez: c.medidas!.nitidez });
      continue;
    }
    utiles.push(foto ?? (await datosFoto()));
  }
}
await mkdir(join(privado, 'cache-fotos'), { recursive: true });
await writeFile(ficheroCache, JSON.stringify(cache));

// ── Propuestas ───────────────────────────────────────────────────────────────

const { elegidas, alternativas } = elegirRepresentantes(utiles);
const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const propios = propiosDef.map((g) => {
  const fotos = g.fotos.map((r) => paraPropios.get(r)).filter((f): f is FotoAlbum & { bajaCalidad?: boolean } => Boolean(f));
  const fuera = new Map<string, number>();
  for (const r of g.fotos) {
    const m = fueraDePropios.get(r) ?? (paraPropios.has(r) ? null : 'sin fecha');
    if (m) fuera.set(m, (fuera.get(m) ?? 0) + 1);
  }
  const avisos: string[] = [];
  if (fuera.size) avisos.push(`No entran: ${[...fuera].map(([m, n]) => `${n} (${m})`).join(', ')}.`);
  const bajas = fotos.filter((f) => f.bajaCalidad).length;
  if (bajas) avisos.push(`${plural(bajas, 'foto no llega', 'fotos no llegan')} a los umbrales de calidad (poca resolución, movida, oscura…): mira los avisos del editor.`);
  return { nombre: g.nombre, fotos: fotos.map(({ bajaCalidad: _, ...f }) => f), avisos };
});
const kmFuera = numero('km-fuera', opciones['km-fuera']);
// Personas: las listas de fotos de buscar-personas (reconocimiento de caras en local), si las hay.
const personas: { nombre: string; fotos: string[] }[] = await readFile(join(privado, 'albumes', 'personas.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .then((d) => (d.tipo === 'personas' && d.origen === origen && Array.isArray(d.personas) ? d.personas : []), () => []);
const albumes = proponerAlbumes(elegidas, { min, max, salidas: { kmFuera } }, { titulosDias, grupos, propios, personas });
const porRuta = new Map<string, FotoAlbum>([...utiles, ...paraPropios.values()].map((f) => [f.ruta, f]));

const conPie = (ruta: string) => {
  const f = porRuta.get(ruta)!;
  return { ruta, dia: f.dia, hora: f.hora, pie: f.descripcion ?? undefined, favorita: f.favorita || undefined };
};
const salida = albumes.map((a: Album) => {
  const diasDelAlbum = new Set([...a.fotos, ...a.reserva].map((r) => porRuta.get(r)!.dia));
  return {
    ...a,
    // Descripción del grupo propio: un texto más para el álbum.
    descripcion:
      a.tipo === 'grupo'
        ? grupos[Number(a.id.slice(6)) - 1]?.descripcion || undefined
        : a.tipo === 'propio'
          ? propiosDef[Number(a.id.slice(7)) - 1]?.descripcion || undefined
          : undefined,
    fotos: a.fotos.map(conPie),
    reserva: a.reserva.map(conPie),
    titulosPagina: undefined, // van dentro de titulosDias
    // Títulos de página: el nombre de la salida que empieza ese día y, si lo hay, la descripción del
    // día, que manda (en el álbum de un día, la descripción ya es el título).
    titulosDias: Object.fromEntries(
      Object.entries({
        ...a.titulosPagina,
        ...(a.tipo === 'día' ? {} : Object.fromEntries([...diasDelAlbum].filter((d) => titulosDias[d]?.trim()).map((d) => [d, titulosDias[d].trim()]))),
      }).sort(([x], [y]) => x.localeCompare(y)),
    ),
  };
});
const usadas = new Set(albumes.flatMap((a) => [...a.fotos, ...a.reserva]));

await mkdir(join(privado, 'albumes'), { recursive: true });
await writeFile(
  join(privado, 'albumes', 'propuestas.json'),
  JSON.stringify(
    {
      tipo: 'propuestas-albumes',
      version: 1,
      origen,
      generado: new Date().toISOString(),
      opciones: { min, max, ...umbrales, conDatosDeLaPagina: Boolean(datos) },
      albumes: salida,
      // Otras fotos del mismo grupo (ráfaga o parecidas), para cambiar una foto por otra en el editor.
      alternativas: Object.fromEntries([...alternativas].filter(([r]) => usadas.has(r))),
      descartadas: Object.fromEntries(descartes),
    },
    null,
    2,
  ),
);

// ── Página para verlas ───────────────────────────────────────────────────────

const carpetaMiniaturas = join(privado, 'cache-fotos', 'miniaturas');
const rutasPagina = [...new Set([...salida.flatMap((a) => a.fotos.map((f) => f.ruta)), ...descartadasPorImagen.map((d) => d.ruta)])];
const { sinMiniatura } = await hacerMiniaturas(origen, carpetaMiniaturas, rutasPagina);
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const miniatura = (ruta: string, clase = '') =>
  `<a href="${esc(pathToFileURL(completa(ruta)).href)}" target="_blank">` +
  (sinMiniatura.has(ruta) ? `<span class="sin ${clase}">sin miniatura</span>` : `<img class="${clase}" loading="lazy" src="cache-fotos/miniaturas/${nombreMiniatura(ruta)}" alt="">`) +
  '</a>';
const TIPOS: Record<string, string> = { día: 'Día especial', año: 'Año', años: 'Varios años', estación: 'Estación', meses: 'Meses', resto: 'Resto del año', grupo: 'Grupo propio', propio: 'Hecho a mano (calendario)', viaje: 'Viaje', excursión: 'Excursión', salida: 'Álbum de Google Fotos', racha: 'Días seguidos con muchas fotos', salidas: 'Viajes y excursiones', google: 'Álbum temático de Google Fotos', persona: 'Persona' };
const rango = (a: { desde: string; hasta: string }) => (a.desde === a.hasta ? fechaLarga(a.desde) : `del ${fechaLarga(a.desde)} al ${fechaLarga(a.hasta)}`);

const html = `<!DOCTYPE html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Álbumes propuestos</title>
<style>
  body { font: 14px/1.4 system-ui, sans-serif; margin: 0; color: #222; background: #f6f5f2; }
  header { padding: 14px 24px; background: #fff; border-bottom: 1px solid #ddd; }
  h1 { margin: 0 0 4px; font-size: 20px; }
  .nota { color: #666; margin: 2px 0; }
  nav { padding: 10px 24px; display: flex; flex-wrap: wrap; gap: 6px; }
  nav a { padding: 4px 10px; border: 1px solid #ccc; border-radius: 14px; background: #fff; color: inherit; text-decoration: none; font-size: 13px; }
  section { margin: 16px 24px; padding: 16px; background: #fff; border: 1px solid #ddd; border-radius: 8px; }
  section h2 { margin: 0; font-size: 18px; }
  .tipo { display: inline-block; font-size: 12px; padding: 1px 8px; border-radius: 10px; background: #e7eef6; color: #2f5d8a; margin-right: 6px; }
  .aviso { color: #9a5b00; margin: 4px 0; }
  .cabeza { display: flex; gap: 16px; align-items: flex-start; margin-bottom: 12px; }
  img.portada, .sin.portada { width: 200px; height: 200px; object-fit: cover; border-radius: 6px; }
  .fotos { display: grid; grid-template-columns: repeat(auto-fill, minmax(130px, 1fr)); gap: 10px; }
  figure { margin: 0; }
  figure img, figure .sin { width: 100%; aspect-ratio: 1; object-fit: cover; border-radius: 4px; display: block; background: #eee; }
  .sin { display: flex; align-items: center; justify-content: center; color: #999; font-size: 12px; background: #eee; }
  figcaption { font-size: 12px; color: #444; margin-top: 3px; }
  .fav { color: #c98a00; }
  .titulos { margin: 6px 0; padding-left: 18px; color: #444; }
</style>
</head>
<body>
<header>
  <h1>Álbumes propuestos</h1>
  <p class="nota">${salida.length} álbumes con ${usadas.size} fotos útiles (de ${min} a ${max} fotos por álbum). Las fotos en reserva no salen aquí. Pulsa una foto para verla entera.</p>
  ${datos ? '' : '<p class="aviso">Sin --datos: no se conocen las favoritas ni las marcas de borrar de la página del calendario, y las descripciones son solo las que ya están escritas en las fotos.</p>'}
  <p class="nota">El editor para cambiar fotos, tamaños y textos llega en la siguiente fase. Esta página solo enseña las propuestas.</p>
</header>
<nav>${salida.map((a) => `<a href="#${esc(a.id)}">${esc(a.titulo)} <small>(${a.fotos.length})</small></a>`).join('')}</nav>
${salida
  .map(
    (a) => `<section id="${esc(a.id)}">
  <div class="cabeza">
    ${miniatura(a.portada, 'portada')}
    <div>
      <h2><span class="tipo">${TIPOS[a.tipo]}</span>${esc(a.titulo)}</h2>
      <p class="nota">${rango(a)} · ${a.fotos.length} fotos${a.reserva.length ? ` · ${a.reserva.length} en reserva` : ''} · ${a.fotos.filter((f) => f.pie).length} con pie de foto</p>
      ${a.descripcion ? `<p>${esc(a.descripcion)}</p>` : ''}
      ${a.avisos.map((t) => `<p class="aviso">⚠ ${esc(t)}</p>`).join('')}
      ${Object.keys(a.titulosDias).length ? `<p class="nota">Títulos de página (descripciones de días):</p><ul class="titulos">${Object.entries(a.titulosDias).map(([d, t]) => `<li>${esc(fechaLarga(d))}: ${esc(t)}</li>`).join('')}</ul>` : ''}
    </div>
  </div>
  <div class="fotos">${a.fotos.map((f) => `<figure>${miniatura(f.ruta)}<figcaption>${f.favorita ? '<span class="fav">★</span> ' : ''}${f.pie ? esc(f.pie) : ''}</figcaption></figure>`).join('')}</div>
</section>`,
  )
  .join('\n')}
${descartadasPorImagen.length ? `<section id="descartadas">
  <h2>Descartadas por la imagen (${descartadasPorImagen.length})</h2>
  <p class="nota">Para comprobar los umbrales: si aquí hay fotos buenas, baja --nitidez (ahora ${umbrales.nitidez}); si en los álbumes hay fotos movidas, súbelo. El número es la nitidez de cada foto.</p>
  <div class="fotos">${descartadasPorImagen.map((d) => `<figure>${miniatura(d.ruta)}<figcaption>${esc(d.motivo)} · ${Math.round(d.nitidez)}</figcaption></figure>`).join('')}</div>
</section>` : ''}
</body>
</html>
`;
await writeFile(join(privado, 'albumes-propuestas.html'), html);

// ── Resumen (solo totales) ───────────────────────────────────────────────────

const percentil = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const o = [...xs].sort((a, b) => a - b);
  return o[Math.min(o.length - 1, Math.floor((p / 100) * o.length))];
};
const r1 = (x: number) => Math.round(x * 10) / 10;
const nitideces = medidas.map((m) => m.nitidez);
const mp = medidas.map((m) => m.pixeles / 1e6);
const porTipo = new Map<string, number>();
for (const a of albumes) porTipo.set(a.tipo, (porTipo.get(a.tipo) ?? 0) + 1);

console.log(`${total} fotos y vídeos con fecha (${calendario.sinFecha.length} sin fecha y ${calendario.fueraDeRango.length} con fecha futura no entran) · ${medidasNuevas} medidas nuevas`);
console.log(`  útiles: ${utiles.length} · descartadas: ${[...descartes].map(([m, n]) => `${m} ${n}`).join(' · ') || 'ninguna'}`);
console.log(`  una por ráfaga o parecidas: ${elegidas.length} (${utiles.length - elegidas.length} quedan como alternativas) · con descripción: ${elegidas.filter((f) => f.descripcion).length} · favoritas: ${elegidas.filter((f) => f.favorita).length}`);
console.log(`  nitidez (p10 / p25 / mediana): ${r1(percentil(nitideces, 10))} / ${r1(percentil(nitideces, 25))} / ${r1(percentil(nitideces, 50))} · umbral ${umbrales.nitidez}`);
console.log(`  megapíxeles (p10 / p25 / mediana): ${r1(percentil(mp, 10))} / ${r1(percentil(mp, 25))} / ${r1(percentil(mp, 50))} · umbral ${umbrales.megapixeles}`);
console.log(`  para viajes y salidas: ${elegidas.filter((f) => f.lugar).length} con GPS (hace falta en al menos 5 días para saber dónde está casa) · ${elegidas.filter((f) => f.albumes?.length).length} en álbumes de Google Fotos`);
if (personas.length) console.log(`  personas (de buscar-personas): ${personas.length}, que salen en ${personas.reduce((n, p) => n + p.fotos.length, 0)} fotos en total`); // sin nombres: solo totales
console.log(`${albumes.length} álbumes: ${[...porTipo].map(([t, n]) => `${t} ${n}`).join(' · ')}`);
if (propiosDef.length) console.log(`  hechos a mano en el calendario: ${propios.filter((p) => p.fotos.length).length} de ${propiosDef.length}${fueraDePropios.size ? ` · ${fueraDePropios.size} de sus fotos no entran (vídeos, marcadas para borrar, que no existen o no se leen)` : ''}`);
console.log(`  con avisos: ${albumes.filter((a) => a.avisos.length).length} · fotos en reserva: ${albumes.reduce((n, a) => n + a.reserva.length, 0)}`);
if (!datos) console.log('  Sin --datos: no se conocen las favoritas ni las marcas de borrar. Mejor con la copia de «Exportar» del calendario.');
console.log('→ privado/albumes/propuestas.json y privado/albumes-propuestas.html');
