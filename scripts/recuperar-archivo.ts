// Recupera las fotos de un archivo hecho con archivar-fotos: lo extrae, convierte las JPEG XL en las
// JPG originales (idénticas) y comprueba cada fichero con la huella del índice. Sin conexión y sin IA.
//
//   npm run recuperar-archivo -- --archivo privado/archivos/2019.7z
//   npm run recuperar-archivo -- --archivo privado/archivos/2019.7z --destino privado/recuperadas/2019
//
// El destino tiene que estar dentro de privado/ y vacío (por defecto, privado/recuperadas/<año>/).
// Después se pueden mover las fotos donde se quiera. Hacen falta 7-Zip y libjxl (djxl).
import { copyFile, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { dentroDelArchivo, validarIndice } from '../src/lib/archivo-fotos.ts';
import { buscarPrograma, ejecutar, pedirContraseña, sha256 } from './herramientas-archivo.ts';

const raiz = fileURLToPath(new URL('../', import.meta.url));
const privado = join(raiz, 'privado');
const USO = '  Uso: npm run recuperar-archivo -- --archivo privado/archivos/<año>.7z [--destino privado/recuperadas/<año>] [--7z ruta] [--djxl ruta]';

let opciones;
try {
  opciones = parseArgs({ options: { archivo: { type: 'string' }, destino: { type: 'string' }, '7z': { type: 'string' }, djxl: { type: 'string' } }, strict: true }).values;
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  console.error(USO);
  process.exit(1);
}
if (!opciones.archivo) {
  console.error('✗ Falta --archivo.');
  console.error(USO);
  process.exit(1);
}
const archivo = resolve(raiz, opciones.archivo);
const año = basename(archivo).replace(/\.7z$/i, '');
const destino = resolve(raiz, opciones.destino ?? join('privado', 'recuperadas', año));
if (!destino.startsWith(privado + sep)) {
  console.error('✗ El destino tiene que estar dentro de privado/ (que no se sube a git). Después mueve las fotos donde quieras.');
  process.exit(1);
}
if ((await readdir(destino).catch(() => [])).length) {
  console.error(`✗ ${relative(raiz, destino)}/ no está vacía: elige otro --destino o vacíala.`);
  process.exit(1);
}
const p7z = await buscarPrograma('7z', opciones['7z']);
const djxl = await buscarPrograma('djxl', opciones.djxl);
if (!p7z || !djxl) {
  console.error(`✗ Falta: ${[!p7z && '7-Zip (7z)', !djxl && 'djxl'].filter(Boolean).join(', ')}. Instálalos con: winget install 7zip.7zip libjxl.libjxl`);
  process.exit(1);
}

let contraseña: string;
try {
  contraseña = await pedirContraseña('Contraseña del archivo (no se ve al escribirla): ');
} catch (e) {
  console.error(`✗ ${(e as Error).message}`);
  process.exit(1);
}

await mkdir(destino, { recursive: true });
const x = await ejecutar(p7z, ['x', `-p${contraseña}`, `-o${destino}`, '-y', '-bso0', '-bsp0', archivo], { ocultar: [contraseña] });
if (x.codigo !== 0) {
  await rm(destino, { recursive: true, force: true });
  console.error(/wrong password|contraseña/i.test(x.error) ? '✗ La contraseña no es la de este archivo.' : `✗ 7-Zip no ha podido extraerlo: ${x.error.slice(0, 300)}`);
  process.exit(1);
}
const ficheroIndice = join(destino, 'indice-archivo.json');
const indice = await readFile(ficheroIndice, 'utf8').then(JSON.parse, () => null);
if (!validarIndice(indice)) {
  console.error('✗ El archivo no tiene un índice válido: no parece hecho con archivar-fotos. Lo extraído se queda en el destino tal cual.');
  process.exit(1);
}

const tmp = join(destino, '.convertir');
await mkdir(tmp, { recursive: true });
let bien = 0;
const malos: string[] = [];
for (const f of indice.ficheros) {
  const dentro = join(destino, dentroDelArchivo(f));
  const final = join(destino, f.ruta);
  if (f.formato === 'jxl') {
    // djxl no siempre entiende nombres con tildes: se convierte con nombres simples.
    await copyFile(dentro, join(tmp, 'f.jxl')).catch(() => {});
    const d = await ejecutar(djxl, [join(tmp, 'f.jxl'), join(tmp, 'f.jpg'), '--quiet']);
    if (d.codigo === 0) {
      await mkdir(dirname(final), { recursive: true });
      await rename(join(tmp, 'f.jpg'), final);
      await rm(dentro, { force: true });
    }
    await rm(join(tmp, 'f.jxl'), { force: true });
  }
  if ((await sha256(final).catch(() => '')) === f.sha256) bien++;
  else malos.push(f.ruta);
}
await rm(tmp, { recursive: true, force: true });

console.log(`${año}: ${bien} de ${indice.ficheros.length} fotos y vídeos recuperados idénticos al original → ${relative(raiz, destino)}/`);
if (malos.length) console.error(`✗ ${malos.length} no coinciden con su huella (se han dejado como han salido).`);
console.log('  indice-archivo.json tiene la fecha de cada foto (también de las que no la llevan dentro). Bórralo si no lo quieres.');
if (malos.length) process.exit(1);
