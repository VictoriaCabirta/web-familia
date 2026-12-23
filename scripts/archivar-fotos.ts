// Hace una copia de seguridad de las fotos y vídeos que se guardan, en un archivo cifrado por año,
// para guardarla donde se quiera (Google Drive, un disco externo…). Sin conexión y sin IA.
//
//   npm run archivar-fotos -- --probar            (solo cuenta: qué iría en cada año y cuánto ocupa)
//   npm run archivar-fotos                        (hace o rehace los años que han cambiado)
//   npm run archivar-fotos -- --años 2019,2020    (solo esos años)   · --rehacer (aunque no hayan cambiado)
//
// - Las JPG van en JPEG XL sin pérdida (cjxl): ocupan un ~20 % menos y djxl devuelve el fichero
//   JPG idéntico, byte a byte. Antes de meter cada una se comprueba que se recupera idéntica; si no,
//   va la JPG original. Los vídeos, PNG, HEIC… van tal cual (ya van comprimidos).
// - Cada año es privado/archivos/<año>.7z, cifrado con AES-256 (7-Zip), también los nombres de
//   los ficheros. Dentro va un índice con la fecha de cada foto (para las que no la llevan dentro)
//   y su huella SHA-256.
// - Después de hacer cada archivo se comprueba entero: se extrae, se reconstruyen las JPG y cada
//   fichero tiene que dar la misma huella que el original. Si algo no cuadra, el archivo no se queda.
// - La contraseña se pide por el terminal, sin eco, y solo vive en la memoria mientras se ejecuta
//   (se le pasa a 7-Zip en su orden). No se guarda en ningún sitio: si se pierde, no hay forma de
//   abrir los archivos. Guárdala en un gestor de contraseñas.
//
// Hacen falta 7-Zip y libjxl: winget install 7zip.7zip libjxl.libjxl
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { dentroDelArchivo, type Entrada, type FicheroIndice, huellaLista, type Indice, porAño, problemaContraseña, seConvierte, validarIndice } from '../src/lib/archivo-fotos.ts';
import { buscarPrograma, ejecutar, pedirContraseña, sha256 } from './herramientas-archivo.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const carpetaArchivos = join(privado, 'archivos');
const ficheroResumen = join(carpetaArchivos, 'resumen.json');
const USO = '  Uso: npm run archivar-fotos -- [--probar] [--años 2019,2020] [--rehacer] [--7z ruta] [--cjxl ruta] [--djxl ruta]';

let opciones;
try {
  opciones = parseArgs({
    options: {
      probar: { type: 'boolean' },
      rehacer: { type: 'boolean' },
      años: { type: 'string' },
      '7z': { type: 'string' },
      cjxl: { type: 'string' },
      djxl: { type: 'string' },
    },
    strict: true,
  }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}

// ── Qué hay que archivar: lo que sale en el calendario (sin las copias repetidas) ──
interface Calendario {
  origen: string;
  dias: Record<string, { ruta: string; hora: string | null; origen?: string }[]>;
  fueraDeRango: { ruta: string; dia: string; hora: string | null; origen?: string }[];
  sinFecha: string[];
}
const calendario: Calendario = await readFile(join(privado, 'calendario-fotos.json'), 'utf8')
  .then((t) => JSON.parse(t))
  .catch(() => {
    console.error('✗ Falta privado/calendario-fotos.json: ejecuta antes `npm run actualizar-fotos`.');
    process.exit(1);
  });
const { origen } = calendario;
const entradas: Entrada[] = [
  ...Object.entries(calendario.dias).flatMap(([dia, fotos]) => fotos.map((f) => ({ ruta: f.ruta, dia, hora: f.hora, origenFecha: f.origen ?? null }))),
  ...calendario.fueraDeRango.map((f) => ({ ruta: f.ruta, dia: f.dia, hora: f.hora, origenFecha: f.origen ?? null })),
  ...calendario.sinFecha.map((ruta) => ({ ruta, dia: null, hora: null, origenFecha: null })),
];
const conDatos: (Entrada & { tamaño: number; modificado: number })[] = [];
let faltan = 0;
for (const e of entradas) {
  const s = await stat(join(origen, e.ruta)).catch(() => null);
  if (s) conDatos.push({ ...e, tamaño: s.size, modificado: s.mtimeMs });
  else faltan++;
}
if (faltan) {
  console.error(`✗ ${faltan} fotos del calendario ya no existen: ejecuta antes \`npm run actualizar-fotos\`.`);
  process.exit(1);
}
const años = porAño(conDatos);
const pedidos = opciones.años ? new Set(opciones.años.split(',').map((x) => x.trim())) : null;
if (pedidos) {
  const raros = [...pedidos].filter((a) => !años.has(a));
  if (raros.length) {
    console.error(`✗ No hay fotos de: ${raros.join(', ')}. Hay: ${[...años.keys()].join(', ')}.`);
    process.exit(1);
  }
}

interface Resumen {
  [año: string]: { ficheros: number; jxl: number; bytesOriginales: number; bytesArchivo: number; sha256Archivo: string; huellaLista: string; creado: string };
}
const resumen: Resumen = await readFile(ficheroResumen, 'utf8').then(JSON.parse, () => ({}));
const gb = (b: number) => `${(b / 1073741824).toFixed(2).replace('.', ',')} GB`;
const existe = (p: string) => stat(p).then(() => true, () => false);

const pendientes: string[] = [];
for (const [año, fotos] of años) {
  if (pedidos && !pedidos.has(año)) continue;
  const hecho = resumen[año]?.huellaLista === huellaLista(fotos) && (await existe(join(carpetaArchivos, `${año}.7z`)));
  if (!hecho || opciones.rehacer) pendientes.push(año);
}

if (opciones.probar) {
  console.log(`Copia por años de ${conDatos.length} fotos y vídeos (${gb(conDatos.reduce((s, f) => s + f.tamaño, 0))}) → privado/archivos/<año>.7z`);
  for (const [año, fotos] of años) {
    if (pedidos && !pedidos.has(año)) continue;
    const jpg = fotos.filter((f) => seConvierte(f.ruta));
    const estado = pendientes.includes(año) ? (resumen[año] ? 'hay que rehacerlo' : 'por hacer') : `hecho (${gb(resumen[año].bytesArchivo)})`;
    console.log(`  ${año}: ${fotos.length} (${jpg.length} JPG) · ${gb(fotos.reduce((s, f) => s + f.tamaño, 0))} · ${estado}`);
  }
  console.log(`${pendientes.length} años por hacer. Sin --probar se hacen (pide la contraseña).`);
  process.exit(0);
}
if (!pendientes.length) {
  console.log('Todos los años están hechos y no han cambiado. Con --rehacer se vuelven a hacer.');
  process.exit(0);
}

// ── Programas ──
const p7z = await buscarPrograma('7z', opciones['7z']);
const cjxl = await buscarPrograma('cjxl', opciones.cjxl);
const djxl = await buscarPrograma('djxl', opciones.djxl);
const sinProgramas = [!p7z && '7-Zip (7z)', !cjxl && 'cjxl', !djxl && 'djxl'].filter(Boolean);
if (sinProgramas.length) {
  console.error(`✗ Falta: ${sinProgramas.join(', ')}. Instálalos con: winget install 7zip.7zip libjxl.libjxl`);
  console.error('  (o indica dónde están con --7z, --cjxl y --djxl).');
  process.exit(1);
}

// ── Contraseña ──
console.log('La contraseña cifra los archivos. No se guarda en ningún sitio: si se pierde, no se pueden abrir.');
console.log('Guárdala en un gestor de contraseñas. Al escribirla no se ve.');
let contraseña: string;
try {
  contraseña = await pedirContraseña('Contraseña: ');
  const problema = problemaContraseña(contraseña);
  if (problema) throw new Error(`La contraseña ${problema}.`);
  if ((await pedirContraseña('Repítela: ')) !== contraseña) throw new Error('Las dos contraseñas no coinciden.');
} catch (e) {
  console.error(`✗ ${(e as Error).message} No se ha hecho nada.`);
  process.exit(1);
}

// ── Cada año ──
const trabajo = join(carpetaArchivos, '.trabajo');
const tmpAscii = join(trabajo, 'jxl'); // cjxl y djxl no siempre entienden nombres con tildes: se trabaja con nombres simples
let fallos = 0;
for (const año of pendientes) {
  const fotos = años.get(año)!;
  const preparado = join(trabajo, año);
  await rm(preparado, { recursive: true, force: true });
  await mkdir(preparado, { recursive: true }); // aunque no haya JPG: ahí va el índice
  await mkdir(tmpAscii, { recursive: true });
  const indice: Indice = { tipo: 'indice-archivo-fotos', version: 1, año, creado: new Date().toISOString(), ficheros: [] };
  const originales: string[] = []; // van tal cual, desde la carpeta de fotos
  console.log(`${año}: ${fotos.length} fotos y vídeos…`);
  let n = 0;
  for (const f of fotos) {
    if (++n % 200 === 0) console.log(`  ${n}/${fotos.length}`);
    const ruta = join(origen, f.ruta);
    const huella = await sha256(ruta);
    let formato: FicheroIndice['formato'] = 'original';
    if (seConvierte(f.ruta)) {
      const entrada = join(tmpAscii, 'entrada.jpg');
      const jxl = join(tmpAscii, 'salida.jxl');
      const vuelta = join(tmpAscii, 'vuelta.jpg');
      await copyFile(ruta, entrada);
      const c = await ejecutar(cjxl!, [entrada, jxl, '--lossless_jpeg=1', '--quiet']);
      const d = c.codigo === 0 ? await ejecutar(djxl!, [jxl, vuelta, '--quiet']) : c;
      if (c.codigo === 0 && d.codigo === 0 && (await sha256(vuelta)) === huella) {
        const destino = join(preparado, `${f.ruta}.jxl`);
        await mkdir(dirname(destino), { recursive: true });
        await rename(jxl, destino);
        formato = 'jxl';
      }
      await rm(entrada, { force: true });
      await rm(vuelta, { force: true });
      await rm(jxl, { force: true });
    }
    if (formato === 'original') originales.push(f.ruta);
    indice.ficheros.push({ ruta: f.ruta, formato, tamaño: f.tamaño, sha256: huella, dia: f.dia, hora: f.hora, origenFecha: f.origenFecha });
  }
  await writeFile(join(preparado, 'indice-archivo.json'), JSON.stringify(indice, null, 2));

  // Al archivo: primero lo que va tal cual (desde la carpeta de fotos), después las JXL y el índice.
  const nuevo = join(carpetaArchivos, `${año}.nuevo.7z`);
  await rm(nuevo, { force: true });
  const opciones7z = ['-t7z', '-mx=1', '-mhe=on', `-p${contraseña}`, '-y', '-scsUTF-8', '-bso0', '-bsp0'];
  const listaOriginales = join(trabajo, `${año}-originales.txt`);
  const listaPreparados = join(trabajo, `${año}-preparados.txt`);
  await writeFile(listaOriginales, originales.map((r) => r.replaceAll('/', '\\')).join('\r\n'));
  await writeFile(listaPreparados, [...indice.ficheros.filter((f) => f.formato === 'jxl').map((f) => dentroDelArchivo(f)), 'indice-archivo.json'].map((r) => r.replaceAll('/', '\\')).join('\r\n'));
  let r = { codigo: 0, error: '' };
  if (originales.length) r = await ejecutar(p7z!, ['a', ...opciones7z, nuevo, `@${listaOriginales}`], { cwd: origen, ocultar: [contraseña] });
  if (r.codigo === 0) r = await ejecutar(p7z!, ['a', ...opciones7z, nuevo, `@${listaPreparados}`], { cwd: preparado, ocultar: [contraseña] });
  if (r.codigo !== 0) {
    console.error(`  ✗ 7-Zip no ha podido hacer el archivo de ${año}: ${r.error.slice(0, 300)}`);
    await rm(nuevo, { force: true });
    fallos++;
    continue;
  }

  // Comprobación: se extrae entero y cada fichero tiene que dar la huella del original.
  const verificar = join(trabajo, `${año}-verificar`);
  await rm(verificar, { recursive: true, force: true });
  const t = await ejecutar(p7z!, ['t', `-p${contraseña}`, '-bso0', '-bsp0', nuevo], { ocultar: [contraseña] });
  const x = t.codigo === 0 ? await ejecutar(p7z!, ['x', `-p${contraseña}`, `-o${verificar}`, '-y', '-bso0', '-bsp0', nuevo], { ocultar: [contraseña] }) : t;
  let malos = x.codigo === 0 ? 0 : fotos.length;
  if (x.codigo === 0) {
    const leido = await readFile(join(verificar, 'indice-archivo.json'), 'utf8').then(JSON.parse, () => null);
    if (!validarIndice(leido) || leido.ficheros.length !== fotos.length) malos = fotos.length;
    else {
      for (const f of leido.ficheros) {
        const dentro = join(verificar, dentroDelArchivo(f));
        let huella = '';
        if (f.formato === 'jxl') {
          await copyFile(dentro, join(tmpAscii, 'comprobar.jxl')).catch(() => {});
          const d = await ejecutar(djxl!, [join(tmpAscii, 'comprobar.jxl'), join(tmpAscii, 'comprobar.jpg'), '--quiet']);
          if (d.codigo === 0) huella = await sha256(join(tmpAscii, 'comprobar.jpg'));
          await rm(join(tmpAscii, 'comprobar.jxl'), { force: true });
          await rm(join(tmpAscii, 'comprobar.jpg'), { force: true });
        } else huella = await sha256(dentro).catch(() => '');
        if (huella !== f.sha256) malos++;
      }
    }
  }
  await rm(verificar, { recursive: true, force: true });
  await rm(preparado, { recursive: true, force: true });
  if (malos) {
    console.error(`  ✗ La comprobación de ${año} ha fallado (${malos} ficheros no se recuperan idénticos${x.codigo ? `; 7-Zip: ${x.error.slice(0, 200)}` : ''}). No se guarda.`);
    await rm(nuevo, { force: true });
    fallos++;
    continue;
  }
  const final = join(carpetaArchivos, `${año}.7z`);
  await rm(final, { force: true });
  await rename(nuevo, final);
  const bytesOriginales = fotos.reduce((s, f) => s + f.tamaño, 0);
  const bytesArchivo = (await stat(final)).size;
  resumen[año] = {
    ficheros: fotos.length,
    jxl: indice.ficheros.filter((f) => f.formato === 'jxl').length,
    bytesOriginales,
    bytesArchivo,
    sha256Archivo: await sha256(final),
    huellaLista: huellaLista(fotos),
    creado: indice.creado,
  };
  await writeFile(ficheroResumen, JSON.stringify(resumen, null, 2));
  console.log(`  ✓ ${año}.7z: ${gb(bytesOriginales)} → ${gb(bytesArchivo)} · ${resumen[año].jxl} JPG en JPEG XL · comprobado: todo se recupera idéntico`);
}
await rm(trabajo, { recursive: true, force: true });

const total = Object.values(resumen);
console.log(`${fallos ? `✗ ${fallos} años han fallado. ` : ''}En privado/archivos/: ${total.length} años, ${gb(total.reduce((s, r) => s + r.bytesOriginales, 0))} → ${gb(total.reduce((s, r) => s + r.bytesArchivo, 0))}.`);
console.log(`Cópialos donde quieras (Drive, disco externo). Para recuperar uno: npm run recuperar-archivo -- --archivo privado/archivos/<año>.7z`);
console.log(`(${relative(raiz, ficheroResumen)} tiene la huella de cada archivo, para comprobar que una copia está entera.)`);
if (fallos) process.exit(1);
